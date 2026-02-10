/**
 * 线路名称标准化模块
 *
 * 功能：将用户输入的各种线路名称变体转换为标准格式
 * 例如：
 *   "261支" → "261路支线"
 *   "261支线" → "261路支线"
 *   "109支" → "109路支线"
 */

/**
 * 标准化线路名称
 *
 * @param {string} input - 用户输入的线路名称
 * @returns {string} 标准化后的线路名称
 */
function normalizeRouteName(input) {
    if (!input || typeof input !== 'string') {
        return input;
    }

    const trimmed = input.trim();

    // 规则1: XXX支 → XXX路支线
    // 匹配模式：数字 + "支" + 字符串结尾
    if (/^\d+支$/.test(trimmed)) {
        return trimmed.replace(/(\d+)支$/, '$1路支线');
    }

    // 规则2: XXX支线 → XXX路支线
    // 匹配模式：数字 + "支线" + 字符串结尾
    if (/^\d+支线$/.test(trimmed)) {
        return trimmed.replace(/(\d+)支线$/, '$1路支线');
    }

    // 规则3: XXX路支 → XXX路支线
    // 匹配模式：数字 + "路" + "支" + 字符串结尾
    if (/^\d+路支$/.test(trimmed)) {
        return trimmed.replace(/(\d+)路支$/, '$1路支线');
    }

    // 规则4: XXX路支线 → 保持不变（已经是标准格式）
    // 匹配模式：数字 + "路" + "支线" + 字符串结尾
    if (/^\d+路支线$/.test(trimmed)) {
        return trimmed;
    }

    // 规则5: 支路 → 支线路
    // 例如："128支路" → "128支线路"（如果数据库中使用这种格式）
    // 暂时不需要，因为数据库中主要是 "XXX路支线" 格式

    // 其他情况不转换
    return trimmed;
}

/**
 * 批量标准化线路名称
 *
 * @param {string[]} inputs - 线路名称数组
 * @returns {string[]} 标准化后的线路名称数组
 */
function normalizeRouteNames(inputs) {
    if (!Array.isArray(inputs)) {
        return [];
    }
    return inputs.map(normalizeRouteName);
}

/**
 * 获取标准化映射
 *
 * @param {string} input - 原始输入
 * @returns {object} { original: string, normalized: string, changed: boolean }
 */
function getNormalizationMap(input) {
    const normalized = normalizeRouteName(input);
    return {
        original: input,
        normalized: normalized,
        changed: input !== normalized
    };
}

module.exports = {
    normalizeRouteName,
    normalizeRouteNames,
    getNormalizationMap
};
