<template>
  <div class="page">
    <van-nav-bar title="需求大厅" fixed placeholder />
    <van-tabs v-model:active="activeTab" @change="loadDemands">
      <van-tab title="全部" name="" />
      <van-tab title="变压器" name="TRANSFORMER" />
      <van-tab title="充电桩" name="CHARGING_PILE" />
    </van-tabs>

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
import { demandsApi } from '../api'
import type { Demand } from '../types'

const router = useRouter()
const activeTab = ref('')
const loading = ref(false)
const demands = ref<Demand[]>([])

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

onMounted(loadDemands)
</script>

<style scoped>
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
