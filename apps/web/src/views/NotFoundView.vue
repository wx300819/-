<script setup lang="ts">
import { RouterLink } from 'vue-router';
</script>

<template>
  <div class="page notfound-page">
    <div class="notfound-card card">
      <div class="emoji" aria-hidden="true">🐈‍⬛</div>
      <h1>这里没有猫</h1>
      <p class="text-muted">页面可能已被删除，或者链接写错了。</p>
      <RouterLink to="/" class="btn btn--primary btn--block">回到地图</RouterLink>
    </div>
  </div>
</template>

<style scoped>
.notfound-page {
  justify-content: center;
}

.notfound-card {
  max-width: 420px;
  width: 100%;
  margin: 0 auto;
  text-align: center;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.emoji {
  font-size: 52px;
  line-height: 1;
}

h1 {
  margin: 0;
  font-size: 20px;
}

p {
  margin: 0;
}
</style>
