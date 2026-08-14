# 数据库设计文档（阶段三）

> 版本：v3.0 ｜ 更新日期：2026-08-14
> 数据库：SQLite（开发期）→ MySQL（生产迁移，仅改 datasource provider 与连接串）
> ORM：Prisma 6，迁移文件位于 `backend/prisma/migrations/`

## 1. ER 关系图（文本）

```
User (用户)
 ├── 1:1 ── ElectricianProfile (电工资质档案)     —— userId 唯一外键
 ├── 1:N ── Demand (发布的需求)                    —— customerId
 ├── 1:N ── Order (作为电工接的工单)               —— electricianId
 ├── 1:N ── Dispatch (收到/被派发的派单)           —— electricianId
 ├── 1:N ── Review (发出的评价)                    —— reviewerId  @relation("ReviewGiver")
 ├── 1:N ── Review (收到的评价)                    —— revieweeId  @relation("ReviewReceiver")
 ├── 1:N ── Withdrawal (提现单)                    —— electricianId
 └── 1:N ── Notification (站内通知)                —— userId

Demand ── 1:N ── Order     (需求被接单后生成工单)
Demand ── 1:N ── Dispatch  (需求派单记录，阶段三新增)
Order  ── 1:1 ── Settlement (完成后生成结算单，阶段二启用支付)
Order  ── 1:N ── Review    (双方评价挂载在工单上)
Order  ── 1:N ── Notification (工单相关通知，orderId 可空)
Withdrawal ── 1:N ── Settlement (打款后结算单挂入提现单，审计用)
```

## 2. 表结构

### 2.1 users — 用户表

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | Int | PK 自增 | |
| phone | String | 唯一 | 手机号，登录账号（11 位） |
| password | String | | bcrypt 哈希（不可逆） |
| name | String | | 姓名/昵称 |
| role | String | 默认 CUSTOMER | `CUSTOMER` 需求方 / `ELECTRICIAN` 电工 / `ADMIN` 管理员 |
| createdAt / updatedAt | DateTime | | |

### 2.2 electrician_profiles — 电工资质档案

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | Int | PK | |
| userId | Int | 唯一外键 → users.id | |
| certNo | String | | 证书编号（电工证/充电桩安装维护证） |
| certType | String | | `TRANSFORMER` 变压器 / `CHARGING_PILE` 充电桩 / `BOTH` 双资质 |
| certPhoto | String? | | 证书照片 URL（已启用上传） |
| skills | String? | | 技能标签，逗号分隔 |
| lat / lng | Float? | | 电工当前位置（接单时上报，匹配引擎输入） |
| creditScore | Float | 默认 100 | 信用分（评价体系，阶段二接入，匹配 v2 因子） |
| status | String | 默认 PENDING | `PENDING` 待审核 / `APPROVED` 已通过 / `REJECTED` 已驳回 |
| verifiedAt | DateTime? | | 审核通过时间 |

### 2.3 demands — 维护需求

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | Int | PK | |
| customerId | Int | FK → users.id | 需求方 |
| deviceType | String | | `TRANSFORMER` / `CHARGING_PILE` |
| title | String | | 需求标题 |
| description | String | | 故障描述 |
| photos | String? | | 照片 URL 逗号分隔（已启用上传） |
| address | String | | 文本地址（人工填写） |
| lat / lng | Float | | 经纬度（浏览器定位/高德地理编码，匹配引擎核心输入） |
| budget | Float? | | 预算（元），可空=面议 |
| deadline | DateTime? | | 时效要求 |
| status | String | 默认 OPEN | `OPEN` → `ACCEPTED` → `COMPLETED`；任意态可 `CANCELLED`；管理员下架 → `OFFLINE`（终态） |
| poolStatus | String | 默认 IN_POOL | 阶段三新增：`DISPATCHING` 派单中 / `IN_POOL` 抢单池 |
| openPoolAt | DateTime? | | 阶段三新增：转入抢单池时间 |

`poolStatus` 默认 `IN_POOL` 保护存量数据（迁移时既有 OPEN 需求自动视为抢单池）；
应用层发布需求时显式写 `DISPATCHING`（派单成功）或 `IN_POOL`（无候选）。

### 2.4 dispatches — 派单记录（阶段三新增）

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | Int | PK | |
| demandId | Int | FK → demands.id | 需求 |
| electricianId | Int | FK → users.id | 被派单电工 |
| status | String | 默认 PENDING | 见下方状态机 |
| dispatchedAt | DateTime | 默认 now | 派单时间（超时判据） |
| respondedAt | DateTime? | | 响应（接受/拒绝/失效）时间 |

约束：`@@unique([demandId, electricianId])` —— 同一需求对同一电工至多一条派单。

**派单状态机**（终态不可逆）：

```
PENDING ──接单──→ ACCEPTED（订单事务内）
   ├──拒绝─────→ REJECTED
   └──超时/他接─→ EXPIRED
```

**派单-抢单混合流程（阶段三）**：

```
发布需求 ──匹配 Top-N──→ 建 N 条 PENDING + poolStatus=DISPATCHING（无候选直接 IN_POOL）
    ├─ 被派电工接单：需求 ACCEPTED；本人 dispatch→ACCEPTED；其余 PENDING→EXPIRED
    ├─ 被派电工拒绝：dispatch→REJECTED（需求保持派单中，其余派单继续有效）
    └─ 超时（DISPATCH_TIMEOUT_MINUTES）：全部 PENDING→EXPIRED；需求→IN_POOL + openPoolAt
         → 人人可抢，先到先得
```

超时转池三重机制（SQLite 无行锁，避免并发写冲突）：
1. **懒过期（主）**：`GET /demands/:id` 时检查 DISPATCHING 需求是否超时，是则转池（幂等，吞错）
2. **定时清扫（兜底）**：后台定时器（env `DISPATCH_SCAN_SECONDS`）扫描全部超时派单需求逐个转池
3. **管理员催单**：`POST /admin/demands/:id/force-pool` 手动立即转池（运营干预）

需求撤销（CANCELLED）/ 管理员下架（OFFLINE）时，同事务将 PENDING 派单置 EXPIRED。

### 2.5 orders — 工单

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | Int | PK | |
| demandId | Int | FK → demands.id | |
| electricianId | Int | FK → users.id | 接单电工 |
| status | String | 默认 ACCEPTED | 见下方状态机 |
| acceptedAt | DateTime | 默认 now | 接单时间 |
| completedAt | DateTime? | | 完成时间 |
| createdAt / updatedAt | DateTime | | |

**状态机**（`VALID_TRANSITIONS` 在 `backend/src/modules/orders/orders.service.ts`）：

```
ACCEPTED → ON_SITE → REPAIRING → AWAITING_ACCEPTANCE → COMPLETED
    └────────────┴──────────┴───────────┴──────┘
                  任意中间态可 → CANCELLED
```

- 状态流转由工单双方（需求方/电工）均可操作，后端校验合法性
- 流转到 `COMPLETED` 时自动生成结算单（settlements）
- 接单并发守卫：事务内 `updateMany(where: { id, status: OPEN })` 影响行数为 0 即失败

### 2.6 settlements — 结算单（阶段二启用支付）

| 字段 | 类型 | 说明 |
|---|---|---|
| orderId | Int 唯一 FK | 一个工单一张结算单 |
| amount | Float | 订单金额 |
| commissionRate | Float 默认 0.1 | 平台抽佣 10% |
| commission | Float | 平台佣金 = amount × rate |
| electricianAmount | Float | 电工所得 = amount − commission |
| status | String 默认 PENDING | `PENDING` / `PAID`；0 元面议单创建即 PAID |
| paidAt | DateTime? | 支付时间 |
| paymentMethod | String? | `MOCK`（当前）/ `WECHAT` / `ALIPAY` |
| withdrawalId | Int? FK | 打款后挂入的提现单（审计 + 防重复入池） |

### 2.7 reviews — 双向评价（阶段二启用）

| 字段 | 类型 | 说明 |
|---|---|---|
| orderId | Int FK | 挂载工单 |
| reviewerId / revieweeId | Int FK | 评价方 / 被评价方（双向 @relation） |
| score | Int | 1–5 分 |
| comment | String? | ≤500 字 |

约束：`@@unique([orderId, reviewerId])` —— 同一工单同一评价方仅一次。
**信用分** = 平均评分 × 20（无评价 = 100），创建/删除评价时事务内重算至 `electrician_profiles.creditScore`，是匹配引擎排序输入。

### 2.8 withdrawals — 电工提现单（阶段二新增）

| 字段 | 类型 | 说明 |
|---|---|---|
| electricianId | Int FK | 申请人（电工） |
| amount | Float | 提现金额 |
| status | String 默认 REQUESTED | `REQUESTED` / `PAID` / `REJECTED` |
| note | String? | 审批备注（驳回原因） |
| processedBy / processedAt | Int? / DateTime? | 处理人（管理员）与时间 |

**可提现余额** = Σ 已支付且未挂提现单的 `electricianAmount` − Σ `REQUESTED` 提现金额。
提现申请在事务内重校验余额（+ 进程内互斥队列）防超提；驳回后 REQUESTED 扣减自动释放。

### 2.9 notifications — 站内通知（阶段二新增）

| 字段 | 类型 | 说明 |
|---|---|---|
| userId | Int FK | 接收人 |
| type | String | `ORDER_ACCEPTED` / `ORDER_STATUS` / `ORDER_COMPLETED` / `SETTLEMENT_PAID` / `WITHDRAWAL_*` / `REVIEW_RECEIVED` / `PROFILE_*` / `DEMAND_DISPATCHED` / `DEMAND_IN_POOL`（阶段三） |
| title / content | String | 标题 / 正文 |
| orderId | Int? FK | 关联工单（可空，点击跳转用） |
| readAt | DateTime? | 已读时间（null = 未读） |

通知与业务变更同事务写入（`NotificationsService.create(dto, tx)`）。

## 3. 设计说明

1. **枚举用 String 存储**：SQLite 无原生枚举，用字符串 + 后端 class-validator `@IsIn` 校验，迁移 MySQL 后可换原生 ENUM。
2. **经纬度用 Float**：Haversine 距离计算精度足够（米级需求），量级上来后换 Redis GEO。
3. **软删除未引入**：状态机（CANCELLED / OFFLINE）已覆盖业务撤销，物理删除仅管理后台（评价申诉删除、需求管理）。
4. **支付抽象**：当前无商户号，`PaymentProvider` 接口 + Mock 实现（paymentMethod=MOCK）；接真实网关仅需实现接口换注入。
5. **提现互斥**：SQLite 无行锁，进程内按电工 ID 串行化提现申请；多实例部署需换分布式锁。
6. **匹配 v2 评分数据**：响应速度/接单量不落库——评分时批量拉取原始工单行在内存计算（Prisma groupBy 无法聚合日期差），保持派单/大厅/看板口径一致。
7. **派单转池**：懒过期为主 + cron 清扫为辅，全部复用 `DispatchesService.expireForDemand`（幂等）；SQLite 并发写偶发 BUSY 时吞错重试由懒过期兜底。
8. **seed 数据**：`npm run seed` 创建管理员 `13800000000 / Admin@123456`。
