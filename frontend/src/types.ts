// 与后端 Prisma 模型对齐的类型定义
export interface User {
  id: number
  phone: string
  name: string
  role: 'CUSTOMER' | 'ELECTRICIAN' | 'ADMIN'
}

export interface ElectricianProfile {
  id: number
  userId: number
  certNo: string
  certType: string
  certPhoto: string | null
  skills: string | null
  creditScore: number
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
  lat: number | null
  lng: number | null
}

export interface Demand {
  id: number
  deviceType: 'TRANSFORMER' | 'CHARGING_PILE'
  title: string
  description: string
  photos: string | null
  address: string
  lat: number
  lng: number
  budget: number | null
  deadline: string | null
  status: string
  poolStatus?: string // 阶段三：DISPATCHING 派单中 | IN_POOL 抢单池
  openPoolAt?: string | null
  createdAt: string
  customer?: { id: number; name: string; phone: string }
  orders?: Order[]
}

export interface MatchCandidate {
  electricianId: number
  name: string
  phone: string
  certType: string
  skills: string | null
  creditScore: number
  distanceKm: number
  score?: number // 阶段三：综合评分
  responseMinutes?: number | null // 历史平均响应时长（分钟）
  recentOrders?: number // 近 14 天接单量
}

export interface Order {
  id: number
  demandId: number
  electricianId: number
  status: string
  createdAt: string
  demand?: Demand
  electrician?: { id: number; name: string; phone: string }
}

// 阶段二：结算单（需求方支付 / 电工所得）
export interface Settlement {
  id: number
  orderId: number
  amount: number
  commissionRate: number
  commission: number
  electricianAmount: number
  status: 'PENDING' | 'PAID'
  paidAt: string | null
  paymentMethod: string | null
  withdrawalId: number | null
  createdAt: string
  order?: { id: number; demand?: { title: string } }
}

// 阶段二：电工提现单
export interface Withdrawal {
  id: number
  electricianId: number
  amount: number
  status: 'REQUESTED' | 'PAID' | 'REJECTED'
  note: string | null
  processedAt: string | null
  createdAt: string
  electrician?: { id: number; name: string; phone: string }
}

// 阶段二：站内通知
export interface AppNotification {
  id: number
  type: string
  title: string
  content: string
  orderId: number | null
  readAt: string | null
  createdAt: string
}

// 阶段三：派单记录
export interface Dispatch {
  id: number
  demandId: number
  electricianId: number
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED'
  dispatchedAt: string
  respondedAt: string | null
  demand?: {
    id: number
    title: string
    deviceType: string
    address: string
    budget: number | null
    deadline: string | null
    status: string
    poolStatus: string
    lat: number
    lng: number
  }
}

// 阶段三：数据中心（按角色）
export interface CustomerStats {
  role: 'CUSTOMER'
  orders: { total: number; inProgress: number; completed: number }
  paidAmount: number
}
export interface ElectricianStats {
  role: 'ELECTRICIAN'
  income: { earned: number; balance: number }
  credit: { creditScore: number; avgRating: number | null }
  orders: { total: number; completed: number; completionRate: number }
}
export type StatsMine = CustomerStats | ElectricianStats

// 阶段二：双向评价
export interface Review {
  id: number
  orderId: number
  reviewerId: number
  revieweeId: number
  score: number
  comment: string | null
  createdAt: string
  reviewer?: { id: number; name: string; phone?: string }
  reviewee?: { id: number; name: string; phone?: string }
  order?: { id: number; demand?: { title: string } }
}

// 阶段四：管理端列表分页响应统一结构
export interface Paged<T> {
  list: T[]
  total: number
  page: number
  pageSize: number
}

// 阶段四：管理操作审计日志
export interface AuditLog {
  id: number
  adminId: number
  action: string
  targetType: string
  targetId: number | null
  detail: string | null
  createdAt: string
  admin?: { id: number; name: string }
}
