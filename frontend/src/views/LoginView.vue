<template>
  <div class="login-page">
    <div class="brand">
      <h1>多多电工</h1>
      <p>变压器 / 充电桩维护撮合平台</p>
    </div>

    <van-tabs v-model:active="tab" class="login-card">
      <van-tab title="登录">
        <van-form @submit="onLogin">
          <van-cell-group inset>
            <van-field
              v-model="form.phone"
              name="phone"
              label="手机号"
              placeholder="请输入手机号"
              type="tel"
              maxlength="11"
              :rules="[{ required: true, message: '请输入手机号' }]"
            />
            <van-field
              v-model="form.password"
              type="password"
              name="password"
              label="密码"
              placeholder="请输入密码"
              :rules="[{ required: true, message: '请输入密码' }]"
            />
          </van-cell-group>
          <div class="submit-wrap">
            <van-button round block type="primary" native-type="submit" :loading="loading">
              登 录
            </van-button>
          </div>
        </van-form>
      </van-tab>

      <van-tab title="注册">
        <van-form @submit="onRegister">
          <van-cell-group inset>
            <van-field v-model="form.phone" label="手机号" placeholder="请输入手机号" type="tel" maxlength="11" :rules="[{ required: true, message: '请输入手机号' }]" />
            <van-field v-model="form.name" label="姓名" placeholder="请输入真实姓名" :rules="[{ required: true, message: '请输入姓名' }]" />
            <van-field v-model="form.password" type="password" label="密码" placeholder="至少 6 位" :rules="[{ required: true, message: '请输入密码' }]" />
            <van-field name="role" label="身份">
              <template #input>
                <van-radio-group v-model="form.role" direction="horizontal">
                  <van-radio name="CUSTOMER">需求方</van-radio>
                  <van-radio name="ELECTRICIAN">电工</van-radio>
                </van-radio-group>
              </template>
            </van-field>
          </van-cell-group>
          <div class="submit-wrap">
            <van-button round block type="primary" native-type="submit" :loading="loading">
              注 册
            </van-button>
          </div>
        </van-form>
      </van-tab>
    </van-tabs>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { showToast } from 'vant'
import { authApi } from '../api'
import { useUserStore } from '../stores/user'

const router = useRouter()
const userStore = useUserStore()
const tab = ref(0)
const loading = ref(false)
const form = reactive({
  phone: '',
  password: '',
  name: '',
  role: 'CUSTOMER',
})

async function onLogin() {
  loading.value = true
  try {
    const res = await authApi.login({ phone: form.phone, password: form.password })
    userStore.setAuth(res.accessToken, res.user)
    showToast('登录成功')
    router.push(res.user.role === 'ADMIN' ? '/admin' : '/hall')
  } catch (e: any) {
    showToast(e.response?.data?.message || '登录失败')
  } finally {
    loading.value = false
  }
}

async function onRegister() {
  loading.value = true
  try {
    const res = await authApi.register({
      phone: form.phone,
      password: form.password,
      name: form.name,
      role: form.role,
    })
    userStore.setAuth(res.accessToken, res.user)
    showToast('注册成功')
    router.push(form.role === 'ELECTRICIAN' ? '/profile' : '/hall')
  } catch (e: any) {
    showToast(e.response?.data?.message || '注册失败')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-page {
  min-height: 100vh;
  background: linear-gradient(180deg, #1989fa 0%, #e8f3ff 45%, #f7f8fa 100%);
  padding-top: 80px;
}
.brand {
  text-align: center;
  color: #fff;
  margin-bottom: 24px;
}
.brand h1 {
  font-size: 34px;
  letter-spacing: 4px;
}
.brand p {
  font-size: 13px;
  opacity: 0.9;
  margin-top: 6px;
}
.login-card {
  background: #fff;
  border-radius: 12px 12px 0 0;
  padding: 12px 0 24px;
}
.submit-wrap {
  margin: 24px 16px 0;
}
</style>
