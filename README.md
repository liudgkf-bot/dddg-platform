# 电工帮 — 变压器/充电桩维护撮合平台

需求方发布维护需求 → 平台智能匹配附近持证电工 → 电工接单 → 上门维修 → 验收结算。

> 当前进度：**W1 可运行代码骨架**（P0 闭环：注册 → 资质审核 → 发布 → 匹配 → 接单 → 状态机 → 结算单生成）
> 架构与开发计划见《变压器充电桩维护平台_系统架构与开发计划.docx》

## 技术栈

| 层 | 技术 |
|---|---|
| 后端 | Node.js 24 + NestJS 11 + Prisma 6 + SQLite（可迁移 MySQL）+ JWT |
| 前端 | Vue 3 + Vite + TypeScript + Vant 4（移动端 H5） |
| 匹配 | 证书技能过滤 + Haversine 距离排序（量级上来后换 Redis GEO） |

## 目录结构

```
platform/
├── backend/          # NestJS API（端口 3000，前缀 /api/v1）
│   ├── prisma/       # schema + migrations + seed（管理员账号）
│   └── src/modules/  # auth / users / demands / matching / orders / admin
├── frontend/         # Vue3 H5（端口 5173，代理 /api → 3000）
│   └── src/views/    # 登录 / 大厅 / 发布 / 详情 / 工单 / 个人中心
└── docs/
    ├── database-design.md   # 数据库设计（ER + 6 表 + 状态机）
    └── api-design.md        # API 接口文档
```

## 快速启动

环境要求：Node.js ≥ 20（本项目在 v24.19.0 验证）。

```powershell
# 1. 后端
cd backend
npm install
npm run migrate      # 建库（backend/prisma/dev.db）
npm run seed         # 植入管理员 13800000000 / Admin@123456
npm run dev          # http://localhost:3000/api/v1

# 2. 前端（另开一个终端）
cd frontend
npm install
npm run dev          # http://localhost:5173
```

浏览器打开 `http://localhost:5173`：
1. 注册一个**电工**账号 → 个人中心提交资质 + 上报位置
2. 注册一个**需求方**账号 → 发布需求（浏览器定位）→ 大厅可见
3. 需求详情页 → 智能匹配列表（距离/信用分）→ 电工点击"接单"
4. 我的工单 → 依次流转：确认上门 → 开始维修 → 提交验收 → 确认完成
5. 管理员（13800000000）审批资质：`POST /api/v1/admin/electricians/:id/approve`

## 常用命令

| 命令 | 位置 | 说明 |
|---|---|---|
| `npm run dev` | backend / frontend | 开发启动 |
| `npm run build` | backend / frontend | 编译验证 |
| `npm run migrate` | backend | prisma migrate dev |
| `npm run seed` | backend | 植入管理员账号 |
| `.\smoke-test.ps1` | 根目录 | 全链路自动化验证（23 项检查） |

## 生产迁移备忘

- SQLite → MySQL：改 `schema.prisma` 的 provider + `DATABASE_URL`，重跑 migrate
- JWT_SECRET：`.env` 中改为强随机值
- 匹配引擎：数据量大后引入 Redis GEO 半径搜索（见架构文档）
- 支付结算、评价信用、消息通知：阶段二（P1，第 7–10 周）
