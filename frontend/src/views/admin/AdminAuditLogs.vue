<template>
  <div class="page">
    <van-nav-bar title="操作审计日志" fixed placeholder />

    <van-empty v-if="!loading && list.length === 0" description="暂无审计记录" />

    <van-cell-group inset v-for="log in list" :key="log.id" class="log-card">
      <van-cell
        :title="actionLabel(log.action)"
        :label="`${log.admin?.name ?? '管理员'} · ${targetLabel(log.targetType)}${log.targetId ? ' #' + log.targetId : ''} · ${formatTime(log.createdAt)}`"
      >
        <template #value>
          <van-tag plain type="primary">{{ log.action }}</van-tag>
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
import type { AuditLog } from '../../types'

const ACTION_LABELS: Record<string, string> = {
  PROFILE_APPROVE: '资质审核通过',
  PROFILE_REJECT: '资质审核驳回',
  DEMAND_OFFLINE: '需求下架',
  DEMAND_FORCE_POOL: '催单转抢单池',
  DEMAND_RESTORE: '需求恢复上架',
  WITHDRAWAL_APPROVE: '提现打款',
  WITHDRAWAL_REJECT: '提现驳回',
  REVIEW_DELETE: '删除评价',
  UPLOADS_CLEANUP: '孤儿文件清理',
}
const TARGET_LABELS: Record<string, string> = {
  ELECTRICIAN_PROFILE: '电工资质',
  DEMAND: '需求',
  WITHDRAWAL: '提现单',
  REVIEW: '评价',
  UPLOADS: '上传文件',
}
function actionLabel(a: string) {
  return ACTION_LABELS[a] || a
}
function targetLabel(t: string) {
  return TARGET_LABELS[t] || t
}
function formatTime(s: string) {
  return new Date(s).toLocaleString('zh-CN', { hour12: false })
}

const { list, loading, hasMore, load, loadMore } = usePagedList<AuditLog>((page, pageSize) =>
  adminApi.auditLogs({ page, pageSize }),
)

onMounted(() => load())
</script>

<style scoped>
.log-card {
  margin-bottom: 12px;
}
.load-more {
  text-align: center;
  margin-top: 12px;
}
</style>
