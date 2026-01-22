/**
 * AUTO-ALL-AntiGravity CDP Handler
 * 修复版本：添加重连机制、并行扫描、内存泄漏修复
 */

const WebSocket = require('ws');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { CONFIG, getConfig } = require('./config');

const LOG_PREFIX = '[CDP]';

class CDPHandler {
    constructor(startPort, endPort, logger = console.log) {
        const config = getConfig();
        this.startPort = startPort || config.cdp.startPort;
        this.endPort = endPort || config.cdp.endPort;
        this.logger = logger;
        this.config = config;

        // 连接管理
        this.connections = new Map();
        this.messageId = 1;
        this.pendingMessages = new Map();

        // 状态标志
        this.isEnabled = false;
        this.isPro = false;
        this.logFilePath = null;

        // 重连状态
        this.reconnectAttempts = new Map();  // pageId -> attemptCount
        this.reconnectTimers = new Map();    // pageId -> timerId

        // 健康检查
        this.healthCheckTimer = null;

        // 清理定时器 - 延迟启动，在首次 start() 时初始化
        this.cleanupTimer = null;
        this.cleanupTimerStarted = false;
    }

    /**
     * 启动 pending messages 清理定时器（延迟初始化）
     */
    _startCleanupTimer() {
        if (this.cleanupTimerStarted) return;
        this.cleanupTimerStarted = true;

        // 每 30 秒清理过期的 pending messages
        this.cleanupTimer = setInterval(() => {
            this._cleanupStalePendingMessages();
        }, 30000);
    }

    /**
     * 清理过期的 pending messages，防止内存泄漏
     */
    _cleanupStalePendingMessages() {
        const now = Date.now();
        const staleTimeout = this.config.cdp.commandTimeout * 2;

        for (const [id, pending] of this.pendingMessages) {
            if (pending.timestamp && (now - pending.timestamp) > staleTimeout) {
                this.log(`Cleaning up stale pending message: ${id}`);
                pending.reject(new Error('Request expired'));
                this.pendingMessages.delete(id);
            }
        }
    }

    setLogFile(filePath) {
        this.logFilePath = filePath;
        if (filePath) {
            try {
                fs.writeFileSync(filePath, `[${new Date().toISOString()}] CDP Log Initialized\n`);
            } catch (e) {
                this.log(`Failed to initialize log file: ${e.message}`);
            }
        }
    }

    log(...args) {
        const msg = `${LOG_PREFIX} ${args.join(' ')}`;
        if (this.logger) this.logger(msg);

        // 写入日志文件
        if (this.logFilePath) {
            try {
                const logLine = `[${new Date().toISOString()}] ${msg}\n`;
                fs.appendFileSync(this.logFilePath, logLine);
            } catch (e) {
                // 忽略日志写入错误
            }
        }
    }

    setProStatus(isPro) {
        this.isPro = isPro;
    }

    async isCDPAvailable() {
        const instances = await this.scanForInstances();
        return instances.length > 0;
    }

    /**
     * 并行扫描端口，提升效率
     */
    async scanForInstances() {
        const instances = [];
        const { concurrency } = this.config.cdp.parallelScan;

        // 生成端口列表
        const ports = [];
        for (let port = this.startPort; port <= this.endPort; port++) {
            ports.push(port);
        }

        // 分批并行扫描
        for (let i = 0; i < ports.length; i += concurrency) {
            const batch = ports.slice(i, i + concurrency);
            const results = await Promise.allSettled(
                batch.map(port => this._scanPort(port))
            );

            for (const result of results) {
                if (result.status === 'fulfilled' && result.value) {
                    instances.push(result.value);
                }
            }
        }

        if (instances.length > 0) {
            this.log(`Found ${instances.length} CDP instance(s)`);
        }

        return instances;
    }

    /**
     * 扫描单个端口
     */
    async _scanPort(port) {
        try {
            const pages = await this.getPages(port);
            if (pages.length > 0) {
                return { port, pages };
            }
        } catch (e) {
            // 端口不可用，忽略
        }
        return null;
    }

    getPages(port) {
        return new Promise((resolve, reject) => {
            const timeout = this.config.cdp.connectionTimeout;

            const req = http.get({
                hostname: '127.0.0.1',
                port,
                path: '/json/list',
                timeout
            }, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    try {
                        const parsed = JSON.parse(data);
                        resolve(parsed.filter(p => p.webSocketDebuggerUrl));
                    } catch (e) {
                        reject(new Error(`Failed to parse response: ${e.message}`));
                    }
                });
            });

            req.on('error', (e) => reject(new Error(`Connection error: ${e.message}`)));
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('Connection timeout'));
            });
        });
    }

    async start(config) {
        this.isEnabled = true;

        // 启动清理定时器（延迟初始化）
        this._startCleanupTimer();

        const instances = await this.scanForInstances();

        for (const instance of instances) {
            for (const page of instance.pages) {
                if (!this.connections.has(page.id)) {
                    await this.connectToPage(page);
                }
                if (this.connections.has(page.id)) {
                    await this.injectAndStart(page.id, config);
                }
            }
        }

        // 启动健康检查
        this._startHealthCheck(config);
    }

    /**
     * 启动健康检查
     */
    _startHealthCheck(config) {
        if (!this.config.cdp.healthCheck.enabled) return;

        if (this.healthCheckTimer) {
            clearInterval(this.healthCheckTimer);
        }

        this.healthCheckTimer = setInterval(async () => {
            if (!this.isEnabled) return;

            for (const [pageId, conn] of this.connections) {
                if (conn.ws.readyState !== WebSocket.OPEN) {
                    this.log(`Health check: Connection ${pageId} is not open, attempting reconnect`);
                    this._scheduleReconnect(pageId, conn.page, config);
                }
            }
        }, this.config.cdp.healthCheck.interval);
    }

    async stop() {
        this.isEnabled = false;

        // 停止健康检查
        if (this.healthCheckTimer) {
            clearInterval(this.healthCheckTimer);
            this.healthCheckTimer = null;
        }

        // 停止所有重连定时器
        for (const [pageId, timerId] of this.reconnectTimers) {
            clearTimeout(timerId);
        }
        this.reconnectTimers.clear();
        this.reconnectAttempts.clear();

        // 发送停止命令
        const stopPromises = [];
        for (const [pageId] of this.connections) {
            stopPromises.push(
                this.sendCommand(pageId, 'Runtime.evaluate', {
                    expression: 'if(typeof window !== "undefined" && window.__autoAllStop) window.__autoAllStop()'
                }).catch(() => { })
            );
        }

        await Promise.allSettled(stopPromises);
        this.disconnectAll();

        // 清理所有 pending messages
        for (const [id, pending] of this.pendingMessages) {
            pending.reject(new Error('Handler stopped'));
        }
        this.pendingMessages.clear();
    }

    async connectToPage(page) {
        return new Promise((resolve) => {
            const ws = new WebSocket(page.webSocketDebuggerUrl);

            const connectionTimeout = setTimeout(() => {
                this.log(`Connection timeout for ${page.id}`);
                ws.terminate();
                resolve(false);
            }, this.config.cdp.connectionTimeout);

            ws.on('open', () => {
                clearTimeout(connectionTimeout);
                this.connections.set(page.id, { ws, page, injected: false });
                this.reconnectAttempts.delete(page.id);
                this.log(`Connected to ${page.id}`);
                resolve(true);
            });

            ws.on('message', (data) => {
                try {
                    const msg = JSON.parse(data.toString());
                    if (msg.id && this.pendingMessages.has(msg.id)) {
                        const { resolve: res, reject: rej } = this.pendingMessages.get(msg.id);
                        this.pendingMessages.delete(msg.id);
                        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
                    }
                } catch (e) {
                    this.log(`Message parse error: ${e.message}`);
                }
            });

            ws.on('error', (err) => {
                clearTimeout(connectionTimeout);
                this.log(`WS Error on ${page.id}: ${err.message}`);
                this.connections.delete(page.id);
                resolve(false);
            });

            ws.on('close', (code, reason) => {
                this.log(`Connection closed for ${page.id}: code=${code}`);
                const conn = this.connections.get(page.id);
                this.connections.delete(page.id);

                // 如果仍然启用，尝试重连
                if (this.isEnabled && conn) {
                    this._scheduleReconnect(page.id, page);
                }
            });
        });
    }

    /**
     * 调度重连（指数退避）
     */
    _scheduleReconnect(pageId, page, config) {
        if (!this.isEnabled) return;

        const { maxAttempts, baseDelay, maxDelay, backoffMultiplier } = this.config.cdp.reconnect;
        const attempts = this.reconnectAttempts.get(pageId) || 0;

        if (attempts >= maxAttempts) {
            this.log(`Max reconnect attempts reached for ${pageId}`);
            this.reconnectAttempts.delete(pageId);
            return;
        }

        // 计算延迟（指数退避）
        const delay = Math.min(baseDelay * Math.pow(backoffMultiplier, attempts), maxDelay);
        this.reconnectAttempts.set(pageId, attempts + 1);

        this.log(`Scheduling reconnect for ${pageId} in ${delay}ms (attempt ${attempts + 1}/${maxAttempts})`);

        // 清除旧的重连定时器
        if (this.reconnectTimers.has(pageId)) {
            clearTimeout(this.reconnectTimers.get(pageId));
        }

        const timerId = setTimeout(async () => {
            this.reconnectTimers.delete(pageId);

            if (!this.isEnabled) return;

            this.log(`Attempting reconnect for ${pageId}`);
            const success = await this.connectToPage(page);

            if (success && config) {
                await this.injectAndStart(pageId, config);
            } else if (!success) {
                // 继续重试
                this._scheduleReconnect(pageId, page, config);
            }
        }, delay);

        this.reconnectTimers.set(pageId, timerId);
    }

    async injectAndStart(pageId, config) {
        const conn = this.connections.get(pageId);
        if (!conn) return;

        try {
            if (!conn.injected) {
                const script = this.getComposedScript();
                const result = await this.sendCommand(pageId, 'Runtime.evaluate', {
                    expression: script,
                    userGesture: true,
                    awaitPromise: true
                });

                if (result.exceptionDetails) {
                    this.log(`Injection Exception on ${pageId}: ${result.exceptionDetails.text} ${result.exceptionDetails.exception?.description || ''}`);
                } else {
                    conn.injected = true;
                    this.log(`Injected core onto ${pageId}`);
                }
            }

            if (conn.injected) {
                const res = await this.sendCommand(pageId, 'Runtime.evaluate', {
                    expression: `(function(){
                        const g = (typeof window !== 'undefined') ? window : (typeof globalThis !== 'undefined' ? globalThis : self);
                        if(g && typeof g.__autoAllStart === 'function'){
                            g.__autoAllStart(${JSON.stringify(config)});
                            return "started";
                        }
                        return "not_found";
                    })()`
                });
                this.log(`Start signal on ${pageId}: ${JSON.stringify(res.result?.value || res)}`);
            }
        } catch (e) {
            this.log(`Failed to start/update on ${pageId}: ${e.message}`);
        }
    }

    getComposedScript() {
        const scriptPath = path.join(__dirname, 'full_cdp_script.js');
        if (!fs.existsSync(scriptPath)) {
            throw new Error(`Script not found: ${scriptPath}`);
        }
        return fs.readFileSync(scriptPath, 'utf8');
    }

    sendCommand(pageId, method, params = {}) {
        const conn = this.connections.get(pageId);
        if (!conn || conn.ws.readyState !== WebSocket.OPEN) {
            return Promise.reject(new Error('Connection not available'));
        }

        const id = this.messageId++;
        const timeout = this.config.cdp.commandTimeout;

        return new Promise((resolve, reject) => {
            // 添加时间戳用于清理
            this.pendingMessages.set(id, { resolve, reject, timestamp: Date.now() });

            try {
                conn.ws.send(JSON.stringify({ id, method, params }));
            } catch (e) {
                this.pendingMessages.delete(id);
                reject(new Error(`Send failed: ${e.message}`));
                return;
            }

            setTimeout(() => {
                if (this.pendingMessages.has(id)) {
                    this.pendingMessages.delete(id);
                    reject(new Error('Command timeout'));
                }
            }, timeout);
        });
    }

    async hideBackgroundOverlay() {
        const promises = [];
        for (const [pageId] of this.connections) {
            promises.push(
                this.sendCommand(pageId, 'Runtime.evaluate', {
                    expression: 'if(typeof window !== "undefined" && typeof hideOverlay === "function") hideOverlay()'
                }).catch(() => { })
            );
        }
        await Promise.allSettled(promises);
    }

    async getStats() {
        const aggregatedStats = { clicks: 0, blocked: 0, fileEdits: 0, terminalCommands: 0, actionsWhileAway: 0 };

        for (const [pageId] of this.connections) {
            try {
                const result = await this.sendCommand(pageId, 'Runtime.evaluate', {
                    expression: '(function(){ if(typeof window !== "undefined" && window.__autoAllGetStats) return JSON.stringify(window.__autoAllGetStats()); return "{}"; })()',
                    returnByValue: true
                });

                if (result.result?.value) {
                    const stats = JSON.parse(result.result.value);
                    aggregatedStats.clicks += stats.clicks || 0;
                    aggregatedStats.blocked += stats.blocked || 0;
                    aggregatedStats.fileEdits += stats.fileEdits || 0;
                    aggregatedStats.terminalCommands += stats.terminalCommands || 0;
                    aggregatedStats.actionsWhileAway += stats.actionsWhileAway || 0;
                }
            } catch (e) {
                // 忽略单个连接的错误
            }
        }

        return aggregatedStats;
    }

    async resetStats() {
        const aggregatedStats = { clicks: 0, blocked: 0, fileEdits: 0, terminalCommands: 0, actionsWhileAway: 0 };

        for (const [pageId] of this.connections) {
            try {
                const result = await this.sendCommand(pageId, 'Runtime.evaluate', {
                    expression: '(function(){ if(typeof window !== "undefined" && window.__autoAllResetStats) return JSON.stringify(window.__autoAllResetStats()); return "{}"; })()',
                    returnByValue: true
                });

                if (result.result?.value) {
                    const stats = JSON.parse(result.result.value);
                    aggregatedStats.clicks += stats.clicks || 0;
                    aggregatedStats.blocked += stats.blocked || 0;
                    aggregatedStats.fileEdits += stats.fileEdits || 0;
                    aggregatedStats.terminalCommands += stats.terminalCommands || 0;
                    aggregatedStats.actionsWhileAway += stats.actionsWhileAway || 0;
                }
            } catch (e) {
                // 忽略
            }
        }

        return aggregatedStats;
    }

    async getSessionSummary() {
        const summary = { clicks: 0, fileEdits: 0, terminalCommands: 0, blocked: 0 };

        for (const [pageId] of this.connections) {
            try {
                const result = await this.sendCommand(pageId, 'Runtime.evaluate', {
                    expression: '(function(){ if(typeof window !== "undefined" && window.__autoAllGetSessionSummary) return JSON.stringify(window.__autoAllGetSessionSummary()); return "{}"; })()',
                    returnByValue: true
                });

                if (result.result?.value) {
                    const stats = JSON.parse(result.result.value);
                    summary.clicks += stats.clicks || 0;
                    summary.fileEdits += stats.fileEdits || 0;
                    summary.terminalCommands += stats.terminalCommands || 0;
                    summary.blocked += stats.blocked || 0;
                }
            } catch (e) { }
        }

        const baseSecs = summary.clicks * 5;
        const minMins = Math.max(1, Math.floor((baseSecs * 0.8) / 60));
        const maxMins = Math.ceil((baseSecs * 1.2) / 60);
        summary.estimatedTimeSaved = summary.clicks > 0 ? `${minMins}–${maxMins}` : null;

        return summary;
    }

    async getAwayActions() {
        let total = 0;

        for (const [pageId] of this.connections) {
            try {
                const result = await this.sendCommand(pageId, 'Runtime.evaluate', {
                    expression: '(function(){ if(typeof window !== "undefined" && window.__autoAllGetAwayActions) return window.__autoAllGetAwayActions(); return 0; })()',
                    returnByValue: true
                });

                if (result.result?.value) {
                    total += parseInt(result.result.value) || 0;
                }
            } catch (e) { }
        }

        return total;
    }

    async setFocusState(isFocused) {
        const promises = [];
        for (const [pageId] of this.connections) {
            promises.push(
                this.sendCommand(pageId, 'Runtime.evaluate', {
                    expression: `(function(){
                        if(typeof window !== "undefined" && window.__autoAllSetFocusState) {
                            window.__autoAllSetFocusState(${isFocused});
                        }
                    })()`
                }).catch(() => { })
            );
        }
        await Promise.allSettled(promises);
        this.log(`Focus state pushed to all pages: ${isFocused}`);
    }

    getConnectionCount() {
        return this.connections.size;
    }

    disconnectAll() {
        for (const [pageId, conn] of this.connections) {
            try {
                conn.ws.close();
            } catch (e) {
                this.log(`Error closing connection ${pageId}: ${e.message}`);
            }
        }
        this.connections.clear();
    }

    /**
     * 完全销毁 handler
     */
    destroy() {
        this.stop();

        if (this.cleanupTimer) {
            clearInterval(this.cleanupTimer);
            this.cleanupTimer = null;
        }
    }
}

module.exports = { CDPHandler };
