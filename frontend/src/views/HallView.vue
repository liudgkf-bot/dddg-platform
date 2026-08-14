<template>
  <div class="page">
    <van-nav-bar title="需求大厅" fixed placeholder />
    <van-tabs v-model:active="activeTab" @change="loadDemands">
      <van-tab title="全部" name="" />
      <van-tab title="变压器" name="TRANSFORMER" />
      <van-tab title="充电桩" name="CHARGING_PILE" />
    </van-tabs>

    <!-- 派单给我（电工）：平台优先派单，超时未响应进入下方抢单池 -->
    <template v-if="userStore.isElectrician && dispatches.length">
      <div class="section-title">派单给我（优先响应）</div>
      <van-cell-group inset class="dispatch-group">
        <van-cell
          v-for="d in dispatches"
          :key="d.id"
          :title="d.demand?.title"
          :label="`${d.demand?.address ?? ''} · 预算 ${d.demand?.budget != null ? '¥' + d.demand.budget : '面议'}`"
          is-link
          @click="goDetail(d.demandId)"
        >
          <template #value>
            <div class="dispatch-actions" @click.stop>
              <van-button
                size="mini"
                round
                type="primary"
                :loading="actingId === d.id"
                @click="acceptDispatch(d)"
              >
                接单
              </van-button>
              <van-button size="mini" round plain @click="rejectDispatch(d)">
                拒绝
              </van-button>
            </div>
          </template>
        </van-cell>
      </van-cell-group>
    </template>

    <div class="section-title" v-if="userStore.isElectrician">抢单池（人人可接）</div>
    <van-empty v-if="!loading && demands.length === 0" description="暂无需求，点击下方发布按钮发布第一个需求吧" />

    <van-card
      v-for="d in demands"
      :key="d.id"
      class="demand-card"
      :title="d.title"
      :desc="d.description"
      :tag="deviceLabel(d.deviceType)"
      @click="goDetail(d.id)"
    >
      <template #tags>
        <van-tag plain type="primary">{{ deviceLabel(d.deviceType) }}</van-tag>
        <van-tag plain v-if="d.poolStatus === 'DISPATCHING'" type="warning">派单中</van-tag>
        <van-tag plain v-if="d.budget" type="danger">预算 ¥{{ d.budget }}</van-tag>
      </template>
      <template #footer>
        <div class="footer-row">
          <span class="addr">{{ d.address }}</span>
          <span class="time">{{ formatTime(d.createdAt) }}</span>
        </div>
      </template>
    </van-card>

    <div style="text-align: center; margin-top: 12px" v-if="loading">
      <van-loading size="20">加载中...</van-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { demandsApi, dispatchesApi, ordersApi } from '../api'
import { useUserStore } from '../stores/user'
import type { Demand, Dispatch } from '../types'

const router = useRouter()
const userStore = useUserStore()
const activeTab = ref('')
const loading = ref(false)
const demands = ref<Demand[]>([])
const dispatches = ref<Dispatch[]>([])
const actingId = ref<number | null>(null)

function deviceLabel(t: string) {
  return t === 'TRANSFORMER' ? '变压器' : '充电桩'
}
function formatTime(s: string) {
  return new Date(s).toLocaleString('zh-CN', { hour12: false })
}
function goDetail(id: number) {
  router.push(`/demands/${id}`)
}

async function loadDemands() {
  loading.value = true
  try {
    demands.value = await demandsApi.list(activeTab.value || undefined)
  } finally {
    loading.value = false
  }
}

// 待响应派单（派单给我）
async function loadDispatches() {
  if (!userStore.isElectrician) return
  try {
    dispatches.value = await dispatchesApi.mine()
  } catch {
    // 忽略：派单区非关键路径
  }
}

async function acceptDispatch(d: Dispatch) {
  actingId.value = d.id
  try {
    await ordersApi.accept(d.demandId)
    showToast('接单成功，请尽快联系需求方')
  } catch (e: any) {
    showToast(e.response?.data?.message || '接单失败')
  } finally {
    actingId.value = null
    loadDispatches()
    loadDemands()
  }
}

async function rejectDispatch(d: Dispatch) {
  actingId.value = d.id
  try {
    await dispatchesApi.reject(d.id)
    showToast('已拒绝该派单')
  } catch (e: any) {
    showToast(e.response?.data?.message || '操作失败')
  } finally {
    actingId.value = null
    loadDispatches()
  }
}

onMounted(() => {
  loadDemands()
  loadDispatches()
})
</script>

<style scoped>
.section-title {
  font-size: 14px;
  font-weight: 600;
  margin: 12px 8px 8px;
}
.dispatch-group {
  margin-bottom: 4px;
}
.dispatch-actions {
  display: flex;
  gap: 6px;
}
.footer-row {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: #969799;
}
.addr {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 60%;
}
</style>
