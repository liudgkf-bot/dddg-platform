import http from './http'
import type {
  AppNotification,
  AuditLog,
  Dispatch,
  Paged,
  Review,
  Settlement,
  StatsMine,
  Withdrawal,
} from '../types'

export const authApi = {
  register: (data: { phone: string; password: string; name: string; role: string }): Promise<any> =>
    http.post('/auth/register', data),
  login: (data: { phone: string; password: string }): Promise<any> =>
    http.post('/auth/login', data),
}

export const usersApi = {
  me: (): Promise<any> => http.get('/users/me'),
  upsertProfile: (data: Record<string, unknown>): Promise<any> =>
    http.put('/users/me/electrician-profile', data),
  updateLocation: (data: { lat: number; lng: number }): Promise<any> =>
    http.post('/users/me/location', data),
}

export const demandsApi = {
  create: (data: Record<string, unknown>): Promise<any> =>
    http.post('/demands', data),
  update: (id: number, data: Record<string, unknown>): Promise<any> =>
    http.put(`/demands/${id}`, data),
  list: (deviceType?: string): Promise<any[]> =>
    http.get('/demands', { params: deviceType ? { deviceType } : {} }),
  detail: (id: number): Promise<any> => http.get(`/demands/${id}`),
  match: (id: number): Promise<any> => http.get(`/demands/${id}/match`),
  cancel: (id: number): Promise<any> => http.post(`/demands/${id}/cancel`),
}

export const ordersApi = {
  accept: (demandId: number): Promise<any> =>
    http.post(`/orders/${demandId}/accept`),
  updateStatus: (id: number, status: string): Promise<any> =>
    http.post(`/orders/${id}/status`, { status }),
  mine: (): Promise<any[]> => http.get('/orders/mine'),
}

export const uploadsApi = {
  upload: (file: File): Promise<{ url: string }> => {
    const form = new FormData()
    form.append('file', file)
    return http.post('/uploads', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  },
}

export const lbsApi = {
  geocode: (address: string): Promise<{ lat: number; lng: number; formattedAddress: string }> =>
    http.post('/lbs/geocode', { address }),
}

export const adminApi = {
  // 阶段四：管理端列表统一分页（page/pageSize，响应 { list, total, page, pageSize }）
  pending: (params?: { page?: number; pageSize?: number }): Promise<Paged<any>> =>
    http.get('/admin/electricians/pending', { params }),
  approve: (id: number): Promise<any> =>
    http.post(`/admin/electricians/${id}/approve`),
  reject: (id: number): Promise<any> =>
    http.post(`/admin/electricians/${id}/reject`),
  listDemands: (
    status?: string,
    params?: { page?: number; pageSize?: number },
  ): Promise<Paged<any>> =>
    http.get('/admin/demands', {
      params: { ...(status ? { status } : {}), ...params },
    }),
  offline: (id: number): Promise<any> =>
    http.post(`/admin/demands/${id}/offline`),
  // 阶段四：恢复上架（OFFLINE → OPEN + 直接进抢单池）
  restore: (id: number): Promise<any> =>
    http.post(`/admin/demands/${id}/restore`),
  forcePool: (id: number): Promise<any> =>
    http.post(`/admin/demands/${id}/force-pool`),
  listOrders: (params?: { page?: number; pageSize?: number }): Promise<Paged<any>> =>
    http.get('/admin/orders', { params }),
  stats: (): Promise<any> => http.get('/admin/stats'),
  listWithdrawals: (
    status?: string,
    params?: { page?: number; pageSize?: number },
  ): Promise<Paged<Withdrawal>> =>
    http.get('/admin/withdrawals', {
      params: { ...(status ? { status } : {}), ...params },
    }),
  approveWithdrawal: (id: number): Promise<any> =>
    http.post(`/admin/withdrawals/${id}/approve`),
  rejectWithdrawal: (id: number, note?: string): Promise<any> =>
    http.post(`/admin/withdrawals/${id}/reject`, note ? { note } : {}),
  listReviews: (params?: { page?: number; pageSize?: number }): Promise<Paged<Review>> =>
    http.get('/admin/reviews', { params }),
  deleteReview: (id: number): Promise<any> => http.delete(`/admin/reviews/${id}`),
  // 阶段四：操作审计日志 + 孤儿上传文件清理
  auditLogs: (params: {
    page?: number
    pageSize?: number
    action?: string
    adminId?: number
  }): Promise<Paged<AuditLog>> => http.get('/admin/audit-logs', { params }),
  cleanupUploads: (): Promise<any> => http.post('/admin/uploads/cleanup'),
}

// 阶段二：支付结算
export const settlementsApi = {
  mine: (): Promise<Settlement[]> => http.get('/settlements/mine'),
  pay: (id: number): Promise<any> => http.post(`/settlements/${id}/pay`),
}

// 阶段二：提现
export const withdrawalsApi = {
  mine: (): Promise<{ balance: number; list: Withdrawal[] }> =>
    http.get('/withdrawals/mine'),
  request: (amount?: number): Promise<any> =>
    http.post('/withdrawals/mine', amount ? { amount } : {}),
}

// 阶段二：双向评价
export const reviewsApi = {
  list: (orderId: number): Promise<Review[]> =>
    http.get(`/orders/${orderId}/reviews`),
  create: (orderId: number, data: { score: number; comment?: string }): Promise<any> =>
    http.post(`/orders/${orderId}/reviews`, data),
}

// 阶段二：站内通知
export const notificationsApi = {
  mine: (): Promise<{ list: AppNotification[]; unread: number }> =>
    http.get('/notifications'),
  readAll: (): Promise<any> => http.post('/notifications/read-all'),
  read: (id: number): Promise<any> => http.post(`/notifications/${id}/read`),
}

// 阶段三：派单（接单统一走 ordersApi.accept）
export const dispatchesApi = {
  mine: (): Promise<Dispatch[]> => http.get('/dispatches/mine'),
  reject: (id: number): Promise<any> => http.post(`/dispatches/${id}/reject`),
}

// 阶段三：数据中心（按角色）
export const statsApi = {
  mine: (): Promise<StatsMine> => http.get('/stats/mine'),
}
