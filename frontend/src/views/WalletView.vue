<template>
  <div class="page">
    <van-nav-bar title="我的钱包" fixed placeholder />

    <!-- 电工：余额 + 提现 -->
    <template v-if="userStore.isElectrician">
      <div class="balance-card">
        <div class="balance-label">可提现余额（元）</div>
        <div class="balance-num">{{ balance.toFixed(2) }}</div>
        <van-button
          round
          type="primary"
          size="small"
          :loading="requesting"
          :disabled="balance <= 0"
          @click="showWithdraw = true"
        >
          申请提现
        </van-button>
      </div>

      <div class="section-title">提现记录</div>
      <van-empty v-if="!loading && withdrawals.length === 0" description="暂无提现记录" />
      <van-cell-group inset v-for="w in withdrawals" :key="w.id" class="withdraw-card">
        <van-cell
          :title="`¥${w.amount.toFixed(2)}`"
          :label="`申请于 ${formatTime(w.createdAt)}${w.note ? ` | 备注：${w.note}` : ''}`"
        >
          <template #value>
            <van-tag :type="withdrawalTag(w.status)">{{ withdrawalLabel(w.status) }}</van-tag>
          </template>
        </van-cell>
      </van-cell-group>
    </template>

    <!-- 需求方：账单 + 支付 -->
    <template v-else-if="userStore.isCustomer">
      <div class="section-title">我的账单</div>
      <van-empty v-if="!loading && settlements.length === 0" description="暂无账单" />
      <van-cell-group inset v-for="s in settlements" :key="s.id" class="settle-card">
        <van-cell
          :title="s.order?.demand?.title || `工单 #${s.order?.id ?? s.orderId}`"
          :label="`金额 ¥${s.amount.toFixed(2)} | 电工所得 ¥${s.electricianAmount.toFixed(2)} | 平台佣金 ¥${s.commission.toFixed(2)}`"
        >
          <template #value>
            <van-tag :type="s.status === 'PAID' ? 'success' : 'warning'">
              {{ s.status === 'PAID' ? '已支付' : '待支付' }}
            </van-tag>
          </template>
        </van-cell>
        <div class="pay-row" v-if="s.status === 'PENDING'">
          <van-button
            size="small"
            type="primary"
            round
            :loading="payingId === s.id"
            @click="pay(s)"
          >
            去支付（模拟）
          </van-button>
        </div>
      </van-cell-group>
    </template>

    <van-empty v-else description="管理员账号无需钱包" />

    <!-- 提现弹窗 -->
    <van-dialog
      v-model:show="showWithdraw"
      title="申请提现"
      show-cancel-button
      :before-close="beforeWithdrawClose"
    >
      <van-field
        v-model="withdrawAmount"
        type="number"
        label="金额"
        placeholder="留空则全额提现"
      />
    </van-dialog>

    <div style="text-align: center; margin-top: 12px" v-if="loading">
      <van-loading size="20">加载中...</van-loading>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { showToast } from 'vant'
import { settlementsApi, withdrawalsApi } from '../api'
import { useUserStore } from '../stores/user'
import type { Settlement, Withdrawal } from '../types'

const userStore = useUserStore()
const balance = ref(0)
const withdrawals = ref<Withdrawal[]>([])
const settlements = ref<Settlement[]>([])
const loading = ref(false)
const requesting = ref(false)
const payingId = ref<number | null>(null)
const showWithdraw = ref(false)
const withdrawAmount = ref('')

const dialogConfirming = ref(false)

function formatTime(s: string) {
  return new Date(s).toLocaleString('zh-CN', { hour12: false })
}
function withdrawalLabel(s: string) {
  return { REQUESTED: '待审核', PAID: '已打款', REJECTED: '已驳回' }[s] || s
}
function withdrawalTag(s: string): any {
  return { PAID: 'success', REJECTED: 'danger', REQUESTED: 'warning' }[s] || 'default'
}

const parsedAmount = computed(() => {
  const n = Number(withdrawAmount.value)
  return withdrawAmount.value === '' ? null : isNaN(n) || n <= 0 ? -1 : n
})

async function load() {
  loading.value = true
  try {
    if (userStore.isElectrician) {
      const res = await withdrawalsApi.mine()
      balance.value = res.balance
      withdrawals.value = res.list
    } else if (userStore.isCustomer) {
      settlements.value = await settlementsApi.mine()
    }
  } finally {
    loading.value = false
  }
}

// 提现弹窗确认：调用接口成功才关闭
async function beforeWithdrawClose(action: string): Promise<boolean> {
  if (action !== 'confirm' || dialogConfirming.value) return true
  const amount = parsedAmount.value
  if (amount === -1) {
    showToast('请输入有效金额')
    return false
  }
  dialogConfirming.value = true
  try {
    await withdrawalsApi.request(amount ?? undefined)
    showToast('提现申请已提交')
    withdrawAmount.value = ''
    load()
    return true
  } catch (e: any) {
    showToast(e.response?.data?.message || '申请失败')
    return false
  } finally {
    dialogConfirming.value = false
  }
}

async function pay(s: Settlement) {
  payingId.value = s.id
  try {
    await settlementsApi.pay(s.id)
    showToast('支付成功（模拟）')
    load()
  } catch (e: any) {
    showToast(e.response?.data?.message || '支付失败')
  } finally {
    payingId.value = null
  }
}

onMounted(load)
</script>

<style scoped>
.balance-card {
  margin: 16px;
  padding: 24px 16px;
  background: linear-gradient(135deg, #1989fa, #39a9ff);
  border-radius: 12px;
  color: #fff;
  text-align: center;
}
.balance-label {
  font-size: 13px;
  opacity: 0.85;
}
.balance-num {
  font-size: 36px;
  font-weight: 600;
  margin: 8px 0 12px;
}
.section-title {
  font-size: 14px;
  font-weight: 600;
  margin: 16px 8px 8px;
}
.withdraw-card,
.settle-card {
  margin-bottom: 12px;
}
.pay-row {
  padding: 8px 16px 12px;
  text-align: right;
}
</style>
