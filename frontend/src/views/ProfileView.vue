<template>
  <div class="page">
    <van-nav-bar title="个人中心" fixed placeholder />

    <van-cell-group inset class="user-card">
      <van-cell :title="userStore.user?.name" :label="roleLabel(userStore.user?.role)">
        <template #icon>
          <van-icon name="user-circle-o" size="36" class="user-icon" />
        </template>
        <template #value>
          <span class="phone">{{ maskPhone(userStore.user?.phone) }}</span>
        </template>
      </van-cell>
    </van-cell-group>

    <!-- 电工：资质档案 -->
    <template v-if="userStore.isElectrician">
      <div class="section-title">电工资质档案</div>
      <van-notice-bar
        v-if="profile"
        left-icon="info-o"
        :text="`审核状态：${profileStatusLabel(profile.status)}${profile.status === 'APPROVED' ? '，可正常接单' : ''}`"
      />
      <van-form @submit="saveProfile">
        <van-cell-group inset>
          <van-field v-model="profileForm.certNo" label="证书编号" placeholder="如 EP-2026-0001" :rules="[{ required: true, message: '请输入证书编号' }]" />
          <van-field name="certType" label="证书类型">
            <template #input>
              <van-radio-group v-model="profileForm.certType" direction="horizontal">
                <van-radio name="TRANSFORMER">变压器</van-radio>
                <van-radio name="CHARGING_PILE">充电桩</van-radio>
                <van-radio name="BOTH">双资质</van-radio>
              </van-radio-group>
            </template>
          </van-field>
          <van-field v-model="profileForm.skills" label="技能标签" placeholder="如 充电桩维修,急修,故障诊断" />
        </van-cell-group>
        <div class="btn-row">
          <van-button round block type="primary" native-type="submit" :loading="saving">
            提交审核
          </van-button>
        </div>
      </van-form>

      <div class="btn-row">
        <van-button round block plain type="primary" :loading="locating" @click="reportLocation">
          上报当前位置（接单用）
        </van-button>
      </div>
    </template>

    <!-- 需求方 -->
    <template v-if="userStore.isCustomer">
      <van-cell-group inset class="tips">
        <van-cell title="提示" label="在需求大厅浏览需求，或点击底部「发布」按钮发布维护需求，平台将智能匹配附近持证电工。" />
      </van-cell-group>
    </template>

    <div class="btn-row logout-row">
      <van-button round block plain type="danger" @click="logout">退出登录</van-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { usersApi } from '../api'
import { useUserStore } from '../stores/user'
import type { ElectricianProfile } from '../types'

const router = useRouter()
const userStore = useUserStore()
const profile = ref<ElectricianProfile | null>(null)
const saving = ref(false)
const locating = ref(false)

const profileForm = reactive({
  certNo: '',
  certType: 'CHARGING_PILE',
  skills: '',
})

function roleLabel(r?: string) {
  return { CUSTOMER: '需求方', ELECTRICIAN: '电工', ADMIN: '管理员' }[r || ''] || r
}
function maskPhone(p?: string) {
  return p ? p.slice(0, 3) + '****' + p.slice(7) : ''
}
function profileStatusLabel(s: string) {
  return { PENDING: '待审核', APPROVED: '已通过', REJECTED: '已驳回' }[s] || s
}

async function loadProfile() {
  const me = await usersApi.me()
  profile.value = me.electricianProfile
  if (profile.value) {
    profileForm.certNo = profile.value.certNo
    profileForm.certType = profile.value.certType
    profileForm.skills = profile.value.skills || ''
  }
}

async function saveProfile() {
  saving.value = true
  try {
    await usersApi.upsertProfile({
      certNo: profileForm.certNo,
      certType: profileForm.certType,
      skills: profileForm.skills,
    })
    showToast('已提交，等待管理员审核')
    loadProfile()
  } catch (e: any) {
    showToast(e.response?.data?.message || '提交失败')
  } finally {
    saving.value = false
  }
}

function reportLocation() {
  if (!navigator.geolocation) {
    showToast('当前浏览器不支持定位')
    return
  }
  locating.value = true
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        await usersApi.updateLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        })
        showToast('位置已上报')
      } catch (e: any) {
        showToast(e.response?.data?.message || '上报失败')
      } finally {
        locating.value = false
      }
    },
    () => {
      locating.value = false
      showToast('定位失败，请检查浏览器定位权限')
    },
    { enableHighAccuracy: true, timeout: 10000 },
  )
}

function logout() {
  userStore.logout()
  router.push('/login')
}

onMounted(() => {
  if (userStore.isElectrician) loadProfile()
})
</script>

<style scoped>
.user-card {
  margin-bottom: 16px;
}
.user-icon {
  margin-right: 8px;
}
.phone {
  font-size: 12px;
  color: #969799;
}
.section-title {
  font-size: 14px;
  font-weight: 600;
  margin: 16px 8px 8px;
}
.btn-row {
  margin: 16px;
}
.logout-row {
  margin-top: 40px;
}
</style>
