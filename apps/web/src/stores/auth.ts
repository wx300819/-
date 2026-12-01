import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import type {
  AuthResult,
  ChangePasswordInput,
  LoginInput,
  RegisterInput,
  SubmitStudentNoInput,
  UpdateProfileInput,
  UserSelf,
} from '@catmap/shared';
import { authApi, usersApi } from '@/api';
import { tokenStorage, WebApiError } from '@/api/http';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<UserSelf | null>(null);
  /** bootstrap 是否已跑过：路由守卫依赖它，避免重复请求 /auth/me */
  const bootstrapped = ref(false);
  const submitting = ref(false);

  const isLoggedIn = computed(() => user.value !== null);
  const isAdmin = computed(() => user.value?.role === 'ADMIN');
  const displayName = computed(() => user.value?.displayName ?? '访客');

  function applyAuth(result: AuthResult): void {
    tokenStorage.write({
      accessToken: result.tokens.accessToken,
      refreshToken: result.tokens.refreshToken,
    });
    user.value = result.user;
  }

  /** 页面刷新后恢复登录态 */
  async function bootstrap(): Promise<void> {
    if (bootstrapped.value) return;
    const stored = tokenStorage.read();

    if (!stored) {
      bootstrapped.value = true;
      return;
    }

    try {
      const res = await authApi.me();
      user.value = res.user;
    } catch (err) {
      // 凭证失效就安静地降级为访客；其它错误（网络问题）也当访客处理，避免卡在启动白屏
      if (err instanceof WebApiError && err.status >= 500) {
        // 服务器挂了：保留 token，等下次操作再试
      } else {
        tokenStorage.clear();
      }
      user.value = null;
    } finally {
      bootstrapped.value = true;
    }
  }

  async function login(input: LoginInput): Promise<void> {
    submitting.value = true;
    try {
      applyAuth(await authApi.login(input));
    } finally {
      submitting.value = false;
    }
  }

  async function register(input: RegisterInput): Promise<void> {
    submitting.value = true;
    try {
      applyAuth(await authApi.register(input));
    } finally {
      submitting.value = false;
    }
  }

  async function logout(): Promise<void> {
    const tokens = tokenStorage.read();
    try {
      if (tokens) await authApi.logout(tokens.refreshToken);
    } catch {
      // 服务端吊销失败也要让本地登出，否则用户被"卡在登录态"
    } finally {
      tokenStorage.clear();
      user.value = null;
    }
  }

  async function refreshMe(): Promise<void> {
    if (!tokenStorage.read()) return;
    const res = await authApi.me();
    user.value = res.user;
  }

  async function updateProfile(input: UpdateProfileInput): Promise<void> {
    user.value = await usersApi.updateProfile(input);
  }

  /** 改密码：服务端会吊销所有旧会话并返回一对新 token，这里直接换掉本地凭证 */
  async function changePassword(input: ChangePasswordInput): Promise<void> {
    applyAuth(await usersApi.changePassword(input));
  }

  /** 提交学号认证：只落库，等管理员核验后才打徽章 */
  async function submitStudentNo(input: SubmitStudentNoInput): Promise<void> {
    user.value = await usersApi.submitStudentNo(input);
  }

  return {
    user,
    bootstrapped,
    submitting,
    isLoggedIn,
    isAdmin,
    displayName,
    bootstrap,
    login,
    register,
    logout,
    refreshMe,
    updateProfile,
    changePassword,
    submitStudentNo,
  };
});
