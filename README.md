# 多多电工 — 变压器/充电桩维护撮合平台

需求方发布维护需求 → 平台智能匹配附近持证电工 → 电工接单 → 上门维修 → 验收结算。

> 当前进度：**阶段四完成**（上线与运营；里程碑：限流/健康检查/审计日志/手机号脱敏上线，管理端分页/需求恢复上架/孤儿文件清理落地，smoke 153 项全绿 + 并发压测基准）
> 阶段三：智能匹配升级（派单+抢单混合策略、30 分钟响应达成率/匹配率等核心指标）
> 阶段二：支付结算 + 评价信用 + 站内通知（一笔付费交易 + 一次电工提现已跑通）
> 架构与开发计划见《变压器充电桩维护平台_系统架构与开发计划.docx》

## 技术栈

| 层 | 技术 |
|---|---|
| 后端 | Node.js 24 + NestJS 11 + Prisma 6 + SQLite（可迁移 MySQL）+ JWT + @nestjs/schedule |
| 前端 | Vue 3 + Vite + TypeScript + Vant 4（移动端 H5） |
| 匹配 | 匹配 v2 多因子加权（距离 35% / 信用 25% / 响应速度 20% / 负载均衡 20%，权重 env 可配）+ Haversine 距离（量级上来后换 Redis GEO） |
| 派单 | 发布即派单 Top-N → 超时进抢单池 → 管理员催单（懒过期 + 定时清扫 + force-pool 三重转池） |
| 看板 | 三方数据看板：需求方（工单/费用）、电工（收入/评分）、平台（GMV/匹配率/30 分钟响应达成率） |
| 支付 | PaymentProvider 接口 + Mock 模拟（无商户号，接微信/支付宝仅需换实现） |
| 运营 | 内存限流（全局 + 认证接口分桶）/ 健康检查 / 管理操作审计日志 / 手机号隐私脱敏（阶段四） |

## 目录结构

```
platform/
├── backend/          # NestJS API（端口 3000，前缀 /api/v1）+ Dockerfile（两阶段镜像）
│   ├── prisma/       # schema + migrations + seed（管理员账号）
│   └── src/modules/  # auth / users / demands / matching / orders / admin
│                     # + settlements / withdrawals / reviews / notifications（阶段二）
│                     # + matching v2 多因子 / dispatches 派单 / stats 看板（阶段三）
│                     # + audit 审计 / health 健康检查 / throttler 限流（阶段四）
├── frontend/         # Vue3 H5（端口 5173，代理 /api → 3000）+ Dockerfile / nginx.conf
│   └── src/views/    # 登录 / 大厅 / 发布 / 详情 / 工单 / 个人中心
│                     # + 消息 / 钱包 / 管理端(提现/评价)（阶段二）
│                     # + 大厅派单区/抢单徽标 / 数据中心 Dashboard（阶段三）
├── docker-compose.yml # 容器编排：migrate → backend → nginx + dbdata/uploads 命名卷
├── .env.example       # compose 环境变量模板（cp 为 .env 后填 JWT_SECRET）
├── scripts/
│   └── load-test.mjs   # 并发压测基准（阶段四：大厅/匹配/发布/看板，输出 RPS+p50/p95/p99）
└── docs/
    ├── database-design.md   # 数据库设计（ER + 10 表 + 派单状态机 + 索引清单 + 信用分/余额公式）
    ├── api-design.md        # API 接口文档（v3.1）
    ├── 部署指导书.md         # 生产部署指南（systemd 裸机 / Docker §13 / 环境变量 / 备份回滚 / 限制与排查）
    └── 功能说明书/           # 阶段一~四全部功能说明书归档（12 份，索引入口 00-归档说明与索引.md）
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
1. 注册一个**电工**账号 → 个人中心提交资质（含证书照片）+ 上报位置 → 管理员审核通过
2. 注册一个**需求方**账号 → 发布需求（浏览器定位 / 地址解析，可上传故障照片）
3. 发布后平台自动**派单**给 Top-N 匹配电工（大厅顶部「派单给我」区可接单/拒绝）→ 超时自动进**抢单池**（人人可抢）
4. 需求详情页 → 智能匹配列表（综合分/距离/信用/响应速度/近期接单量）→ 接单
5. 我的工单 → 依次流转：确认上门 → 开始维修 → 提交验收 → 确认完成
6. 完成后双方可**互评**（影响信用分与匹配排序）→ 需求方到**钱包**支付账单（当前为模拟支付）
7. 电工到**钱包**申请提现 → 管理员在 `/admin` 提现监管中审批打款/驳回
8. **数据中心**（个人中心 → 数据中心）：需求方看工单/累计支付，电工看收入/信用/完成率
9. 全程**消息通知**（个人中心 → 消息通知）：接单提醒/状态流转/结算到账/提现结果/派单/转池
10. **管理员**（13800000000 / Admin@123456）登录自动进入管理后台 `/admin`：资质审核、需求监管（催单转池/下架/恢复上架）、订单监管、提现监管、评价监管（差评申诉删除）、操作审计日志、数据看板（GMV/匹配率/30 分钟响应达成率等平台指标）

> 地址解析（高德地理编码）为可选项：配置 `AMAP_KEY`（高德开放平台「Web服务」类型 Key；裸机部署在 `backend/.env`，Docker 部署在根 `.env`）后可用；未配置时自动降级为浏览器定位/发布页手动坐标。

### Docker 部署（推荐，生产形态）

```powershell
Copy-Item .env.example .env   # 编辑 .env：JWT_SECRET 必填（强随机值），可选 SEED_ADMIN_PASSWORD
docker compose up -d --build
```

浏览器打开 `http://localhost`（端口由 `.env` 的 `WEB_PORT` 控制，默认 80）。容器拓扑：migrate（迁移+seed）→ backend（API，仅内网）→ nginx（前端静态 + 反代 + 上传直出），数据在 `dbdata`/`uploads` 命名卷。完整说明（前置条件/备份恢复/升级/搬服务器/排障）见 [docs/部署指导书.md §13](docs/部署指导书.md)。**部署到云服务器**（国内镜像加速/代码上传/HTTPS/备份/更新流程）见 [docs/云服务器部署指南.md](docs/云服务器部署指南.md)。

## 环境变量（backend/.env，阶段三/四新增部分）

| 变量 | 默认 | 说明 |
|---|---|---|
| `DISPATCH_TOP_N` | 3 | 发布需求时派单候选数 |
| `DISPATCH_TIMEOUT_MINUTES` | 30 | 派单响应超时（分钟），超时转抢单池 |
| `DISPATCH_SCAN_SECONDS` | 30 | 超时派单定时清扫间隔（秒，兜底） |
| `MATCH_W_DISTANCE` | 0.35 | 匹配权重：距离 |
| `MATCH_W_CREDIT` | 0.25 | 匹配权重：信用 |
| `MATCH_W_RESPONSE` | 0.2 | 匹配权重：响应速度 |
| `MATCH_W_LOAD` | 0.2 | 匹配权重：负载均衡（权重自动归一化） |
| `THROTTLE_TTL_SECONDS` | 60 | 全局限流窗口（秒） |
| `THROTTLE_LIMIT` | 100 | 全局限流：每窗口每 IP 请求数（内存版，重启清零） |
| `AUTH_THROTTLE_TTL_MS` | 60000 | 认证接口限流窗口（毫秒，login/register 各自独立分桶） |
| `AUTH_THROTTLE_LIMIT` | 10 | 认证接口限流：每窗口每 IP 次数，超限 429 |

## 常用命令

| 命令 | 位置 | 说明 |
|---|---|---|
| `npm run dev` | backend / frontend | 开发启动 |
| `npm run build` | backend / frontend | 编译验证 |
| `npm run migrate` | backend | prisma migrate dev |
| `npm run seed` | backend | 植入管理员账号 |
| `.\smoke-test.ps1` | 根目录 | 全链路自动化验证（153 项检查） |
| `node scripts/load-test.mjs` | 根目录 | 并发压测基准（`--url --concurrency --duration`） |

> ⚠️ **smoke 会重置数据库**（删除 dev.db 后重建 + seed），并以测试派单参数启动后端
> （`DISPATCH_TOP_N=1` / `DISPATCH_TIMEOUT_MINUTES=1` / `DISPATCH_SCAN_SECONDS=15`，保证派单/转池断言确定性；
> 另有 `THROTTLE_LIMIT=1000` / `AUTH_THROTTLE_LIMIT=10` 等测试限流参数保证 429 断言确定性）。
> 跑完后如需恢复默认参数，重启后端（`cd backend; npm run dev`）即可。
>
> **压测基准**：一次性环境专用（会注册测试账号并产生压测数据）。后端以 `THROTTLE_LIMIT=10000` 启动避免误触限流：
> `cd backend; $env:THROTTLE_LIMIT='10000'; npm run dev`，另开终端
> `node scripts/load-test.mjs --concurrency 10 --duration 20`。
> 报告按端点输出 requests/ok/fail/RPS/p50/p95/p99；SQLite 单文件库并发写会现 `SQLITE_BUSY`（预期内，读路径为准）。

## 生产迁移备忘

- SQLite → MySQL：改 `schema.prisma` 的 provider + `DATABASE_URL`，重跑 migrate
- JWT_SECRET：`.env` 中改为强随机值
- 匹配引擎：数据量大后引入 Redis GEO 半径搜索（见架构文档）
- 上传文件：当前本地磁盘 `backend/uploads/`（git 忽略），生产换对象存储 + 签名 URL
- **支付网关**：当前 Mock（paymentMethod=MOCK），接微信/支付宝商户号时实现 `PaymentProvider` 接口并在 SettlementsModule 替换注入
- **提现打款**：当前仅记账（线下打款），生产接微信/支付宝商家转账
- **通知渠道**：当前仅站内信，生产接短信/微信服务号推送
- **提现互斥**：当前进程内锁（单实例够用），多实例部署换分布式锁
- **限流**：当前内存版 Throttler（单实例够用），多实例部署换 Redis 存储
- **审计日志**：随业务同事务写入 audit_logs 表，管理端「操作日志」页可查，长期留存建议归档策略
- **完整部署步骤**：见 [docs/部署指导书.md](docs/部署指导书.md)（部署拓扑 / 后端 systemd / 前端 Nginx / 环境变量表 / 备份回滚 / 已知限制与排查 / SQLite→MySQL 路线）
