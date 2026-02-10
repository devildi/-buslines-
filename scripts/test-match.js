/**
 * 测试数据库匹配规则
 *
 * 用途：演示不同的输入如何与数据库记录匹配
 */

require('dotenv').config({ path: '../backend/.env' });
const { MongoClient } = require('mongodb');

// 测试用例
const testCases = [
    // { keyword: '搜索关键字', city: '城市', 预期结果: '说明' }
    { keyword: '123', city: '沈阳', description: '数字线路，应匹配"123路"' },
    { keyword: '观光一线', city: '沈阳', description: '全中文线路，应匹配"观光一线"' },
    { keyword: '217支', city: '沈阳', description: '支线公交，应匹配"217支"' },
    { keyword: '地铁1号线', city: '沈阳', description: '地铁线路，应匹配"地铁1号线("' },
    { keyword: '环路', city: '沈阳', description: '环形线路' },
    { keyword: '浑南一线', city: '沈阳', description: '区域线路' },
];

/**
 * 转义正则表达式特殊字符（与后端和check.js一致）
 */
function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 构建查询条件（与后端server.js一致）
 */
function buildQuery(keyword, city) {
    return {
        name: { $regex: `${escapeRegExp(keyword)}(路|\\(|$)`, $options: 'i' },
        city: { $regex: escapeRegExp(city), $options: 'i' }
    };
}

/**
 * 构建查询条件（check.js联合搜索版本）
 */
function buildQueryWithCityCode(keyword, cityName, cityCode) {
    const cityQuery = {
        $or: [
            { city: { $regex: escapeRegExp(cityName), $options: 'i' } }
        ]
    };

    if (cityCode) {
        cityQuery.$or.push(
            { citycode: cityCode },
            { city: { $regex: escapeRegExp(cityCode), $options: 'i' } }
        );
    }

    return {
        name: { $regex: `${escapeRegExp(keyword)}(路|\\(|$)`, $options: 'i' },
        ...cityQuery
    };
}

/**
 * 格式化显示正则表达式
 */
function displayRegex(keyword, city) {
    const nameRegex = `${escapeRegExp(keyword)}(路|\\(|$)`;
    const cityRegex = escapeRegExp(city);

    return {
        name: `/${nameRegex}/i`,
        city: `/${cityRegex}/i`
    };
}

/**
 * 主函数
 */
async function main() {
    const client = new MongoClient(process.env.MONGODB_URL || 'mongodb://127.0.0.1:27017');

    try {
        await client.connect();
        const db = client.db(process.env.MONGODB_DB || 'davinci');
        const collection = db.collection(process.env.MONGODB_COLLECTION || 'bus_routes');

        console.log('🧪 数据库匹配规则测试');
        console.log('='.repeat(80));
        console.log();

        for (let i = 0; i < testCases.length; i++) {
            const testCase = testCases[i];
            const num = i + 1;

            console.log(`【测试 ${num}/${testCases.length}】${testCase.description}`);
            console.log('-'.repeat(80));

            // 显示输入
            console.log(`📝 输入:`);
            console.log(`   关键字: "${testCase.keyword}"`);
            console.log(`   城市: "${testCase.city}"`);
            console.log();

            // 显示正则表达式
            const regexes = displayRegex(testCase.keyword, testCase.city);
            console.log(`🔍 匹配规则（后端API）:`);
            console.log(`   name: ${regexes.name}`);
            console.log(`   city: ${regexes.city}`);
            console.log();

            // 构建查询
            const query = buildQuery(testCase.keyword, testCase.city);
            console.log(`📋 MongoDB查询:`);
            console.log(`   ${JSON.stringify(query, null, 2).replace(/\n/g, '\n   ')}`);
            console.log();

            // 执行查询
            const result = await collection.findOne(query);

            if (result) {
                console.log(`✅ 找到匹配:`);
                console.log(`   _id: ${result._id}`);
                console.log(`   name: ${result.name}`);
                console.log(`   city: ${result.city || '(未设置)'}`);
                console.log(`   citycode: ${result.citycode || '(未设置)'}`);
                console.log(`   start_stop: ${result.start_stop || '(未设置)'}`);
                console.log(`   end_stop: ${result.end_stop || '(未设置)'}`);
                console.log(`   距离: ${result.distance || '0'} km`);
            } else {
                console.log(`❌ 未找到匹配`);

                // 尝试找出相似记录
                const similar = await collection.find({
                    name: { $regex: escapeRegExp(testCase.keyword), $options: 'i' }
                }).limit(3).toArray();

                if (similar.length > 0) {
                    console.log();
                    console.log(`💡 相似记录（包含关键字但不匹配完整规则）:`);
                    similar.forEach((item, idx) => {
                        console.log(`   ${idx + 1}. ${item.name} (city: ${item.city || '未设置'})`);
                    });
                }
            }

            console.log();
            console.log();
        }

        console.log('='.repeat(80));
        console.log();
        console.log('📖 匹配规则说明:');
        console.log();
        console.log('1. 线路名称匹配: name 字段');
        console.log('   - 规则: 关键字 + (路 或 ( 或 字符串结尾)');
        console.log('   - 示例: "123" 可以匹配 "123路"、"123("、"123"');
        console.log('   - 示例: "123" 不能匹配 "1234路"');
        console.log();
        console.log('2. 城市匹配: city 字段');
        console.log('   - 规则: 包含城市名称（不区分大小写）');
        console.log('   - 示例: "沈阳" 可以匹配 "沈阳"、"沈阳市"、"沈阳地区"');
        console.log();
        console.log('3. check.js 联合搜索:');
        console.log('   - 规则: city字段包含城市名 OR citycode=区号 OR city字段包含区号');
        console.log('   - 示例: 搜索"沈阳"(024)会匹配:');
        console.log('     • {city: "沈阳"}');
        console.log('     • {citycode: "024"}');
        console.log('     • {city: "024"}');
        console.log();

    } catch (error) {
        console.error('❌ 执行出错:', error.message);
        process.exit(1);
    } finally {
        await client.close();
        console.log('🔌 数据库连接已关闭');
    }
}

// 运行测试
main();
