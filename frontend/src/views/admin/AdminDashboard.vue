<template>
  <div class="page">
    <van-nav-bar title="数据看板" fixed placeholder />

    <van-empty v-if="!loading && !stats" description="暂无数据" />

    <van-grid v-if="stats" :column-num="2" :border="false" class="stat-grid">
      <van-grid-item v-for="c in cards" :key="c.label">
        <div class="stat-num">{{ c.value }}</div>
        <div class="stat-label">{{ c.label }}</div>
      </van-grid-item>
    </van-grid>

    <div style="text-align: center; margin-top: 40px" v-if="loading">
      <van-loading size="20">加载中...</van-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { adminApi } from '../../api'

const stats = ref<any>(null)
const loading = ref(false)

const cards = computed(() => {
  const s = stats.value
  if (!s) return []
  return [
    { label: '注册用户', value: s.users },
    { label: '电工数量', value: s.electricians },
    { label: '待审核资质', value: s.pendingProfiles },
    { label: '需求总数', value: s.demands.total },
    { label: '待接单需求', value: s.demands.open },
    { label: '已完成需求', value: s.demands.completed },
    { label: '工单总数', value: s.orders.total },
    { label: '已完成工单', value: s.orders.completed },
    { label: '成交金额(元)', value: s.settlements.amount },
    { label: '平台佣金(元)', value: s.settlements.commission },
    { label: '待审核提现', value: s.withdrawals.pending },
    { label: '已打款金额(元)', value: s.withdrawals.paidTotal },
    // 阶段三：平台核心指标
    { label: 'GMV(元)', value: s.platform.gmv },
    { label: '已收佣金(元)', value: s.platform.commission },
    { label: '匹配率(%)', value: s.platform.matchRate },
    { label: '30分钟响应率(%)', value: s.platform.responseWithin30Rate },
    { label: '平均接单耗时(分)', value: s.platform.avgAcceptMinutes ?? '-' },
    { label: '派单响应均值(分)', value: s.platform.avgDispatchResponseMinutes ?? '-' },
  ]
})

async function load() {
  loading.value = true
  try {
    stats.value = await adminApi.stats()
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.stat-grid {
  margin-top: 8px;
}
.stat-num {
  font-size: 24px;
  font-weight: 600;
  color: #323233;
}
.stat-label {
  font-size: 12px;
  color: #969799;
  margin-top: 4px;
}
</style>
