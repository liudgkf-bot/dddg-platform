<template>
  <div class="page">
    <van-nav-bar title="资质审核" fixed placeholder />

    <van-empty v-if="!loading && list.length === 0" description="暂无待审核资质" />

    <van-cell-group inset v-for="p in list" :key="p.id" class="audit-card">
      <van-cell
        :title="`${p.user?.name ?? '电工'} · ${p.certNo}`"
        :label="`${certLabel(p.certType)} | ${p.skills || '无技能标签'} | ${maskPhone(p.user?.phone)}`"
      />
      <div class="audit-row">
        <van-image
          v-if="p.certPhoto"
          :src="p.certPhoto"
          width="64"
          height="64"
          fit="cover"
          radius="4"
          class="cert-photo"
          @click="showImagePreview([p.certPhoto])"
        />
        <span v-else class="no-photo">未上传证书照片</span>
        <div class="audit-btns">
          <van-button size="small" type="success" round :loading="actingId === p.id" @click="doApprove(p)">
            通过
          </van-button>
          <van-button size="small" type="danger" plain round @click="doReject(p)">
            驳回
          </van-button>
        </div>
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
import { showConfirmDialog, showImagePreview, showToast } from 'vant'
import { adminApi } from '../../api'
import { usePagedList } from '../../composables/usePagedList'

const actingId = ref<number | null>(null)

const { list, loading, hasMore, load, loadMore } = usePagedList<any>((page, pageSize) =>
  adminApi.pending({ page, pageSize }),
)

function certLabel(t: string) {
  return { TRANSFORMER: '变压器资质', CHARGING_PILE: '充电桩资质', BOTH: '双资质' }[t] || t
}
function maskPhone(p?: string) {
  if (!p) return ''
  if (p.includes('*')) return p // 阶段四：后端已脱敏，幂等避免双重脱敏
  return p.slice(0, 3) + '****' + p.slice(7)
}

async function doApprove(p: any) {
  try {
    await showConfirmDialog({ title: '通过审核', message: `确认通过 ${p.user?.name ?? '该电工'} 的资质申请？` })
  } catch {
    return
  }
  actingId.value = p.id
  try {
    await adminApi.approve(p.id)
    showToast('已通过')
    load()
  } catch (e: any) {
    showToast(e.response?.data?.message || '操作失败')
  } finally {
    actingId.value = null
  }
}

async function doReject(p: any) {
  try {
    await showConfirmDialog({ title: '驳回资质', message: `确认驳回 ${p.user?.name ?? '该电工'} 的资质申请？` })
  } catch {
    return
  }
  actingId.value = p.id
  try {
    await adminApi.reject(p.id)
    showToast('已驳回')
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
.audit-card {
  margin-bottom: 12px;
}
.audit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 16px 12px;
}
.cert-photo {
  border: 1px solid #ebedf0;
}
.no-photo {
  font-size: 12px;
  color: #969799;
}
.audit-btns {
  display: flex;
  gap: 8px;
}
.load-more {
  text-align: center;
  margin-top: 12px;
}
</style>
