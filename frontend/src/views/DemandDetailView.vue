<template>
  <div class="page">
    <van-nav-bar title="需求详情" left-arrow fixed placeholder @click-left="$router.back()" />

    <template v-if="demand">
      <van-card :title="demand.title" :tag="deviceLabel(demand.deviceType)">
        <template #desc>
          <p class="desc">{{ demand.description }}</p>
          <p class="meta">地址：{{ demand.address }}</p>
          <p class="meta">预算：{{ demand.budget ? '¥' + demand.budget : '面议' }}</p>
          <p class="meta">发布人：{{ demand.customer?.name }}（{{ maskPhone(demand.customer?.phone) }}）</p>
          <p class="meta">发布时间：{{ formatTime(demand.createdAt) }}</p>
        </template>
      </van-card>

      <!-- 故障照片 -->
      <div v-if="photoList.length" class="photos">
        <van-image
          v-for="(p, i) in photoList"
          :key="p"
          width="80"
          height="80"
          fit="cover"
          radius="4"
          :src="p"
          @click="previewPhotos(i)"
        />
      </div>

      <!-- 已接单工单信息 -->
      <van-notice-bar
        v-if="activeOrder"
        left-icon="passed"
        :text="`已由 ${activeOrder.electrician?.name ?? '电工'} 接单，当前状态：${statusLabel(activeOrder.status)}`"
      />
      <!-- 派单中提示 -->
      <van-notice-bar
        v-else-if="demand.poolStatus === 'DISPATCHING'"
        left-icon="clock-o"
        :text="userStore.isElectrician && dispatched ? '平台已优先派单给您，请尽快响应' : '平台正在优先派单中，超时后进入抢单池'"
      />

      <!-- 智能匹配候选电工 -->
      <div class="section-title">智能匹配的电工（按综合评分排序）</div>
      <van-empty v-if="!loading && candidates.length === 0" description="暂无匹配电工" />
      <van-cell-group inset v-else>
        <van-cell
          v-for="c in candidates"
          :key="c.electricianId"
          :title="`${c.name} · 信用 ${c.creditScore} · 综合 ${c.score ?? '—'}`"
          :label="`${certLabel(c.certType)} | ${c.skills || '无技能标签'} | ${maskPhone(c.phone)} | 响应 ${c.responseMinutes == null ? '—' : c.responseMinutes + '分钟'} | 近14天 ${c.recentOrders ?? 0} 单`"
        >
          <template #value>
            <van-tag type="success">{{ c.distanceKm }} km</van-tag>
          </template>
        </van-cell>
      </van-cell-group>

      <!-- 操作区 -->
      <div class="action-bar">
        <van-button
          v-if="canEdit"
          round
          block
          plain
          type="primary"
          class="edit-btn"
          @click="$router.push(`/publish/${demandId}`)"
        >
          编辑需求
        </van-button>
        <!-- 派单中：仅被派单电工可接；进抢单池后人人可接 -->
        <van-button
          v-if="userStore.isElectrician && demand.status === 'OPEN' && (demand.poolStatus !== 'DISPATCHING' || dispatched)"
          round
          block
          type="primary"
          :loading="acting"
          @click="acceptOrder"
        >
          立即接单
        </van-button>
        <van-button
          v-else-if="userStore.isElectrician && demand.status === 'OPEN'"
          round
          block
          type="primary"
          plain
          disabled
        >
          派单中，仅被派单电工可接
        </van-button>
        <van-button
          v-else-if="userStore.isCustomer && demand.status === 'OPEN'"
          round
          block
          plain
          type="danger"
          :loading="acting"
          @click="cancelDemand"
        >
          撤销需求
        </van-button>
        <van-button
          v-if="demand.status !== 'OPEN'"
          round
          block
          plain
          disabled
        >
          {{ statusLabel(demand.status) }}
        </van-button>
      </div>
    </template>

    <van-loading v-else class="center-loading" size="24">加载中...</van-loading>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { showImagePreview, showToast } from 'vant'
import { demandsApi, dispatchesApi, ordersApi } from '../api'
import { useUserStore } from '../stores/user'
import type { Demand, MatchCandidate, Order } from '../types'

const route = useRoute()
const userStore = useUserStore()
const demandId = Number(route.params.id)

const demand = ref<Demand | null>(null)
const candidates = ref<MatchCandidate[]>([])
const activeOrder = ref<Order | null>(null)
const loading = ref(true)
const acting = ref(false)
// 当前电工是否被派单到该需求（派单中仅被派单者可接）
const dispatched = ref(false)

const STATUS_LABELS: Record<string, string> = {
  OPEN: '待接单',
  ACCEPTED: '已接单',
  ON_SITE: '已上门',
  REPAIRING: '维修中',
  AWAITING_ACCEPTANCE: '待验收',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  OFFLINE: '已下架',
}
function statusLabel(s: string) {
  return STATUS_LABELS[s] || s
}
function deviceLabel(t: string) {
  return t === 'TRANSFORMER' ? '变压器' : '充电桩'
}
function certLabel(t: string) {
  return { TRANSFORMER: '变压器资质', CHARGING_PILE: '充电桩资质', BOTH: '双资质' }[t] || t
}
function maskPhone(p?: string) {
  if (!p) return ''
  if (p.includes('*')) return p // 阶段四：后端已按角色脱敏，幂等避免双重脱敏
  return p.slice(0, 3) + '****' + p.slice(7)
}
function formatTime(s: string) {
  return new Date(s).toLocaleString('zh-CN', { hour12: false })
}

const photoList = computed(() => (demand.value?.photos || '').split(',').filter(Boolean))
// 发布者本人 + 待接单状态才可编辑
const canEdit = computed(
  () =>
    !!userStore.isCustomer &&
    demand.value?.status === 'OPEN' &&
    userStore.user?.id === demand.value?.customer?.id,
)

function previewPhotos(start: number) {
  showImagePreview({ images: photoList.value, startPosition: start })
}

async function loadData() {
  loading.value = true
  try {
    const d = await demandsApi.detail(demandId)
    demand.value = d
    activeOrder.value = d.orders?.find((o: Order) => o.status !== 'CANCELLED') ?? null
    const match = await demandsApi.match(demandId)
    candidates.value = match.candidates
    if (userStore.isElectrician) {
      try {
        const mine = await dispatchesApi.mine()
        dispatched.value = mine.some((x) => x.demandId === demandId)
      } catch {
        dispatched.value = false
      }
    }
  } finally {
    loading.value = false
  }
}

async function acceptOrder() {
  acting.value = true
  try {
    await ordersApi.accept(demandId)
    showToast('接单成功，请尽快联系需求方')
    loadData()
  } catch (e: any) {
    showToast(e.response?.data?.message || '接单失败')
  } finally {
    acting.value = false
  }
}

async function cancelDemand() {
  acting.value = true
  try {
    await demandsApi.cancel(demandId)
    showToast('已撤销')
    loadData()
  } catch (e: any) {
    showToast(e.response?.data?.message || '撤销失败')
  } finally {
    acting.value = false
  }
}

onMounted(loadData)
</script>

<style scoped>
.desc {
  margin-bottom: 6px;
}
.meta {
  font-size: 12px;
  color: #969799;
  margin-top: 2px;
}
.photos {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 16px;
}
.section-title {
  font-size: 14px;
  font-weight: 600;
  margin: 16px 8px 8px;
}
.action-bar {
  margin-top: 20px;
  padding: 0 16px;
}
.edit-btn {
  margin-bottom: 12px;
}
.center-loading {
  text-align: center;
  margin-top: 80px;
}
</style>
