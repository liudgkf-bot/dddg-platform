<template>
  <div class="page">
    <van-nav-bar title="需求监管" fixed placeholder />

    <van-tabs v-model:active="activeTab" @change="() => load()">
      <van-tab title="全部" name="" />
      <van-tab title="待接单" name="OPEN" />
      <van-tab title="已接单" name="ACCEPTED" />
      <van-tab title="已完成" name="COMPLETED" />
      <van-tab title="已取消" name="CANCELLED" />
      <van-tab title="已下架" name="OFFLINE" />
    </van-tabs>

    <van-empty v-if="!loading && list.length === 0" description="暂无数据" />

    <van-cell-group inset v-for="d in list" :key="d.id" class="demand-group">
      <van-cell
        :title="d.title"
        :label="`${deviceLabel(d.deviceType)} | ${d.customer?.name ?? ''} | ${formatTime(d.createdAt)}`"
      >
        <template #value>
          <van-tag :type="tagType(d.status)">{{ statusLabel(d.status) }}</van-tag>
        </template>
      </van-cell>
      <div v-if="d.status === 'OPEN'" class="demand-actions">
        <van-button size="small" type="danger" plain round :loading="actingId === d.id" @click="doOffline(d)">
          下架
        </van-button>
      </div>
      <div v-if="d.status === 'OFFLINE'" class="demand-actions">
        <van-button size="small" type="primary" round :loading="actingId === d.id" @click="doRestore(d)">
          恢复上架
        </van-button>
      </div>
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
import { onMounted, ref } from 'vue'
import { showConfirmDialog, showToast } from 'vant'
import { adminApi } from '../../api'
import { usePagedList } from '../../composables/usePagedList'

const activeTab = ref('')
const actingId = ref<number | null>(null)

const { list, loading, hasMore, load, loadMore } = usePagedList<any>((page, pageSize) =>
  adminApi.listDemands(activeTab.value || undefined, { page, pageSize }),
)

const STATUS_LABELS: Record<string, string> = {
  OPEN: '待接单',
  ACCEPTED: '已接单',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
  OFFLINE: '已下架',
}
function statusLabel(s: string) {
  return STATUS_LABELS[s] || s
}
function tagType(s: string): any {
  return { COMPLETED: 'success', CANCELLED: 'default', OFFLINE: 'warning' }[s] || 'primary'
}
function deviceLabel(t: string) {
  return t === 'TRANSFORMER' ? '变压器' : '充电桩'
}
function formatTime(s: string) {
  return new Date(s).toLocaleString('zh-CN', { hour12: false })
}

async function doOffline(d: any) {
  try {
    await showConfirmDialog({ title: '下架需求', message: `确认下架「${d.title}」？下架后大厅不再展示。` })
  } catch {
    return
  }
  actingId.value = d.id
  try {
    await adminApi.offline(d.id)
    showToast('已下架')
    load()
  } catch (e: any) {
    showToast(e.response?.data?.message || '操作失败')
  } finally {
    actingId.value = null
  }
}

// 阶段四：恢复上架（直接进抢单池，不重复派单）
async function doRestore(d: any) {
  try {
    await showConfirmDialog({
      title: '恢复上架',
      message: `确认恢复「${d.title}」上架？将直接进入抢单池。`,
    })
  } catch {
    return
  }
  actingId.value = d.id
  try {
    await adminApi.restore(d.id)
    showToast('已恢复上架')
    load()
  } catch (e: any) {
    showToast(e.response?.data?.message || '操作失败')
  } finally {
    actingId.value = null
  }
}

onMounted(() => load())
</script>

<style scoped>
.demand-group {
  margin-bottom: 12px;
}
.demand-actions {
  padding: 8px 16px 12px;
  text-align: right;
}
.load-more {
  text-align: center;
  margin-top: 12px;
}
</style>
