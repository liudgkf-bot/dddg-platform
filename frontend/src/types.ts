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
