/**
 * 测试线路名称标准化函数
 */

const { normalizeRouteName, getNormalizationMap } = require('../backend/route-normalizer');

console.log('🧪 线路名称标准化测试');
console.log('='.repeat(80));

const testCases = [
    // 支线线路测试
    { input: '261支', expected: '261路支线' },
    { input: '261支线', expected: '261路支线' },
    { input: '109支', expected: '109路支线' },
    { input: '109支线', expected: '109路支线' },
    { input: '116支', expected: '116路支线' },
    { input: '116支线', expected: '116路支线' },
    { input: '128支路', expected: '128支路' },  // 保持原样
    { input: '109路支', expected: '109路支线' },

    // 普通线路（不应改变）
    { input: '123路', expected: '123路' },
    { input: '123', expected: '123' },
    { input: '观光一线', expected: '观光一线' },
    { input: '环路', expected: '环路' },

    // 边界情况
    { input: '', expected: '' },
    { input: null, expected: null },
    { input: undefined, expected: undefined },
];

let passCount = 0;
let failCount = 0;

console.log('\n测试结果:\n');

testCases.forEach((testCase, index) => {
    const result = normalizeRouteName(testCase.input);
    const pass = result === testCase.expected;
    const status = pass ? '✅' : '❌';

    console.log(`${status} 测试 ${index + 1}:`);
    console.log(`   输入: "${testCase.input}"`);
    console.log(`   期望: "${testCase.expected}"`);
    console.log(`   实际: "${result}"`);

    if (pass) {
        passCount++;
    } else {
        failCount++;
        console.log(`   ⚠️  不匹配!`);
    }

    console.log();
});

// 显示映射详情
console.log('='.repeat(80));
console.log('\n📋 标准化映射详情:\n');

const mapExamples = ['261支', '261支线', '109支', '116路支', '123路'];

mapExamples.forEach(input => {
    const map = getNormalizationMap(input);
    const changed = map.changed ? '转换' : '保持';
    console.log(`${input} → ${map.normalized} (${changed})`);
});

console.log();
console.log('='.repeat(80));
console.log(`\n📊 测试统计:`);
console.log(`   总计: ${testCases.length} 个测试`);
console.log(`   通过: ${passCount} 个`);
console.log(`   失败: ${failCount} 个`);
console.log(`   通过率: ${((passCount / testCases.length) * 100).toFixed(2)}%`);
console.log();

if (failCount === 0) {
    console.log('🎉 所有测试通过！');
    process.exit(0);
} else {
    console.log('❌ 部分测试失败');
    process.exit(1);
}
