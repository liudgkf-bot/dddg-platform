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

    <!-- 消息通知 / 钱包（阶段二） -->
    <van-cell-group v-if="!userStore.isAdmin" inset class="quick-entry">
      <van-cell title="消息通知" is-link to="/messages">
        <template #icon>
          <van-icon name="chat-o" class="entry-icon" />
        </template>
        <template #value>
          <van-badge v-if="unreadCount > 0" :content="unreadCount" max="99" />
        </template>
      </van-cell>
      <van-cell title="我的钱包" label="账单支付 / 提现" is-link to="/wallet">
        <template #icon>
          <van-icon name="balance-o" class="entry-icon" />
        </template>
      </van-cell>
      <van-cell title="数据中心" label="工单 / 收入 / 信用看板" is-link to="/dashboard">
        <template #icon>
          <van-icon name="bar-chart-o" class="entry-icon" />
        </template>
      </van-cell>
    </van-cell-group>

    <!-- 管理员：管理后台入口 -->
    <van-cell-group v-if="userStore.isAdmin" inset class="admin-entry">
      <van-cell title="管理后台" label="资质审核 / 需求监管 / 数据看板" is-link to="/admin" />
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
          <van-field name="certPhoto" label="证书照片">
            <template #input>
              <van-uploader
                v-model="certPhotoList"
                :max-count="1"
                accept="image/*"
                :after-read="afterCertPhotoRead"
                :before-read="beforeRead"
              />
            </template>
          </van-field>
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
import type { UploaderFileListItem } from 'vant'
import { notificationsApi, uploadsApi, usersApi } from '../api'
import { useUserStore } from '../stores/user'
import type { ElectricianProfile } from '../types'

const router = useRouter()
const userStore = useUserStore()
const profile = ref<ElectricianProfile | null>(null)
const saving = ref(false)
const locating = ref(false)
const certPhotoList = ref<UploaderFileListItem[]>([])
const unreadCount = ref(0)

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

async function afterCertPhotoRead(items: UploaderFileListItem | UploaderFileListItem[]) {
  const item = (Array.isArray(items) ? items : [items])[0]
  if (!item?.file) return
  try {
    const res = await uploadsApi.upload(item.file as File)
    item.status = 'done'
    item.url = res.url
  } catch {
    item.status = 'failed'
    item.message = '上传失败'
  }
}

async function loadProfile() {
  const me = await usersApi.me()
  profile.value = me.electricianProfile
  if (profile.value) {
    profileForm.certNo = profile.value.certNo
    profileForm.certType = profile.value.certType
    profileForm.skills = profile.value.skills || ''
    certPhotoList.value = profile.value.certPhoto
      ? [{ url: profile.value.certPhoto }]
      : []
  }
}

async function saveProfile() {
  saving.value = true
  try {
    await usersApi.upsertProfile({
      certNo: profileForm.certNo,
      certType: profileForm.certType,
      skills: profileForm.skills,
      certPhoto: certPhotoList.value[0]?.url ?? null,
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

onMounted(async () => {
  if (userStore.isElectrician) loadProfile()
  // 未读通知数（个人中心入口角标）
  try {
    const res = await notificationsApi.mine()
    unreadCount.value = res.unread
  } catch {
    // 忽略：角标非关键路径
  }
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
.admin-entry {
  margin-bottom: 16px;
}
.quick-entry {
  margin-bottom: 16px;
}
.entry-icon {
  margin-right: 8px;
  font-size: 20px;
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
