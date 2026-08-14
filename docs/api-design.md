# API 接口设计文档（阶段四）

> 版本：v3.1 ｜ 更新日期：2026-08-14
> 全局前缀：`/api/v1` ｜ 认证方式：JWT Bearer（`Authorization: Bearer <token>`，有效期 7 天）
> 除标注 `[公开]` 外均需登录；`[角色]` 标注的接口由 RolesGuard 限制角色，越权返回 403

## 1. 通用约定

- 请求体 JSON，`Content-Type: application/json`；ValidationPipe 开启 whitelist + transform
- 成功响应直接返回数据对象（不带统一包裹层）；错误返回 `{ statusCode, message, error }`
- 管理端列表接口（2.7）统一分页响应 `{ list, total, page, pageSize }`（`?page=` 默认 1，`?pageSize=` 默认 20、上限 100，越界 400）；用户侧列表暂为全量（大厅等量级上来后加 cursor 分页）
- 全局限流（阶段四）：默认 100 次/分钟/IP（内存版 Throttler，重启清零），超限返回 429；login 与 register 各自独立收紧（默认 10 次/分钟）

## 2. 接口清单

### 2.1 认证 auth

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /auth/register | [公开] | 注册（同时可选建电工资质档案草稿） |
| POST | /auth/login | [公开] | 登录，返回 accessToken + user |

**POST /auth/register**
```json
{ "phone": "13912345678", "password": "Pass@123456", "name": "张师傅", "role": "ELECTRICIAN" }
```
校验：phone 匹配 `/^1[3-9]\d{9}$/`；role ∈ CUSTOMER | ELECTRICIAN；手机号已注册返回 409。
响应：`{ accessToken, user: { id, phone, name, role } }`

**POST /auth/login** → 同注册响应；密码错误 401。

**限流（阶段四）**：全局默认 100 次/分钟/IP（env `THROTTLE_TTL_SECONDS`/`THROTTLE_LIMIT`，内存版 Throttler，重启清零）；login 与 register 各自独立分桶收紧（env `AUTH_THROTTLE_LIMIT`/`AUTH_THROTTLE_TTL_MS`，默认 10 次/分钟），超限返回 429。

### 2.2 用户 users

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /users/me | 登录 | 当前用户信息（含电工资质档案） |
| PUT | /users/me/electrician-profile | [ELECTRICIAN] | 提交/更新资质档案（重新提交后状态重置为 PENDING） |
| POST | /users/me/location | [ELECTRICIAN] | 上报当前位置（匹配引擎输入） |

**PUT /users/me/electrician-profile**
```json
{ "certNo": "EP-2026-0001", "certType": "CHARGING_PILE", "skills": "充电桩维修,急修,故障诊断" }
```
certType ∈ TRANSFORMER | CHARGING_PILE | BOTH。非电工角色调用返回 403。

**POST /users/me/location** → `{ "lat": 30.2741, "lng": 120.1551 }`

### 2.3 需求 demands

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /demands | [CUSTOMER] | 发布需求（自动匹配并派单 Top-N，见 2.4） |
| PUT | /demands/:id | [CUSTOMER] | 编辑需求（仅发布者本人、仅 OPEN 态，全部字段可选） |
| GET | /demands | 登录 | 需求大厅（仅 OPEN 状态；`?deviceType=` 筛选；含派单状态） |
| GET | /demands/:id | 登录 | 详情（含发布人、当前工单；触发派单懒过期检查） |
| POST | /demands/:id/cancel | [CUSTOMER] | 撤销（仅发布者本人，仅 OPEN 态；同步失效 PENDING 派单） |
| GET | /demands/:id/match | 登录 | 智能匹配候选电工（v2 多因子） |

**POST /demands**
```json
{
  "deviceType": "CHARGING_PILE",
  "title": "园区3号充电桩无法充电",
  "description": "插枪后无电流，屏幕报错 E-02",
  "address": "杭州市西湖区XX园区",
  "lat": 30.2741, "lng": 120.1551,
  "budget": 500, "deadline": "2026-08-16"
}
```
budget / deadline 选填；lat/lng 必填（前端浏览器定位获取）。
创建后需求进入派单流程（阶段三）：匹配 Top-N 电工并建立派单，`poolStatus=DISPATCHING`；
无候选电工时直接进抢单池（`IN_POOL`）。

**需求对象新增字段（阶段三）**：
- `poolStatus`：`DISPATCHING` 派单中（仅被派单电工可接）/ `IN_POOL` 抢单池（人人可接）
- `openPoolAt`：转入抢单池时间（DISPATCHING 时为 null）

**GET /demands/:id/match** 响应：
```json
{
  "demandId": 1,
  "deviceType": "CHARGING_PILE",
  "address": "杭州市西湖区XX园区",
  "poolStatus": "DISPATCHING",
  "candidateCount": 3,
  "candidates": [
    {
      "electricianId": 7, "name": "张师傅", "phone": "139****5678",
      "certType": "CHARGING_PILE", "skills": "充电桩维修,急修",
      "creditScore": 100, "distanceKm": 2.83,
      "score": 88.75, "responseMinutes": 12.5, "recentOrders": 2
    }
  ]
}
```
匹配规则（v2，阶段三）：
1. 技能过滤：证书类型覆盖设备类型（TRANSFORMER 需求匹配 TRANSFORMER/BOTH 电工，充电桩同理）+ 档案已 APPROVED
2. 仅已有位置的电工参与；按 Haversine 距离计算 `distanceKm`
3. 多因子加权综合分（env 权重自动归一化）：

```
score = w1×距离分 + w2×信用分 + w3×响应速度分 + w4×负载均衡分
  距离分：≤5km=100 / ≤10km=70 / ≤20km=40 / 否则 0
  信用分：评价体系信用分原值（0-100）
  响应速度分：历史工单 (acceptedAt − 需求发布时间) 均值分钟，clamp(100−均值, 0, 100)；无历史默认按 30 分钟计
  负载分：近 14 天活跃工单数 n → max(0, 100 − n×20)
  默认权重：w1=0.35 / w2=0.25 / w3=0.2 / w4=0.2（MATCH_W_DISTANCE/CREDIT/RESPONSE/LOAD）
```
4. 按综合分降序（同分按距离近、信用高排序），最多 20 条

### 2.4 派单 dispatches（阶段三新增）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /dispatches/mine | [ELECTRICIAN] | 我的待响应派单（PENDING，含需求摘要） |
| POST | /dispatches/:id/reject | [ELECTRICIAN] | 拒绝派单（仅本人 PENDING → REJECTED） |

**派单-抢单混合策略**：
1. 需求发布时匹配 Top-N（env `DISPATCH_TOP_N`，默认 3）建 PENDING 派单，通知被派电工（`DEMAND_DISPATCHED`）；此阶段需求 `poolStatus=DISPATCHING`
2. 被派电工接单 → 需求 ACCEPTED，本派单 ACCEPTED、同需求其余 PENDING 全部 EXPIRED
3. 被派电工拒绝（或超时）→ 派单 REJECTED/EXPIRED
4. 超时（env `DISPATCH_TIMEOUT_MINUTES`，默认 30 分钟）转抢单池：全部 PENDING → EXPIRED、需求 `IN_POOL` + `openPoolAt`、通知其余候选（Top-10 减已派单者，`DEMAND_IN_POOL`）
5. 转池三重机制：**懒过期**（查看需求时触发，主）+ **定时清扫**（后台扫描，env `DISPATCH_SCAN_SECONDS`，兜底）+ **管理员催单**（见 2.7 force-pool）

### 2.5 工单 orders

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /orders/:demandId/accept | [ELECTRICIAN] | 接单 |
| POST | /orders/:id/status | 工单双方 | 状态流转（体：`{ "status": "ON_SITE" }`） |
| GET | /orders/mine | 登录 | 我的工单（需求方=我发布的；电工=我接的） |

**接单校验**（任一不满足返回 400）：需求 OPEN、非本人发布、档案 APPROVED、证书类型匹配、该电工在该需求上无未取消工单。
接单在事务中完成：创建订单 + 需求置为 ACCEPTED + 收尾派单状态（见 2.4）。
**派单阶段（DISPATCHING）额外限制（阶段三）**：仅被派单且派单仍 PENDING 的电工可接，否则 400「需求派单中，仅被派单电工可接」；
**抢单池阶段（IN_POOL）**：任意匹配电工可接（v1 行为）。
需求状态守卫用条件更新实现：事务内 `updateMany(where: { id, status: OPEN })` 影响行数为 0 即抛 400（并发安全）。

**状态机**：`ACCEPTED → ON_SITE → REPAIRING → AWAITING_ACCEPTANCE → COMPLETED`，任意中间态 → CANCELLED。非法流转 400。到达 COMPLETED 时自动生成结算单（金额取需求预算，佣金 10%）。

### 2.6 数据看板 stats（阶段三新增）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /stats/mine | 登录 | 我的数据中心（按角色返回需求方/电工口径） |

**需求方**响应：
```json
{
  "role": "CUSTOMER",
  "orders": { "total": 6, "inProgress": 2, "completed": 3 },
  "paidAmount": 1000
}
```
`paidAmount` = Σ 已支付结算单金额。

**电工**响应：
```json
{
  "role": "ELECTRICIAN",
  "income": { "earned": 900, "balance": 450 },
  "credit": { "creditScore": 100, "avgRating": 4.5 },
  "orders": { "total": 5, "completed": 3, "completionRate": 60 }
}
```
`earned` = Σ 已支付 `electricianAmount`；`balance` = 可提现余额（与钱包同口径）；
`completionRate` = 已完成 ÷ 总接单（百分比，1 位小数）；`avgRating` 无评价时为 null。

### 2.7 管理后台 admin

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /admin/electricians/pending | [ADMIN] | 待审核电工列表 |
| POST | /admin/electricians/:id/approve | [ADMIN] | 通过资质（记录 verifiedAt，通知电工） |
| POST | /admin/electricians/:id/reject | [ADMIN] | 驳回资质（通知电工） |
| GET | /admin/demands | [ADMIN] | 需求监管（全状态；`?status=` 筛选） |
| POST | /admin/demands/:id/offline | [ADMIN] | 下架需求（仅 OPEN → OFFLINE，大厅不再展示；同步失效 PENDING 派单） |
| POST | /admin/demands/:id/force-pool | [ADMIN] | 催单转池（阶段三：OPEN+DISPATCHING → 立即转抢单池） |
| GET | /admin/orders | [ADMIN] | 订单监管（全量工单） |
| GET | /admin/withdrawals | [ADMIN] | 提现监管（`?status=REQUESTED\|PAID\|REJECTED` 筛选） |
| POST | /admin/withdrawals/:id/approve | [ADMIN] | 提现通过打款（挂载结算单） |
| POST | /admin/withdrawals/:id/reject | [ADMIN] | 提现驳回（体：`{ "note": "原因" }` 选填，余额自动释放） |
| GET | /admin/reviews | [ADMIN] | 评价监管（全量，恶意差评申诉入口） |
| DELETE | /admin/reviews/:id | [ADMIN] | 删除评价并重算被评价方信用分 |
| POST | /admin/demands/:id/restore | [ADMIN] | 恢复上架（阶段四：仅 OFFLINE → OPEN，直接进抢单池） |
| GET | /admin/audit-logs | [ADMIN] | 管理操作审计日志（阶段四：`?page&pageSize&action&adminId`） |
| POST | /admin/uploads/cleanup | [ADMIN] | 孤儿上传文件清理（阶段四，见 2.8） |
| GET | /admin/stats | [ADMIN] | 数据看板（原字段 + 平台核心指标） |

**管理端列表分页（阶段四）**：`pending / demands / orders / withdrawals / reviews / audit-logs` 六个 GET 列表统一响应
`{ "list": [...], "total": 9, "page": 1, "pageSize": 20 }`，支持 `?page=&pageSize=`（上限 100）；demands/withdrawals 额外支持 `?status=` 筛选，audit-logs 额外支持 `?action=&adminId=`。

**管理操作审计（阶段四）**：以下操作成功后同事务写入审计日志（仅成功操作落库）：
资质通过/驳回（PROFILE_APPROVE/REJECT）、需求下架/催单转池/恢复上架（DEMAND_OFFLINE/FORCE_POOL/RESTORE）、提现打款/驳回（WITHDRAWAL_APPROVE/REJECT）、删除评价（REVIEW_DELETE）、孤儿文件清理（UPLOADS_CLEANUP）。
日志含 `adminId / action / targetType / targetId / detail / createdAt`，列表返回操作人姓名。

**GET /admin/stats** 响应（阶段三扩展，原字段全保留）：
```json
{
  "users": 5, "electricians": 2, "pendingProfiles": 0,
  "demands": { "total": 9, "open": 3, "completed": 3 },
  "orders": { "total": 6, "completed": 3 },
  "settlements": { "amount": 1000, "commission": 100 },
  "withdrawals": { "pending": 1, "paidTotal": 450 },
  "platform": {
    "gmv": 1000,
    "commission": 100,
    "matchRate": 75,
    "responseWithin30Rate": 66.7,
    "avgAcceptMinutes": 18.2,
    "avgDispatchResponseMinutes": 2.5
  }
}
```
平台核心指标口径（阶段三里程碑）：
- `gmv` = Σ 已支付结算单金额；`commission` = Σ 已支付平台佣金
- `matchRate` = 有工单的需求数 ÷ 活跃需求数（非 CANCELLED/OFFLINE，百分比）
- `responseWithin30Rate` = (接单时间 − 需求发布时间) ≤ 30 分钟的工单占比（百分比）
- `avgAcceptMinutes` = (接单时间 − 需求发布时间) 均值；`avgDispatchResponseMinutes` = (接单时间 − 派单时间) 均值（无派单数据时两者为 null）

管理员 seed 账号：`13800000000 / Admin@123456`（`backend` 下执行 `npm run seed`）。

### 2.8 文件上传 uploads

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /uploads | 登录 | 上传图片（multipart/form-data，字段名 `file`） |

约束：仅 `image/*`、≤5MB；响应 `{ "url": "/uploads/<uuid>.png" }`（扩展名按 mimetype 映射，规避中文文件名乱码）。
文件落盘 `backend/uploads/`（git 忽略），经 `/uploads/` 静态路径直接访问（演示环境无鉴权，生产需收敛为私有桶 + 签名 URL）。

**孤儿文件清理（阶段四）**：`POST /admin/uploads/cleanup` 手动清理未被任何需求照片/证书照片引用的文件；
引用集 = `demands.photos` 逗号拆分 + `profiles.certPhoto` 文件名。响应
`{ "scanned": 3, "referenced": 1, "orphans": 2, "deleted": 1, "freedBytes": 2048, "skippedFresh": 1 }`——
距上次修改不足 24 小时的文件计入 `skippedFresh` 跳过（宽限并发上传竞态）。

### 2.9 LBS 地理编码 lbs

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /lbs/geocode | 登录 | 高德地址文本 → 经纬度 |

请求 `{ "address": "深圳市南山区科技园" }` → 响应 `{ lat, lng, formattedAddress }`。
需在 `backend/.env` 配置 `AMAP_KEY`（高德开放平台 **Web服务** 类型 Key，Web端/JS API Key 不可用）；未配置时返回 503，前端提示改用浏览器定位。

### 2.10 结算支付 settlements（阶段二）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /settlements/mine | 登录 | 我的账单（需求方=可支付账单；电工=所得，含工单标题） |
| POST | /settlements/:id/pay | [CUSTOMER] | 支付账单（幂等：重复支付 400） |

支付调用 `PaymentProvider` 接口，当前 Mock 实现（paymentMethod=MOCK，无真实扣款）。
0 元面议单在工单完成时直接置 PAID（无支付环节）。支付成功后通知电工到账。

### 2.11 提现 withdrawals（阶段二）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /withdrawals/mine | [ELECTRICIAN] | 响应 `{ balance, list }`（可提现余额 + 提现记录） |
| POST | /withdrawals/mine | [ELECTRICIAN] | 申请提现（体 `{ "amount": 100 }` 选填，缺省=全额） |

余额公式：Σ 已支付未挂提现单所得 − Σ 待审核提现金额；超额申请 400。
防超提：进程内互斥队列 + 事务内重校验余额。审核由管理端 approve/reject 完成。

### 2.12 评价 reviews（阶段二）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /orders/:orderId/reviews | 工单双方 | 提交评价（体：`{ "score": 4, "comment": "..." }`，score 1-5） |
| GET | /orders/:orderId/reviews | 登录 | 工单评价列表 |

校验：仅 COMPLETED 工单、仅双方可评、同一人同一工单仅一次（重复 400）、无关用户 403。
创建/删除评价与信用分重算同事务（信用分 = 平均分 × 20，无评价 = 100）。

### 2.13 站内通知 notifications（阶段二）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /notifications | 登录 | 响应 `{ list, unread }`（最近 50 条 + 未读数） |
| POST | /notifications/read-all | 登录 | 全部标记已读 |
| POST | /notifications/:id/read | 登录 | 单条标记已读 |

通知由业务事件同事务写入：接单（ORDER_ACCEPTED）、状态流转（ORDER_STATUS）、完成（ORDER_COMPLETED）、结算到账（SETTLEMENT_PAID）、提现（WITHDRAWAL_*）、评价（REVIEW_RECEIVED）、资质审核（PROFILE_*）、派单（DEMAND_DISPATCHED，阶段三）、转池（DEMAND_IN_POOL，阶段三）。

### 2.14 健康检查 health（阶段四新增）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /health | [公开] | 存活/就绪探测（免鉴权，DB 连通性探活） |

响应：`{ "status": "ok", "uptime": 1234.56, "version": "v3.1.0", "timestamp": "2026-08-14T08:00:00.000Z" }`；
数据库探活失败返回 503。供部署探针 / 负载均衡健康检查使用。

### 2.15 手机号隐私脱敏（阶段四）

| 场景 | 规则 |
|---|---|
| 需求大厅 / 需求详情匹配候选 | 所有手机号掩码：`138****5678` |
| 需求详情（发布人、工单电工） | **发布者本人**或**该需求未取消工单的电工**可看完整号，其余用户掩码 |
| orders/mine（电工侧） | `demand.customer.phone` 完整号（修复电工接单后拿不到联系方式的缺陷） |
| orders/mine（需求方侧） | `electrician.phone` 完整号 |
| 管理后台 | 完整号（监管需要，不走脱敏） |

脱敏在后端统一完成，前端不再二次处理（前端 maskPhone 幂等兜底）。

## 3. 错误码约定

| HTTP | 场景 |
|---|---|
| 400 | 参数校验失败 / 状态机非法流转 / 接单前置条件不满足（含「派单中仅被派单电工可接」）/ 派单已处理 |
| 401 | 未登录 / token 失效（前端拦截器自动跳登录页） |
| 403 | 角色权限不足（如需求方接单、非本人撤销需求、处理他人派单） |
| 404 | 资源不存在 |
| 409 | 手机号已注册 |
| 429 | 触发限流（超全局 100 次/分钟/IP 或认证接口配额，稍后重试） |
| 503 | 外部服务不可用（如地理编码未配置 AMAP_KEY / 健康检查数据库探活失败） |

## 4. 联调说明

- 前端经 Vite 代理访问：`http://localhost:5173/api/v1/*` → `http://localhost:3000/api/v1/*`，开发环境无跨域问题
- 全链路自动化验证脚本：`smoke-test.ps1`（153 项检查点：注册→资质审批→发布→匹配 v2→派单→接单→状态机→结算 + 上传/编辑/管理后台/地理编码 + 支付/提现/评价信用分/通知 + 派单抢单/超时转池/三方看板 + 限流 429/健康检查/手机号脱敏/审计日志/管理端分页/需求恢复上架/孤儿文件清理，可重复运行；**运行会重置数据库**并以测试派单参数启动后端，见 README）
- 并发压测基准：`node scripts/load-test.mjs --concurrency 10 --duration 20`（大厅/匹配/发布写路径/管理看板轮转压测，输出 RPS/p50/p95/p99；需一次性环境，后端以 `THROTTLE_LIMIT=10000` 启动）
