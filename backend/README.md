# 高德地图Web应用后端服务

全屏显示高德地图的Web应用后端服务。

## 安装

1. 安装依赖：
```bash
npm install
```

2. 配置环境变量：
```bash
cp .env.example .env
```

编辑 `.env` 文件，填入你的高德地图API密钥：
```
AMAP_API_KEY=your_api_key_here
AMAP_SECURITY_JS_CODE=your_security_js_code_here
PORT=3000
```

## 获取API密钥

访问 [高德开放平台](https://console.amap.com/dev/key/app) 创建应用并获取API Key和安全密钥。

## 运行

开发模式（自动重启）：
```bash
npm run dev
```

生产模式：
```bash
npm start
```

访问 http://localhost:3001 查看地图。

## 项目结构

```
backend/          # 后端服务文件夹
├── server.js     # Express服务器
├── package.json  # 依赖配置
└── .env.example  # 环境变量示例

../web/           # 前端文件夹
└── index.html    # 前端页面
```

## 功能

- 提供静态页面服务
- 从环境变量读取API密钥并注入到前端页面
- 支持EJS模板引擎
