<template>
  <div class="page">
    <van-nav-bar title="订单监管" fixed placeholder />

    <van-empty v-if="!loading && list.length === 0" description="暂无工单" />

    <van-cell-group inset v-for="o in list" :key="o.id" class="order-group">
      <van-cell
        :title="`#${o.id} ${o.demand?.title ?? ''}`"
        :label="`${deviceLabel(o.demand?.deviceType || '')} | 电工 ${o.electrician?.name ?? ''} | ${formatTime(o.createdAt)}`"
      >
        <template #value>
          <van-tag :type="tagType(o.status)">{{ statusLabel(o.status) }}</van-tag>
        </template>
      </van-cell>
    </van-cell-group>

    <div class="load-more" v-if="hasMore">
      <van-button size="small" plain round :loading="loading" @click="loadMore">
        加载更多
      </van-button>
    </div>
    <div style="text-align: center; margin-top: 12px" v-if="loading">
      <van-loading size="20">加载中...</van-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue'
import { adminApi } from '../../api'
import { usePagedList } from '../../composables/usePagedList'

const { list, loading, hasMore, load, loadMore } = usePagedList<any>((page, pageSize) =>
  adminApi.listOrders({ page, pageSize }),
)

const STATUS_LABELS: Record<string, string> = {
  ACCEPTED: '已接单',
  ON_SITE: '已上门',
  REPAIRING: '维修中',
  AWAITING_ACCEPTANCE: '待验收',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}
function statusLabel(s: string) {
  return STATUS_LABELS[s] || s
}
function tagType(s: string): any {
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

onMounted(() => load())
</script>

<style scoped>
.order-group {
  margin-bottom: 12px;
}
.load-more {
  text-align: center;
  margin-top: 12px;
}
</style>
