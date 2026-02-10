/**
 * 测试支线线路名称标准化API
 */

const axios = require('axios');

const API_BASE = 'http://localhost:3000';

const testCases = [
    { keywords: '261支', city: '沈阳', description: '261支 → 应转换为 261路支线' },
    { keywords: '261支线', city: '沈阳', description: '261支线 → 应转换为 261路支线' },
    { keywords: '109支', city: '沈阳', description: '109支 → 应转换为 109路支线' },
    { keywords: '116支', city: '沈阳', description: '116支 → 应转换为 116路支线' },
    { keywords: '123路', city: '沈阳', description: '普通线路，不应转换' },
];

async function testRouteNormalization() {
    console.log('🧪 测试支线线路API');
    console.log('='.repeat(80));

    for (let i = 0; i < testCases.length; i++) {
        const testCase = testCases[i];
        const num = i + 1;

        console.log(`\n【测试 ${num}/${testCases.length}】${testCase.description}`);
        console.log('-'.repeat(80));

        try {
            console.log(`📝 输入: keywords="${testCase.keywords}", city="${testCase.city}"`);

            const response = await axios.get(`${API_BASE}/api/bus/lines`, {
                params: {
                    keywords: testCase.keywords,
                    city: testCase.city,
                    extensions: 'all'
                },
                timeout: 10000
            });

            const data = response.data;

            if (data.status === '1' && data.buslines && data.buslines.length > 0) {
                const busLine = data.buslines[0];
                console.log(`✅ 找到线路:`);
                console.log(`   name: ${busLine.name}`);
                console.log(`   source: ${data.source || 'api'}`);

                if (busLine.busstops && busLine.busstops.length > 0) {
                    console.log(`   站点数: ${busLine.busstops.length}`);
                    console.log(`   起点: ${busLine.start_stop || busLine.busstops[0].name}`);
                    console.log(`   终点: ${busLine.end_stop || busLine.busstops[busLine.busstops.length - 1].name}`);
                }
            } else {
                console.log(`❌ 未找到线路`);
                console.log(`   status: ${data.status}`);
                console.log(`   info: ${data.info}`);
            }

        } catch (error) {
            console.log(`❌ 请求失败: ${error.message}`);
            if (error.response) {
                console.log(`   status: ${error.response.status}`);
                console.log(`   data:`, error.response.data);
            }
        }
    }

    console.log('\n' + '='.repeat(80));
    console.log('\n📖 预期行为:');
    console.log('1. 用户输入 "261支" → 后端转换为 "261路支线" → 查询数据库和高德API');
    console.log('2. 用户输入 "261支线" → 后端转换为 "261路支线" → 查询数据库和高德API');
    console.log('3. 用户输入 "123路" → 保持不变 → 查询数据库和高德API');
    console.log();
}

// 运行测试
testRouteNormalization().catch(error => {
    console.error('测试失败:', error);
    process.exit(1);
});
