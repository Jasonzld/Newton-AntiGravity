/**
 * AUTO-ALL-AntiGravity 选择器策略模块
 * 实现多层级选择器降级，提高对 UI 变化的容错性
 */

'use strict';

/**
 * 选择器优先级策略
 * 每个 IDE 有多套选择器，按优先级尝试
 */
const SELECTOR_STRATEGIES = {
    // Cursor IDE 选择器
    cursor: {
        // Accept 按钮选择器 - 多层降级
        acceptButtons: [
            // 第一优先级: 精确匹配
            'button[data-testid="accept-button"]',
            'button[aria-label*="Accept"]',
            'button[aria-label*="accept"]',

            // 第二优先级: 类名匹配
            'button.accept-button',
            'button[class*="accept"]',
            '[class*="anysphere"] button',

            // 第三优先级: 文本内容匹配 (通过 :has 或 JS 过滤)
            'button',
            '[role="button"]',
            '[class*="button"]'
        ],

        // 标签页选择器
        tabs: [
            '#workbench\\.parts\\.auxiliarybar ul[role="tablist"] li[role="tab"]',
            '.monaco-pane-view .monaco-list-row[role="listitem"]',
            'div[role="tablist"] div[role="tab"]',
            '.chat-session-item',
            '[class*="tab-item"]',
            '[class*="conversation-item"]'
        ],

        // 面板选择器
        panel: [
            '#workbench\\.parts\\.auxiliarybar',
            '[class*="auxiliary-bar"]',
            '[class*="side-panel"]',
            '.monaco-workbench .auxiliarybar'
        ]
    },

    // Antigravity IDE 选择器
    antigravity: {
        acceptButtons: [
            // 第一优先级: 精确匹配
            '.bg-ide-button-background',
            'button[data-action="accept"]',
            '[class*="accept-btn"]',

            // 第二优先级: 特征匹配
            'button[class*="bg-ide"]',
            '[class*="action-button"]',

            // 第三优先级: 通用匹配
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
    },

    // 通用/后备选择器
    generic: {
        acceptButtons: [
            'button',
            '[role="button"]',
            '[class*="btn"]',
            '[class*="button"]'
        ],

        tabs: [
            '[role="tab"]',
            '[role="tablist"] > *',
            '[class*="tab"]'
        ],

        panel: [
            '[class*="panel"]',
            '[class*="sidebar"]',
            'aside'
        ]
    }
};

/**
 * Accept 按钮文本模式匹配
 */
const BUTTON_PATTERNS = {
    // 接受类模式 - 应该点击
    accept: [
        'accept',
        'run',
        'execute',
        'apply',
        'confirm',
        'allow',
        'retry',
        'continue',
        'proceed',
        'yes',
        'ok'
    ],

    // 拒绝类模式 - 不应该点击
    reject: [
        'skip',
        'reject',
        'cancel',
        'close',
        'refine',
        'no',
        'deny',
        'abort',
        'stop',
        'dismiss',
        'ignore'
    ],

    // 需要特别检查危险命令的按钮
    commandButtons: [
        'run command',
        'execute',
        'run',
        'terminal'
    ]
};

/**
 * 按钮上下文验证器
 * 检查按钮是否在正确的容器中
 */
const CONTEXT_VALIDATORS = {
    // 有效的父容器类名模式
    validParentPatterns: [
        'chat',
        'message',
        'response',
        'action',
        'prompt',
        'dialog',
        'modal',
        'toolbar',
        'agent'
    ],

    // 无效的父容器类名模式 (避免点击这些区域的按钮)
    invalidParentPatterns: [
        'header',
        'nav',
        'menu',
        'setting',
        'config',
        'preference',
        'footer',
        'sidebar-header'
    ],

    // 检查深度
    maxParentDepth: 10
};

/**
 * 按钮尺寸验证
 */
const SIZE_CONSTRAINTS = {
    minWidth: 30,
    maxWidth: 400,
    minHeight: 20,
    maxHeight: 100
};

/**
 * 获取指定 IDE 的选择器策略
 */
function getSelectorsForIDE(ide) {
    const normalizedIDE = (ide || 'cursor').toLowerCase();

    if (SELECTOR_STRATEGIES[normalizedIDE]) {
        return SELECTOR_STRATEGIES[normalizedIDE];
    }

    // 尝试部分匹配
    if (normalizedIDE.includes('cursor')) {
        return SELECTOR_STRATEGIES.cursor;
    }
    if (normalizedIDE.includes('antigravity') || normalizedIDE.includes('gravity')) {
        return SELECTOR_STRATEGIES.antigravity;
    }

    return SELECTOR_STRATEGIES.generic;
}

/**
 * 获取合并后的选择器列表 (IDE特定 + 通用)
 */
function getMergedSelectors(ide, type) {
    const ideSelectors = getSelectorsForIDE(ide);
    const genericSelectors = SELECTOR_STRATEGIES.generic;

    const ideList = ideSelectors[type] || [];
    const genericList = genericSelectors[type] || [];

    // 合并并去重
    return [...new Set([...ideList, ...genericList])];
}

/**
 * 验证按钮文本是否匹配接受模式
 */
function matchesAcceptPattern(text) {
    const normalized = (text || '').trim().toLowerCase();

    // 空文本或过长文本
    if (normalized.length === 0 || normalized.length > 50) {
        return { matches: false, reason: 'invalid_length' };
    }

    // 检查拒绝模式
    for (const pattern of BUTTON_PATTERNS.reject) {
        if (normalized.includes(pattern)) {
            return { matches: false, reason: 'reject_pattern', pattern };
        }
    }

    // 检查接受模式
    for (const pattern of BUTTON_PATTERNS.accept) {
        if (normalized.includes(pattern)) {
            return { matches: true, pattern };
        }
    }

    return { matches: false, reason: 'no_match' };
}

/**
 * 检查是否是命令执行按钮
 */
function isCommandButton(text) {
    const normalized = (text || '').trim().toLowerCase();
    return BUTTON_PATTERNS.commandButtons.some(p => normalized.includes(p));
}

/**
 * 验证按钮上下文
 */
function validateButtonContext(element, maxDepth = CONTEXT_VALIDATORS.maxParentDepth) {
    let current = element.parentElement;
    let depth = 0;
    let hasValidParent = false;

    while (current && depth < maxDepth) {
        const className = (current.className || '').toLowerCase();
        const id = (current.id || '').toLowerCase();
        const combined = `${className} ${id}`;

        // 检查无效父容器
        for (const pattern of CONTEXT_VALIDATORS.invalidParentPatterns) {
            if (combined.includes(pattern)) {
                return { valid: false, reason: 'invalid_parent', pattern, element: current };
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

    // 如果没有找到有效父容器，返回警告但不阻止
    return {
        valid: true,
        confident: hasValidParent,
        reason: hasValidParent ? 'valid_parent_found' : 'no_specific_parent'
    };
}

/**
 * 验证按钮尺寸
 */
function validateButtonSize(rect) {
    const { minWidth, maxWidth, minHeight, maxHeight } = SIZE_CONSTRAINTS;

    if (rect.width < minWidth || rect.width > maxWidth) {
        return { valid: false, reason: 'invalid_width', width: rect.width };
    }

    if (rect.height < minHeight || rect.height > maxHeight) {
        return { valid: false, reason: 'invalid_height', height: rect.height };
    }

    return { valid: true };
}

/**
 * 选择器健康检查
 * 返回哪些选择器在当前页面有效
 */
function checkSelectorHealth(queryAllFn, ide) {
    const selectors = getSelectorsForIDE(ide);
    const health = {
        acceptButtons: [],
        tabs: [],
        panel: []
    };

    for (const type of Object.keys(selectors)) {
        for (const selector of selectors[type]) {
            try {
                const elements = queryAllFn(selector);
                if (elements.length > 0) {
                    health[type].push({
                        selector,
                        count: elements.length,
                        working: true
                    });
                }
            } catch (e) {
                // 选择器语法错误
            }
        }
    }

    return health;
}

// 导出
if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        SELECTOR_STRATEGIES,
        BUTTON_PATTERNS,
        CONTEXT_VALIDATORS,
        SIZE_CONSTRAINTS,
        getSelectorsForIDE,
        getMergedSelectors,
        matchesAcceptPattern,
        isCommandButton,
        validateButtonContext,
        validateButtonSize,
        checkSelectorHealth
    };
}

// 浏览器环境下挂载到 window
if (typeof window !== 'undefined') {
    window.__autoAllSelectors = {
        SELECTOR_STRATEGIES,
        BUTTON_PATTERNS,
        getSelectorsForIDE,
        getMergedSelectors,
        matchesAcceptPattern,
        isCommandButton,
        validateButtonContext,
        validateButtonSize,
        checkSelectorHealth
    };
}
