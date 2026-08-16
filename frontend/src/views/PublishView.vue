<template>
  <div class="page">
    <van-nav-bar
      :title="isEdit ? '编辑需求' : '发布维护需求'"
      left-arrow
      fixed
      placeholder
      @click-left="$router.back()"
    />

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
        <van-field name="photos" label="故障照片">
          <template #input>
            <van-uploader
              v-model="fileList"
              multiple
              :max-count="6"
              accept="image/*"
              :after-read="afterRead"
              :before-read="beforeRead"
            />
          </template>
        </van-field>
      </van-cell-group>

      <van-cell-group inset title="位置信息">
        <van-field
          v-model="form.address"
          name="address"
          label="地址"
          placeholder="请输入详细地址"
          :rules="[{ required: true, message: '请输入地址' }]"
        >
          <template #button>
            <van-button size="small" plain type="primary" :loading="geocoding" @click="geocode">
              地址解析
            </van-button>
          </template>
        </van-field>
        <van-field name="location" label="定位" readonly :model-value="locationText">
          <template #button>
            <van-button size="small" type="primary" @click="locate" :loading="locating">
              获取定位
            </van-button>
          </template>
        </van-field>
        <!-- 手动坐标兜底：浏览器定位不可用（非 HTTPS/无定位源）且未配置 AMAP_KEY 时仍可发布 -->
        <van-field
          v-model="latText"
          name="lat"
          label="纬度"
          type="number"
          placeholder="如 31.2304"
        />
        <van-field
          v-model="lngText"
          name="lng"
          label="经度"
          type="number"
          placeholder="如 121.4737"
        >
          <template #button>
            <van-button size="small" plain type="primary" @click="applyManual">
              应用坐标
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
          {{ isEdit ? '保存修改' : '发布需求' }}
        </van-button>
      </div>
    </van-form>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { showToast } from 'vant'
import type { UploaderFileListItem } from 'vant'
import { demandsApi, lbsApi, uploadsApi } from '../api'
import { useUserStore } from '../stores/user'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()
const submitting = ref(false)
const locating = ref(false)
const geocoding = ref(false)

const editId = computed(() => (route.params.id ? Number(route.params.id) : null))
const isEdit = computed(() => editId.value !== null)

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

const fileList = ref<UploaderFileListItem[]>([])

const locationText = computed(() =>
  form.lat != null && form.lng != null
    ? `已定位 (${form.lat.toFixed(4)}, ${form.lng.toFixed(4)})`
    : '未定位（可获取定位 / 地址解析 / 手动填写坐标）',
)

const latText = ref('')
const lngText = ref('')

// 手动坐标兜底：解析表单填写值，合法则写入 form.lat/lng，返回是否成功（不弹提示）
function tryApplyManual(): boolean {
  if (form.lat != null && form.lng != null) return true
  if (!latText.value || !lngText.value) return false
  const lat = Number(latText.value)
  const lng = Number(lngText.value)
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false
  form.lat = lat
  form.lng = lng
  return true
}

function applyManual() {
  if (tryApplyManual()) showToast('已应用坐标')
  else showToast('请填写正确的纬度（-90~90）与经度（-180~180）')
}

function beforeRead(file: File | File[]) {
  const files = Array.isArray(file) ? file : [file]
  if (files.some((f) => f.size > 5 * 1024 * 1024)) {
    showToast('图片不能超过 5MB')
    return false
  }
  if (files.some((f) => !f.type.startsWith('image/'))) {
    showToast('仅支持图片文件')
    return false
  }
  return true
}

// 上传源用 item.file（原始 File），不用 item.content（base64 预览）
async function afterRead(items: UploaderFileListItem | UploaderFileListItem[]) {
  const list = Array.isArray(items) ? items : [items]
  for (const item of list) {
    if (!item.file) continue
    try {
      const res = await uploadsApi.upload(item.file as File)
      item.status = 'done'
      item.url = res.url
    } catch {
      item.status = 'failed'
      item.message = '上传失败'
    }
  }
}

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
      latText.value = String(pos.coords.latitude)
      lngText.value = String(pos.coords.longitude)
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

// 高德地址解析（后端未配置 AMAP_KEY 时自动提示改用定位）
async function geocode() {
  if (!form.address.trim()) {
    showToast('请先填写地址')
    return
  }
  geocoding.value = true
  try {
    const res = await lbsApi.geocode(form.address.trim())
    form.lat = res.lat
    form.lng = res.lng
    latText.value = String(res.lat)
    lngText.value = String(res.lng)
    showToast(`已解析：${res.formattedAddress || form.address}`)
  } catch (e: any) {
    showToast(e.response?.data?.message || '地址解析失败，请使用定位按钮')
  } finally {
    geocoding.value = false
  }
}

async function onSubmit() {
  // 坐标缺失时先尝试应用手动填写的经纬度（自动定位/地址解析均不可用的兜底）
  if ((form.lat == null || form.lng == null) && !tryApplyManual()) {
    showToast('请先获取定位、地址解析或手动填写坐标')
    return
  }
  const photos = fileList.value
    .filter((f) => f.url && f.status !== 'failed')
    .map((f) => f.url)
    .join(',')
  const payload = {
    deviceType: form.deviceType,
    title: form.title,
    description: form.description,
    photos: photos || undefined,
    address: form.address,
    lat: form.lat,
    lng: form.lng,
    budget: form.budget ? Number(form.budget) : undefined,
    deadline: form.deadline || undefined,
  }
  submitting.value = true
  try {
    if (isEdit.value) {
      await demandsApi.update(editId.value!, payload)
      showToast('已保存修改')
      router.push(`/demands/${editId.value}`)
    } else {
      await demandsApi.create(payload)
      showToast('发布成功')
      router.push('/hall')
    }
  } catch (e: any) {
    showToast(e.response?.data?.message || (isEdit.value ? '保存失败' : '发布失败'))
  } finally {
    submitting.value = false
  }
}

// 编辑模式：加载原需求回填表单
onMounted(async () => {
  if (!isEdit.value) return
  try {
    const d = await demandsApi.detail(editId.value!)
    form.deviceType = d.deviceType
    form.title = d.title
    form.description = d.description
    form.address = d.address
    form.lat = d.lat
    form.lng = d.lng
    form.budget = d.budget ? String(d.budget) : ''
    form.deadline = d.deadline ? String(d.deadline).slice(0, 10) : ''
    if (d.photos) {
      fileList.value = d.photos.split(',').map((url: string) => ({ url }))
    }
  } catch {
    showToast('需求加载失败')
    router.replace('/hall')
  }
})
</script>

<style scoped>
.submit-wrap {
  margin: 24px 16px 0;
}
</style>
