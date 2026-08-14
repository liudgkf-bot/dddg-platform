<template>
  <div class="page admin-page">
    <router-view />
    <van-tabbar route safe-area-inset-bottom>
      <van-tabbar-item replace to="/admin/audit" icon="certificate">审核</van-tabbar-item>
      <van-tabbar-item replace to="/admin/demands" icon="notes-o">需求</van-tabbar-item>
      <van-tabbar-item replace to="/admin/orders" icon="orders-o">工单</van-tabbar-item>
      <van-tabbar-item replace to="/admin/withdrawals" icon="balance-list-o">提现</van-tabbar-item>
      <van-tabbar-item replace to="/admin/reviews" icon="star-o">评价</van-tabbar-item>
      <van-tabbar-item replace to="/admin/logs" icon="todo-list-o">日志</van-tabbar-item>
      <van-tabbar-item replace to="/admin/dashboard" icon="bar-chart-o">看板</van-tabbar-item>
    </van-tabbar>
  </div>
</template>
