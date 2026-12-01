<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import { shortLinksApi } from '@/api';
import { WebApiError } from '@/api/http';

/**
 * 短链落地页 `/s/:code`。
 *
 * 为什么要有这一层而不是直接让短链指向长 URL：
 * 访问量统计、失效控制（比如内容被下架后可以废掉短链）都需要经过我们自己的域名。
 *
 * 用 `replace` 跳转，避免用户按返回键又回到这个空页面。
 */
const route = useRoute();
const router = useRouter();

const error = ref('');

onMounted(async () => {
  const code = String(route.params.code ?? '');
  try {
    const link = await shortLinksApi.resolve(code);
    await router.replace(link.targetPath);
  } catch (err) {
    error.value =
      err instanceof WebApiError ? err.message : '这个分享链接打不开了，可能已经过期';
  }
});
</script>

<template>
  <div class="page share-page">
    <p v-if="!error" class="text-muted">正在打开分享内容…</p>
    <template v-else>
      <p class="share-error">{{ error }}</p>
      <RouterLink to="/" class="btn btn--ghost">回到地图</RouterLink>
    </template>
  </div>
</template>

<style scoped>
.share-page {
  max-width: 480px;
  margin: 0 auto;
  padding: 64px var(--page-pad);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  text-align: center;
}

.share-error {
  margin: 0;
  font-size: 14px;
  color: var(--c-text-2);
  line-height: 1.7;
}
</style>
