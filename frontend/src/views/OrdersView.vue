<template>
  <div class="page">
    <van-nav-bar title="我的工单" fixed placeholder />

    <van-empty v-if="!loading && orders.length === 0" description="暂无工单" />

    <van-cell-group inset v-for="o in orders" :key="o.id" class="order-group">
      <van-cell
        :title="o.demand?.title || `工单 #${o.id}`"
        :label="`${deviceLabel(o.demand?.deviceType || '')} | 对方：${counterpart(o)} | 创建：${formatTime(o.createdAt || '')}`"
      >
        <template #value>
          <van-tag :type="statusTagType(o.status)">{{ statusLabel(o.status) }}</van-tag>
        </template>
      </van-cell>
      <div class="order-actions" v-if="nextAction(o.status)">
        <van-button size="small" type="primary" round :loading="actingId === o.id" @click="doNext(o)">
          {{ nextAction(o.status) }}
        </van-button>
      </div>
    </van-cell-group>

    <div style="text-align: center; margin-top: 12px" v-if="loading">
      <van-loading size="20">加载中...</van-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { showToast } from 'vant'
import { ordersApi } from '../api'
import { useUserStore } from '../stores/user'
import type { Order } from '../types'

const userStore = useUserStore()
const orders = ref<Order[]>([])
const loading = ref(false)
const actingId = ref<number | null>(null)

const STATUS_LABELS: Record<string, string> = {
  ACCEPTED: '已接单',
  ON_SITE: '已上门',
  REPAIRING: '维修中',
  AWAITING_ACCEPTANCE: '待验收',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}
// 状态机流转按钮：ACCEPTED→ON_SITE→REPAIRING→AWAITING_ACCEPTANCE→COMPLETED
const NEXT_ACTIONS: Record<string, { label: string; to: string }> = {
  ACCEPTED: { label: '确认上门', to: 'ON_SITE' },
  ON_SITE: { label: '开始维修', to: 'REPAIRING' },
  REPAIRING: { label: '提交验收', to: 'AWAITING_ACCEPTANCE' },
  AWAITING_ACCEPTANCE: { label: '确认完成', to: 'COMPLETED' },
}

function statusLabel(s: string) {
  return STATUS_LABELS[s] || s
}
function statusTagType(s: string): any {
  return (
    { COMPLETED: 'success', CANCELLED: 'default', AWAITING_ACCEPTANCE: 'warning' }[s] ||
    'primary'
  )
}
function deviceLabel(t: string) {
  return t === 'TRANSFORMER' ? '变压器' : '充电桩'
}
function formatTime(s: string) {
  return new Date(s).toLocaleString('zh-CN', { hour12: false })
}
function nextAction(status: string) {
  return NEXT_ACTIONS[status]?.label
}
function counterpart(o: Order) {
  if (userStore.isElectrician) return `需求方 ${o.demand?.customer?.name ?? ''}`
  return `电工 ${o.electrician?.name ?? ''}`
}

async function loadOrders() {
  loading.value = true
  try {
    orders.value = await ordersApi.mine()
  } finally {
    loading.value = false
  }
}

async function doNext(o: Order) {
  const action = NEXT_ACTIONS[o.status]
  if (!action) return
  actingId.value = o.id
  try {
    await ordersApi.updateStatus(o.id, action.to)
    showToast('状态已更新')
    loadOrders()
  } catch (e: any) {
    showToast(e.response?.data?.message || '操作失败')
  } finally {
    actingId.value = null
  }
}

onMounted(loadOrders)
</script>

<style scoped>
.order-group {
  margin-bottom: 12px;
}
.order-actions {
  padding: 8px 16px 12px;
  text-align: right;
}
</style>
