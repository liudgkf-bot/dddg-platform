<template>
  <div class="page">
    <van-nav-bar title="发布维护需求" fixed placeholder />

    <van-notice-bar
      v-if="!userStore.isCustomer"
      left-icon="info-o"
      text="电工账号也可以体验发布流程（演示模式）"
    />

    <van-form @submit="onSubmit">
      <van-cell-group inset title="设备信息">
        <van-field name="deviceType" label="设备类型">
          <template #input>
            <van-radio-group v-model="form.deviceType" direction="horizontal">
              <van-radio name="CHARGING_PILE">充电桩</van-radio>
              <van-radio name="TRANSFORMER">变压器</van-radio>
            </van-radio-group>
          </template>
        </van-field>
        <van-field
          v-model="form.title"
          name="title"
          label="标题"
          placeholder="如：园区3号充电桩无法充电"
          :rules="[{ required: true, message: '请输入标题' }]"
        />
        <van-field
          v-model="form.description"
          name="description"
          label="故障描述"
          type="textarea"
          rows="3"
          autosize
          placeholder="请描述设备故障现象"
          :rules="[{ required: true, message: '请输入故障描述' }]"
        />
      </van-cell-group>

      <van-cell-group inset title="位置信息">
        <van-field
          v-model="form.address"
          name="address"
          label="地址"
          placeholder="请输入详细地址"
          :rules="[{ required: true, message: '请输入地址' }]"
        />
        <van-field name="location" label="定位" readonly :model-value="locationText">
          <template #button>
            <van-button size="small" type="primary" @click="locate" :loading="locating">
              获取定位
            </van-button>
          </template>
        </van-field>
      </van-cell-group>

      <van-cell-group inset title="预算与时效（选填）">
        <van-field v-model="form.budget" name="budget" label="预算(元)" type="number" placeholder="如 500" />
        <van-field v-model="form.deadline" name="deadline" label="期望完成" placeholder="如 2026-08-15" />
      </van-cell-group>

      <div class="submit-wrap">
        <van-button round block type="primary" native-type="submit" :loading="submitting">
          发布需求
        </van-button>
      </div>
    </van-form>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { demandsApi } from '../api'
import { useUserStore } from '../stores/user'

const router = useRouter()
const userStore = useUserStore()
const submitting = ref(false)
const locating = ref(false)

const form = reactive({
  deviceType: 'CHARGING_PILE',
  title: '',
  description: '',
  address: '',
  lat: null as number | null,
  lng: null as number | null,
  budget: '',
  deadline: '',
})

const locationText = computed(() =>
  form.lat != null && form.lng != null
    ? `已定位 (${form.lat.toFixed(4)}, ${form.lng.toFixed(4)})`
    : '未定位（建议先定位）',
)

// 浏览器 GPS 定位（免费，无需地图 API）
function locate() {
  if (!navigator.geolocation) {
    showToast('当前浏览器不支持定位')
    return
  }
  locating.value = true
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      form.lat = pos.coords.latitude
      form.lng = pos.coords.longitude
      locating.value = false
      showToast('定位成功')
    },
    () => {
      locating.value = false
      showToast('定位失败，请检查浏览器定位权限')
    },
    { enableHighAccuracy: true, timeout: 10000 },
  )
}

async function onSubmit() {
  if (form.lat == null || form.lng == null) {
    showToast('请先获取定位')
    return
  }
  submitting.value = true
  try {
    await demandsApi.create({
      deviceType: form.deviceType,
      title: form.title,
      description: form.description,
      address: form.address,
      lat: form.lat,
      lng: form.lng,
      budget: form.budget ? Number(form.budget) : undefined,
      deadline: form.deadline || undefined,
    })
    showToast('发布成功')
    router.push('/hall')
  } catch (e: any) {
    showToast(e.response?.data?.message || '发布失败')
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.submit-wrap {
  margin: 24px 16px 0;
}
</style>
