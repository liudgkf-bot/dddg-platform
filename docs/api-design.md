# API 接口设计文档（阶段二）

> 版本：v2.0 ｜ 更新日期：2026-08-14
> 全局前缀：`/api/v1` ｜ 认证方式：JWT Bearer（`Authorization: Bearer <token>`，有效期 7 天）
> 除标注 `[公开]` 外均需登录；`[角色]` 标注的接口由 RolesGuard 限制角色，越权返回 403

## 1. 通用约定

- 请求体 JSON，`Content-Type: application/json`；ValidationPipe 开启 whitelist + transform
- 成功响应直接返回数据对象（不带统一包裹层）；错误返回 `{ statusCode, message, error }`
- 分页暂未引入（W1 大厅列表全量返回，量级上来后加 cursor 分页）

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
| POST | /demands | [CUSTOMER] | 发布需求 |
| PUT | /demands/:id | [CUSTOMER] | 编辑需求（仅发布者本人、仅 OPEN 态，全部字段可选） |
| GET | /demands | 登录 | 需求大厅（仅 OPEN 状态；`?deviceType=` 筛选） |
| GET | /demands/:id | 登录 | 详情（含发布人、当前工单） |
| POST | /demands/:id/cancel | [CUSTOMER] | 撤销（仅发布者本人，仅 OPEN 态） |
| GET | /demands/:id/match | 登录 | 智能匹配候选电工 |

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

**GET /demands/:id/match** 响应：
```json
{
  "demandId": 1,
  "candidates": [
    {
      "electricianId": 7, "name": "张师傅", "phone": "139****5678",
      "certType": "CHARGING_PILE", "skills": "充电桩维修,急修",
      "creditScore": 100, "distanceKm": 2.83
    }
  ]
}
```
匹配规则（v1）：证书类型覆盖设备类型（TRANSFORMER 需求匹配 TRANSFORMER/BOTH 电工，充电桩同理）→ 档案已 APPROVED 且已上报位置 → Haversine 距离排序（同距离按信用分降序）→ 最多 20 条。

### 2.4 工单 orders

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /orders/:demandId/accept | [ELECTRICIAN] | 接单 |
| POST | /orders/:id/status | 工单双方 | 状态流转（体：`{ "status": "ON_SITE" }`） |
| GET | /orders/mine | 登录 | 我的工单（需求方=我发布的；电工=我接的） |

**接单校验**（任一不满足返回 400）：需求 OPEN、非本人发布、档案 APPROVED、证书类型匹配、该电工在该需求上无未取消工单。接单在事务中完成：创建订单 + 需求置为 ACCEPTED。

**状态机**：`ACCEPTED → ON_SITE → REPAIRING → AWAITING_ACCEPTANCE → COMPLETED`，任意中间态 → CANCELLED。非法流转 400。到达 COMPLETED 时自动生成结算单（金额取需求预算，佣金 10%）。

### 2.5 管理后台 admin

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /admin/electricians/pending | [ADMIN] | 待审核电工列表 |
| POST | /admin/electricians/:id/approve | [ADMIN] | 通过资质（记录 verifiedAt，通知电工） |
| POST | /admin/electricians/:id/reject | [ADMIN] | 驳回资质（通知电工） |
| GET | /admin/demands | [ADMIN] | 需求监管（全状态；`?status=` 筛选） |
| POST | /admin/demands/:id/offline | [ADMIN] | 下架需求（仅 OPEN → OFFLINE，大厅不再展示） |
| GET | /admin/orders | [ADMIN] | 订单监管（全量工单） |
| GET | /admin/withdrawals | [ADMIN] | 提现监管（`?status=REQUESTED\|PAID\|REJECTED` 筛选） |
| POST | /admin/withdrawals/:id/approve | [ADMIN] | 提现通过打款（挂载结算单） |
| POST | /admin/withdrawals/:id/reject | [ADMIN] | 提现驳回（体：`{ "note": "原因" }` 选填，余额自动释放） |
| GET | /admin/reviews | [ADMIN] | 评价监管（全量，恶意差评申诉入口） |
| DELETE | /admin/reviews/:id | [ADMIN] | 删除评价并重算被评价方信用分 |
| GET | /admin/stats | [ADMIN] | 数据看板（用户/电工/需求/工单/佣金/提现统计） |

管理员 seed 账号：`13800000000 / Admin@123456`（`backend` 下执行 `npm run seed`）。

### 2.6 文件上传 uploads

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /uploads | 登录 | 上传图片（multipart/form-data，字段名 `file`） |

约束：仅 `image/*`、≤5MB；响应 `{ "url": "/uploads/<uuid>.png" }`（扩展名按 mimetype 映射，规避中文文件名乱码）。
文件落盘 `backend/uploads/`（git 忽略），经 `/uploads/` 静态路径直接访问（演示环境无鉴权，生产需收敛为私有桶 + 签名 URL）。

### 2.7 LBS 地理编码 lbs

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /lbs/geocode | 登录 | 高德地址文本 → 经纬度 |

请求 `{ "address": "深圳市南山区科技园" }` → 响应 `{ lat, lng, formattedAddress }`。
需在 `backend/.env` 配置 `AMAP_KEY`（高德开放平台 **Web服务** 类型 Key，Web端/JS API Key 不可用）；未配置时返回 503，前端提示改用浏览器定位。

### 2.8 结算支付 settlements（阶段二）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /settlements/mine | 登录 | 我的账单（需求方=可支付账单；电工=所得，含工单标题） |
| POST | /settlements/:id/pay | [CUSTOMER] | 支付账单（幂等：重复支付 400） |

支付调用 `PaymentProvider` 接口，当前 Mock 实现（paymentMethod=MOCK，无真实扣款）。
0 元面议单在工单完成时直接置 PAID（无支付环节）。支付成功后通知电工到账。

### 2.9 提现 withdrawals（阶段二）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /withdrawals/mine | [ELECTRICIAN] | 响应 `{ balance, list }`（可提现余额 + 提现记录） |
| POST | /withdrawals/mine | [ELECTRICIAN] | 申请提现（体 `{ "amount": 100 }` 选填，缺省=全额） |

余额公式：Σ 已支付未挂提现单所得 − Σ 待审核提现金额；超额申请 400。
防超提：进程内互斥队列 + 事务内重校验余额。审核由管理端 approve/reject 完成。

### 2.10 评价 reviews（阶段二）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| POST | /orders/:orderId/reviews | 工单双方 | 提交评价（体：`{ "score": 4, "comment": "..." }`，score 1-5） |
| GET | /orders/:orderId/reviews | 登录 | 工单评价列表 |

校验：仅 COMPLETED 工单、仅双方可评、同一人同一工单仅一次（重复 400）、无关用户 403。
创建/删除评价与信用分重算同事务（信用分 = 平均分 × 20，无评价 = 100）。

### 2.11 站内通知 notifications（阶段二）

| 方法 | 路径 | 权限 | 说明 |
|---|---|---|---|
| GET | /notifications | 登录 | 响应 `{ list, unread }`（最近 50 条 + 未读数） |
| POST | /notifications/read-all | 登录 | 全部标记已读 |
| POST | /notifications/:id/read | 登录 | 单条标记已读 |

通知由业务事件同事务写入：接单（ORDER_ACCEPTED）、状态流转（ORDER_STATUS）、完成（ORDER_COMPLETED）、结算到账（SETTLEMENT_PAID）、提现（WITHDRAWAL_*）、评价（REVIEW_RECEIVED）、资质审核（PROFILE_*）。

## 3. 错误码约定

| HTTP | 场景 |
|---|---|
| 400 | 参数校验失败 / 状态机非法流转 / 接单前置条件不满足 |
| 401 | 未登录 / token 失效（前端拦截器自动跳登录页） |
| 403 | 角色权限不足（如需求方接单、非本人撤销需求） |
| 404 | 资源不存在 |
| 409 | 手机号已注册 |
| 503 | 外部服务不可用（如地理编码未配置 AMAP_KEY） |

## 4. 联调说明

- 前端经 Vite 代理访问：`http://localhost:5173/api/v1/*` → `http://localhost:3000/api/v1/*`，开发环境无跨域问题
- 全链路自动化验证脚本：`smoke-test.ps1`（73 项检查点：注册→资质审批→发布→匹配→接单→状态机→结算 + 上传/编辑/管理后台/地理编码 + 支付/提现/评价信用分/通知，可重复运行）
