<template>
  <div class="page">
    <van-nav-bar title="评价监管" fixed placeholder />

    <van-notice-bar
      left-icon="info-o"
      text="电工对恶意差评可向平台申诉，核实后可删除评价并自动重算信用分"
    />

    <van-empty v-if="!loading && list.length === 0" description="暂无评价" />

    <van-cell-group inset v-for="r in list" :key="r.id" class="review-card">
      <van-cell
        :title="`${r.reviewer?.name ?? '匿名'} → ${r.reviewee?.name ?? '对方'}`"
        :label="`工单：${r.order?.demand?.title ?? '#' + (r.order?.id ?? r.orderId)} | ${r.comment || '无评语'} | ${formatTime(r.createdAt)}`"
      >
        <template #value>
          <van-rate :model-value="r.score" readonly size="14" />
        </template>
      </van-cell>
      <div class="review-btns">
        <van-button
          size="small"
          type="danger"
          plain
          round
          :loading="actingId === r.id"
          @click="doDelete(r)"
        >
          删除（差评申诉）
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
import type { Review } from '../../types'

const actingId = ref<number | null>(null)

const { list, loading, hasMore, load, loadMore } = usePagedList<Review>((page, pageSize) =>
  adminApi.listReviews({ page, pageSize }),
)

function formatTime(s: string) {
  return new Date(s).toLocaleString('zh-CN', { hour12: false })
}

async function doDelete(r: Review) {
  try {
    await showConfirmDialog({
      title: '删除评价',
      message: `确认删除 ${r.reviewer?.name ?? '该用户'} 对 ${r.reviewee?.name ?? '对方'} 的 ${r.score} 星评价？删除后将重算被评价方信用分。`,
    })
  } catch {
    return
  }
  actingId.value = r.id
  try {
    await adminApi.deleteReview(r.id)
    showToast('已删除')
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
.review-card {
  margin-bottom: 12px;
}
.load-more {
  text-align: center;
  margin-top: 12px;
}
.review-btns {
  display: flex;
  justify-content: flex-end;
  padding: 8px 16px 12px;
}
</style>
