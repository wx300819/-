<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { registerSchema } from '@catmap/shared';
import { WebApiError } from '@/api/http';
import FormField from '@/components/FormField.vue';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { firstError, toFieldErrors } from '@/utils/errors';

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();

const form = reactive({
  identifier: '',
  password: '',
  confirmPassword: '',
  displayName: '',
  studentNo: '',
  enrollYear: '',
});

const errors = ref<Record<string, string>>({});
const formError = ref('');
const submitted = ref(false);
const agreed = ref(false);
const showOptional = ref(false);

function validate(): boolean {
  const next: Record<string, string> = {};

  const parsed = registerSchema.safeParse({
    identifier: form.identifier,
    password: form.password,
    displayName: form.displayName || undefined,
    studentNo: form.studentNo || undefined,
    enrollYear: form.enrollYear ? Number(form.enrollYear) : undefined,
  });

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.');
      if (!next[key]) next[key] = issue.message;
    }
  }

  if (form.password !== form.confirmPassword) {
    next.confirmPassword = '两次输入的密码不一致';
  }
  if (!agreed.value) {
    next.agreement = '请先阅读并同意用户协议与免责声明';
  }

  errors.value = next;
  return Object.keys(next).length === 0;
}

async function onSubmit(): Promise<void> {
  submitted.value = true;
  formError.value = '';

  if (!validate()) return;

  try {
    await auth.register({
      identifier: form.identifier,
      password: form.password,
      ...(form.displayName ? { displayName: form.displayName } : {}),
      ...(form.studentNo ? { studentNo: form.studentNo } : {}),
      ...(form.enrollYear ? { enrollYear: Number(form.enrollYear) } : {}),
    });
    ui.success('注册成功，开始标记吧');
    await router.replace('/');
  } catch (err) {
    if (err instanceof WebApiError) {
      errors.value = toFieldErrors(err);
      formError.value = err.message;
    } else {
      const fields = toFieldErrors(err);
      errors.value = fields;
      formError.value = firstError(fields);
    }
  }
}
</script>

<template>
  <div class="page register-page">
    <header class="page-head">
      <RouterLink to="/login" class="back">← 返回登录</RouterLink>
      <h1>注册账号</h1>
      <p class="text-muted">支持手机号或邮箱注册；学号为选填，仅用于"已认证"徽章</p>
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
        v-model="form.displayName"
        label="昵称（选填）"
        placeholder="比如：橘座、三花队长"
        :maxlength="32"
        :error="errors.displayName"
        hint="公开显示的名字，不要填真实姓名"
      />

      <FormField
        v-model="form.password"
        label="密码"
        type="password"
        placeholder="8~64 位，需包含字母和数字"
        autocomplete="new-password"
        required
        :error="errors.password"
      />

      <FormField
        v-model="form.confirmPassword"
        label="确认密码"
        type="password"
        placeholder="再输入一次"
        autocomplete="new-password"
        required
        :error="errors.confirmPassword"
      />

      <button class="optional-toggle" type="button" @click="showOptional = !showOptional">
        {{ showOptional ? '▾' : '▸' }} 学号认证（选填，可稍后填写）
      </button>

      <div v-if="showOptional" class="stack optional-block">
        <FormField
          v-model="form.studentNo"
          label="学号"
          placeholder="仅管理员可见，用于核验在校身份"
          inputmode="numeric"
          :maxlength="20"
          :error="errors.studentNo"
        />
        <FormField
          v-model="form.enrollYear"
          label="入学年份"
          placeholder="比如 2022"
          inputmode="numeric"
          :maxlength="4"
          :error="errors.enrollYear"
          hint="不会公开，认证后只显示「哪一届」徽章"
        />
      </div>

      <label class="agreement">
        <input v-model="agreed" type="checkbox" />
        <span>
          我已阅读并同意
          <RouterLink to="/terms">用户协议</RouterLink>
          与
          <RouterLink to="/terms#disclaimer">免责声明</RouterLink>
          ，承诺不上传他人隐私信息
        </span>
      </label>
      <p v-if="errors.agreement" class="form-error">{{ errors.agreement }}</p>

      <p v-if="formError" class="form-error" role="alert">{{ formError }}</p>

      <button class="btn btn--primary btn--block" type="submit" :disabled="auth.submitting">
        {{ auth.submitting ? '注册中…' : submitted ? '重新提交' : '注册并登录' }}
      </button>
    </form>
  </div>
</template>

<style scoped>
.register-page {
  max-width: 520px;
  width: 100%;
  margin: 0 auto;
}

.page-head {
  padding: 4px 4px 0;
}

.page-head h1 {
  margin: 10px 0 6px;
  font-size: 22px;
}

.page-head p {
  margin: 0;
  line-height: 1.6;
}

.back {
  font-size: 13px;
  color: var(--c-text-muted);
}

.optional-toggle {
  align-self: flex-start;
  border: 0;
  background: transparent;
  padding: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-primary-dark);
  cursor: pointer;
}

.optional-block {
  padding: 12px;
  border-radius: var(--radius-md);
  background: var(--c-bg);
}

.agreement {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--c-text-2);
}

.agreement input {
  margin-top: 2px;
  width: 16px;
  height: 16px;
  accent-color: var(--c-primary);
  flex-shrink: 0;
}

.form-error {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: rgba(220, 38, 38, 0.08);
  color: var(--c-danger);
  font-size: 13px;
}
</style>
