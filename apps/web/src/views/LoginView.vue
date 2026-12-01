<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { loginSchema } from '@catmap/shared';
import { WebApiError } from '@/api/http';
import FormField from '@/components/FormField.vue';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { firstError, toFieldErrors } from '@/utils/errors';

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();
const route = useRoute();

const DEMO_MODE = import.meta.env.VITE_DEMO_MODE === '1';

const form = reactive({
  identifier: DEMO_MODE ? 'demo@catmap.local' : '',
  password: DEMO_MODE ? 'Catmap1234' : '',
});
const errors = ref<Record<string, string>>({});
const formError = ref('');
const submitting = ref(false);

async function onSubmit(): Promise<void> {
  errors.value = {};
  formError.value = '';
  submitting.value = true;

  try {
    // 先做客户端校验，省一次网络往返；规则与后端是同一份 schema
    await loginSchema.parseAsync({ ...form });
    await auth.login({ identifier: form.identifier, password: form.password });

    ui.success('欢迎回来');
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/';
    await router.replace(redirect);
  } catch (err) {
    if (err instanceof WebApiError) {
      errors.value = toFieldErrors(err);
      formError.value = err.message;
    } else {
      const fields = toFieldErrors(err);
      errors.value = fields;
      formError.value = firstError(fields);
    }
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="page auth-page">
    <header class="auth-hero">
      <div class="auth-hero__emoji" aria-hidden="true">🐈</div>
      <h1 class="auth-hero__title">中南大学流浪猫地图</h1>
      <p class="auth-hero__sub">记录校园里每一只猫的轨迹，让关心它们的人找到彼此</p>
    </header>

    <form class="card stack" novalidate @submit.prevent="onSubmit">
      <FormField
        v-model="form.identifier"
        label="手机号或邮箱"
        placeholder="13800000000 / you@csu.edu.cn"
        autocomplete="username"
        inputmode="email"
        required
        :error="errors.identifier"
      />
      <FormField
        v-model="form.password"
        label="密码"
        type="password"
        placeholder="请输入密码"
        autocomplete="current-password"
        required
        :error="errors.password || errors._"
      />

      <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>

      <button class="btn btn--primary btn--block" type="submit" :disabled="submitting">
        {{ submitting ? '登录中…' : '登录' }}
      </button>

      <p class="text-muted auth-switch">
        还没有账号？<RouterLink to="/register">立即注册</RouterLink>
      </p>
    </form>

    <p class="text-muted auth-tip">
      以访客身份也可以浏览地图：<RouterLink to="/">先随便看看</RouterLink>
    </p>
  </div>
</template>

<style scoped>
.auth-page {
  justify-content: center;
  gap: 22px;
  max-width: 480px;
  width: 100%;
  margin: 0 auto;
}

.auth-hero {
  text-align: center;
  padding: 12px 8px 0;
}

.auth-hero__emoji {
  font-size: 54px;
  line-height: 1;
}

.auth-hero__title {
  margin: 10px 0 6px;
  font-size: 22px;
  letter-spacing: 0.5px;
}

.auth-hero__sub {
  margin: 0;
  font-size: 13px;
  color: var(--c-text-muted);
  line-height: 1.6;
}

.form-error {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: rgba(220, 38, 38, 0.08);
  color: var(--c-danger);
  font-size: 13px;
}

.auth-switch,
.auth-tip {
  text-align: center;
  margin: 0;
}
</style>
