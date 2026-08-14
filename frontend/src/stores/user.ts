import { defineStore } from 'pinia'
import type { User } from '../types'

export const useUserStore = defineStore('user', {
  state: () => ({
    token: localStorage.getItem('token') || '',
    user: JSON.parse(localStorage.getItem('user') || 'null') as User | null,
  }),
  getters: {
    isLogin: (s) => !!s.token,
    isCustomer: (s) => s.user?.role === 'CUSTOMER',
    isElectrician: (s) => s.user?.role === 'ELECTRICIAN',
    isAdmin: (s) => s.user?.role === 'ADMIN',
  },
  actions: {
    setAuth(token: string, user: User) {
      this.token = token
      this.user = user
      localStorage.setItem('token', token)
      localStorage.setItem('user', JSON.stringify(user))
    },
    logout() {
      this.token = ''
      this.user = null
      localStorage.removeItem('token')
      localStorage.removeItem('user')
    },
  },
})
