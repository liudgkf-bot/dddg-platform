# 数据库设计文档（W1）

> 版本：v1.0 ｜ 更新日期：2026-08-14
> 数据库：SQLite（开发期）→ MySQL（生产迁移，仅改 datasource provider 与连接串）
> ORM：Prisma 6，迁移文件位于 `backend/prisma/migrations/`

## 1. ER 关系图（文本）

```
User (用户)
 ├── 1:1 ── ElectricianProfile (电工资质档案)     —— userId 唯一外键
 ├── 1:N ── Demand (发布的需求)                    —— customerId
 ├── 1:N ── Order (作为电工接的工单)               —— electricianId
 ├── 1:N ── Review (发出的评价)                    —— reviewerId  @relation("ReviewGiver")
 └── 1:N ── Review (收到的评价)                    —— revieweeId  @relation("ReviewReceiver")

Demand ── 1:N ── Order     (需求被接单后生成工单)
Order  ── 1:1 ── Settlement (完成后生成结算单，W1 建表未启用)
Order  ── 1:N ── Review    (双方评价挂载在工单上)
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
| lat / lng | Float? | | 电工当前位置（接单时上报） |
| creditScore | Float | 默认 100 | 信用分（评价体系，阶段二接入） |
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

### 2.4 orders — 工单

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

### 2.5 settlements — 结算单（W1 建表，阶段二启用支付）

| 字段 | 类型 | 说明 |
|---|---|---|
| orderId | Int 唯一 FK | 一个工单一张结算单 |
| amount | Float | 订单金额 |
| commissionRate | Float 默认 0.1 | 平台抽佣 10% |
| commission | Float | 平台佣金 = amount × rate |
| electricianAmount | Float | 电工所得 = amount − commission |
| status | String 默认 PENDING | `PENDING` / `PAID` |

### 2.6 reviews — 双向评价（W1 建表，阶段二启用）

| 字段 | 类型 | 说明 |
|---|---|---|
| orderId | Int FK | 挂载工单 |
| reviewerId / revieweeId | Int FK | 评价方 / 被评价方（双向 @relation） |
| score | Int | 1–5 分 |
| comment | String? | |

## 3. 设计说明

1. **枚举用 String 存储**：SQLite 无原生枚举，用字符串 + 后端 class-validator `@IsIn` 校验，迁移 MySQL 后可换原生 ENUM。
2. **经纬度用 Float**：Haversine 距离计算精度足够（米级需求），量级上来后换 Redis GEO。
3. **软删除未引入**：W1 状态机（CANCELLED）已覆盖业务撤销，物理删除仅管理后台使用。
4. **seed 数据**：`npm run seed` 创建管理员 `13800000000 / Admin@123456`。
