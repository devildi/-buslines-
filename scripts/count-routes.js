require('dotenv').config({ path: '../backend/.env' });
const { MongoClient } = require('mongodb');

async function countRoutes() {
    const client = new MongoClient(process.env.MONGODB_URL || 'mongodb://127.0.0.1:27017');

    try {
        await client.connect();
        const db = client.db(process.env.MONGODB_DB || 'davinci');
        const collection = db.collection(process.env.MONGODB_COLLECTION || 'bus_routes');

        console.log('数据库公交线路统计');
        console.log('='.repeat(60));

        // 总记录数
        const totalCount = await collection.countDocuments();
        console.log(`\n📊 总记录数: ${totalCount} 条`);

        // 按城市统计
        console.log('\n🏙️  按城市统计:');
        console.log('-'.repeat(60));

        const cityStats = await collection.aggregate([
            {
                $group: {
                    _id: '$city',
                    count: { $sum: 1 }
                }
            },
            {
                $sort: { count: -1 }
            }
        ]).toArray();

        if (cityStats.length > 0) {
            cityStats.forEach(stat => {
                const cityName = stat._id || '(未分类)';
                const count = stat.count;
                console.log(`  ${cityName}: ${count} 条`);
            });
        } else {
            console.log('  (无数据)');
        }

        // 按城市代码统计
        console.log('\n📞 按城市代码统计:');
        console.log('-'.repeat(60));

        const citycodeStats = await collection.aggregate([
            {
                $match: { citycode: { $exists: true, $ne: '', $ne: null } }
            },
            {
                $group: {
                    _id: '$citycode',
                    count: { $sum: 1 }
                }
            },
            {
                $sort: { count: -1 }
            }
        ]).toArray();

        if (citycodeStats.length > 0) {
            citycodeStats.forEach(stat => {
                const code = stat._id;
                const count = stat.count;
                console.log(`  ${code}: ${count} 条`);
            });
        } else {
            console.log('  (无数据)');
        }

        // 完整性统计（有 polyline 数据的记录）
        console.log('\n📈 数据完整性:');
        console.log('-'.repeat(60));

        const withPolyline = await collection.countDocuments({
            polyline: { $exists: true, $ne: '', $ne: null }
        });
        const polyPercent = totalCount > 0 ? ((withPolyline/totalCount)*100).toFixed(2) : '0.00';
        console.log(`  有完整路径数据: ${withPolyline} 条 (${polyPercent}%)`);

        const withBusstops = await collection.countDocuments({
            busstops: { $exists: true, $ne: [], $ne: null }
        });
        const busPercent = totalCount > 0 ? ((withBusstops/totalCount)*100).toFixed(2) : '0.00';
        console.log(`  有站点信息: ${withBusstops} 条 (${busPercent}%)`);

        // 最近更新的记录
        console.log('\n🕒 最近添加的记录:');
        console.log('-'.repeat(60));

        const recentRoutes = await collection.find({
            updatedAt: { $exists: true }
        })
        .sort({ updatedAt: -1 })
        .limit(5)
        .toArray();

        if (recentRoutes.length > 0) {
            recentRoutes.forEach((route, index) => {
                const date = route.updatedAt ? new Date(route.updatedAt).toLocaleString('zh-CN') : '未知';
                const name = route.name;
                const city = route.city || '(无城市)';
                console.log(`  ${index + 1}. ${name} - ${city} (${date})`);
            });
        } else {
            console.log('  (无时间戳信息)');
        }

        console.log('\n' + '='.repeat(60));

    } catch (error) {
        console.error('❌ 查询失败:', error.message);
        process.exit(1);
    } finally {
        await client.close();
    }
}

countRoutes();
