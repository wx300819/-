<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { NotificationDto } from '@catmap/shared';
import { notificationsApi } from '@/api';
import { WebApiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { formatRelative } from '@/utils/format';

const router = useRouter();
const auth = useAuthStore();
const ui = useUiStore();

const items = ref<NotificationDto[]>([]);
const page = ref(1);
const total = ref(0);
const hasMore = ref(false);
const unreadOnly = ref(false);
const loading = ref(false);
const loadingMore = ref(false);
const markingAll = ref(false);
const opened = ref<string | null>(null);

const unreadCount = computed(() => auth.user?.unreadNotificationCount ?? 0);

const ICONS: Record<NotificationDto['type'], string> = {
  CAT_APPROVED: '✅',
  CAT_REJECTED: '⚠️',
  SIGHTING_APPROVED: '🐾',
  SIGHTING_REJECTED: '⚠️',
  CAT_UPDATED: '🔔',
  COMMENT_REPLIED: '💬',
  CAT_MERGED: '🔀',
  SYSTEM: '📢',
};

function iconOf(type: NotificationDto['type']): string {
  return ICONS[type] ?? '🔔';
}

async function load(reset = true): Promise<void> {
  if (reset) {
    page.value = 1;
    loading.value = true;
  } else {
    loadingMore.value = true;
  }

  try {
    const result = await notificationsApi.list({
      page: page.value,
      pageSize: 20,
      unreadOnly: unreadOnly.value,
    });
    items.value = reset ? result.items : [...items.value, ...result.items];
    total.value = result.total;
    hasMore.value = result.hasMore;
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '通知加载失败');
  } finally {
    loading.value = false;
    loadingMore.value = false;
  }
}

async function loadMore(): Promise<void> {
  if (!hasMore.value || loadingMore.value) return;
  page.value += 1;
  await load(false);
}

async function setFilter(next: boolean): Promise<void> {
  if (unreadOnly.value === next) return;
  unreadOnly.value = next;
  await load();
}

/**
 * 点开一条通知：先标已读，再跳转。
 *
 * 标已读失败（比如网络抖动）不阻止跳转 —— 用户的目标是去看那只猫，
 * 不是维护小红点；下次进这个页面会重新对齐未读数。
 */
async function openNotification(item: NotificationDto): Promise<void> {
  opened.value = item.id;
  if (!item.readAt) {
    try {
      const updated = await notificationsApi.read(item.id);
      const index = items.value.findIndex((n) => n.id === item.id);
      if (index >= 0) items.value[index] = updated;
      await auth.refreshMe();
    } catch (err) {
      ui.error(err instanceof WebApiError ? err.message : '标记已读失败');
    }
  }

  if (item.linkPath) {
    await router.push(item.linkPath);
  }
}

async function markAll(): Promise<void> {
  if (markingAll.value || unreadCount.value === 0) return;
  markingAll.value = true;
  try {
    const { updated } = await notificationsApi.readAll();
    const now = new Date().toISOString();
    items.value = items.value.map((n) => (n.readAt ? n : { ...n, readAt: now }));
    await auth.refreshMe();
    ui.success(updated > 0 ? `已把 ${updated} 条通知标为已读` : '没有未读通知');
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '操作失败');
  } finally {
    markingAll.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <div class="page notifications-page">
    <header class="page-head">
      <div class="row-between">
        <h1 class="page-title">通知</h1>
        <button
          type="button"
          class="link-btn"
          :disabled="markingAll || unreadCount === 0"
          @click="markAll"
        >
          {{ markingAll ? '处理中…' : '全部已读' }}
        </button>
      </div>
      <p class="text-muted head-hint">
        审核结果、有人说「我今天也见到它了」都会出现在这里。
        <span v-if="unreadCount > 0">当前 {{ unreadCount }} 条未读。</span>
      </p>

      <div class="filters" role="tablist" aria-label="通知筛选">
        <button
          type="button"
          class="chip"
          :class="{ 'is-active': !unreadOnly }"
          role="tab"
          :aria-selected="!unreadOnly"
          @click="setFilter(false)"
        >
          全部
        </button>
        <button
          type="button"
          class="chip"
          :class="{ 'is-active': unreadOnly }"
          role="tab"
          :aria-selected="unreadOnly"
          @click="setFilter(true)"
        >
          未读
        </button>
      </div>
    </header>

    <div v-if="loading" class="card empty">加载中…</div>

    <div v-else-if="items.length === 0" class="card empty">
      <p class="empty-emoji" aria-hidden="true">📭</p>
      <p>{{ unreadOnly ? '没有未读通知' : '还没有收到通知' }}</p>
      <p class="text-muted">
        等你上传的猫被审核、或者你关注的猫有更新时，会有消息落到这里。
      </p>
    </div>

    <ul v-else class="notification-list">
      <li v-for="item in items" :key="item.id">
        <button
          type="button"
          class="notification"
          :class="{ 'is-unread': !item.readAt, 'is-opened': opened === item.id }"
          @click="openNotification(item)"
        >
          <span class="notification__icon" aria-hidden="true">{{ iconOf(item.type) }}</span>
          <span class="notification__body">
            <span class="notification__title">
              {{ item.title }}
              <span v-if="!item.readAt" class="dot" aria-label="未读"></span>
            </span>
            <span v-if="item.body" class="notification__text">{{ item.body }}</span>
            <span class="notification__time">{{ formatRelative(item.createdAt) }}</span>
          </span>
          <span v-if="item.linkPath" class="notification__arrow" aria-hidden="true">›</span>
        </button>
      </li>
    </ul>

    <div v-if="hasMore" class="load-more">
      <button type="button" class="btn btn--ghost" :disabled="loadingMore" @click="loadMore">
        {{ loadingMore ? '加载中…' : '加载更多' }}
      </button>
    </div>
    <p v-else-if="items.length > 0" class="text-muted list-end">共 {{ total }} 条，已经到底了</p>
  </div>
</template>

<style scoped>
.notifications-page {
  max-width: 560px;
  width: 100%;
  margin: 0 auto;
}

.page-head {
  padding: 4px 0 12px;
}

.page-title {
  margin: 0;
  font-size: 22px;
}

.head-hint {
  margin: 6px 0 12px;
  font-size: 13px;
  line-height: 1.6;
}

.filters {
  display: flex;
  gap: 8px;
}

.chip {
  min-height: 34px;
  padding: 0 14px;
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

.notification-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.notification {
  width: 100%;
  display: flex;
  gap: 10px;
  align-items: flex-start;
  text-align: left;
  padding: 12px;
  border-radius: 14px;
  border: 1px solid var(--c-border);
  background: #fff;
  cursor: pointer;
}

.notification.is-unread {
  background: #fffaf5;
  border-color: rgba(249, 115, 22, 0.35);
}

.notification__icon {
  font-size: 20px;
  line-height: 1.4;
  flex-shrink: 0;
}

.notification__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.notification__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text);
  display: flex;
  align-items: center;
  gap: 6px;
}

.notification__text {
  font-size: 13px;
  color: var(--c-text-2);
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.notification__time {
  font-size: 12px;
  color: var(--c-text-muted);
}

.notification__arrow {
  color: var(--c-text-muted);
  font-size: 18px;
  line-height: 1.2;
}

.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--c-primary);
  flex-shrink: 0;
}

.empty {
  text-align: center;
  padding: 32px 18px;
  line-height: 1.7;
}

.empty-emoji {
  font-size: 34px;
  margin: 0 0 8px;
}

.load-more {
  display: flex;
  justify-content: center;
  padding: 16px 0 8px;
}

.list-end {
  text-align: center;
  font-size: 12px;
  padding: 16px 0 4px;
}

.link-btn {
  border: 0;
  background: transparent;
  padding: 0;
  font-size: 13px;
  color: var(--c-primary-dark);
  cursor: pointer;
}

.link-btn:disabled {
  color: var(--c-text-muted);
  cursor: not-allowed;
}
</style>
