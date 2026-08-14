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
      <div class="order-actions" v-if="o.status === 'COMPLETED' || nextAction(o.status)">
        <van-button
          v-if="o.status === 'COMPLETED' && !reviewedMap[o.id]"
          size="small"
          type="warning"
          plain
          round
          @click="openReview(o)"
        >
          去评价
        </van-button>
        <van-button
          v-if="nextAction(o.status)"
          size="small"
          type="primary"
          round
          :loading="actingId === o.id"
          @click="doNext(o)"
        >
          {{ nextAction(o.status) }}
        </van-button>
      </div>
    </van-cell-group>

    <!-- 评价弹窗（inline 表单：评分 + 评语） -->
    <van-dialog
      v-model:show="showReview"
      :title="`评价：${reviewTargetName}`"
      show-cancel-button
      :before-close="beforeReviewClose"
    >
      <div class="review-body">
        <van-rate v-model="reviewScore" :count="5" size="28" />
        <van-field
          v-model="reviewComment"
          type="textarea"
          rows="2"
          maxlength="500"
          placeholder="说说本次服务体验（选填）"
          show-word-limit
        />
      </div>
    </van-dialog>

    <div style="text-align: center; margin-top: 12px" v-if="loading">
      <van-loading size="20">加载中...</van-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { showToast } from 'vant'
import { ordersApi, reviewsApi } from '../api'
import { useUserStore } from '../stores/user'
import type { Order } from '../types'

const userStore = useUserStore()
const orders = ref<Order[]>([])
const loading = ref(false)
const actingId = ref<number | null>(null)
// 已评价标记：该工单当前用户是否已评（已评则隐藏「去评价」）
const reviewedMap = reactive<Record<number, boolean>>({})
// 评价弹窗状态
const showReview = ref(false)
const reviewOrderId = ref<number | null>(null)
const reviewTargetName = ref('')
const reviewScore = ref(5)
const reviewComment = ref('')
const reviewConfirming = ref(false)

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
    // 已完成工单：拉取评价，标记当前用户是否已评
    const userId = userStore.user?.id
    await Promise.all(
      orders.value
        .filter((o) => o.status === 'COMPLETED')
        .map(async (o) => {
          const reviews = await reviewsApi.list(o.id)
          if (reviews.some((r) => r.reviewerId === userId)) {
            reviewedMap[o.id] = true
          }
        }),
    )
  } finally {
    loading.value = false
  }
}

function openReview(o: Order) {
  reviewOrderId.value = o.id
  // 评价对象名字（不含角色前缀）
  reviewTargetName.value = userStore.isElectrician
    ? o.demand?.customer?.name ?? '需求方'
    : o.electrician?.name ?? '电工'
  reviewScore.value = 5
  reviewComment.value = ''
  showReview.value = true
}

// 评价确认：提交成功才关闭弹窗
async function beforeReviewClose(action: string): Promise<boolean> {
  if (action !== 'confirm' || reviewConfirming.value) return true
  if (!reviewOrderId.value) return false
  reviewConfirming.value = true
  try {
    await reviewsApi.create(reviewOrderId.value, {
      score: reviewScore.value,
      comment: reviewComment.value.trim() || undefined,
    })
    showToast('评价成功')
    loadOrders()
    return true
  } catch (e: any) {
    showToast(e.response?.data?.message || '评价失败')
    return false
  } finally {
    reviewConfirming.value = false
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
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
.review-body {
  padding: 16px;
}
.review-body .van-field {
  margin-top: 12px;
}
</style>
