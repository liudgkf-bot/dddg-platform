<template>
  <div class="page">
    <van-nav-bar title="提现监管" fixed placeholder />

    <van-tabs v-model:active="activeTab" @change="() => load()">
      <van-tab title="待审核" name="REQUESTED" />
      <van-tab title="已打款" name="PAID" />
      <van-tab title="已驳回" name="REJECTED" />
      <van-tab title="全部" name="" />
    </van-tabs>

    <van-empty v-if="!loading && list.length === 0" description="暂无提现单" />

    <van-cell-group inset v-for="w in list" :key="w.id" class="withdraw-card">
      <van-cell
        :title="`${w.electrician?.name ?? '电工'} · ¥${w.amount.toFixed(2)}`"
        :label="`${maskPhone(w.electrician?.phone)} | 申请于 ${formatTime(w.createdAt)}${w.note ? ` | 备注：${w.note}` : ''}`"
      >
        <template #value>
          <van-tag :type="statusTag(w.status)">{{ statusLabel(w.status) }}</van-tag>
        </template>
      </van-cell>
      <div class="withdraw-btns" v-if="w.status === 'REQUESTED'">
        <van-button
          size="small"
          type="success"
          round
          :loading="actingId === w.id"
          @click="doApprove(w)"
        >
          通过打款
        </van-button>
        <van-button size="small" type="danger" plain round @click="openReject(w)">
          驳回
        </van-button>
      </div>
    </van-cell-group>

    <!-- 驳回备注弹窗 -->
    <van-dialog
      v-model:show="showReject"
      title="驳回提现"
      show-cancel-button
      @confirm="submitReject"
    >
      <van-field
        v-model="rejectNote"
        type="textarea"
        rows="2"
        maxlength="200"
        label="驳回原因"
        placeholder="选填，将通知电工"
        show-word-limit
      />
    </van-dialog>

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
import type { Withdrawal } from '../../types'

const activeTab = ref('REQUESTED')
const actingId = ref<number | null>(null)
const showReject = ref(false)
const rejectId = ref<number | null>(null)
const rejectNote = ref('')

const { list, loading, hasMore, load, loadMore } = usePagedList<Withdrawal>((page, pageSize) =>
  adminApi.listWithdrawals(activeTab.value || undefined, { page, pageSize }),
)

function statusLabel(s: string) {
  return { REQUESTED: '待审核', PAID: '已打款', REJECTED: '已驳回' }[s] || s
}
function statusTag(s: string): any {
  return { PAID: 'success', REJECTED: 'danger', REQUESTED: 'warning' }[s] || 'default'
}
function maskPhone(p?: string) {
  if (!p) return ''
  if (p.includes('*')) return p // 阶段四：后端已脱敏，幂等避免双重脱敏
  return p.slice(0, 3) + '****' + p.slice(7)
}
function formatTime(s: string) {
  return new Date(s).toLocaleString('zh-CN', { hour12: false })
}

async function doApprove(w: Withdrawal) {
  try {
    await showConfirmDialog({
      title: '通过提现',
      message: `确认向 ${w.electrician?.name ?? '该电工'} 打款 ¥${w.amount.toFixed(2)}？`,
    })
  } catch {
    return
  }
  actingId.value = w.id
  try {
    await adminApi.approveWithdrawal(w.id)
    showToast('已打款')
    load()
  } catch (e: any) {
    showToast(e.response?.data?.message || '操作失败')
  } finally {
    actingId.value = null
  }
}

function openReject(w: Withdrawal) {
  rejectId.value = w.id
  rejectNote.value = ''
  showReject.value = true
}

async function submitReject() {
  if (!rejectId.value) return
  try {
    await adminApi.rejectWithdrawal(rejectId.value, rejectNote.value.trim() || undefined)
    showToast('已驳回')
    load()
  } catch (e: any) {
    showToast(e.response?.data?.message || '操作失败')
  }
}

onMounted(() => load())
</script>

<style scoped>
.withdraw-card {
  margin-bottom: 12px;
}
.load-more {
  text-align: center;
  margin-top: 12px;
}
.withdraw-btns {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
  padding: 8px 16px 12px;
}
</style>
