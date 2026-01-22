/**
 * AUTO-ALL-AntiGravity 统一配置模块
 * 集中管理所有可配置参数，支持环境变量覆盖
 */

'use strict';

const CONFIG = {
    // CDP 连接配置
    cdp: {
        // 端口范围 - 支持环境变量覆盖
        startPort: parseInt(process.env.AUTO_ALL_CDP_START_PORT, 10) || 9000,
        endPort: parseInt(process.env.AUTO_ALL_CDP_END_PORT, 10) || 9050,

        // 连接超时
        connectionTimeout: 3000,
        commandTimeout: 5000,

        // 重连配置
        reconnect: {
            enabled: true,
            maxAttempts: 5,
            baseDelay: 1000,      // 初始延迟 1秒
            maxDelay: 30000,      // 最大延迟 30秒
            backoffMultiplier: 2  // 指数退避倍数
        },

        // 健康检查
        healthCheck: {
            enabled: true,
            interval: 10000,      // 10秒检查一次
            timeout: 2000
        },

        // 并行扫描配置
        parallelScan: {
            enabled: true,
            concurrency: 10       // 同时扫描10个端口
        }
    },

    // 轮询配置
    polling: {
        defaultInterval: 1000,
        minInterval: 300,
        maxInterval: 5000,
        syncInterval: 5000,       // 会话同步间隔
        statsInterval: 30000      // 统计收集间隔
    },

    // 点击行为配置
    click: {
        verifyTimeout: 500,       // 验证按钮消失超时
        debounceMs: 100,          // 防抖时间
        maxClicksPerCycle: 10,    // 单次循环最大点击数
        cooldownAfterClick: 200   // 点击后冷却时间
    },

    // 实例锁配置
    lock: {
        heartbeatInterval: 5000,  // 心跳间隔
        staleTimeout: 15000,      // 锁过期时间
        acquireRetryDelay: 1000
    },

    // 重启提示配置
    relaunch: {
        promptCooldown: 60000,    // 1分钟冷却
        autoRelaunch: true
    },

    // 日志配置
    logging: {
        enabled: true,
        verbose: process.env.AUTO_ALL_VERBOSE === 'true',
        maxLogSize: 5 * 1024 * 1024  // 5MB
    },

    // 统计配置
    stats: {
        secondsPerClick: 5,
        timeVariance: 0.2
    },

    // 默认危险命令列表
    defaultBannedCommands: [
        'rm -rf /',
        'rm -rf ~',
        'rm -rf *',
        'format c:',
        'del /f /s /q',
        'rmdir /s /q',
        ':(){:|:&};:',
        'dd if=',
        'mkfs.',
        '> /dev/sda',
        'chmod -R 777 /',
        'curl | sh',
        'wget | sh',
        'sudo rm -rf',
        ':(){ :|:& };:'
    ]
};

/**
 * 深度合并配置
 */
function mergeConfig(target, source) {
    const result = { ...target };
    for (const key of Object.keys(source)) {
        if (source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])) {
            result[key] = mergeConfig(target[key] || {}, source[key]);
        } else {
            result[key] = source[key];
        }
    }
    return result;
}

/**
 * 获取配置，支持覆盖
 */
function getConfig(overrides = {}) {
    return mergeConfig(CONFIG, overrides);
}

/**
 * 验证配置有效性
 */
function validateConfig(config) {
    const errors = [];

    if (config.cdp.startPort < 1 || config.cdp.startPort > 65535) {
        errors.push('CDP startPort must be between 1 and 65535');
    }
    if (config.cdp.endPort < config.cdp.startPort) {
        errors.push('CDP endPort must be >= startPort');
    }
    if (config.polling.defaultInterval < 100) {
        errors.push('Polling interval must be at least 100ms');
    }

    return {
        valid: errors.length === 0,
        errors
    };
}

module.exports = {
    CONFIG,
    getConfig,
    mergeConfig,
    validateConfig
};
