import http from './http'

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

export const adminApi = {
  pending: (): Promise<any[]> => http.get('/admin/electricians/pending'),
  approve: (id: number): Promise<any> =>
    http.post(`/admin/electricians/${id}/approve`),
  reject: (id: number): Promise<any> =>
    http.post(`/admin/electricians/${id}/reject`),
}
