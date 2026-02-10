// 加载环境变量
require('dotenv').config();

const express = require('express');
const path = require('path');
const axios = require('axios');
const { MongoClient } = require('mongodb');
const { normalizeRouteName, getNormalizationMap } = require('./route-normalizer');

const app = express();
const PORT = process.env.PORT || 3000;

// MongoDB连接配置
const mongoUrl = process.env.MONGODB_URL || 'mongodb://127.0.0.1:27017';
const dbName = process.env.MONGODB_DB || 'davinci';
const collectionName = process.env.MONGODB_COLLECTION || 'bus_routes';

let db = null;
let collection = null;

// 连接MongoDB
async function connectToMongoDB() {
    try {
        const client = new MongoClient(mongoUrl);
        await client.connect();
        console.log('成功连接到MongoDB');
        db = client.db(dbName);
        collection = db.collection(collectionName);
        console.log(`使用数据库: ${dbName}, 集合: ${collectionName}`);
    } catch (error) {
        console.error('连接MongoDB失败:', error.message);
        console.log('将仅使用高德API提供数据');
    }
}

// 启动时连接MongoDB
connectToMongoDB();

// 从环境变量读取高德地图API配置
const apiKey = process.env.AMAP_API_KEY;
const securityJsCode = process.env.AMAP_SECURITY_JS_CODE;
const serviceKey = process.env.AMAP_SERVICE_KEY;

if (!apiKey) {
    console.error('错误: 请设置环境变量 AMAP_API_KEY');
    process.exit(1);
}

// 设置模板引擎，views目录指向../web
app.set('view engine', 'html');
app.engine('html', require('ejs').renderFile);
app.set('views', path.join(__dirname, '../web'));

// 启用 CORS
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept');
    next();
});

// 主页路由
app.get('/', (req, res) => {
    res.render('index', {
        apiKey: apiKey,
        securityJsCode: securityJsCode || ''
    });
});

// 公交线路查询API
app.get('/api/bus/lines', async (req, res) => {
    try {
        const { keywords, city = '沈阳', page = '1', offset = '20', extensions = 'base' } = req.query;

        if (!keywords) {
            return res.status(400).json({ error: '请提供 keywords 参数' });
        }

        // 标准化线路名称（例如："261支" → "261路支线"）
        const normalizedMap = getNormalizationMap(keywords);
        const normalizedKeywords = normalizeRouteName(keywords);

        // 如果名称被标准化，记录日志
        if (normalizedMap.changed) {
            console.log(`线路名称标准化: "${keywords}" → "${normalizedKeywords}"`);
        }

        // 优先查询数据库
        if (collection) {
            try {
                console.log(`查询数据库: keywords="${normalizedKeywords}" (原始输入: "${keywords}"), city="${city}"`);

                // 转义正则表达式特殊字符
                const escapeRegExp = (string) => {
                    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                };

                // 查询数据库中是否存在该线路（精确匹配线路编号）
                // 匹配模式：关键字 + (路 或 左括号 或 字符串结尾)
                // 注意：不能使用\b，因为它不支持中文字符，改为使用灵活匹配
                const dbResult = await collection.findOne({
                    name: { $regex: `${escapeRegExp(normalizedKeywords)}(路|\\(|$)`, $options: 'i' },
                    city: { $regex: escapeRegExp(city), $options: 'i' }
                });

                if (dbResult) {
                    console.log('从数据库找到数据:', dbResult.name);

                    // 检查数据是否完整（包含polyline等必要字段）
                    if (dbResult.polyline && dbResult.polyline.length > 0) {
                        // 转换数据库格式为高德API格式
                        const responseData = {
                            status: '1',
                            info: 'OK',
                            infocode: '10000',
                            buslines: [{
                                id: dbResult._id ? dbResult._id.toString() : '',
                                name: dbResult.name,
                                polyline: dbResult.polyline,
                                bounds: dbResult.bounds || '',
                                busstops: dbResult.busstops || [],
                                distance: dbResult.distance ? dbResult.distance.toString() : '0',
                                citycode: dbResult.citycode || '',
                                start_stop: dbResult.start_stop || '',
                                end_stop: dbResult.end_stop || '',
                                start_time: dbResult.start_time || '',
                                end_time: dbResult.end_time || '',
                                company: dbResult.company || ''
                            }],
                            source: 'database'  // 标记数据来源为数据库
                        };

                        console.log('返回数据库数据');
                        return res.json(responseData);
                    } else {
                        console.log('数据库数据不完整，将查询高德API');
                    }
                } else {
                    console.log('数据库中未找到该线路');
                }
            } catch (dbError) {
                console.error('数据库查询失败:', dbError.message);
                // 继续执行，查询高德API
            }
        }

        // 数据库没有数据或查询失败，查询高德API
        if (!serviceKey) {
            return res.status(500).json({ error: '服务器配置错误: 缺少 AMAP_SERVICE_KEY' });
        }

        console.log('查询高德API');

        // 构建请求URL（使用标准化后的线路名称）
        const url = `https://restapi.amap.com/v3/bus/linename`;
        const params = {
            key: serviceKey,
            extensions,
            keywords: normalizedKeywords,  // 使用标准化后的线路名称
            offset,
            city,
            page
        };

        console.log('发起请求参数:', params);

        // 发起请求
        const response = await axios.get(url, { params });

        // 在控制台打印返回信息
        console.log('高德地图API返回数据:');
        console.log(JSON.stringify(response.data, null, 2));

        // 标记数据来源为高德API
        const responseData = {
            ...response.data,
            source: 'api'
        };

        // 如果查询成功且有数据，可以选择存入数据库（可选）
        if (responseData.status === '1' && responseData.buslines && responseData.buslines.length > 0) {
            const busLine = responseData.buslines[0];

            // 检查是否为地铁线路，地铁数据不保存到数据库
            if (busLine.type === '地铁') {
                console.log('地铁线路，不保存到数据库');
            } else {
            // 存入数据库（异步执行，不阻塞响应）
            if (collection) {
                (async () => {
                    try {
                        // 转义正则表达式特殊字符
                        const escapeRegExp = (string) => {
                            return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                        };

                        // 检查是否已存在（精确匹配线路编号）
                        // 注意：不能使用\b，因为它不支持中文字符
                        // 使用标准化后的线路名称进行检查
                        const existing = await collection.findOne({
                            name: { $regex: `${escapeRegExp(normalizedKeywords)}(路|\\(|$)`, $options: 'i' },
                            city: { $regex: escapeRegExp(city), $options: 'i' }
                        });

                        if (!existing) {
                            // 插入新数据
                            await collection.insertOne({
                                name: busLine.name,
                                polyline: busLine.polyline,
                                bounds: busLine.bounds || '',
                                busstops: busLine.busstops || [],
                                citycode: busLine.citycode || '',
                                city: city,
                                distance: busLine.distance || '0',
                                start_stop: busLine.start_stop || '',
                                end_stop: busLine.end_stop || '',
                                start_time: busLine.start_time || '',
                                end_time: busLine.end_time || '',
                                company: busLine.company || '',
                                createdAt: new Date(),
                                updatedAt: new Date()
                            });
                            console.log('线路数据已保存到数据库');
                        }
                    } catch (saveError) {
                        console.error('保存数据到数据库失败:', saveError.message);
                    }
                })();
            }
            }  // 结束地铁线路判断的else块
        }

        // 返回数据给前端
        res.json(responseData);

    } catch (error) {
        console.error('请求高德地图API失败:', error.message);
        if (error.response) {
            console.error('响应数据:', error.response.data);
        }
        res.status(500).json({
            error: '请求高德地图API失败',
            message: error.message
        });
    }
});

// 获取指定城市的所有公交线路API
app.get('/api/bus/routes', async (req, res) => {
    try {
        const { city } = req.query;

        if (!city) {
            return res.status(400).json({ error: '请提供 city 参数' });
        }

        if (!collection) {
            return res.status(500).json({ error: '数据库未连接' });
        }

        console.log(`查询城市 ${city} 的所有公交线路`);

        // 查询数据库中指定城市的所有线路
        const routes = await collection.find({
            city: { $regex: city, $options: 'i' }
        }).toArray();

        if (routes.length === 0) {
            return res.json({
                status: '0',
                routes: [],
                message: '该城市暂无公交线路数据'
            });
        }

        // 转换数据格式，只返回必要字段
        const routeList = routes.map(route => ({
            id: route._id ? route._id.toString() : '',
            name: route.name,
            distance: route.distance || '0',
            city: route.city
        }));

        // 按里程从大到小排序
        routeList.sort((a, b) => {
            const distA = parseFloat(a.distance) || 0;
            const distB = parseFloat(b.distance) || 0;
            return distB - distA; // 从大到小
        });

        console.log(`找到 ${routeList.length} 条公交线路`);

        res.json({
            status: '1',
            routes: routeList,
            count: routeList.length
        });

    } catch (error) {
        console.error('获取公交线路列表失败:', error.message);
        res.status(500).json({
            error: '获取公交线路列表失败',
            message: error.message
        });
    }
});

app.listen(PORT, () => {
    console.log(`服务器运行在 http://localhost:${PORT}`);
});
