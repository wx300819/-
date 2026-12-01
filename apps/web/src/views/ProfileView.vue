<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { CAT_STATUS_META, LOCATION_PRIVACIES, LIMITS, type FollowedCatItem, type MyCatItem } from '@catmap/shared';
import { WebApiError } from '@/api/http';
import FormField from '@/components/FormField.vue';
import { meApi } from '@/api';
import { formatRelative } from '@/utils/format';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { toFieldErrors } from '@/utils/errors';

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();

const user = computed(() => auth.user);

const editingName = ref(false);
const nameDraft = ref(user.value?.displayName ?? '');
const savingName = ref(false);

const privacySaving = ref(false);

const showStudentForm = ref(false);
const studentForm = reactive({ studentNo: '', enrollYear: '' });
const studentErrors = ref<Record<string, string>>({});
const studentSaving = ref(false);

const showPasswordForm = ref(false);
const passwordForm = reactive({ oldPassword: '', newPassword: '', confirmPassword: '' });
const passwordErrors = ref<Record<string, string>>({});
const passwordSaving = ref(false);

const initial = computed(() => (user.value?.displayName ?? '?').slice(0, 1));
const enrollLabel = computed(() => (user.value?.enrollYear ? `${user.value.enrollYear} 级` : ''));
const unreadCount = computed(() => user.value?.unreadNotificationCount ?? 0);

/* ------------------------------------------------ 我的标记 / 我关注的猫 */

const listTab = ref<'cats' | 'follows'>('cats');
const myCats = ref<MyCatItem[]>([]);
const myFollows = ref<FollowedCatItem[]>([]);
const listsLoading = ref(false);
const listsError = ref('');

async function loadLists(): Promise<void> {
  listsLoading.value = true;
  listsError.value = '';
  try {
    // 两个列表都不大（个人量级），一次拿够，不做分页加载
    const [cats, follows] = await Promise.all([meApi.cats({ pageSize: 50 }), meApi.follows()]);
    myCats.value = cats.items;
    myFollows.value = follows.items;
  } catch (err) {
    listsError.value = err instanceof WebApiError ? err.message : '加载失败，请稍后重试';
  } finally {
    listsLoading.value = false;
  }
}

/** 我的标记里需要区分待审/驳回，审核状态用徽标标出来 */
function reviewBadge(item: MyCatItem): string {
  if (item.reviewStatus === 'PENDING') return '待审核';
  if (item.reviewStatus === 'REJECTED') return '未通过';
  if (item.reviewStatus === 'HIDDEN') return '已下架';
  return '';
}

onMounted(async () => {
  // 未读数可能在别的页面被消费掉（比如通知中心点了「全部已读」），进页面时对齐一次
  try {
    await auth.refreshMe();
  } catch {
    // 静默失败：个人页的核心操作不依赖这次刷新
  }
  void loadLists();
});

async function saveName(): Promise<void> {
  if (savingName.value) return;
  const value = nameDraft.value.trim();
  if (!value) {
    ui.error('昵称不能为空');
    return;
  }
  savingName.value = true;
  try {
    await auth.updateProfile({ displayName: value });
    editingName.value = false;
    ui.success('昵称已更新');
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '昵称更新失败');
  } finally {
    savingName.value = false;
  }
}

async function setPrivacy(privacy: (typeof LOCATION_PRIVACIES)[keyof typeof LOCATION_PRIVACIES]): Promise<void> {
  if (privacySaving.value || user.value?.defaultLocationPrivacy === privacy) return;
  privacySaving.value = true;
  try {
    await auth.updateProfile({ defaultLocationPrivacy: privacy });
    ui.success(privacy === 'FUZZY_ALWAYS' ? '已设为始终模糊 100 米' : '已设为默认显示精确位置');
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '设置失败');
  } finally {
    privacySaving.value = false;
  }
}

async function submitStudentNo(): Promise<void> {
  studentErrors.value = {};
  studentSaving.value = true;
  try {
    await auth.submitStudentNo({
      studentNo: studentForm.studentNo,
      enrollYear: studentForm.enrollYear ? Number(studentForm.enrollYear) : undefined,
    });
    showStudentForm.value = false;
    studentForm.studentNo = '';
    ui.success('学号已提交，等待管理员核验');
  } catch (err) {
    studentErrors.value = toFieldErrors(err);
    ui.error(err instanceof WebApiError ? err.message : '提交失败');
  } finally {
    studentSaving.value = false;
  }
}

async function changePassword(): Promise<void> {
  passwordErrors.value = {};
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    passwordErrors.value = { confirmPassword: '两次输入的新密码不一致' };
    return;
  }
  passwordSaving.value = true;
  try {
    await auth.changePassword({
      oldPassword: passwordForm.oldPassword,
      newPassword: passwordForm.newPassword,
    });
    showPasswordForm.value = false;
    passwordForm.oldPassword = '';
    passwordForm.newPassword = '';
    passwordForm.confirmPassword = '';
    ui.success('密码已修改，其他设备已退出登录');
  } catch (err) {
    passwordErrors.value = toFieldErrors(err);
    ui.error(err instanceof WebApiError ? err.message : '修改失败');
  } finally {
    passwordSaving.value = false;
  }
}

async function onLogout(): Promise<void> {
  await auth.logout();
  ui.info('已退出登录');
  await router.replace('/');
}
</script>

<template>
  <div v-if="user" class="page profile-page">
    <section class="card profile-card">
      <div class="profile-head">
        <div class="avatar" aria-hidden="true">{{ initial }}</div>
        <div class="profile-info">
          <template v-if="!editingName">
            <div class="profile-name-row">
              <h1 class="profile-name">{{ user.displayName }}</h1>
              <button type="button" class="link-btn" @click="(editingName = true), (nameDraft = user.displayName)">
                改昵称
              </button>
            </div>
          </template>
          <form v-else class="profile-name-row" @submit.prevent="saveName">
            <input
              v-model="nameDraft"
              class="name-input"
              :maxlength="LIMITS.displayNameMax"
              autofocus
              aria-label="新昵称"
            />
            <button type="submit" class="btn btn--primary btn--mini" :disabled="savingName">保存</button>
            <button type="button" class="btn btn--ghost btn--mini" @click="editingName = false">取消</button>
          </form>

          <div class="badges">
            <span v-if="user.role === 'ADMIN'" class="badge">管理员</span>
            <span v-if="user.studentNoVerified" class="badge badge--verified">✓ 学生认证 {{ enrollLabel }}</span>
            <span v-else-if="user.hasStudentNo" class="badge">认证审核中</span>
            <span v-else class="badge badge--plain">未认证</span>
          </div>
        </div>
      </div>
    </section>

    <section class="card stack">
      <h2 class="section-title">我的猫猫</h2>

      <div class="my-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          class="my-tab"
          :class="{ 'is-active': listTab === 'cats' }"
          :aria-selected="listTab === 'cats'"
          @click="listTab = 'cats'"
        >
          我上传的标记 <span class="my-tab__num">{{ myCats.length }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="my-tab"
          :class="{ 'is-active': listTab === 'follows' }"
          :aria-selected="listTab === 'follows'"
          @click="listTab = 'follows'"
        >
          我关注的猫 <span class="my-tab__num">{{ myFollows.length }}</span>
        </button>
      </div>

      <p v-if="listsError" class="text-muted">{{ listsError }}</p>
      <p v-else-if="listsLoading" class="text-muted">加载中…</p>

      <template v-else>
        <!-- 我上传的标记：包含待审/未通过/已下架，附上审核意见 -->
        <div v-if="listTab === 'cats'" class="my-list">
          <p v-if="!myCats.length" class="text-muted my-empty">
            还没有记录过猫。去地图页点「记录一只猫」，或打开某只猫的档案追加观测。
          </p>
          <RouterLink v-for="item in myCats" :key="item.id" :to="`/cats/${item.id}`" class="my-cat">
            <img v-if="item.coverUrl" class="my-cat__cover" :src="item.coverUrl" alt="" loading="lazy" />
            <div v-else class="my-cat__cover my-cat__cover--ph">
              {{ CAT_STATUS_META[item.status].emoji }}
            </div>
            <div class="my-cat__body">
              <div class="my-cat__title">
                <span class="my-cat__name">{{ item.name || '未命名的猫' }}</span>
                <span
                  v-if="reviewBadge(item)"
                  class="my-cat__badge"
                  :class="{ 'is-bad': item.reviewStatus === 'REJECTED' || item.reviewStatus === 'HIDDEN' }"
                >
                  {{ reviewBadge(item) }}
                </span>
              </div>
              <p class="my-cat__sub">
                {{ item.campusName }} · {{ CAT_STATUS_META[item.status].label }} ·
                {{ item.lastSeenAt ? formatRelative(item.lastSeenAt) : '暂无观测' }}
              </p>
              <p v-if="item.reviewNote" class="my-cat__note">审核意见：{{ item.reviewNote }}</p>
            </div>
          </RouterLink>
        </div>

        <!-- 我关注的猫：lastSeenAt 晚于关注时间就标记「有新动态」 -->
        <div v-else class="my-list">
          <p v-if="!myFollows.length" class="text-muted my-empty">
            还没有关注猫。在档案页点「＋关注」，它被更新时这里会提示。
          </p>
          <RouterLink
            v-for="item in myFollows"
            :key="item.id"
            :to="`/cats/${item.id}`"
            class="my-cat"
          >
            <img v-if="item.coverUrl" class="my-cat__cover" :src="item.coverUrl" alt="" loading="lazy" />
            <div v-else class="my-cat__cover my-cat__cover--ph">
              {{ CAT_STATUS_META[item.status].emoji }}
            </div>
            <div class="my-cat__body">
              <div class="my-cat__title">
                <span class="my-cat__name">{{ item.name || '未命名的猫' }}</span>
                <span v-if="item.hasUpdate" class="my-cat__dot" title="关注后有新观测">有新动态</span>
              </div>
              <p class="my-cat__sub">
                {{ item.campusName }} · {{ CAT_STATUS_META[item.status].label }} ·
                {{ item.lastSeenAt ? formatRelative(item.lastSeenAt) : '暂无观测' }}
              </p>
            </div>
          </RouterLink>
        </div>
      </template>
    </section>

    <section class="card stack">
      <h2 class="section-title">消息与维护</h2>
      <div class="entry-list">
        <RouterLink class="entry entry--link" to="/notifications">
          <span>🔔 通知中心</span>
          <span v-if="unreadCount > 0" class="entry__count">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
          <span v-else class="entry__hint">暂无未读</span>
        </RouterLink>
        <RouterLink v-if="auth.isAdmin" class="entry entry--link" to="/admin">
          <span>🛠 管理后台</span>
          <span class="entry__hint">审核 · 用户 · 看板</span>
        </RouterLink>
      </div>
    </section>

    <section class="card stack">
      <h2 class="section-title">位置隐私</h2>
      <p class="text-muted privacy-hint">
        设为「始终模糊」后，你新建标记时坐标会在 40~100 米范围内随机偏移，其他人无法据此找到精确投喂点。
      </p>
      <div class="radio-group" role="radiogroup" aria-label="位置隐私">
        <button
          type="button"
          class="radio"
          :class="{ 'is-active': user.defaultLocationPrivacy === LOCATION_PRIVACIES.DEFAULT }"
          role="radio"
          :aria-checked="user.defaultLocationPrivacy === LOCATION_PRIVACIES.DEFAULT"
          :disabled="privacySaving"
          @click="setPrivacy(LOCATION_PRIVACIES.DEFAULT)"
        >
          <span class="radio__title">默认显示精确位置</span>
          <span class="radio__desc">登录用户可见精确坐标</span>
        </button>
        <button
          type="button"
          class="radio"
          :class="{ 'is-active': user.defaultLocationPrivacy === LOCATION_PRIVACIES.FUZZY_ALWAYS }"
          role="radio"
          :aria-checked="user.defaultLocationPrivacy === LOCATION_PRIVACIES.FUZZY_ALWAYS"
          :disabled="privacySaving"
          @click="setPrivacy(LOCATION_PRIVACIES.FUZZY_ALWAYS)"
        >
          <span class="radio__title">始终模糊 100 米</span>
          <span class="radio__desc">对所有人（含自己）只显示模糊点</span>
        </button>
      </div>
    </section>

    <section class="card stack">
      <div class="row-between">
        <h2 class="section-title">学号认证</h2>
        <button v-if="!showStudentForm" type="button" class="link-btn" @click="showStudentForm = true">
          {{ user.studentNoVerified ? '重新提交' : '去认证' }}
        </button>
      </div>
      <p class="text-muted">
        学号仅管理员可见，用于确认你确实在校；认证通过后公开资料只显示「学生认证 + 入学年份」，不显示学号与真名。
      </p>
      <form v-if="showStudentForm" class="stack" @submit.prevent="submitStudentNo">
        <FormField
          v-model="studentForm.studentNo"
          label="学号"
          placeholder="4~20 位字母或数字"
          :maxlength="20"
          required
          :error="studentErrors.studentNo"
        />
        <FormField
          v-model="studentForm.enrollYear"
          label="入学年份"
          placeholder="比如 2022"
          inputmode="numeric"
          :maxlength="4"
          :error="studentErrors.enrollYear"
        />
        <div class="row-actions">
          <button type="submit" class="btn btn--primary" :disabled="studentSaving">
            {{ studentSaving ? '提交中…' : '提交认证' }}
          </button>
          <button type="button" class="btn btn--ghost" @click="showStudentForm = false">取消</button>
        </div>
      </form>
    </section>

    <section class="card stack">
      <div class="row-between">
        <h2 class="section-title">账号安全</h2>
        <button v-if="!showPasswordForm" type="button" class="link-btn" @click="showPasswordForm = true">
          修改密码
        </button>
      </div>
      <form v-if="showPasswordForm" class="stack" @submit.prevent="changePassword">
        <FormField
          v-model="passwordForm.oldPassword"
          label="当前密码"
          type="password"
          autocomplete="current-password"
          required
          :error="passwordErrors.oldPassword"
        />
        <FormField
          v-model="passwordForm.newPassword"
          label="新密码"
          type="password"
          placeholder="8~64 位，需包含字母和数字"
          autocomplete="new-password"
          required
          :error="passwordErrors.newPassword"
        />
        <FormField
          v-model="passwordForm.confirmPassword"
          label="确认新密码"
          type="password"
          autocomplete="new-password"
          required
          :error="passwordErrors.confirmPassword"
        />
        <div class="row-actions">
          <button type="submit" class="btn btn--primary" :disabled="passwordSaving">
            {{ passwordSaving ? '提交中…' : '保存新密码' }}
          </button>
          <button type="button" class="btn btn--ghost" @click="showPasswordForm = false">取消</button>
        </div>
      </form>
    </section>

    <button type="button" class="btn btn--danger btn--block" @click="onLogout">退出登录</button>
  </div>
</template>

<style scoped>
.profile-page {
  max-width: 560px;
  width: 100%;
  margin: 0 auto;
}

.profile-head {
  display: flex;
  gap: 14px;
  align-items: center;
}

.avatar {
  width: 58px;
  height: 58px;
  border-radius: 50%;
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
  display: grid;
  place-items: center;
  font-size: 24px;
  font-weight: 700;
  flex-shrink: 0;
}

.profile-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.profile-name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.profile-name {
  margin: 0;
  font-size: 20px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 60vw;
}

.name-input {
  flex: 1;
  min-width: 120px;
  height: 38px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--c-border);
  font-size: 16px;
  outline: none;
}

.name-input:focus {
  border-color: var(--c-primary);
}

.badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.badge--verified {
  background: rgba(22, 163, 74, 0.12);
  color: #15803d;
}

.badge--plain {
  background: #f1f0ec;
  color: var(--c-text-muted);
}

.link-btn {
  border: 0;
  background: transparent;
  padding: 0;
  font-size: 13px;
  color: var(--c-primary-dark);
  cursor: pointer;
  flex-shrink: 0;
}

.section-title {
  margin: 0;
  font-size: 15px;
}

.entry-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.entry {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 46px;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid var(--c-border);
  background: #fff;
  font-size: 14px;
  color: var(--c-text-2);
  cursor: pointer;
}

.entry:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.entry--link {
  text-decoration: none;
}

.entry--link:active {
  background: var(--c-primary-soft);
}

.entry__count {
  min-width: 22px;
  height: 22px;
  padding: 0 7px;
  border-radius: 999px;
  background: var(--c-primary);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.entry__hint {
  font-size: 12px;
  color: var(--c-text-muted);
}

.privacy-hint {
  margin: 0;
  line-height: 1.6;
}

.radio-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.radio {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  text-align: left;
  padding: 12px;
  border-radius: 12px;
  border: 1px solid var(--c-border);
  background: #fff;
  cursor: pointer;
}

.radio.is-active {
  border-color: var(--c-primary);
  background: var(--c-primary-soft);
}

.radio__title {
  font-size: 14px;
  font-weight: 600;
}

.radio__desc {
  font-size: 12px;
  color: var(--c-text-muted);
}

.row-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.btn--mini {
  min-height: 38px;
  padding: 0 12px;
  font-size: 13px;
  border-radius: 10px;
}

/* 「我的猫猫」两个 tab 的样式：用下划线表示当前项，比整块高亮更省空间 */
.my-tabs {
  display: flex;
  gap: 18px;
  border-bottom: 1px solid var(--c-border);
}

.my-tab {
  border: none;
  background: none;
  padding: 6px 0 8px;
  font-size: 13px;
  color: var(--c-text-muted);
  cursor: pointer;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
}

.my-tab.is-active {
  color: var(--c-primary-dark);
  border-bottom-color: var(--c-primary);
  font-weight: 600;
}

.my-tab__num {
  font-size: 11px;
  color: var(--c-text-muted);
}

.my-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.my-empty {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
}

.my-cat {
  display: flex;
  gap: 10px;
  padding: 8px;
  border-radius: var(--radius-sm);
  background: var(--c-bg);
  text-decoration: none;
  color: inherit;
  align-items: center;
}

.my-cat__cover {
  width: 56px;
  height: 56px;
  flex: none;
  border-radius: 12px;
  object-fit: cover;
  background: #fff;
}

.my-cat__cover--ph {
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
}

.my-cat__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.my-cat__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.my-cat__name {
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.my-cat__badge {
  flex: none;
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
}

.my-cat__badge.is-bad {
  background: #fef2f2;
  color: var(--c-danger);
}

.my-cat__dot {
  flex: none;
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  background: #dcfce7;
  color: #15803d;
}

.my-cat__sub {
  margin: 0;
  font-size: 12px;
  color: var(--c-text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.my-cat__note {
  margin: 0;
  font-size: 11px;
  color: var(--c-danger);
  line-height: 1.5;
}
</style>
