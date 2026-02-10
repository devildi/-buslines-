require('dotenv').config({ path: '../backend/.env' });
const { MongoClient } = require('mongodb');

async function findBranchLines() {
    const client = new MongoClient(process.env.MONGODB_URL || 'mongodb://127.0.0.1:27017');

    try {
        await client.connect();
        const db = client.db(process.env.MONGODB_DB || 'davinci');
        const collection = db.collection(process.env.MONGODB_COLLECTION || 'bus_routes');

        console.log('🔍 查找数据库中的支线公交线路...');
        console.log('='.repeat(80));

        // 查找包含 "支" 或 "支线" 的线路
        const branchRoutes = await collection.find({
            $or: [
                { name: { $regex: '支', $options: 'i' } },
                { name: { $regex: '支线', $options: 'i' } }
            ]
        }).toArray();

        console.log(`\n找到 ${branchRoutes.length} 条包含"支"的线路:\n`);

        // 按线路名分组统计
        const grouped = {};
        branchRoutes.forEach(route => {
            const name = route.name;
            if (!grouped[name]) {
                grouped[name] = [];
            }
            grouped[name].push(route);
        });

        // 显示结果
        Object.keys(grouped).sort().forEach((name, idx) => {
            const routes = grouped[name];
            console.log(`${idx + 1}. ${name}`);
            console.log(`   数量: ${routes.length} 条`);
            console.log(`   城市: ${routes[0].city || '未设置'}`);
            console.log(`   示例: ${routes[0].start_stop || '(无)'} - ${routes[0].end_stop || '(无)'}`);
            console.log();
        });

        // 分析命名模式
        console.log('='.repeat(80));
        console.log('\n📊 命名模式分析:\n');

        const patterns = {
            'XXX支': [],
            'XXX支线': [],
            'XXX路支线': [],
            'XXX路支': [],
            '其他': []
        };

        Object.keys(grouped).forEach(name => {
            if (/\d+支$/.test(name)) {
                patterns['XXX支'].push(name);
            } else if (/\d+支线$/.test(name)) {
                patterns['XXX支线'].push(name);
            } else if (/\d+路支线$/.test(name)) {
                patterns['XXX路支线'].push(name);
            } else if (/\d+路支$/.test(name)) {
                patterns['XXX路支'].push(name);
            } else {
                patterns['其他'].push(name);
            }
        });

        Object.keys(patterns).forEach(pattern => {
            const list = patterns[pattern];
            if (list.length > 0) {
                console.log(`${pattern}: ${list.length} 条`);
                list.slice(0, 5).forEach(name => {
                    console.log(`  - ${name}`);
                });
                if (list.length > 5) {
                    console.log(`  ... 还有 ${list.length - 5} 条`);
                }
                console.log();
            }
        });

        // 检查特定线路
        console.log('='.repeat(80));
        console.log('\n🎯 检查 "261" 相关线路:\n');

        const routes261 = await collection.find({
            name: { $regex: '261', $options: 'i' }
        }).toArray();

        if (routes261.length > 0) {
            routes261.forEach(route => {
                console.log(`- ${route.name}`);
                console.log(`  city: ${route.city || '未设置'}`);
                console.log(`  start: ${route.start_stop || '(无)'}`);
                console.log(`  end: ${route.end_stop || '(无)'}`);
                console.log();
            });
        } else {
            console.log('未找到包含 "261" 的线路');
        }

        console.log('='.repeat(80));

    } catch (error) {
        console.error('❌ 查询失败:', error.message);
        process.exit(1);
    } finally {
        await client.close();
    }
}

findBranchLines();
