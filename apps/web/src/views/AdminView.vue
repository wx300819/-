<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  CAMPUS_META,
  CAT_STATUS_META,
  LIMITS,
  REPORT_REASON_META,
  REPORT_TARGET_META,
  type AdminCatReviewItem,
  type AdminReportItem,
  type AdminSightingReviewItem,
  type AdminStats,
  type AdminUserItem,
  type ReviewAction,
} from '@catmap/shared';
import { adminApi } from '@/api';
import { WebApiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { formatDateTime, formatRelative } from '@/utils/format';

type Tab = 'cats' | 'sightings' | 'users' | 'reports' | 'stats';
type ReviewStatusFilter = 'PENDING' | 'APPROVED' | 'REJECTED' | 'HIDDEN';

const auth = useAuthStore();
const ui = useUiStore();

const tab = ref<Tab>('cats');

const STATUS_TABS: Array<{ value: ReviewStatusFilter; label: string }> = [
  { value: 'PENDING', label: '待审核' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'REJECTED', label: '已驳回' },
  { value: 'HIDDEN', label: '已下架' },
];

/* -------------------------------------------------------- 待审猫档案 */

const catStatus = ref<ReviewStatusFilter>('PENDING');
const catCampus = ref('');
const catItems = ref<AdminCatReviewItem[]>([]);
const catSelected = ref<string[]>([]);
const catPage = ref(1);
const catHasMore = ref(false);
const catTotal = ref(0);
const catLoading = ref(false);
const catLoadingMore = ref(false);

/* -------------------------------------------------------- 待审观测 */

const sightingStatus = ref<ReviewStatusFilter>('PENDING');
const sightingCampus = ref('');
const sightingKind = ref<'' | 'OBSERVATION' | 'CHECKIN'>('');
const sightingItems = ref<AdminSightingReviewItem[]>([]);
const sightingSelected = ref<string[]>([]);
const sightingPage = ref(1);
const sightingHasMore = ref(false);
const sightingTotal = ref(0);
const sightingLoading = ref(false);
const sightingLoadingMore = ref(false);

/* -------------------------------------------------------- 共用：理由与提交 */

const reason = ref('');
const submitting = ref(false);

/* -------------------------------------------------------- 用户管理 */

const userQuery = ref('');
const userStatus = ref('');
const users = ref<AdminUserItem[]>([]);
const userPage = ref(1);
const userHasMore = ref(false);
const userTotal = ref(0);
const usersLoading = ref(false);
const usersLoadingMore = ref(false);
const actingUserId = ref<string | null>(null);


/* -------------------------------------------------------- 举报队列 */

type ReportStatusFilter = '' | 'PENDING' | 'RESOLVED' | 'DISMISSED';

const REPORT_STATUS_TABS: Array<{ value: ReportStatusFilter; label: string }> = [
  { value: 'PENDING', label: '待处理' },
  { value: '', label: '全部' },
  { value: 'RESOLVED', label: '已处理' },
  { value: 'DISMISSED', label: '已忽略' },
];

const reportStatus = ref<ReportStatusFilter>('PENDING');
const reports = ref<AdminReportItem[]>([]);
const reportPage = ref(1);
const reportHasMore = ref(false);
const reportTotal = ref(0);
const reportsLoading = ref(false);
const reportsLoadingMore = ref(false);
const reportActingId = ref<string | null>(null);

async function loadReports(reset = true): Promise<void> {
  if (reset) {
    reportPage.value = 1;
    reportsLoading.value = true;
  } else {
    reportsLoadingMore.value = true;
  }
  try {
    const result = await adminApi.reports({
      status: reportStatus.value || undefined,
      page: reportPage.value,
      pageSize: LIMITS.pageSizeDefault,
    });
    reports.value = reset ? result.items : [...reports.value, ...result.items];
    reportTotal.value = result.total;
    reportHasMore.value = result.hasMore;
  } catch (err) {
    ui.error(errorText(err, '加载举报失败'));
  } finally {
    reportsLoading.value = false;
    reportsLoadingMore.value = false;
  }
}

async function setReportStatus(next: ReportStatusFilter): Promise<void> {
  if (reportStatus.value === next) return;
  reportStatus.value = next;
  await loadReports();
}

/**
 * 处理一条举报。
 *
 * 两个动作刻意分开：
 * - 「已处理」= 举报成立，可按需顺手下架内容；
 * - 「已忽略」= 举报不成立，不动内容。
 * 理由用 prompt 而不是额外弹窗，是为了把处理流程压到两次点击内。
 */
async function handleReport(item: AdminReportItem, status: 'RESOLVED' | 'DISMISSED'): Promise<void> {
  if (reportActingId.value) return;
  const note = window.prompt(
    status === 'RESOLVED' ? '处理说明（会通知举报人，可留空）' : '忽略原因（可留空）',
    '',
  );
  if (note === null) return;
  let hideTarget = false;
  if (status === 'RESOLVED' && item.targetType !== 'USER') {
    hideTarget = window.confirm('要同时把这个内容下架吗？\n确定=下架，取消=只标记已处理');
  }
  reportActingId.value = item.id;
  try {
    await adminApi.resolveReport(item.id, {
      status,
      note: note.trim() || null,
      hideTarget,
    });
    ui.success(hideTarget ? '已处理并下架内容' : status === 'RESOLVED' ? '已标记为已处理' : '已忽略');
    await loadReports();
  } catch (err) {
    ui.error(errorText(err, '处理举报失败'));
  } finally {
    reportActingId.value = null;
  }
}

function reportStatusLabel(status: AdminReportItem['status']): string {
  if (status === 'PENDING') return '待处理';
  if (status === 'RESOLVED') return '已处理';
  return '已忽略';
}
/* -------------------------------------------------------- 看板 */

const days = ref(30);
const stats = ref<AdminStats | null>(null);
const statsLoading = ref(false);

const myId = computed(() => auth.user?.id ?? '');
const catAllSelected = computed(
  () => catItems.value.length > 0 && catSelected.value.length === catItems.value.length,
);
const sightingAllSelected = computed(
  () => sightingItems.value.length > 0 && sightingSelected.value.length === sightingItems.value.length,
);

function errorText(err: unknown, fallback: string): string {
  return err instanceof WebApiError ? err.message : fallback;
}

function catStatusLabel(item: AdminCatReviewItem): string {
  return CAT_STATUS_META[item.status].label;
}

function catStatusColor(item: AdminCatReviewItem): string {
  return CAT_STATUS_META[item.status].color;
}

/* -------------------------------------------------------- 队列加载 */

async function loadCats(reset = true): Promise<void> {
  if (reset) {
    catPage.value = 1;
    catLoading.value = true;
  } else {
    catLoadingMore.value = true;
  }
  try {
    const result = await adminApi.catReviews({
      status: catStatus.value,
      campusCode: catCampus.value || undefined,
      page: catPage.value,
      pageSize: LIMITS.pageSizeDefault,
    });
    catItems.value = reset ? result.items : [...catItems.value, ...result.items];
    catTotal.value = result.total;
    catHasMore.value = result.hasMore;
    if (reset) catSelected.value = [];
  } catch (err) {
    ui.error(errorText(err, '加载待审档案失败'));
  } finally {
    catLoading.value = false;
    catLoadingMore.value = false;
  }
}

async function loadSightings(reset = true): Promise<void> {
  if (reset) {
    sightingPage.value = 1;
    sightingLoading.value = true;
  } else {
    sightingLoadingMore.value = true;
  }
  try {
    const result = await adminApi.sightingReviews({
      status: sightingStatus.value,
      campusCode: sightingCampus.value || undefined,
      kind: sightingKind.value || undefined,
      page: sightingPage.value,
      pageSize: LIMITS.pageSizeDefault,
    });
    sightingItems.value = reset ? result.items : [...sightingItems.value, ...result.items];
    sightingTotal.value = result.total;
    sightingHasMore.value = result.hasMore;
    if (reset) sightingSelected.value = [];
  } catch (err) {
    ui.error(errorText(err, '加载待审观测失败'));
  } finally {
    sightingLoading.value = false;
    sightingLoadingMore.value = false;
  }
}

async function loadMoreCats(): Promise<void> {
  if (!catHasMore.value || catLoadingMore.value) return;
  catPage.value += 1;
  await loadCats(false);
}

async function loadMoreSightings(): Promise<void> {
  if (!sightingHasMore.value || sightingLoadingMore.value) return;
  sightingPage.value += 1;
  await loadSightings(false);
}

/* -------------------------------------------------------- 选择 */

function toggleCat(id: string): void {
  catSelected.value = catSelected.value.includes(id)
    ? catSelected.value.filter((x) => x !== id)
    : [...catSelected.value, id];
}

function toggleSighting(id: string): void {
  sightingSelected.value = sightingSelected.value.includes(id)
    ? sightingSelected.value.filter((x) => x !== id)
    : [...sightingSelected.value, id];
}

function toggleAllCats(): void {
  catSelected.value = catAllSelected.value ? [] : catItems.value.map((c) => c.id);
}

function toggleAllSightings(): void {
  sightingSelected.value = sightingAllSelected.value ? [] : sightingItems.value.map((s) => s.id);
}

/* -------------------------------------------------------- 审核动作 */

/**
 * 批量审核。
 *
 * 「驳回」和「下架」在 schema 层就要求必须有理由，这里先做一次前置检查，
 * 避免把一个注定 400 的请求发出去；真正的校验仍然在后端。
 */
async function submitReview(kind: 'cats' | 'sightings', action: ReviewAction): Promise<void> {
  const ids = kind === 'cats' ? catSelected.value : sightingSelected.value;
  if (ids.length === 0) {
    ui.error('先勾选要处理的内容');
    return;
  }
  const trimmed = reason.value.trim();
  if (action !== 'APPROVE' && !trimmed) {
    ui.error('驳回或下架必须填写理由');
    return;
  }

  const verb = action === 'APPROVE' ? '通过' : action === 'REJECT' ? '驳回' : '下架';
  if (!window.confirm(`确定把选中的 ${ids.length} 条${verb}吗？`)) return;

  submitting.value = true;
  try {
    const payload = {
      ids,
      action,
      ...(action === 'APPROVE' ? {} : { reason: trimmed }),
    } as Parameters<typeof adminApi.reviewCats>[0];
    const result =
      kind === 'cats' ? await adminApi.reviewCats(payload) : await adminApi.reviewSightings(payload);
    ui.success(`已${verb} ${result.updated} 条`);
    reason.value = '';
    if (kind === 'cats') {
      await loadCats();
    } else {
      await loadSightings();
    }
  } catch (err) {
    ui.error(errorText(err, '操作失败'));
  } finally {
    submitting.value = false;
  }
}

/* -------------------------------------------------------- 用户 */

async function loadUsers(reset = true): Promise<void> {
  if (reset) {
    userPage.value = 1;
    usersLoading.value = true;
  } else {
    usersLoadingMore.value = true;
  }
  try {
    const result = await adminApi.users({
      q: userQuery.value.trim() || undefined,
      status: userStatus.value || undefined,
      page: userPage.value,
      pageSize: LIMITS.pageSizeDefault,
    });
    users.value = reset ? result.items : [...users.value, ...result.items];
    userTotal.value = result.total;
    userHasMore.value = result.hasMore;
  } catch (err) {
    ui.error(errorText(err, '加载用户失败'));
  } finally {
    usersLoading.value = false;
    usersLoadingMore.value = false;
  }
}

async function loadMoreUsers(): Promise<void> {
  if (!userHasMore.value || usersLoadingMore.value) return;
  userPage.value += 1;
  await loadUsers(false);
}

async function patchUser(user: AdminUserItem, patch: Parameters<typeof adminApi.updateUser>[1]): Promise<void> {
  actingUserId.value = user.id;
  try {
    const updated = await adminApi.updateUser(user.id, patch);
    users.value = users.value.map((u) =>
      u.id === user.id
        ? {
            ...u,
            role: updated.role,
            status: updated.status,
            studentNoVerified: updated.studentNoVerified,
          }
        : u,
    );
    ui.success('已更新该用户');
  } catch (err) {
    ui.error(errorText(err, '操作失败'));
  } finally {
    actingUserId.value = null;
  }
}

function banUser(user: AdminUserItem): void {
  const input = window.prompt(`封禁「${user.displayName}」的理由（会记录在后台日志里）`, '');
  if (input === null) return;
  const banReason = input.trim();
  if (!banReason) {
    ui.error('封禁必须填写理由');
    return;
  }
  void patchUser(user, { status: 'BANNED', banReason });
}

function unbanUser(user: AdminUserItem): void {
  if (!window.confirm(`确定解除「${user.displayName}」的封禁吗？`)) return;
  void patchUser(user, { status: 'ACTIVE' });
}

function toggleAdmin(user: AdminUserItem): void {
  const nextRole = user.role === 'ADMIN' ? 'USER' : 'ADMIN';
  const hint = nextRole === 'ADMIN' ? '设为管理员' : '取消管理员权限';
  if (!window.confirm(`确定把「${user.displayName}」${hint}吗？`)) return;
  void patchUser(user, { role: nextRole });
}

/* -------------------------------------------------------- 看板 */

async function loadStats(): Promise<void> {
  statsLoading.value = true;
  try {
    stats.value = await adminApi.stats(days.value);
  } catch (err) {
    ui.error(errorText(err, '看板加载失败'));
  } finally {
    statsLoading.value = false;
  }
}

function percent(value: number): string {
  return `${Math.round(value * 1000) / 10}%`;
}

/* -------------------------------------------------------- 切换 */

async function switchTab(next: Tab): Promise<void> {
  if (tab.value === next) return;
  tab.value = next;
  reason.value = '';
  if (next === 'cats' && catItems.value.length === 0) await loadCats();
  if (next === 'sightings' && sightingItems.value.length === 0) await loadSightings();
  if (next === 'users' && users.value.length === 0) await loadUsers();
  if (next === 'reports' && reports.value.length === 0) await loadReports();
  if (next === 'stats' && !stats.value) await loadStats();
}

async function setCatStatus(status: ReviewStatusFilter): Promise<void> {
  if (catStatus.value === status) return;
  catStatus.value = status;
  await loadCats();
}

async function setSightingStatus(status: ReviewStatusFilter): Promise<void> {
  if (sightingStatus.value === status) return;
  sightingStatus.value = status;
  await loadSightings();
}

onMounted(() => void loadCats());
</script>

<template>
  <div class="page admin-page">
    <header class="admin-head">
      <h1 class="page-title">管理后台</h1>
      <p class="text-muted admin-hint">
        审核通过的猫才会出现在地图上；下架会同时从地图与列表中消失，但数据保留可恢复。
      </p>
      <nav class="tabs" aria-label="后台分区">
        <button type="button" class="tab" :class="{ 'is-active': tab === 'cats' }" @click="switchTab('cats')">
          猫档案
        </button>
        <button
          type="button"
          class="tab"
          :class="{ 'is-active': tab === 'sightings' }"
          @click="switchTab('sightings')"
        >
          观测
        </button>
        <button type="button" class="tab" :class="{ 'is-active': tab === 'users' }" @click="switchTab('users')">
          用户
        </button>
        <button type="button" class="tab" :class="{ 'is-active': tab === 'stats' }" @click="switchTab('stats')">
          看板
        </button>
      </nav>
    </header>

    <!-- ------------------------------------------------ 猫档案队列 -->
    <section v-if="tab === 'cats'" class="panel">
      <div class="toolbar">
        <div class="chips">
          <button
            v-for="option in STATUS_TABS"
            :key="option.value"
            type="button"
            class="chip"
            :class="{ 'is-active': catStatus === option.value }"
            @click="setCatStatus(option.value)"
          >
            {{ option.label }}
          </button>
        </div>
        <select v-model="catCampus" class="select" aria-label="按校区筛选" @change="loadCats()">
          <option value="">全部校区</option>
          <option v-for="campus in CAMPUS_META" :key="campus.code" :value="campus.code">
            {{ campus.shortName }}
          </option>
        </select>
      </div>

      <div v-if="catSelected.length > 0" class="action-bar">
        <span class="action-bar__count">已选 {{ catSelected.length }} 条</span>
        <input
          v-model="reason"
          class="reason-input"
          :maxlength="LIMITS.reviewReasonMax"
          placeholder="驳回/下架理由（通过可不填）"
          aria-label="审核理由"
        />
        <div class="action-bar__buttons">
          <button type="button" class="btn btn--primary btn--mini" :disabled="submitting" @click="submitReview('cats', 'APPROVE')">
            通过
          </button>
          <button type="button" class="btn btn--ghost btn--mini" :disabled="submitting" @click="submitReview('cats', 'REJECT')">
            驳回
          </button>
          <button type="button" class="btn btn--danger btn--mini" :disabled="submitting" @click="submitReview('cats', 'HIDE')">
            下架
          </button>
        </div>
      </div>

      <div class="select-all">
        <label class="checkbox">
          <input type="checkbox" :checked="catAllSelected" @change="toggleAllCats" />
          全选本页
        </label>
        <span class="text-muted">共 {{ catTotal }} 条</span>
      </div>

      <div v-if="catLoading" class="card empty">加载中…</div>
      <div v-else-if="catItems.length === 0" class="card empty">
        {{ catStatus === 'PENDING' ? '没有待审核的猫档案，辛苦了 🎉' : '这个状态下暂时没有内容' }}
      </div>
      <ul v-else class="review-list">
        <li v-for="item in catItems" :key="item.id" class="review-item">
          <label class="review-item__check">
            <input
              type="checkbox"
              :checked="catSelected.includes(item.id)"
              @change="toggleCat(item.id)"
            />
          </label>
          <img v-if="item.coverUrl" :src="item.coverUrl" class="review-thumb" alt="" loading="lazy" />
          <div v-else class="review-thumb review-thumb--empty" aria-hidden="true">🐱</div>
          <div class="review-body">
            <div class="review-title-row">
              <a class="review-title" :href="`/cats/${item.id}`" target="_blank" rel="noreferrer">
                {{ item.name || '未命名' }}
              </a>
              <span class="status-pill" :style="{ color: catStatusColor(item), borderColor: catStatusColor(item) }">
                {{ catStatusLabel(item) }}
              </span>
            </div>
            <p class="review-meta">
              {{ item.campusName }} · {{ item.author.displayName }} · {{ formatRelative(item.createdAt) }}
              · 观测 {{ item.sightingCount }} 次
            </p>
            <p v-if="item.lastNote" class="review-note">{{ item.lastNote }}</p>
          </div>
        </li>
      </ul>

      <div v-if="catHasMore" class="load-more">
        <button type="button" class="btn btn--ghost" :disabled="catLoadingMore" @click="loadMoreCats">
          {{ catLoadingMore ? '加载中…' : '加载更多' }}
        </button>
      </div>
    </section>

    <!-- ------------------------------------------------ 观测队列 -->
    <section v-else-if="tab === 'sightings'" class="panel">
      <div class="toolbar">
        <div class="chips">
          <button
            v-for="option in STATUS_TABS"
            :key="option.value"
            type="button"
            class="chip"
            :class="{ 'is-active': sightingStatus === option.value }"
            @click="setSightingStatus(option.value)"
          >
            {{ option.label }}
          </button>
        </div>
        <div class="toolbar__selects">
          <select v-model="sightingCampus" class="select" aria-label="按校区筛选" @change="loadSightings()">
            <option value="">全部校区</option>
            <option v-for="campus in CAMPUS_META" :key="campus.code" :value="campus.code">
              {{ campus.shortName }}
            </option>
          </select>
          <select v-model="sightingKind" class="select" aria-label="按类型筛选" @change="loadSightings()">
            <option value="">全部类型</option>
            <option value="OBSERVATION">带照片的观测</option>
            <option value="CHECKIN">打卡</option>
          </select>
        </div>
      </div>

      <div v-if="sightingSelected.length > 0" class="action-bar">
        <span class="action-bar__count">已选 {{ sightingSelected.length }} 条</span>
        <input
          v-model="reason"
          class="reason-input"
          :maxlength="LIMITS.reviewReasonMax"
          placeholder="驳回/下架理由（通过可不填）"
          aria-label="审核理由"
        />
        <div class="action-bar__buttons">
          <button type="button" class="btn btn--primary btn--mini" :disabled="submitting" @click="submitReview('sightings', 'APPROVE')">
            通过
          </button>
          <button type="button" class="btn btn--ghost btn--mini" :disabled="submitting" @click="submitReview('sightings', 'REJECT')">
            驳回
          </button>
          <button type="button" class="btn btn--danger btn--mini" :disabled="submitting" @click="submitReview('sightings', 'HIDE')">
            下架
          </button>
        </div>
      </div>

      <div class="select-all">
        <label class="checkbox">
          <input type="checkbox" :checked="sightingAllSelected" @change="toggleAllSightings" />
          全选本页
        </label>
        <span class="text-muted">共 {{ sightingTotal }} 条</span>
      </div>

      <div v-if="sightingLoading" class="card empty">加载中…</div>
      <div v-else-if="sightingItems.length === 0" class="card empty">
        {{ sightingStatus === 'PENDING' ? '没有待审核的观测' : '这个状态下暂时没有内容' }}
      </div>
      <ul v-else class="review-list">
        <li v-for="item in sightingItems" :key="item.id" class="review-item">
          <label class="review-item__check">
            <input
              type="checkbox"
              :checked="sightingSelected.includes(item.id)"
              @change="toggleSighting(item.id)"
            />
          </label>
          <img
            v-if="item.photos.length > 0"
            :src="item.photos[0]!.thumbUrl || item.photos[0]!.url"
            class="review-thumb"
            alt=""
            loading="lazy"
          />
          <div v-else class="review-thumb review-thumb--empty" aria-hidden="true">
            {{ item.kind === 'CHECKIN' ? '👀' : '🐱' }}
          </div>
          <div class="review-body">
            <div class="review-title-row">
              <a class="review-title" :href="`/cats/${item.catId}`" target="_blank" rel="noreferrer">
                {{ item.catName || '未命名' }}
              </a>
              <span class="type-pill">{{ item.kind === 'CHECKIN' ? '打卡' : '观测' }}</span>
              <span v-if="item.catReviewStatus !== 'APPROVED'" class="status-pill status-pill--warn">
                档案未过审
              </span>
            </div>
            <p class="review-meta">
              {{ item.author.displayName }} · 观测于 {{ formatDateTime(item.sightedAt) }}
            </p>
            <p v-if="item.note" class="review-note">{{ item.note }}</p>
          </div>
        </li>
      </ul>

      <div v-if="sightingHasMore" class="load-more">
        <button type="button" class="btn btn--ghost" :disabled="sightingLoadingMore" @click="loadMoreSightings">
          {{ sightingLoadingMore ? '加载中…' : '加载更多' }}
        </button>
      </div>
    </section>

    <!-- ------------------------------------------------ 用户管理 -->
    <!-- ------------------------------------------------ 举报队列 -->
    <section v-else-if="tab === 'reports'" class="panel">
      <div class="toolbar">
        <div class="chips">
          <button
            v-for="option in REPORT_STATUS_TABS"
            :key="option.value"
            type="button"
            class="chip"
            :class="{ 'is-active': reportStatus === option.value }"
            @click="setReportStatus(option.value)"
          >
            {{ option.label }}
          </button>
        </div>
        <span class="text-muted toolbar__count">共 {{ reportTotal }} 条</span>
      </div>

      <p v-if="reportsLoading" class="text-muted">加载中…</p>
      <p v-else-if="!reports.length" class="text-muted">这个筛选下没有举报。</p>

      <ul v-else class="review-list">
        <li v-for="item in reports" :key="item.id" class="review-card">
          <div class="review-card__main">
            <div class="review-card__head">
              <span class="review-card__title">{{ REPORT_TARGET_META[item.targetType].label }}</span>
              <span class="pill" :class="{ 'pill--warn': item.status === 'PENDING' }">
                {{ reportStatusLabel(item.status) }}
              </span>
              <span class="text-muted review-card__time">{{ formatRelative(item.createdAt) }}</span>
            </div>

            <p class="review-card__meta">
              理由：{{ REPORT_REASON_META[item.reason].label }}
              · 举报人：{{ item.reporter.displayName }}
            </p>
            <p v-if="item.detail" class="review-card__note">补充：{{ item.detail }}</p>

            <RouterLink
              v-if="item.targetPath"
              :to="item.targetPath"
              target="_blank"
              class="review-card__target"
            >
              查看被举报内容：{{ item.targetTitle || '（无标题）' }}
            </RouterLink>
            <p v-else class="text-muted review-card__meta">内容已被删除</p>

            <p v-if="item.resolutionNote" class="review-card__note">
              处理说明：{{ item.resolutionNote }}
            </p>
          </div>

          <div v-if="item.status === 'PENDING'" class="review-card__actions">
            <button
              type="button"
              class="btn btn--ghost btn--mini"
              :disabled="reportActingId === item.id"
              @click="handleReport(item, 'DISMISSED')"
            >
              忽略
            </button>
            <button
              type="button"
              class="btn btn--primary btn--mini"
              :disabled="reportActingId === item.id"
              @click="handleReport(item, 'RESOLVED')"
            >
              处理
            </button>
          </div>
        </li>
      </ul>

      <button
        v-if="reportHasMore"
        type="button"
        class="btn btn--ghost load-more"
        :disabled="reportsLoadingMore"
        @click="reportPage += 1; loadReports(false)"
      >
        {{ reportsLoadingMore ? '加载中…' : '加载更多' }}
      </button>
    </section>

    <section v-else-if="tab === 'users'" class="panel">
      <div class="toolbar">
        <form class="search" @submit.prevent="loadUsers()">
          <input
            v-model="userQuery"
            class="select search__input"
            type="search"
            placeholder="搜索昵称 / 邮箱 / 手机号"
            aria-label="搜索用户"
          />
          <button type="submit" class="btn btn--ghost btn--mini">搜索</button>
        </form>
        <select v-model="userStatus" class="select" aria-label="按状态筛选" @change="loadUsers()">
          <option value="">全部状态</option>
          <option value="ACTIVE">正常</option>
          <option value="BANNED">已封禁</option>
          <option value="DELETED">已注销</option>
        </select>
      </div>

      <div v-if="usersLoading" class="card empty">加载中…</div>
      <div v-else-if="users.length === 0" class="card empty">没有匹配的用户</div>
      <ul v-else class="user-list">
        <li v-for="user in users" :key="user.id" class="user-item">
          <div class="user-body">
            <div class="user-title-row">
              <span class="user-name">{{ user.displayName }}</span>
              <span v-if="user.role === 'ADMIN'" class="type-pill">管理员</span>
              <span v-if="user.status === 'BANNED'" class="status-pill status-pill--warn">已封禁</span>
              <span v-if="user.status === 'DELETED'" class="status-pill">已注销</span>
              <span v-if="user.studentNoVerified" class="type-pill type-pill--ok">已认证</span>
            </div>
            <p class="review-meta">
              {{ user.identifierMasked }} · 猫 {{ user.catCount }} · 观测 {{ user.sightingCount }}
              <template v-if="user.pendingCount > 0"> · 待审 {{ user.pendingCount }}</template>
            </p>
            <p v-if="user.banReason" class="review-note">封禁理由：{{ user.banReason }}</p>
          </div>
          <div class="user-actions">
            <template v-if="user.id !== myId">
              <button
                v-if="user.status !== 'BANNED'"
                type="button"
                class="btn btn--danger btn--mini"
                :disabled="actingUserId === user.id"
                @click="banUser(user)"
              >
                封禁
              </button>
              <button
                v-else
                type="button"
                class="btn btn--ghost btn--mini"
                :disabled="actingUserId === user.id"
                @click="unbanUser(user)"
              >
                解封
              </button>
              <button
                type="button"
                class="btn btn--ghost btn--mini"
                :disabled="actingUserId === user.id"
                @click="toggleAdmin(user)"
              >
                {{ user.role === 'ADMIN' ? '取消管理员' : '设为管理员' }}
              </button>
            </template>
            <span v-else class="text-muted self-hint">这是你自己</span>
          </div>
        </li>
      </ul>

      <div v-if="userHasMore" class="load-more">
        <button type="button" class="btn btn--ghost" :disabled="usersLoadingMore" @click="loadMoreUsers">
          {{ usersLoadingMore ? '加载中…' : '加载更多' }}
        </button>
      </div>
    </section>

    <!-- ------------------------------------------------ 数据看板 -->
    <section v-else class="panel">
      <div class="toolbar">
        <div class="chips">
          <button
            v-for="option in [7, 30, 90]"
            :key="option"
            type="button"
            class="chip"
            :class="{ 'is-active': days === option }"
            @click="(days = option), loadStats()"
          >
            近 {{ option }} 天
          </button>
        </div>
        <button type="button" class="btn btn--ghost btn--mini" :disabled="statsLoading" @click="loadStats">
          刷新
        </button>
      </div>

      <div v-if="statsLoading && !stats" class="card empty">加载中…</div>
      <template v-else-if="stats">
        <div class="stat-grid">
          <div class="stat-card">
            <span class="stat-value">{{ stats.totals.cats }}</span>
            <span class="stat-label">已公开猫档案</span>
          </div>
          <div class="stat-card">
            <span class="stat-value">{{ stats.totals.sightings }}</span>
            <span class="stat-label">观测记录</span>
          </div>
          <div class="stat-card">
            <span class="stat-value">{{ stats.totals.users }}</span>
            <span class="stat-label">注册用户</span>
          </div>
          <div class="stat-card">
            <span class="stat-value">{{ percent(stats.totals.neuterRateByEarTip) }}</span>
            <span class="stat-label">绝育率（耳标口径）</span>
          </div>
          <div class="stat-card">
            <span class="stat-value">{{ stats.totals.newCats }}</span>
            <span class="stat-label">近 {{ stats.windowDays }} 天新增猫</span>
          </div>
          <div class="stat-card">
            <span class="stat-value">{{ stats.totals.newSightings }}</span>
            <span class="stat-label">近 {{ stats.windowDays }} 天新增观测</span>
          </div>
        </div>

        <p class="text-muted pending-hint">
          待审核：猫 {{ stats.totals.pendingCats }} 条、观测 {{ stats.totals.pendingSightings }} 条。
          绝育率另有「用户自报」口径 {{ percent(stats.totals.neuterRateByClaim) }}（含勾选已绝育但未见耳标）。
        </p>

        <div class="card campus-table">
          <table>
            <thead>
              <tr>
                <th scope="col">校区</th>
                <th scope="col">猫</th>
                <th scope="col">耳标</th>
                <th scope="col">绝育率</th>
                <th scope="col">新增</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="campus in stats.campuses" :key="campus.campusCode">
                <th scope="row">{{ campus.campusName }}</th>
                <td>{{ campus.totalCats }}</td>
                <td>{{ campus.earTipCats }}</td>
                <td>
                  <div class="rate">
                    <span class="rate__bar" :style="{ width: `${Math.min(100, campus.neuterRateByEarTip * 100)}%` }"></span>
                    <span class="rate__text">{{ percent(campus.neuterRateByEarTip) }}</span>
                  </div>
                </td>
                <td>+{{ campus.newCats30d }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="text-muted generated-at">统计时间：{{ formatDateTime(stats.generatedAt) }}</p>
      </template>
    </section>
  </div>
</template>

<style scoped>
.admin-page {
  max-width: 720px;
  width: 100%;
  margin: 0 auto;
}

.admin-head {
  padding: 4px 0 12px;
}

.page-title {
  margin: 0;
  font-size: 22px;
}

.admin-hint {
  margin: 6px 0 12px;
  font-size: 13px;
  line-height: 1.6;
}

.tabs {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  padding-bottom: 2px;
}

.tab {
  min-height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: #fff;
  font-size: 13px;
  color: var(--c-text-2);
  cursor: pointer;
  white-space: nowrap;
}

.tab.is-active {
  border-color: var(--c-primary);
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
  font-weight: 600;
}

.panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.toolbar {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
}

.toolbar__selects {
  display: flex;
  gap: 8px;
}

.chips {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.chip {
  min-height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--c-border);
  background: #fff;
  font-size: 13px;
  color: var(--c-text-2);
  cursor: pointer;
}

.chip.is-active {
  border-color: var(--c-primary);
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
  font-weight: 600;
}

.select {
  min-height: 36px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--c-border);
  background: #fff;
  font-size: 14px;
  color: var(--c-text);
}

.action-bar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 14px;
  background: #fffaf5;
  border: 1px solid rgba(249, 115, 22, 0.35);
}

.action-bar__count {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-primary-dark);
}

.reason-input {
  min-height: 40px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1px solid var(--c-border);
  font-size: 16px;
  width: 100%;
}

.action-bar__buttons {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.select-all {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
}

.checkbox {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
}

.checkbox input {
  width: 16px;
  height: 16px;
}

.review-list,
.user-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.review-item {
  display: flex;
  gap: 10px;
  padding: 10px;
  border-radius: 14px;
  border: 1px solid var(--c-border);
  background: #fff;
  align-items: flex-start;
}

.review-item__check {
  padding-top: 4px;
}

.review-item__check input {
  width: 16px;
  height: 16px;
}

.review-thumb {
  width: 64px;
  height: 64px;
  border-radius: 10px;
  object-fit: cover;
  background: var(--c-bg);
  flex-shrink: 0;
}

.review-thumb--empty {
  display: grid;
  place-items: center;
  font-size: 24px;
}

.review-body {
  flex: 1;
  min-width: 0;
}

.review-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.review-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--c-text);
  text-decoration: none;
}

.review-meta {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--c-text-muted);
  line-height: 1.5;
}

.review-note {
  margin: 6px 0 0;
  font-size: 13px;
  color: var(--c-text-2);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.status-pill {
  font-size: 11px;
  padding: 1px 8px;
  border-radius: 999px;
  border: 1px solid currentColor;
}

.status-pill--warn {
  color: #b45309;
  border-color: #f59e0b;
}

.type-pill {
  font-size: 11px;
  padding: 1px 8px;
  border-radius: 999px;
  background: #f1f0ec;
  color: var(--c-text-2);
}

.type-pill--ok {
  background: rgba(22, 163, 74, 0.12);
  color: #15803d;
}

.load-more {
  display: flex;
  justify-content: center;
  padding: 4px 0 8px;
}

.empty {
  text-align: center;
  padding: 28px 18px;
  color: var(--c-text-2);
}

.search {
  display: flex;
  gap: 8px;
  flex: 1;
  min-width: 220px;
}

.search__input {
  flex: 1;
}

.user-item {
  display: flex;
  gap: 10px;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--c-border);
  background: #fff;
  align-items: center;
  flex-wrap: wrap;
}

.user-body {
  flex: 1;
  min-width: 180px;
}

.user-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.user-name {
  font-size: 15px;
  font-weight: 600;
}

.user-actions {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.self-hint {
  font-size: 12px;
}

.stat-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 14px;
  border-radius: 14px;
  background: #fff;
  border: 1px solid var(--c-border);
}

.stat-value {
  font-size: 24px;
  font-weight: 700;
  color: var(--c-primary-dark);
}

.stat-label {
  font-size: 12px;
  color: var(--c-text-muted);
}

.pending-hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
}

.campus-table {
  padding: 6px 10px;
  overflow-x: auto;
}

.campus-table table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.campus-table th,
.campus-table td {
  padding: 10px 6px;
  text-align: left;
  border-bottom: 1px solid var(--c-border);
  white-space: nowrap;
}

.campus-table thead th {
  font-size: 12px;
  color: var(--c-text-muted);
  font-weight: 500;
}

.campus-table tbody tr:last-child th,
.campus-table tbody tr:last-child td {
  border-bottom: 0;
}

.rate {
  position: relative;
  width: 96px;
  height: 18px;
  border-radius: 999px;
  background: #f1f0ec;
  overflow: hidden;
}

.rate__bar {
  position: absolute;
  inset: 0 auto 0 0;
  background: rgba(37, 99, 235, 0.35);
}

.rate__text {
  position: relative;
  font-size: 11px;
  padding-left: 6px;
  line-height: 18px;
}

.generated-at {
  font-size: 12px;
  text-align: right;
  margin: 0;
}

.btn--mini {
  min-height: 36px;
  padding: 0 12px;
  font-size: 13px;
  border-radius: 10px;
}
</style>
