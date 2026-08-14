<template>
  <div class="page">
    <van-nav-bar title="消息通知" fixed placeholder>
      <template #right>
        <span class="read-all" @click="markAll">全部已读</span>
      </template>
    </van-nav-bar>

    <van-empty v-if="!loading && list.length === 0" description="暂无消息" />

    <van-cell-group inset v-for="n in list" :key="n.id" class="msg-card">
      <van-cell
        :title="n.title"
        :label="n.content"
        @click="openNotification(n)"
      >
        <template #icon>
          <van-badge v-if="!n.readAt" dot class="unread-dot"><div class="dot-inner" /></van-badge>
        </template>
        <template #value>
          <span class="time">{{ formatTime(n.createdAt) }}</span>
        </template>
      </van-cell>
    </van-cell-group>

    <div style="text-align: center; margin-top: 12px" v-if="loading">
      <van-loading size="20">加载中...</van-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { showToast } from 'vant'
import { notificationsApi } from '../api'
import type { AppNotification } from '../types'

const list = ref<AppNotification[]>([])
const loading = ref(false)

function formatTime(s: string) {
  return new Date(s).toLocaleString('zh-CN', { hour12: false })
}

async function load() {
  loading.value = true
  try {
    const res = await notificationsApi.mine()
    list.value = res.list
  } finally {
    loading.value = false
  }
}

// 点击通知：标记已读（工单详情页未建，暂不跳转）
async function openNotification(n: AppNotification) {
  if (n.readAt) return
  try {
    await notificationsApi.read(n.id)
    n.readAt = new Date().toISOString()
  } catch (e: any) {
    showToast(e.response?.data?.message || '操作失败')
  }
}

async function markAll() {
  try {
    await notificationsApi.readAll()
    list.value.forEach((n) => (n.readAt = n.readAt ?? new Date().toISOString()))
    showToast('已全部标记为已读')
  } catch (e: any) {
    showToast(e.response?.data?.message || '操作失败')
  }
}

onMounted(load)
</script>

<style scoped>
.read-all {
  font-size: 13px;
  color: #1989fa;
}
.msg-card {
  margin-bottom: 12px;
}
.unread-dot {
  margin-right: 8px;
}
.dot-inner {
  width: 8px;
  height: 8px;
}
.time {
  font-size: 11px;
  color: #c8c9cc;
}
</style>
