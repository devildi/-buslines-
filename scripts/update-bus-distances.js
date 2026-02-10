require('dotenv').config({ path: '../backend/.env' });
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');
const XLSX = require('xlsx');
const readline = require('readline');

// 从环境变量读取高德地图服务密钥
const serviceKey = process.env.AMAP_SERVICE_KEY;

if (!serviceKey) {
    console.error('错误: 请在 backend/.env 文件中设置 AMAP_SERVICE_KEY');
    process.exit(1);
}

// API请求间隔时间（毫秒），避免超过QPS限制
// QPS=1 表示每秒最多1次请求，设置为1100ms留出余量
const API_REQUEST_INTERVAL = 1100;

// 数据文件路径
const dataFilePath = path.join(__dirname, '../data/shenyang.json');

// MongoDB 连接配置
const mongoUrl = 'mongodb://woody:41538bc6dd@127.0.0.1:27017/davinci';
const dbName = 'davinci';
const collectionName = 'bus_routes';  // 请修改为你需要的数据表名称

// 测试模式：限制处理的线路数量（设为 0 表示处理所有线路）
const MAX_LINES_TO_PROCESS = 0;  // 改为0，处理所有线路

// 每次运行允许的最大API请求次数
const MAX_API_REQUESTS_PER_RUN = Infinity;  // Infinity 表示不限制请求次数

console.log(`开始处理公交线路数据`);
console.log(`数据文件: ${dataFilePath}`);
console.log(`MongoDB: ${mongoUrl}`);
console.log(`API QPS限制: 1 (请求间隔: ${API_REQUEST_INTERVAL}ms)`);
if (MAX_API_REQUESTS_PER_RUN === Infinity) {
    console.log(`运行模式: 不限制API请求次数（将处理所有线路）`);
} else {
    console.log(`运行模式: 每次最多发起 ${MAX_API_REQUESTS_PER_RUN} 次API请求`);
}
console.log('---');

// 加载城市代码映射表
let citycodeMap = [];
try {
    const excelPath = path.join(__dirname, '../data/AMap_adcode_citycode.xlsx');
    const workbook = XLSX.readFile(excelPath);
    const sheetName = workbook.SheetNames[0];
    const worksheet = workbook.Sheets[sheetName];
    citycodeMap = XLSX.utils.sheet_to_json(worksheet);
    console.log(`✓ 成功加载城市代码映射表，共 ${citycodeMap.length} 条记录`);
} catch (error) {
    console.error('警告: 加载城市代码映射表失败:', error.message);
    console.log('将使用默认城市名称');
}

// 根据 citycode 查找城市名称
function findCityName(citycode) {
    if (!citycode || citycode === '\\N') {
        return '未知城市';
    }

    // 查找匹配的记录
    const matches = citycodeMap.filter(row => row.citycode === citycode);

    if (matches.length === 0) {
        return '未知城市';
    }

    // 优先选择地级市（adcode 以 00 结尾的）
    const prefectureCity = matches.find(row => {
        const adcode = String(row.adcode);
        return adcode.length === 6 && adcode.endsWith('00');
    });

    if (prefectureCity) {
        return prefectureCity.中文名;
    }

    // 如果没有地级市，选择 adcode 最短的（通常是最高级别）
    matches.sort((a, b) => String(a.adcode).length - String(b.adcode).length);
    return matches[0].中文名;
}

// MongoDB 客户端
const mongoClient = new MongoClient(mongoUrl);

// 创建 readline 接口用于用户输入
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

// 延迟函数，用于控制API请求速率
function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// 获取用户输入的城市名
function askCityName() {
    return new Promise((resolve) => {
        const question = () => {
            rl.question('请输入城市名称或城市代码（如：沈阳 或 024）：', (answer) => {
                const input = answer.trim();
                if (!input) {
                    console.log('错误: 城市名称不能为空，请重新输入\n');
                    question();
                } else {
                    // 检查输入是否是数字（城市代码）
                    const isCitycode = /^\d+$/.test(input);

                    if (isCitycode) {
                        // 输入的是城市代码，查找对应的城市名称
                        const cityName = findCityName(input);
                        if (cityName === '未知城市') {
                            console.log(`错误: 未找到城市代码 "${input}" 对应的城市，请重新输入\n`);
                            question();
                        } else {
                            console.log(`使用城市: ${cityName}（城市代码：${input}）\n`);
                            resolve(cityName);  // 返回城市名称
                        }
                    } else {
                        // 输入的是城市名称
                        console.log(`使用城市: ${input}\n`);
                        resolve(input);
                    }
                }
            });
        };
        question();
    });
}

// 读取数据文件
let busLines;
try {
    const data = fs.readFileSync(dataFilePath, 'utf8');
    busLines = JSON.parse(data);
    console.log(`成功读取 ${busLines.length} 条公交线路`);
} catch (error) {
    console.error('读取数据文件失败:', error.message);
    process.exit(1);
}

// 查询单条线路的信息
async function getBusLineInfo(lineName, cityName) {
    try {
        const url = 'https://restapi.amap.com/v3/bus/linename';
        const params = {
            key: serviceKey,
            extensions: 'all',
            keywords: lineName,
            city: cityName,
            offset: '1',
            page: '1'
        };

        // 打印完整的请求URL和参数
        const queryString = Object.keys(params)
            .map(key => `${key}=${encodeURIComponent(params[key])}`)
            .join('&');
        console.log(`  → 请求URL: ${url}?${queryString}`);

        const response = await axios.get(url, { params });

        // 打印简化版响应信息
        console.log(`  ← 响应状态: ${response.status} ${response.data.info}`);
        if (response.data.buslines && response.data.buslines.length > 0) {
            console.log(`  ← 返回线路数: ${response.data.buslines.length}`);
            console.log(`  ← 线路名称: ${response.data.buslines[0].name}`);
        }

        // 打印每次请求的返回内容（简化版）
        console.log(`\n[${lineName}] API状态: ${response.data.status}`);

        // 检查是否达到QPS限制
        if (response.data.info === 'CUQPS_HAS_EXCEEDED_THE_LIMIT') {
            const error = new Error('API QPS限制已超出');
            error.code = 'CUQPS_HAS_EXCEEDED_THE_LIMIT';
            throw error;
        }

        // 检查是否达到API每日查询限制
        if (response.data.info === 'USER_DAILY_QUERY_OVER_LIMIT') {
            const error = new Error('API每日查询次数已达上限');
            error.code = 'USER_DAILY_QUERY_OVER_LIMIT';
            throw error;
        }

        // 检查是否未找到相关线路
        if (response.data.info === '未找到相关线路') {
            console.log(`\n⚠️  未找到相关线路: ${lineName}`);
            return null;
        }

        // 检查返回的buslines数组是否为空
        if (!response.data.buslines || response.data.buslines.length === 0) {
            console.log(`\n⚠️  未找到相关线路: ${lineName} (buslines数组为空)`);
            return null;
        }

        if (response.data.status === '1' && response.data.buslines && response.data.buslines.length > 0) {
            const busLine = response.data.buslines[0];
            const citycode = busLine.citycode || '024';
            const city = findCityName(citycode);

            console.log(`  ✓ 成功获取线路数据: ${busLine.name}`);

            return {
                name: busLine.name || lineName,
                polyline: busLine.polyline || '',
                bounds: busLine.bounds || '',
                busstops: busLine.busstops || [],
                citycode: citycode,
                city: city,
                distance: busLine.distance || '0',
                start_stop: busLine.start_stop || '',
                end_stop: busLine.end_stop || ''
            };
        }

        return null;
    } catch (error) {
        // 检查是否是API限制错误，如果是则重新抛出让上层处理
        if (error.code === 'CUQPS_HAS_EXCEEDED_THE_LIMIT' ||
            error.code === 'USER_DAILY_QUERY_OVER_LIMIT') {
            throw error;  // 重新抛出，让主catch块处理
        }

        // 其他错误正常处理
        console.error(`\n[错误] 查询线路 ${lineName} 失败:`, error.message);
        return null;
    }
}

// 保存线路数据到 MongoDB
async function saveBusLineToMongo(db, busLineData) {
    try {
        const collection = db.collection(collectionName);

        console.log(`  → 准备保存数据到数据库...`);
        console.log(`     - 数据库: ${dbName}`);
        console.log(`     - 集合: ${collectionName}`);
        console.log(`     - 线路名称: ${busLineData.name}`);

        // 检查是否已存在同名线路
        const existing = await collection.findOne({ name: busLineData.name });
        console.log(`  → 查询现有记录: ${existing ? '找到' : '未找到'}`);

        if (existing) {
            // 更新现有记录
            console.log(`  → 更新现有记录...`);
            const updateResult = await collection.updateOne(
                { _id: existing._id },
                {
                    $set: {
                        polyline: busLineData.polyline,
                        bounds: busLineData.bounds,
                        busstops: busLineData.busstops,
                        citycode: busLineData.citycode,
                        city: busLineData.city,
                        distance: busLineData.distance,
                        start_stop: busLineData.start_stop,
                        end_stop: busLineData.end_stop,
                        updatedAt: new Date()
                    }
                }
            );
            console.log(`  ✓ 更新成功, matchedCount: ${updateResult.matchedCount}, modifiedCount: ${updateResult.modifiedCount}`);
            console.log(`  ✓ 更新线路: ${busLineData.name}`);
        } else {
            // 插入新记录
            console.log(`  → 插入新记录...`);
            console.log(`     - polyline长度: ${busLineData.polyline ? busLineData.polyline.length : 0}`);
            console.log(`     - bounds: ${busLineData.bounds}`);
            console.log(`     - busstops数量: ${busLineData.busstops ? busLineData.busstops.length : 0}`);

            const insertResult = await collection.insertOne({
                ...busLineData,
                createdAt: new Date(),
                updatedAt: new Date()
            });
            console.log(`  ✓ 插入成功, insertedId: ${insertResult.insertedId}`);
            console.log(`  ✓ 插入线路: ${busLineData.name}`);
        }

        return true;
    } catch (error) {
        console.error(`  ✗ 保存线路 ${busLineData.name} 失败:`, error.message);
        console.error(`  ✗ 错误详情:`, error);
        return false;
    }
}

// 检查数据库中的线路数据是否完整
async function isBusLineComplete(db, lineName, cityName) {
    try {
        const collection = db.collection(collectionName);

        // 根据线路名称查询（支持模糊匹配）
        const existing = await collection.findOne({
            name: { $regex: lineName, $options: 'i' }
        });

        if (!existing) {
            return false;
        }

        // 检查关键字段是否非空
        const hasPolyline = existing.polyline && existing.polyline.length > 0;
        const hasBounds = existing.bounds && existing.bounds.length > 0;
        const hasBusstops = existing.busstops && existing.busstops.length > 0;
        const hasCitycode = existing.citycode && existing.citycode.length > 0;
        const hasDistance = existing.distance && existing.distance !== '0';

        // 所有关键字段都存在才算完整
        const isComplete = hasPolyline && hasBounds && hasBusstops && hasCitycode && hasDistance;

        if (isComplete) {
            console.log(`  ✓ 数据库中已存在完整数据`);
            console.log(`     - polyline: ${existing.polyline.substring(0, 50)}...`);
            console.log(`     - bounds: ${existing.bounds}`);
            console.log(`     - busstops: ${existing.busstops.length} 个站点`);
            console.log(`     - citycode: ${existing.citycode}`);
            console.log(`     - distance: ${existing.distance} km`);
        }

        return isComplete;
    } catch (error) {
        console.error(`  ! 检查数据库时出错:`, error.message);
        return false;
    }
}

// 处理所有线路
async function processAllLines() {
    let successCount = 0;
    let failCount = 0;
    let skippedCount = 0;  // 已存在且数据完整的线路数量
    let apiRequestCount = 0;  // API请求计数器
    const total = busLines.length;

    // 获取用户输入的城市名
    const cityName = await askCityName();

    // 记录扫描的线路数量（在try块外声明，以便catch块访问）
    let scannedCount = 0;

    try {
        // 连接 MongoDB
        console.log('\n正在连接 MongoDB...');
        await mongoClient.connect();
        console.log('✓ MongoDB 连接成功');

        const db = mongoClient.db(dbName);
        const collection = db.collection(collectionName);

        // 创建索引
        try {
            await collection.createIndex({ name: 1 }, { unique: true });
            console.log('✓ 已创建 name 索引');
        } catch (error) {
            if (error.code !== 85) { // 85 = IndexKeySpecsDuplicate
                console.log('  ! 创建索引警告:', error.message);
            }
        }

        console.log(`\n开始扫描线路（共 ${total} 条），查找未入库的线路...\n`);

        // 逐条检查线路，直到找到一条需要处理的
        for (let i = 0; i < total; i++) {
            const busLine = busLines[i];
            const lineName = busLine.XL;

            scannedCount++;  // 增加扫描计数

            console.log(`[${i + 1}/${total}] 检查: ${lineName}`);

            // 先检查数据库中是否已有完整数据
            const isComplete = await isBusLineComplete(db, lineName, cityName);

            if (isComplete) {
                // 数据已完整，跳过继续检查下一条
                skippedCount++;
                console.log(`  ✓ 已存在，跳过\n`);
                continue;
            }

            // 数据不完整或不存在，查询API并保存
            console.log(`  → 未入库，正在查询高德API...`);

            // 检查是否达到API请求次数限制
            if (apiRequestCount >= MAX_API_REQUESTS_PER_RUN) {
                console.log(`\n⚠️  已达到本次API请求次数限制 (${MAX_API_REQUESTS_PER_RUN} 次)`);
                console.log(`请再次运行脚本继续处理`);
                break;
            }

            // 查询线路信息
            console.log(`  → API请求计数: ${apiRequestCount + 1}/${MAX_API_REQUESTS_PER_RUN}`);
            const busLineData = await getBusLineInfo(lineName, cityName);
            apiRequestCount++;  // 增加请求计数

            // API请求后延迟，避免超过QPS限制
            if (apiRequestCount < MAX_API_REQUESTS_PER_RUN || MAX_API_REQUESTS_PER_RUN === Infinity) {
                console.log(`  ⏱ 等待 ${API_REQUEST_INTERVAL}ms 以避免超过QPS限制...`);
                await sleep(API_REQUEST_INTERVAL);
            }

            if (busLineData) {
                // 保存到数据库
                const saved = await saveBusLineToMongo(db, busLineData);
                if (saved) {
                    successCount++;
                    console.log(`\n✓ 成功处理 1 条新线路`);
                    console.log(`✓ 已使用 ${apiRequestCount}/${MAX_API_REQUESTS_PER_RUN === Infinity ? '∞' : MAX_API_REQUESTS_PER_RUN} 次API请求`);

                    // 检查是否达到请求次数限制
                    if (apiRequestCount >= MAX_API_REQUESTS_PER_RUN) {
                        console.log(`\n✓ 已达到本次API请求次数限制，停止运行`);
                        break;  // 达到限制后停止
                    }
                } else {
                    failCount++;
                    console.log(`\n! 保存失败，继续查找下一条线路\n`);
                    // 继续查找下一条
                }
            } else {
                failCount++;
                console.log(`\n! API查询失败，继续查找下一条线路\n`);
                // 继续查找下一条
            }
        }

        console.log('\n========================================');
        console.log('处理完成!');
        console.log(`扫描线路: ${scannedCount} 条`);
        console.log(`跳过（已存在）: ${skippedCount} 条`);
        console.log(`新增/更新: ${successCount} 条`);
        console.log(`失败: ${failCount} 条`);
        if (skippedCount + successCount + failCount < total) {
            console.log(`剩余未扫描: ${total - skippedCount - successCount - failCount} 条线路`);
            console.log(`\n提示: 再次运行脚本将继续处理下一条线路`);
        }
        console.log('========================================');

    } catch (error) {
        // 检查是否是QPS限制错误
        if (error.code === 'CUQPS_HAS_EXCEEDED_THE_LIMIT') {
            console.log('\n========================================');
            console.log('❌ API QPS限制已超出！');
            console.log('========================================');
            console.log(`本次运行统计:`);
            console.log(`扫描线路: ${scannedCount} 条`);
            console.log(`跳过（已存在）: ${skippedCount} 条`);
            console.log(`新增/更新: ${successCount} 条`);
            console.log(`失败: ${failCount} 条`);
            console.log(`========================================`);
            console.log(`\n💡 提示:`);
            console.log(`  - 当前QPS限制为1，请求间隔已设置为${API_REQUEST_INTERVAL}ms`);
            console.log(`  - 如果仍然出现此错误，请尝试增加API_REQUEST_INTERVAL的值`);
            console.log(`  - 已保存的数据不会丢失`);
            console.log(`  - 再次运行脚本将从下一条线路继续处理`);
            console.log('========================================\n');

            // 设置退出码为0（正常退出），因为这是预期中的情况
            process.exitCode = 0;
        }
        // 检查是否是API每日限制错误
        else if (error.code === 'USER_DAILY_QUERY_OVER_LIMIT') {
            console.log('\n========================================');
            console.log('❌ API每日查询次数已达上限！');
            console.log('========================================');
            console.log(`本次运行统计:`);
            console.log(`扫描线路: ${scannedCount} 条`);
            console.log(`跳过（已存在）: ${skippedCount} 条`);
            console.log(`新增/更新: ${successCount} 条`);
            console.log(`失败: ${failCount} 条`);
            console.log(`========================================`);
            console.log(`\n💡 提示:`);
            console.log(`  - 请明天再试或升级API配额`);
            console.log(`  - 已保存的数据不会丢失`);
            console.log(`  - 再次运行脚本将从下一条线路继续处理`);
            console.log('========================================\n');

            // 设置退出码为0（正常退出），因为这是预期中的情况
            process.exitCode = 0;
        } else {
            console.error('\n处理过程中发生错误:', error);
            console.error('错误详情:', error.stack);
            process.exitCode = 1;
        }
    } finally {
        // 关闭 MongoDB 连接
        await mongoClient.close();
        console.log('\n✓ MongoDB 连接已关闭');

        // 关闭 readline 接口
        rl.close();
    }
}

// 开始处理
processAllLines().catch(error => {
    console.error('\n致命错误:', error);
    console.error('错误详情:', error.stack);
    process.exit(1);
});
