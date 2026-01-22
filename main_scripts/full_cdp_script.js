/**
 * AUTO-ALL-AntiGravity 浏览器端注入脚本
 * 修复版本：选择器降级策略、按钮识别增强、竞态修复
 */

(function () {
    "use strict";

    if (typeof window === 'undefined') return;

    // 防止重复注入
    if (window.__autoAllInjected) {
        console.log('[autoAll] Already injected, skipping');
        return;
    }
    window.__autoAllInjected = true;

    // ==================== 配置 ====================
    const CONFIG = {
        click: {
            verifyTimeout: 500,
            debounceMs: 100,
            maxClicksPerCycle: 10,
            cooldownAfterClick: 200
        },
        polling: {
            defaultInterval: 1000,
            backgroundLoopDelay: 3000,
            tabSwitchDelay: 2000
        },
        button: {
            minWidth: 30,
            maxWidth: 400,
            minHeight: 20,
            maxHeight: 100,
            maxTextLength: 50
        }
    };

    // ==================== 选择器策略 ====================
    const SELECTOR_STRATEGIES = {
        cursor: {
            acceptButtons: [
                'button[data-testid="accept-button"]',
                'button[aria-label*="Accept"]',
                'button[aria-label*="accept"]',
                'button.accept-button',
                'button[class*="accept"]',
                '[class*="anysphere"] button',
                'button',
                '[role="button"]',
                '[class*="button"]'
            ],
            tabs: [
                '#workbench\\.parts\\.auxiliarybar ul[role="tablist"] li[role="tab"]',
                '.monaco-pane-view .monaco-list-row[role="listitem"]',
                'div[role="tablist"] div[role="tab"]',
                '.chat-session-item',
                '[class*="tab-item"]',
                '[class*="conversation-item"]'
            ],
            panel: [
                '#workbench\\.parts\\.auxiliarybar',
                '[class*="auxiliary-bar"]',
                '.monaco-workbench .auxiliarybar'
            ]
        },
        antigravity: {
            acceptButtons: [
                '.bg-ide-button-background',
                'button[data-action="accept"]',
                '[class*="accept-btn"]',
                'button[class*="bg-ide"]',
                '[class*="action-button"]',
                'button',
                '[role="button"]'
            ],
            tabs: [
                'button.grow',
                '[class*="conversation-tab"]',
                '[class*="chat-tab"]',
                '[role="tab"]'
            ],
            panel: [
                '#antigravity\\.agentPanel',
                '[class*="agent-panel"]',
                '[class*="chat-panel"]'
            ]
        }
    };

    // 按钮匹配模式
    const BUTTON_PATTERNS = {
        accept: ['accept', 'run', 'execute', 'apply', 'confirm', 'allow', 'retry', 'continue', 'proceed', 'yes', 'ok'],
        reject: ['skip', 'reject', 'cancel', 'close', 'refine', 'no', 'deny', 'abort', 'stop', 'dismiss', 'ignore'],
        command: ['run command', 'execute', 'run', 'terminal']
    };

    // 上下文验证
    const CONTEXT_VALIDATORS = {
        validParentPatterns: ['chat', 'message', 'response', 'action', 'prompt', 'dialog', 'modal', 'toolbar', 'agent'],
        invalidParentPatterns: ['header', 'nav', 'menu', 'setting', 'config', 'preference', 'footer', 'sidebar-header'],
        maxParentDepth: 10
    };

    // ==================== 统计模块 ====================
    const Analytics = (function () {
        const TERMINAL_KEYWORDS = ['run', 'execute', 'command', 'terminal'];
        const SECONDS_PER_CLICK = 5;

        function createDefaultStats() {
            return {
                clicksThisSession: 0,
                blockedThisSession: 0,
                sessionStartTime: null,
                fileEditsThisSession: 0,
                terminalCommandsThisSession: 0,
                actionsWhileAway: 0,
                isWindowFocused: true
            };
        }

        function getStats() {
            return window.__autoAllState?.stats || createDefaultStats();
        }

        function getStatsMutable() {
            return window.__autoAllState.stats;
        }

        function categorizeClick(buttonText) {
            const text = (buttonText || '').toLowerCase();
            for (const keyword of TERMINAL_KEYWORDS) {
                if (text.includes(keyword)) return 'terminal_command';
            }
            return 'file_edit';
        }

        function trackClick(buttonText, log) {
            const stats = getStatsMutable();
            stats.clicksThisSession++;
            log(`[Stats] Click tracked. Total: ${stats.clicksThisSession}`);

            const category = categorizeClick(buttonText);
            if (category === 'terminal_command') {
                stats.terminalCommandsThisSession++;
            } else {
                stats.fileEditsThisSession++;
            }

            if (!stats.isWindowFocused) {
                stats.actionsWhileAway++;
                log(`[Stats] Away action. Total away: ${stats.actionsWhileAway}`);
            }

            return { category, totalClicks: stats.clicksThisSession };
        }

        function trackBlocked(log) {
            const stats = getStatsMutable();
            stats.blockedThisSession++;
            log(`[Stats] Blocked. Total: ${stats.blockedThisSession}`);
        }

        function collectROI(log) {
            const stats = getStatsMutable();
            const collected = {
                clicks: stats.clicksThisSession || 0,
                blocked: stats.blockedThisSession || 0,
                sessionStart: stats.sessionStartTime
            };
            log(`[ROI] Collected: ${collected.clicks} clicks, ${collected.blocked} blocked`);
            stats.clicksThisSession = 0;
            stats.blockedThisSession = 0;
            stats.sessionStartTime = Date.now();
            return collected;
        }

        function getSessionSummary() {
            const stats = getStats();
            const clicks = stats.clicksThisSession || 0;
            const baseSecs = clicks * SECONDS_PER_CLICK;
            const minMins = Math.max(1, Math.floor((baseSecs * 0.8) / 60));
            const maxMins = Math.ceil((baseSecs * 1.2) / 60);

            return {
                clicks,
                fileEdits: stats.fileEditsThisSession || 0,
                terminalCommands: stats.terminalCommandsThisSession || 0,
                blocked: stats.blockedThisSession || 0,
                estimatedTimeSaved: clicks > 0 ? `${minMins}–${maxMins} minutes` : null
            };
        }

        function consumeAwayActions(log) {
            const stats = getStatsMutable();
            const count = stats.actionsWhileAway || 0;
            log(`[Away] Consuming away actions: ${count}`);
            stats.actionsWhileAway = 0;
            return count;
        }

        function setFocusState(isFocused, log) {
            const state = window.__autoAllState;
            if (!state || !state.stats) return;
            state.stats.isWindowFocused = isFocused;
            if (log) log(`[Focus] State: focused=${isFocused}`);
        }

        function initialize(log) {
            if (!window.__autoAllState) {
                window.__autoAllState = {
                    isRunning: false,
                    tabNames: [],
                    completionStatus: {},
                    sessionID: 0,
                    currentMode: null,
                    bannedCommands: [],
                    isPro: false,
                    stats: createDefaultStats(),
                    lastClickTime: 0,
                    clickedElements: new WeakSet()
                };
                log('[Analytics] State initialized');
            } else if (!window.__autoAllState.stats) {
                window.__autoAllState.stats = createDefaultStats();
            }

            if (!window.__autoAllState.stats.sessionStartTime) {
                window.__autoAllState.stats.sessionStartTime = Date.now();
            }

            log('[Analytics] Initialized');
        }

        return {
            initialize,
            trackClick,
            trackBlocked,
            collectROI,
            getSessionSummary,
            consumeAwayActions,
            getStats,
            setFocusState
        };
    })();

    // ==================== 日志 ====================
    const log = (msg) => {
        console.log(`[autoAll] ${msg}`);
    };

    Analytics.initialize(log);

    // ==================== 定时器 Worker ====================
    const timerWorkerCode = `
        self.onmessage = function(e) {
            setTimeout(function() {
                self.postMessage({ id: e.data.id });
            }, e.data.ms);
        };
    `;
    let timerWorker = null;
    let timerCallbacks = new Map();
    let timerId = 0;

    function getTimerWorker() {
        if (!timerWorker && typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
            try {
                const blob = new Blob([timerWorkerCode], { type: 'application/javascript' });
                timerWorker = new Worker(URL.createObjectURL(blob));
                timerWorker.onmessage = function (e) {
                    const cb = timerCallbacks.get(e.data.id);
                    if (cb) {
                        timerCallbacks.delete(e.data.id);
                        cb();
                    }
                };
                timerWorker.onerror = function () {
                    log('[Timer] Worker error, falling back to setTimeout');
                    timerWorker = null;
                };
            } catch (err) {
                log('[Timer] Web Worker not available');
            }
        }
        return timerWorker;
    }

    function workerDelay(ms) {
        return new Promise(function (resolve) {
            const worker = getTimerWorker();
            if (worker) {
                const id = ++timerId;
                timerCallbacks.set(id, resolve);
                worker.postMessage({ id: id, ms: ms });
            } else {
                setTimeout(resolve, ms);
            }
        });
    }

    // ==================== DOM 工具 ====================
    const getDocuments = (root = document) => {
        let docs = [root];
        try {
            const iframes = root.querySelectorAll('iframe, frame');
            for (const iframe of iframes) {
                try {
                    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
                    if (iframeDoc) docs.push(...getDocuments(iframeDoc));
                } catch (e) { }
            }
        } catch (e) { }
        return docs;
    };

    const queryAll = (selector) => {
        const results = [];
        getDocuments().forEach(doc => {
            try { results.push(...Array.from(doc.querySelectorAll(selector))); } catch (e) { }
        });
        return results;
    };

    /**
     * 使用降级策略查询元素
     */
    const queryWithFallback = (selectors) => {
        for (const selector of selectors) {
            try {
                const elements = queryAll(selector);
                if (elements.length > 0) {
                    return { elements, selector, success: true };
                }
            } catch (e) {
                // 选择器语法错误，跳过
            }
        }
        return { elements: [], selector: null, success: false };
    };

    const stripTimeSuffix = (text) => {
        return (text || '').trim().replace(/\s*\d+[smh]$/, '').trim();
    };

    const deduplicateNames = (names) => {
        const counts = {};
        return names.map(name => {
            if (counts[name] === undefined) {
                counts[name] = 1;
                return name;
            } else {
                counts[name]++;
                return `${name} (${counts[name]})`;
            }
        });
    };

    const updateTabNames = (tabs) => {
        const rawNames = Array.from(tabs).map(tab => stripTimeSuffix(tab.textContent));
        const tabNames = deduplicateNames(rawNames);

        if (JSON.stringify(window.__autoAllState.tabNames) !== JSON.stringify(tabNames)) {
            log(`updateTabNames: Detected ${tabNames.length} tabs`);
            window.__autoAllState.tabNames = tabNames;
        }
    };

    const updateConversationCompletionState = (rawTabName, status) => {
        const tabName = stripTimeSuffix(rawTabName);
        const current = window.__autoAllState.completionStatus[tabName];
        if (current !== status) {
            log(`[State] ${tabName}: ${current} → ${status}`);
            window.__autoAllState.completionStatus[tabName] = status;
        }
    };

    // ==================== Overlay 管理 ====================
    const OVERLAY_ID = '__autoAllBgOverlay';
    const STYLE_ID = '__autoAllBgStyles';
    const STYLES = `
        #__autoAllBgOverlay { position: fixed; background: rgba(0, 0, 0, 0.98); z-index: 2147483647; font-family: sans-serif; color: #fff; display: flex; flex-direction: column; justify-content: center; align-items: center; pointer-events: none; opacity: 0; transition: opacity 0.3s; }
        #__autoAllBgOverlay.visible { opacity: 1; }
        .aab-slot { margin-bottom: 12px; width: 80%; padding: 8px; background: rgba(255,255,255,0.05); border-radius: 4px; }
        .aab-header { display: flex; justify-content: space-between; font-size: 11px; margin-bottom: 4px; }
        .aab-progress-track { height: 4px; background: rgba(255,255,255,0.1); border-radius: 2px; }
        .aab-progress-fill { height: 100%; width: 20%; background: #6b7280; transition: width 0.3s, background 0.3s; }
        .aab-slot.working .aab-progress-fill { background: #a855f7; }
        .aab-slot.done .aab-progress-fill { background: #22c55e; }
    `;

    function showOverlay() {
        if (document.getElementById(OVERLAY_ID)) return;

        const state = window.__autoAllState;

        if (!document.getElementById(STYLE_ID)) {
            const style = document.createElement('style');
            style.id = STYLE_ID;
            style.textContent = STYLES;
            document.head.appendChild(style);
        }

        const overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;

        const container = document.createElement('div');
        container.id = 'aab-c';
        container.style.cssText = 'width:100%; display:flex; flex-direction:column; align-items:center;';
        overlay.appendChild(container);

        document.body.appendChild(overlay);

        const ide = state.currentMode || 'cursor';
        const panelSelectors = SELECTOR_STRATEGIES[ide]?.panel || SELECTOR_STRATEGIES.cursor.panel;
        const { elements: panels } = queryWithFallback(panelSelectors);
        const panel = panels.find(p => p.offsetWidth > 50);

        if (panel) {
            const sync = () => {
                const r = panel.getBoundingClientRect();
                Object.assign(overlay.style, { top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', height: r.height + 'px' });
            };
            sync();
            new ResizeObserver(sync).observe(panel);
        } else {
            Object.assign(overlay.style, { top: '0', left: '0', width: '100%', height: '100%' });
        }

        const waitingDiv = document.createElement('div');
        waitingDiv.className = 'aab-waiting';
        waitingDiv.style.cssText = 'color:#888; font-size:12px;';
        waitingDiv.textContent = 'Scanning for conversations...';
        container.appendChild(waitingDiv);

        requestAnimationFrame(() => overlay.classList.add('visible'));
    }

    function updateOverlay() {
        const state = window.__autoAllState;
        const container = document.getElementById('aab-c');
        if (!container) return;

        const newNames = state.tabNames || [];

        if (newNames.length === 0) {
            if (!container.querySelector('.aab-waiting')) {
                container.textContent = '';
                const waitingDiv = document.createElement('div');
                waitingDiv.className = 'aab-waiting';
                waitingDiv.style.cssText = 'color:#888; font-size:12px;';
                waitingDiv.textContent = 'Scanning for conversations...';
                container.appendChild(waitingDiv);
            }
            return;
        }

        const waiting = container.querySelector('.aab-waiting');
        if (waiting) waiting.remove();

        const currentSlots = Array.from(container.querySelectorAll('.aab-slot'));
        currentSlots.forEach(slot => {
            const name = slot.getAttribute('data-name');
            if (!newNames.includes(name)) slot.remove();
        });

        newNames.forEach(name => {
            const status = state.completionStatus[name];
            const isDone = status === 'done';
            const statusClass = isDone ? 'done' : 'working';
            const statusText = isDone ? 'COMPLETED' : 'IN PROGRESS';
            const progressWidth = isDone ? '100%' : '66%';

            let slot = container.querySelector(`.aab-slot[data-name="${CSS.escape(name)}"]`);
            if (!slot) {
                slot = document.createElement('div');
                slot.className = `aab-slot ${statusClass}`;
                slot.setAttribute('data-name', name);

                const header = document.createElement('div');
                header.className = 'aab-header';

                const nameSpan = document.createElement('span');
                nameSpan.textContent = name;
                header.appendChild(nameSpan);

                const statusSpan = document.createElement('span');
                statusSpan.className = 'status-text';
                statusSpan.textContent = statusText;
                header.appendChild(statusSpan);

                slot.appendChild(header);

                const track = document.createElement('div');
                track.className = 'aab-progress-track';

                const fill = document.createElement('div');
                fill.className = 'aab-progress-fill';
                fill.style.width = progressWidth;
                track.appendChild(fill);

                slot.appendChild(track);
                container.appendChild(slot);
            } else {
                slot.className = `aab-slot ${statusClass}`;
                const statusSpan = slot.querySelector('.status-text');
                if (statusSpan) statusSpan.textContent = statusText;
                const bar = slot.querySelector('.aab-progress-fill');
                if (bar) bar.style.width = progressWidth;
            }
        });
    }

    function hideOverlay() {
        const overlay = document.getElementById(OVERLAY_ID);
        if (overlay) {
            overlay.classList.remove('visible');
            setTimeout(() => overlay.remove(), 300);
        }
    }

    // ==================== 危险命令检测 ====================
    function findNearbyCommandText(el) {
        const commandSelectors = ['pre', 'code', 'pre code'];
        let commandText = '';

        let container = el.parentElement;
        let depth = 0;
        const maxDepth = 10;

        while (container && depth < maxDepth) {
            let sibling = container.previousElementSibling;
            let siblingCount = 0;

            while (sibling && siblingCount < 5) {
                if (sibling.tagName === 'PRE' || sibling.tagName === 'CODE') {
                    const text = sibling.textContent.trim();
                    if (text.length > 0 && text.length < 5000) {
                        commandText += ' ' + text;
                    }
                }

                for (const selector of commandSelectors) {
                    const codeElements = sibling.querySelectorAll(selector);
                    for (const codeEl of codeElements) {
                        if (codeEl?.textContent) {
                            const text = codeEl.textContent.trim();
                            if (text.length > 0 && text.length < 5000) {
                                commandText += ' ' + text;
                            }
                        }
                    }
                }

                sibling = sibling.previousElementSibling;
                siblingCount++;
            }

            if (commandText.length > 10) break;
            container = container.parentElement;
            depth++;
        }

        // 检查属性
        if (el.getAttribute('aria-label')) {
            commandText += ' ' + el.getAttribute('aria-label');
        }
        if (el.getAttribute('title')) {
            commandText += ' ' + el.getAttribute('title');
        }

        return commandText.trim().toLowerCase();
    }

    function isCommandBanned(commandText) {
        const state = window.__autoAllState;
        const bannedList = state.bannedCommands || [];

        if (bannedList.length === 0 || !commandText) return false;

        const lowerText = commandText.toLowerCase();

        for (const banned of bannedList) {
            const pattern = banned.trim();
            if (!pattern) continue;

            try {
                if (pattern.startsWith('/') && pattern.lastIndexOf('/') > 0) {
                    const lastSlash = pattern.lastIndexOf('/');
                    const regexPattern = pattern.substring(1, lastSlash);
                    const flags = pattern.substring(lastSlash + 1) || 'i';
                    const regex = new RegExp(regexPattern, flags);
                    if (regex.test(commandText)) {
                        log(`[BANNED] Blocked by regex: ${pattern}`);
                        Analytics.trackBlocked(log);
                        return true;
                    }
                } else {
                    if (lowerText.includes(pattern.toLowerCase())) {
                        log(`[BANNED] Blocked by pattern: ${pattern}`);
                        Analytics.trackBlocked(log);
                        return true;
                    }
                }
            } catch (e) {
                if (lowerText.includes(pattern.toLowerCase())) {
                    Analytics.trackBlocked(log);
                    return true;
                }
            }
        }
        return false;
    }

    // ==================== 按钮验证 (增强版) ====================

    /**
     * 验证按钮上下文
     */
    function validateButtonContext(element) {
        let current = element.parentElement;
        let depth = 0;
        let hasValidParent = false;

        while (current && depth < CONTEXT_VALIDATORS.maxParentDepth) {
            const className = (current.className || '').toLowerCase();
            const id = (current.id || '').toLowerCase();
            const combined = `${className} ${id}`;

            // 检查无效父容器
            for (const pattern of CONTEXT_VALIDATORS.invalidParentPatterns) {
                if (combined.includes(pattern)) {
                    return { valid: false, reason: 'invalid_parent', pattern };
                }
            }

            // 检查有效父容器
            for (const pattern of CONTEXT_VALIDATORS.validParentPatterns) {
                if (combined.includes(pattern)) {
                    hasValidParent = true;
                }
            }

            current = current.parentElement;
            depth++;
        }

        return { valid: true, confident: hasValidParent };
    }

    /**
     * 验证按钮尺寸
     */
    function validateButtonSize(rect) {
        const { minWidth, maxWidth, minHeight, maxHeight } = CONFIG.button;
        return rect.width >= minWidth && rect.width <= maxWidth &&
               rect.height >= minHeight && rect.height <= maxHeight;
    }

    /**
     * 增强版按钮识别
     */
    function isAcceptButton(el) {
        // 基础检查
        const text = (el.textContent || "").trim().toLowerCase();
        if (text.length === 0 || text.length > CONFIG.button.maxTextLength) return false;

        // 可见性检查
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();

        if (style.display === 'none' || style.visibility === 'hidden' ||
            style.pointerEvents === 'none' || el.disabled) {
            return false;
        }

        if (rect.width <= 0 || rect.height <= 0) return false;

        // 尺寸验证
        if (!validateButtonSize(rect)) {
            return false;
        }

        // 拒绝模式检查
        for (const pattern of BUTTON_PATTERNS.reject) {
            if (text.includes(pattern)) return false;
        }

        // 接受模式检查
        let matchesAccept = false;
        for (const pattern of BUTTON_PATTERNS.accept) {
            if (text.includes(pattern)) {
                matchesAccept = true;
                break;
            }
        }

        if (!matchesAccept) return false;

        // 上下文验证
        const contextResult = validateButtonContext(el);
        if (!contextResult.valid) {
            log(`[Button] Rejected due to ${contextResult.reason}: ${contextResult.pattern}`);
            return false;
        }

        // 命令按钮危险检测
        const isCommand = BUTTON_PATTERNS.command.some(p => text.includes(p));
        if (isCommand) {
            const nearbyText = findNearbyCommandText(el);
            if (isCommandBanned(nearbyText)) {
                log(`[BANNED] Skipping button: "${text}" - command is banned`);
                return false;
            }
        }

        return true;
    }

    function isElementVisible(el) {
        if (!el || !el.isConnected) return false;
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return style.display !== 'none' && rect.width > 0 && style.visibility !== 'hidden';
    }

    function waitForDisappear(el, timeout = CONFIG.click.verifyTimeout) {
        return new Promise(resolve => {
            const startTime = Date.now();
            const check = () => {
                if (!isElementVisible(el)) {
                    resolve(true);
                } else if (Date.now() - startTime >= timeout) {
                    resolve(false);
                } else {
                    requestAnimationFrame(check);
                }
            };
            setTimeout(check, 50);
        });
    }

    // ==================== 用户输入检测 ====================
    function isUserTyping() {
        const docs = getDocuments();
        for (const doc of docs) {
            try {
                const activeEl = doc.activeElement;
                if (!activeEl) continue;

                const tagName = activeEl.tagName?.toLowerCase();
                if (tagName === 'input' || tagName === 'textarea') {
                    return true;
                }

                if (activeEl.isContentEditable || activeEl.getAttribute('contenteditable') === 'true') {
                    return true;
                }

                if (activeEl.classList?.contains('inputarea') ||
                    activeEl.closest('.monaco-editor') ||
                    activeEl.closest('[class*="input"]') ||
                    activeEl.closest('[class*="editor"]') ||
                    activeEl.closest('[class*="chat-input"]') ||
                    activeEl.closest('.ProseMirror')) {
                    return true;
                }
            } catch (e) { }
        }
        return false;
    }

    // ==================== 点击执行 (修复竞态) ====================
    async function performClick(ide) {
        // 防抖检查
        const state = window.__autoAllState;
        const now = Date.now();
        if (now - state.lastClickTime < CONFIG.click.debounceMs) {
            return 0;
        }

        // 用户输入检查
        if (isUserTyping()) {
            return 0;
        }

        // 获取选择器
        const selectors = SELECTOR_STRATEGIES[ide]?.acceptButtons ||
                         SELECTOR_STRATEGIES.cursor.acceptButtons;

        // 使用降级策略查询
        const { elements: found } = queryWithFallback(selectors);

        let clicked = 0;
        let verified = 0;

        // 过滤并限制数量
        const validButtons = found.filter(el => isAcceptButton(el) && !state.clickedElements.has(el));
        const toClick = validButtons.slice(0, CONFIG.click.maxClicksPerCycle);

        for (const el of toClick) {
            // 重新检查元素有效性 (防止竞态)
            if (!el.isConnected || !isAcceptButton(el)) {
                continue;
            }

            const buttonText = (el.textContent || "").trim();
            log(`Clicking: "${buttonText}"`);

            // 标记为已点击
            state.clickedElements.add(el);
            state.lastClickTime = Date.now();

            // 执行点击
            el.dispatchEvent(new MouseEvent('click', { view: window, bubbles: true, cancelable: true }));
            clicked++;

            // 验证点击效果
            const disappeared = await waitForDisappear(el);
            if (disappeared) {
                Analytics.trackClick(buttonText, log);
                verified++;
            }

            // 点击后冷却
            await workerDelay(CONFIG.click.cooldownAfterClick);
        }

        if (clicked > 0) {
            log(`[Click] Attempted: ${clicked}, Verified: ${verified}`);
        }

        return verified;
    }

    // ==================== 主循环 ====================
    async function cursorLoop(sid) {
        log('[Loop] cursorLoop STARTED');
        let index = 0;
        let cycle = 0;

        while (window.__autoAllState.isRunning && window.__autoAllState.sessionID === sid) {
            cycle++;

            await performClick('cursor');
            await workerDelay(800);

            // 查找标签页
            const { elements: tabs } = queryWithFallback(SELECTOR_STRATEGIES.cursor.tabs);
            updateTabNames(tabs);

            if (tabs.length > 0) {
                const targetTab = tabs[index % tabs.length];
                targetTab.dispatchEvent(new MouseEvent('click', { view: window, bubbles: true, cancelable: true }));
                index++;
            }

            updateOverlay();
            await workerDelay(CONFIG.polling.backgroundLoopDelay);
        }

        log('[Loop] cursorLoop STOPPED');
    }

    async function antigravityLoop(sid) {
        log('[Loop] antigravityLoop STARTED');
        let index = 0;
        let cycle = 0;

        while (window.__autoAllState.isRunning && window.__autoAllState.sessionID === sid) {
            cycle++;

            await performClick('antigravity');
            await workerDelay(1500);

            // 查找标签页
            const { elements: tabs } = queryWithFallback(SELECTOR_STRATEGIES.antigravity.tabs);
            updateTabNames(tabs);

            if (tabs.length > 1) {
                const targetTab = tabs[index % tabs.length];
                const tabName = stripTimeSuffix(targetTab.textContent);

                if (window.__autoAllState.completionStatus[tabName] !== 'done') {
                    targetTab.dispatchEvent(new MouseEvent('click', { view: window, bubbles: true, cancelable: true }));
                    index++;

                    await workerDelay(CONFIG.polling.tabSwitchDelay);

                    // 检查完成状态
                    const badges = queryAll('span').filter(s => {
                        const t = s.textContent.trim();
                        return t === 'Good' || t === 'Bad';
                    });

                    if (badges.length > 0) {
                        updateConversationCompletionState(tabName, 'done');
                    }
                } else {
                    index++;
                }
            }

            updateOverlay();
            await workerDelay(5000);
        }

        log('[Loop] antigravityLoop STOPPED');
    }

    // ==================== 全局 API ====================
    window.__autoAllUpdateBannedCommands = function (bannedList) {
        window.__autoAllState.bannedCommands = Array.isArray(bannedList) ? bannedList : [];
        log(`[Config] Updated banned commands: ${window.__autoAllState.bannedCommands.length} patterns`);
    };

    window.__autoAllGetStats = function () {
        const stats = Analytics.getStats();
        return {
            clicks: stats.clicksThisSession || 0,
            blocked: stats.blockedThisSession || 0,
            sessionStart: stats.sessionStartTime,
            fileEdits: stats.fileEditsThisSession || 0,
            terminalCommands: stats.terminalCommandsThisSession || 0,
            actionsWhileAway: stats.actionsWhileAway || 0
        };
    };

    window.__autoAllResetStats = function () {
        return Analytics.collectROI(log);
    };

    window.__autoAllGetSessionSummary = function () {
        return Analytics.getSessionSummary();
    };

    window.__autoAllGetAwayActions = function () {
        return Analytics.consumeAwayActions(log);
    };

    window.__autoAllSetFocusState = function (isFocused) {
        Analytics.setFocusState(isFocused, log);
    };

    window.__autoAllStart = function (config) {
        try {
            const ide = (config.ide || 'cursor').toLowerCase();
            const isPro = config.isPro !== false;
            const isBG = config.isBackgroundMode === true;

            if (config.bannedCommands) {
                window.__autoAllUpdateBannedCommands(config.bannedCommands);
            }

            log(`__autoAllStart: ide=${ide}, isPro=${isPro}, isBG=${isBG}`);

            const state = window.__autoAllState;

            // 检查是否相同配置已运行
            if (state.isRunning && state.currentMode === ide && state.isBackgroundMode === isBG) {
                log(`Already running with same config, skipping`);
                return;
            }

            // 停止之前的会话
            if (state.isRunning) {
                log(`Stopping previous session...`);
                state.isRunning = false;
            }

            // 重置点击元素追踪
            state.clickedElements = new WeakSet();

            state.isRunning = true;
            state.currentMode = ide;
            state.isBackgroundMode = isBG;
            state.sessionID++;
            const sid = state.sessionID;

            if (!state.stats.sessionStartTime) {
                state.stats.sessionStartTime = Date.now();
            }

            log(`Agent Loaded (IDE: ${ide}, BG: ${isBG}, isPro: ${isPro})`);

            if (isBG) {
                if (ide === 'cursor' || ide === 'code') {
                    cursorLoop(sid);
                } else {
                    antigravityLoop(sid);
                }
            } else {
                hideOverlay();
                (async function staticLoop() {
                    while (state.isRunning && state.sessionID === sid) {
                        await performClick(ide);
                        await workerDelay(config.pollInterval || CONFIG.polling.defaultInterval);
                    }
                })();
            }
        } catch (e) {
            log(`ERROR in __autoAllStart: ${e.message}`);
            console.error('[autoAll] Start error:', e);
        }
    };

    window.__autoAllStop = function () {
        window.__autoAllState.isRunning = false;
        hideOverlay();
        log("Agent Stopped.");
    };

    log("Core Bundle Initialized (Enhanced Version).");
})();
