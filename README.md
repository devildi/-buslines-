# 公交线路查询系统

基于高德地图API的公交线路查询Web应用，支持线路搜索、地图显示、数据缓存等功能。

## 项目结构

```
buslines/
├── web/            # 前端文件夹
│   └── index.html  # 前端页面
│
├── backend/        # 后端服务文件夹
│   ├── server.js          # Express服务器
│   ├── route-normalizer.js # 线路名称标准化模块
│   ├── package.json       # 依赖配置
│   ├── .env.example       # 环境变量示例
│   └── .gitignore         # Git忽略文件
│
├── scripts/        # 工具脚本
│   ├── check.js           # 数据库完整性检查
│   ├── count-routes.js    # 统计数据库线路
│   ├── test-match.js      # 测试匹配规则
│   └── test-normalizer.js # 测试标准化函数
│
├── data/           # 数据源
│   └── shenyang.json     # 沈阳公交线路数据
│
└── docs/           # 文档
    └── ROUTE_NORMALIZATION.md # 线路名称标准化说明
```

## 快速开始

1. **安装后端依赖**：
```bash
cd backend
npm install
```

2. **配置环境变量**：
```bash
cp .env.example .env
```

编辑 `.env` 文件，填入你的高德地图API密钥。

3. **启动后端服务**：
```bash
npm start
```

4. **访问应用**：
打开浏览器访问 http://localhost:3000

## 获取API密钥

访问 [高德开放平台](https://console.amap.com/dev/key/app) 创建应用并获取API Key和安全密钥。

## 功能特性

### 核心功能
- **公交线路查询**：支持线路名称搜索（如"123"、"观光一线"）
- **地图可视化**：在地图上显示线路路径、站点标记
- **数据缓存**：优先使用本地数据库，提升查询速度
- **多城市支持**：支持沈阳、北京、上海等12个城市
- **线路列表**：查看指定城市所有公交线路（按里程排序）

### 地图功能
- 全屏显示高德地图
- 支持地图缩放、拖拽等交互
- 线路路径绘制（折线）
- 站点标记（圆形+文字标签）
- 起终点标记（特殊图标）
- 自动调整视野适应线路
- 悬浮按钮快速复位视图

### 数据处理
- **智能匹配**：自动标准化线路名称
- **中文支持**：完美支持全中文线路名（如"观光一线"）
- **支线识别**：自动转换支线线路格式（如"261支" → "261路支线"）
- **数据完整性检查**：工具脚本检查数据库缺失线路

## 线路搜索匹配规则

### 基本匹配

系统使用前缀匹配 + 边界控制的规则：

```
规则: 关键字 + (路 或 ( 或 字符串结尾)
正则: /关键字(路|\\(|$)/i
```

**示例**：
- 输入 `123` → 匹配 `123路`、`123(`、`123`
- 输入 `123` → 不匹配 `1234路`、`2123路`
- 输入 `观光一线` → 匹配 `观光一线`、`观光一路`
- 输入 `地铁1号线` → 匹配 `地铁1号线(`、`地铁1号线`

### 城市匹配

**后端API**：简单包含匹配
```javascript
city: { $regex: '沈阳', $options: 'i' }
```

**check.js脚本**：联合搜索（满足任一即可）
```javascript
$or: [
    { city: /沈阳/i },      // city字段包含"沈阳"
    { citycode: "024" },    // citycode字段等于"024"
    { city: /024/i }        // city字段包含"024"
]
```

### 支线线路标准化

自动将用户的输入转换为标准格式：

| 用户输入 | 标准化后 | 示例 |
|---------|---------|------|
| `261支` | `261路支线` | ✅ 自动转换 |
| `261支线` | `261路支线` | ✅ 自动转换 |
| `109支` | `109路支线` | ✅ 自动转换 |
| `116路支` | `116路支线` | ✅ 自动转换 |
| `123路` | `123路` | ✅ 保持不变 |

**工作流程**：
1. 用户输入 `261支`
2. 后端转换为 `261路支线`
3. 查询数据库和高德API
4. 返回结果

详见：[docs/ROUTE_NORMALIZATION.md](docs/ROUTE_NORMALIZATION.md)

## 工具脚本

### check.js - 数据库完整性检查

检查数据源中的线路是否都在数据库中。

```bash
cd scripts
node check.js --city 沈阳   # 使用城市名称
node check.js -c 024          # 使用区号
```

**功能**：
- 遍历数据源文件
- 检查每条线路是否在数据库中
- 生成缺失线路报告
- 支持城市名称和区号输入

### count-routes.js - 统计数据库信息

查看数据库中的线路统计信息。

```bash
cd scripts
node count-routes.js
```

**输出**：
- 总记录数
- 按城市分组统计
- 按城市代码统计
- 数据完整性分析

### test-match.js - 测试匹配规则

测试不同的输入如何与数据库记录匹配。

```bash
cd scripts
node test-match.js
```

**功能**：
- 测试实际数据库查询
- 显示匹配过程
- 展示相似记录

### find-branch-lines.js - 查找支线线路

查找数据库中所有的支线公交线路。

```bash
cd scripts
node find-branch-lines.js
```

**输出**：
- 所有包含"支"的线路
- 命名模式分析
- 特定线路查询

## 开发模式

在backend目录下运行：
```bash
npm run dev
```

服务会自动重启，方便开发调试。

## API端点

### 查询公交线路

```
GET /api/bus/lines
```

**参数**：
- `keywords` (必需): 线路名称，如"123"、"观光一线"、"261支"
- `city` (可选): 城市名称，默认"沈阳"
- `page` (可选): 页码，默认"1"
- `offset` (可选): 每页数量，默认"20"
- `extensions` (可选): 返回数据详细程度，"base"或"all"，默认"base"

**示例**：
```bash
# 查询123路
curl "http://localhost:3000/api/bus/lines?keywords=123&city=沈阳"

# 查询支线线路（会自动标准化）
curl "http://localhost:3000/api/bus/lines?keywords=261支&city=沈阳"

# 查询全中文线路
curl "http://localhost:3000/api/bus/lines?keywords=观光一线&city=沈阳&extensions=all"
```

**响应**：
```json
{
  "status": "1",
  "info": "OK",
  "buslines": [{
    "id": "...",
    "name": "123路(五十中学--腾飞一街揽军路)",
    "polyline": "...",
    "busstops": [...],
    "distance": "15128",
    "start_stop": "五十中学",
    "end_stop": "腾飞一街揽军路"
  }],
  "source": "database"  // 或 "api"
}
```

### 获取城市所有线路

```
GET /api/bus/routes
```

**参数**：
- `city` (必需): 城市名称

**示例**：
```bash
curl "http://localhost:3000/api/bus/routes?city=沈阳"
```

**响应**：
```json
{
  "status": "1",
  "routes": [
    { "id": "...", "name": "123路", "distance": "15.128", "city": "沈阳市" },
    { "id": "...", "name": "观光一线", "distance": "34.253", "city": "沈阳市" }
  ],
  "count": 297
}
```

## 常见问题

### Q: 为什么搜索 "观光一线" 找不到？

A: 这个问题已修复！之前使用的 `\b` 边界符不支持中文，现在已移除。如果仍有问题，请检查：
1. 城市是否正确
2. 数据库中是否存在该线路
3. 使用 `scripts/test-match.js` 测试匹配规则

### Q: 支线线路如何搜索？

A: 可以直接输入简写：
- `261支` 或 `261支线` → 自动转换为 `261路支线`
- `109支` → 自动转换为 `109路支线`

### Q: 如何查看数据库中有哪些线路？

A: 使用统计脚本：
```bash
cd scripts
node count-routes.js
```

### Q: 如何检查数据完整性？

A: 使用检查脚本：
```bash
cd scripts
node check.js --city 沈阳
```

会生成 `missing_routes_沈阳.json` 报告文件。

### Q: 数据来源是什么？

A: 系统优先使用本地数据库，如果数据库中没有，会调用高德地图API获取数据，并自动保存到数据库。

## 技术栈

- **前端**：HTML + CSS + Vanilla JavaScript
- **后端**：Node.js + Express
- **数据库**：MongoDB
- **地图**：高德地图API v2.0
- **HTTP客户端**：Axios

## 数据库结构

**bus_routes 集合**：

```javascript
{
  _id: ObjectId,
  name: "123路(五十中学--腾飞一街揽军路)",
  polyline: "经度1,纬度1;经度2,纬度2;...",
  bounds: "经度1,纬度1;经度2,纬度2",
  busstops: [
    { name: "五十中学", location: "经度,纬度" },
    { name: "下一站", location: "经度,纬度" }
  ],
  distance: "15128",  // 单位：米
  citycode: "024",
  city: "沈阳市",
  start_stop: "五十中学",
  end_stop: "腾飞一街揽军路",
  company: "客运集团",
  createdAt: Date,
  updatedAt: Date
}
```

## 相关文档

- [docs/ROUTE_NORMALIZATION.md](docs/ROUTE_NORMALIZATION.md) - 线路名称标准化详细说明
- [scripts/README.md](scripts/README.md) - 工具脚本使用说明
- [backend/README.md](backend/README.md) - 后端服务说明

## License

MIT
