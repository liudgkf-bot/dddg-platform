<template>
  <router-view />
  <van-tabbar v-if="showTabbar" route safe-area-inset-bottom>
    <van-tabbar-item replace to="/hall" icon="wap-home-o">大厅</van-tabbar-item>
    <van-tabbar-item replace to="/publish" icon="add-o">发布</van-tabbar-item>
    <van-tabbar-item replace to="/orders" icon="orders-o">工单</van-tabbar-item>
    <van-tabbar-item replace to="/profile" icon="user-o">我的</van-tabbar-item>
  </van-tabbar>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
// 登录页与管理员后台隐藏主 tabbar
const showTabbar = computed(
  () => route.path !== '/login' && !route.path.startsWith('/admin'),
)
</script>
