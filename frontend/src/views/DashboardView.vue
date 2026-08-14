<template>
  <div class="page">
    <van-nav-bar title="数据中心" left-arrow fixed placeholder @click-left="$router.back()" />

    <van-empty v-if="!loading && !stats" description="暂无数据" />

    <!-- 需求方看板：工单 / 费用 -->
    <template v-if="stats && stats.role === 'CUSTOMER'">
      <div class="section-title">我的工单</div>
      <van-grid :column-num="3" :border="false" class="stat-grid">
        <van-grid-item>
          <div class="stat-num">{{ stats.orders.total }}</div>
          <div class="stat-label">工单总数</div>
        </van-grid-item>
        <van-grid-item>
          <div class="stat-num">{{ stats.orders.inProgress }}</div>
          <div class="stat-label">进行中</div>
        </van-grid-item>
        <van-grid-item>
          <div class="stat-num">{{ stats.orders.completed }}</div>
          <div class="stat-label">已完成</div>
        </van-grid-item>
      </van-grid>
      <div class="section-title">费用</div>
      <van-cell-group inset>
        <van-cell title="累计支付金额" :value="`¥${stats.paidAmount.toFixed(2)}`" />
      </van-cell-group>
    </template>

    <!-- 电工看板：收入 / 信用 / 接单 -->
    <template v-if="stats && stats.role === 'ELECTRICIAN'">
      <div class="section-title">收入</div>
      <van-grid :column-num="2" :border="false" class="stat-grid">
        <van-grid-item>
          <div class="stat-num">¥{{ stats.income.earned.toFixed(2) }}</div>
          <div class="stat-label">累计所得</div>
        </van-grid-item>
        <van-grid-item>
          <div class="stat-num">¥{{ stats.income.balance.toFixed(2) }}</div>
          <div class="stat-label">可提现余额</div>
        </van-grid-item>
      </van-grid>
      <div class="section-title">信用</div>
      <van-grid :column-num="2" :border="false" class="stat-grid">
        <van-grid-item>
          <div class="stat-num">{{ stats.credit.creditScore }}</div>
          <div class="stat-label">信用分</div>
        </van-grid-item>
        <van-grid-item>
          <div class="stat-num">{{ stats.credit.avgRating == null ? '—' : stats.credit.avgRating }}</div>
          <div class="stat-label">平均星级（5 分制）</div>
        </van-grid-item>
      </van-grid>
      <div class="section-title">接单</div>
      <van-grid :column-num="3" :border="false" class="stat-grid">
        <van-grid-item>
          <div class="stat-num">{{ stats.orders.total }}</div>
          <div class="stat-label">接单总数</div>
        </van-grid-item>
        <van-grid-item>
          <div class="stat-num">{{ stats.orders.completed }}</div>
          <div class="stat-label">已完成</div>
        </van-grid-item>
        <van-grid-item>
          <div class="stat-num">{{ stats.orders.completionRate }}%</div>
          <div class="stat-label">完成率</div>
        </van-grid-item>
      </van-grid>
    </template>

    <div style="text-align: center; margin-top: 40px" v-if="loading">
      <van-loading size="20">加载中...</van-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { statsApi } from '../api'
import type { StatsMine } from '../types'

const stats = ref<StatsMine | null>(null)
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    stats.value = await statsApi.mine()
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.section-title {
  font-size: 14px;
  font-weight: 600;
  margin: 16px 8px 8px;
}
.stat-grid {
  margin: 0 8px;
}
.stat-num {
  font-size: 22px;
  font-weight: 600;
  color: #323233;
}
.stat-label {
  font-size: 12px;
  color: #969799;
  margin-top: 4px;
}
</style>
