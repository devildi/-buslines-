/**
 * 检查数据源中哪些线路不在数据库中
 *
 * 功能：
 * 1. 读取 data/shenyang.json 数据源
 * 2. 连接 MongoDB 数据库
 * 3. 遍历数据源，检查每条线路是否在数据库中
 * 4. 输出缺失的线路列表
 *
 * 使用方法：
 * node check.js --city 沈阳
 * node check.js -c 024
 * node check.js --city=北京
 */

require('dotenv').config({ path: '../backend/.env' });
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

// 配置
const DATA_FILE = path.join(__dirname, '../data/shenyang.json');
const MONGO_URL = process.env.MONGODB_URL || 'mongodb://127.0.0.1:27017';
const DB_NAME = process.env.MONGODB_DB || 'davinci';
const COLLECTION_NAME = process.env.MONGODB_COLLECTION || 'bus_routes';

// 城市区号映射表
const CITY_CODE_MAP = {
    '024': '沈阳',
    '021': '上海',
    '010': '北京',
    '020': '广州',
    '0755': '深圳',
    '0571': '杭州',
    '028': '成都',
    '023': '重庆',
    '027': '武汉',
    '029': '西安',
    '025': '南京',
    '0411': '大连'
};

// 城市名称到区号的映射（反向映射）
const CITY_NAME_MAP = Object.fromEntries(
    Object.entries(CITY_CODE_MAP).map(([code, name]) => [name, code])
);

/**
 * 解析命令行参数
 */
function parseArgs() {
    const args = process.argv.slice(2);
    let city = null;

    for (let i = 0; i < args.length; i++) {
        const arg = args[i];

        // 支持 --city=value 或 -c=value 格式
        if (arg.startsWith('--city=')) {
            city = arg.split('=')[1];
        } else if (arg.startsWith('-c=')) {
            city = arg.split('=')[1];
        }
        // 支持 --city value 或 -c value 格式
        else if ((arg === '--city' || arg === '-c') && i + 1 < args.length) {
            city = args[++i];
        }
    }

    return city;
}

/**
 * 根据输入确定城市名称和区号
 */
function resolveCity(input) {
    if (!input) {
        console.error('❌ 错误: 请提供城市名称或区号');
        console.error();
        console.error('使用方法:');
        console.error('  node check.js --city 沈阳');
        console.error('  node check.js -c 024');
        console.error('  node check.js --city=北京');
        console.error();
        console.error('支持的城市:');
        console.error('  名称:', Object.keys(CITY_NAME_MAP).join(', '));
        console.error('  区号:', Object.keys(CITY_CODE_MAP).join(', '));
        process.exit(1);
    }

    let cityName = null;
    let cityCode = null;

    // 判断输入是区号还是城市名称
    if (/^\d+$/.test(input)) {
        // 输入是区号
        cityCode = input;
        cityName = CITY_CODE_MAP[input];

        if (!cityName) {
            console.error(`❌ 错误: 不支持的区号 "${input}"`);
            console.error();
            console.error('支持的区号:', Object.keys(CITY_CODE_MAP).join(', '));
            process.exit(1);
        }
    } else {
        // 输入是城市名称
        cityName = input;

        // 检查是否在映射表中
        if (CITY_NAME_MAP[input]) {
            cityCode = CITY_NAME_MAP[input];
        } else {
            // 如果不在映射表中，尝试使用输入的名称
            cityCode = null;
        }
    }

    return { cityName, cityCode, originalInput: input };
}

/**
 * 转义正则表达式特殊字符
 */
function escapeRegExp(string) {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 主函数
 */
async function main() {
    let client = null;

    try {
        // 解析命令行参数
        const cityInput = parseArgs();
        const { cityName, cityCode, originalInput } = resolveCity(cityInput);

        console.log('='.repeat(60));
        console.log('公交线路数据库检查工具');
        console.log('='.repeat(60));
        console.log();
        console.log(`📍 搜索城市: ${cityName}${cityCode ? ` (区号: ${cityCode})` : ''}`);
        console.log(`🔍 输入参数: ${originalInput}`);
        console.log();

        // 1. 读取数据源
        console.log(`📂 读取数据源: ${DATA_FILE}`);
        if (!fs.existsSync(DATA_FILE)) {
            console.error(`❌ 错误: 数据源文件不存在: ${DATA_FILE}`);
            process.exit(1);
        }

        const dataSource = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        console.log(`✅ 数据源加载成功，共 ${dataSource.length} 条线路`);
        console.log();

        // 2. 连接数据库
        console.log(`🔗 连接数据库: ${MONGO_URL}`);
        client = new MongoClient(MONGO_URL);
        await client.connect();
        console.log('✅ 数据库连接成功');
        console.log();

        const db = client.db(DB_NAME);
        const collection = db.collection(COLLECTION_NAME);

        // 构建查询条件：联合搜索城市名称和区号
        const cityQuery = {
            $or: [
                { city: { $regex: escapeRegExp(cityName), $options: 'i' } }
            ]
        };

        // 如果有区号，也搜索区号字段
        if (cityCode) {
            cityQuery.$or.push(
                { citycode: cityCode },
                { city: { $regex: escapeRegExp(cityCode), $options: 'i' } }
            );
        }

        // 统计数据库中的线路总数
        const totalCount = await collection.countDocuments(cityQuery);
        console.log(`📊 数据库中匹配 "${cityName}" 的公交线路总数: ${totalCount}`);
        console.log();

        // 3. 遍历数据源，检查每条线路
        console.log('🔍 开始检查数据源中的线路...');
        console.log();

        const missingRoutes = [];
        const foundRoutes = [];

        for (let i = 0; i < dataSource.length; i++) {
            const item = dataSource[i];
            const routeName = item.XL; // 线路名称字段

            if (!routeName) {
                console.warn(`⚠️  跳过序号 ${item.XH}：缺少线路名称`);
                continue;
            }

            // 检查数据库中是否存在该线路
            // 使用智能匹配逻辑：支持线路名称的各种变体
            // 例如："168支" 可匹配 "168支"、"168路支线"、"168支线" 等
            let namePattern;

            if (routeName.includes('支')) {
                // 支线：移除"支"，构建可匹配"路支线"、"支线"、"支"的模式
                const baseName = routeName.replace('支', '');
                namePattern = `${escapeRegExp(baseName)}(?:路?支线?|支(?:线|路)?)(?:路|\\(|$)?`;
            } else if (routeName.includes('区间')) {
                // 区间车：类似处理
                const baseName = routeName.replace('区间', '');
                namePattern = `${escapeRegExp(baseName)}(?:路?区间|区间)(?:路|\\(|$)?`;
            } else if (routeName.includes('路')) {
                // 主线：匹配"XXX路"或"XXX"
                const baseName = routeName.replace('路', '');
                namePattern = `${escapeRegExp(baseName)}路?`;
            } else {
                // 其他情况：使用原模式
                namePattern = `${escapeRegExp(routeName)}(路|\\(|$)`;
            }

            const query = {
                name: { $regex: namePattern, $options: 'i' },
                ...cityQuery
            };

            const existing = await collection.findOne(query);

            if (existing) {
                foundRoutes.push({
                    xh: item.XH,
                    name: routeName,
                    smz: item.SMZ,
                    dbId: existing._id,
                    dbName: existing.name,
                    dbCity: existing.city,
                    dbCitycode: existing.citycode
                });
            } else {
                missingRoutes.push({
                    xh: item.XH,
                    name: routeName,
                    smz: item.SMZ,
                    distance: item.totalDistance
                });
            }

            // 显示进度
            if ((i + 1) % 50 === 0) {
                process.stdout.write(`\r   进度: ${i + 1}/${dataSource.length} (${((i + 1) / dataSource.length * 100).toFixed(1)}%)`);
            }
        }

        console.log(`\r   进度: ${dataSource.length}/${dataSource.length} (100.0%)`);
        console.log();

        // 4. 输出结果
        console.log('='.repeat(60));
        console.log('检查结果');
        console.log('='.repeat(60));
        console.log();

        console.log(`✅ 数据库中存在的线路: ${foundRoutes.length} 条`);
        console.log(`❌ 数据库中缺失的线路: ${missingRoutes.length} 条`);
        console.log();

        // 如果有缺失的线路，详细列出
        if (missingRoutes.length > 0) {
            console.log('缺失线路列表:');
            console.log('-'.repeat(60));
            console.log();

            // 按 XH 排序
            missingRoutes.sort((a, b) => parseInt(a.xh) - parseInt(b.xh));

            missingRoutes.forEach((route, index) => {
                console.log(`${index + 1}. [序号:${route.xh}] ${route.name}`);
                console.log(`   站点: ${route.smz}`);
                console.log(`   里程: ${route.distance} km`);
                console.log();
            });

            // 生成汇总报告
            console.log('-'.repeat(60));
            console.log();
            console.log('📋 统计摘要:');
            console.log(`   - 数据源总线路数: ${dataSource.length}`);
            console.log(`   - 数据库已有线路: ${foundRoutes.length}`);
            console.log(`   - 数据库缺失线路: ${missingRoutes.length}`);
            console.log(`   - 数据覆盖率: ${((foundRoutes.length / dataSource.length) * 100).toFixed(2)}%`);
            console.log();

            // 保存缺失线路到文件（文件名包含城市信息）
            const outputFile = path.join(__dirname, `missing_routes_${cityName}.json`);
            fs.writeFileSync(outputFile, JSON.stringify(missingRoutes, null, 2), 'utf8');
            console.log(`💾 缺失线路列表已保存到: ${outputFile}`);
        } else {
            console.log('🎉 太棒了！数据源中的所有线路都在数据库中！');
        }

        console.log();
        console.log('='.repeat(60));

    } catch (error) {
        console.error();
        console.error('❌ 执行出错:', error.message);
        console.error(error.stack);
        process.exit(1);
    } finally {
        // 关闭数据库连接
        if (client) {
            await client.close();
            console.log();
            console.log('🔌 数据库连接已关闭');
        }
    }
}

// 运行主函数
main();
