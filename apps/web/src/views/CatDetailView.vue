<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { RouterLink, useRoute, useRouter } from 'vue-router';
import {
  CAT_STATUS_META,
  COAT_COLOR_META,
  HEALTH_META,
  SEX_META,
  TEMPERAMENT_META,
  type CatDetail,
  type SightingTimelineItem,
} from '@catmap/shared';
import { catsApi, interactionsApi, sightingsApi } from '@/api';
import { WebApiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { formatDateTime, formatRelative } from '@/utils/format';
import CommentSection from '@/components/CommentSection.vue';
import ReportSheet from '@/components/ReportSheet.vue';
import SharePoster from '@/components/SharePoster.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const ui = useUiStore();

const cat = ref<CatDetail | null>(null);
const loading = ref(true);
const error = ref('');

const posterOpen = ref(false);
const reportOpen = ref(false);
const busy = ref<'like' | 'follow' | 'checkin' | ''>('');

const catId = computed(() => String(route.params.id ?? ''));
const statusMeta = computed(() => (cat.value ? CAT_STATUS_META[cat.value.status] : null));

async function load(): Promise<void> {
  loading.value = true;
  error.value = '';
  try {
    cat.value = await catsApi.detail(catId.value);
  } catch (err) {
    cat.value = null;
    error.value = err instanceof WebApiError ? err.message : '加载失败，请稍后重试';
  } finally {
    loading.value = false;
  }
}

/**
 * 互动都要登录。这里统一走一次登录跳转，避免每个按钮里各写一遍。
 *
 * 注意 redirect 用的是当前完整路径（带 query），登录后能回到这页而不是首页。
 */
async function requireLogin(): Promise<boolean> {
  if (auth.isLoggedIn) return true;
  await router.push({ name: 'login', query: { redirect: route.fullPath } });
  return false;
}

/** 点赞：服务端返回最新的开关状态与总数，直接回写到当前档案 */
async function toggleLike(): Promise<void> {
  if (!cat.value || busy.value) return;
  if (!(await requireLogin())) return;
  busy.value = 'like';
  try {
    const result = await interactionsApi.like(cat.value.id);
    cat.value.liked = result.active;
    cat.value.likeCount = result.count;
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '操作失败，请稍后重试');
  } finally {
    busy.value = '';
  }
}

async function toggleFollow(): Promise<void> {
  if (!cat.value || busy.value) return;
  if (!(await requireLogin())) return;
  busy.value = 'follow';
  try {
    const result = await interactionsApi.follow(cat.value.id);
    cat.value.followed = result.active;
    cat.value.followCount = result.count;
    ui.success(result.active ? '已关注，它被更新时会提醒你' : '已取消关注');
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '操作失败，请稍后重试');
  } finally {
    busy.value = '';
  }
}

/**
 * "我今天也见到它了"。
 *
 * 服务端每人每猫每天只记一次，重复打卡返回 alreadyCheckedIn，
 * 这里只提示、不再改动时间线（否则用户会以为记录了两条）。
 */
async function checkin(): Promise<void> {
  if (!cat.value || busy.value) return;
  if (!(await requireLogin())) return;
  busy.value = 'checkin';
  try {
    const result = await interactionsApi.checkin(cat.value.id);
    cat.value.checkedInToday = true;
    cat.value.lastSeenAt = result.lastSeenAt;
    cat.value.sightingCount = result.sightingCount;
    if (result.alreadyCheckedIn) {
      ui.info('今天已经打过卡了，明天再来看看它');
    } else {
      ui.success('记下了，明天再来看看它');
    }
    await load();
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '打卡失败，请稍后重试');
  } finally {
    busy.value = '';
  }
}

/** 跳到地图并让地图选中这只猫（地图页读 query.cat） */
function viewOnMap(): void {
  if (!cat.value) return;
  void router.push({ name: 'home', query: { cat: cat.value.id } });
}

/** 追加观测：登录用户可以给任何已公开的猫打卡（多人维护） */
function addObservation(): void {
  if (!auth.isLoggedIn) {
    void router.push({ name: 'login', query: { redirect: `/cats/${catId.value}/sightings/new` } });
    return;
  }
  void router.push({ name: 'cat-sighting-new', params: { id: catId.value } });
}

function editCat(): void {
  void router.push({ name: 'cat-edit', params: { id: catId.value } });
}

async function removeCat(): Promise<void> {
  if (!cat.value) return;
  if (!window.confirm('确定删除这只猫的档案吗？时间线会一并隐藏，管理员可以恢复。')) return;
  try {
    await catsApi.remove(catId.value);
    ui.success('档案已删除');
    await router.replace('/me');
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '删除失败，请稍后重试');
  }
}

function editSighting(item: SightingTimelineItem): void {
  void router.push({ name: 'sighting-edit', params: { sightingId: item.id } });
}

async function removeSighting(item: SightingTimelineItem): Promise<void> {
  if (!window.confirm('删除这条观测？删除后档案的「最近一次」会按剩下的记录重算。')) return;
  try {
    await sightingsApi.remove(item.id);
    ui.success('观测已删除');
    await load();
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '删除失败，请稍后重试');
  }
}

/** 打卡/观测的展示差异：打卡没有照片也没有坐标 */
function kindLabel(item: SightingTimelineItem): string {
  return item.kind === 'CHECKIN' ? '也见到它了' : '观测记录';
}

function reviewLabel(item: SightingTimelineItem): string {
  if (item.reviewStatus === 'PENDING') return '待审核';
  if (item.reviewStatus === 'REJECTED') return '未通过';
  return '';
}

onMounted(load);
watch(catId, load);
</script>

<template>
  <div class="detail-page">
    <div class="detail-nav">
      <RouterLink to="/" class="detail-back">‹ 地图</RouterLink>
      <button type="button" class="detail-share" :disabled="!cat" @click="posterOpen = true">
        分享
      </button>
    </div>

    <p v-if="loading" class="detail-state">加载中…</p>
    <p v-else-if="error" class="detail-state">{{ error }}</p>

    <template v-else-if="cat && statusMeta">
      <header class="detail-hero">
        <div class="detail-hero__media">
          <img v-if="cat.photos[0]" :src="cat.photos[0].url" :alt="cat.name ?? '猫的照片'" />
          <div
            v-else
            class="detail-hero__placeholder"
            :style="{ background: COAT_COLOR_META[cat.coatColor].swatch }"
          >
            {{ statusMeta.emoji }}
          </div>
        </div>

        <div class="detail-hero__head">
          <h1 class="detail-hero__name">{{ cat.name || '未命名的猫' }}</h1>
          <span class="detail-hero__status" :style="{ color: statusMeta.color, background: statusMeta.bg }">
            {{ statusMeta.label }}
          </span>
        </div>
        <p class="detail-hero__sub">
          {{ cat.campusName }} · 最近一次 {{ formatRelative(cat.lastSeenAt) }} · 共 {{ cat.sightingCount }} 次观测
        </p>

        <div class="detail-actions">
          <button
            type="button"
            class="btn btn--ghost"
            :class="{ 'is-active': cat.liked }"
            :disabled="busy === 'like'"
            @click="toggleLike"
          >
            {{ cat.liked ? '♥' : '♡' }} {{ cat.likeCount || '' }}
          </button>
          <button
            type="button"
            class="btn btn--ghost"
            :class="{ 'is-active': cat.followed }"
            :disabled="busy === 'follow'"
            @click="toggleFollow"
          >
            {{ cat.followed ? '已关注' : '＋关注' }} {{ cat.followCount || '' }}
          </button>
          <button
            type="button"
            class="btn btn--ghost"
            :disabled="busy === 'checkin' || cat.checkedInToday"
            @click="checkin"
          >
            {{ cat.checkedInToday ? '今天已打卡' : '我今天也见到它了' }}
          </button>
        </div>

        <!-- 档案被驳回/下架时，作者需要看到理由，否则只会以为"没保存成功" -->
        <p v-if="cat.reviewStatus !== 'APPROVED' && cat.reviewNote" class="detail-note">
          {{ cat.reviewStatus === 'REJECTED' ? '审核未通过' : '已下架/待审核' }}：{{ cat.reviewNote }}
        </p>

        <div class="detail-actions">
          <button type="button" class="btn btn--primary" @click="addObservation">加一次观测</button>
          <template v-if="cat.canEdit">
            <button type="button" class="btn btn--ghost" @click="editCat">编辑档案</button>
            <button type="button" class="btn btn--ghost detail-danger" @click="removeCat">删除档案</button>
          </template>
        </div>
      </header>

      <section v-if="cat.photos.length > 1" class="detail-gallery">
        <img
          v-for="photo in cat.photos.slice(1)"
          :key="photo.id"
          :src="photo.thumbUrl ?? photo.url"
          :alt="cat.name ?? '猫的照片'"
          loading="lazy"
        />
      </section>

      <section class="card stack">
        <h2 class="section-title">档案</h2>
        <dl class="detail-grid">
          <div class="detail-grid__row">
            <dt>花色</dt>
            <dd>{{ COAT_COLOR_META[cat.coatColor].label }}</dd>
          </div>
          <div class="detail-grid__row">
            <dt>性别</dt>
            <dd>{{ SEX_META[cat.sex].label }}</dd>
          </div>
          <div class="detail-grid__row">
            <dt>健康</dt>
            <dd>{{ HEALTH_META[cat.health].label }}</dd>
          </div>
          <div class="detail-grid__row">
            <dt>性格</dt>
            <dd>{{ TEMPERAMENT_META[cat.temperament].label }}</dd>
          </div>
          <div class="detail-grid__row">
            <dt>绝育</dt>
            <dd>
              {{ cat.neutered ? '已绝育' : '未绝育' }}
              <template v-if="cat.earTip">（有耳标）</template>
            </dd>
          </div>
          <div class="detail-grid__row">
            <dt>常出没</dt>
            <dd>{{ cat.activeTime || '暂无记录' }}</dd>
          </div>
          <div class="detail-grid__row">
            <dt>首次记录</dt>
            <dd>{{ formatDateTime(cat.createdAt) }}</dd>
          </div>
          <div class="detail-grid__row">
            <dt>建档人</dt>
            <dd>{{ cat.createdBy.displayName }}</dd>
          </div>
        </dl>

        <p v-if="cat.description" class="detail-desc">{{ cat.description }}</p>

        <p v-if="cat.locationFuzzy" class="detail-fuzzy">
          位置已模糊（约 100 米）：{{ auth.isLoggedIn ? '档案创建者选择了始终模糊' : '登录后可查看精确位置' }}
        </p>

        <button type="button" class="btn btn--ghost detail-map-link" @click="viewOnMap">
          在地图上查看
        </button>
      </section>

      <section class="card stack">
        <div class="row-between">
          <h2 class="section-title">观测时间线</h2>
          <span class="text-muted timeline-count">{{ cat.sightings.total }} 条</span>
        </div>

        <p v-if="cat.sightings.items.length === 0" class="text-muted">还没有观测记录</p>

        <ol v-else class="timeline">
          <li v-for="item in cat.sightings.items" :key="item.id" class="timeline__item">
            <div class="timeline__dot" aria-hidden="true" />
            <div class="timeline__body">
              <div class="timeline__head">
                <span class="timeline__kind" :class="{ 'is-checkin': item.kind === 'CHECKIN' }">
                  {{ kindLabel(item) }}
                </span>
                <span class="timeline__time">{{ formatDateTime(item.sightedAt) }}</span>
                <span v-if="reviewLabel(item)" class="timeline__review">{{ reviewLabel(item) }}</span>
              </div>

              <p v-if="item.note" class="timeline__note">{{ item.note }}</p>

              <div v-if="item.photos.length" class="timeline__photos">
                <img
                  v-for="photo in item.photos"
                  :key="photo.id"
                  :src="photo.thumbUrl ?? photo.url"
                  :alt="cat.name ?? '猫的照片'"
                  loading="lazy"
                />
              </div>

              <p class="timeline__author">
                {{ item.author.displayName }}
                <template v-if="item.author.studentNoVerified && item.author.enrollYear">
                  · {{ item.author.enrollYear }} 级（已认证）
                </template>
                <template v-if="item.locationFuzzy"> · 位置已模糊</template>
              </p>

              <div v-if="item.canEdit" class="timeline__actions">
                <button type="button" @click="editSighting(item)">编辑</button>
                <button type="button" class="detail-danger" @click="removeSighting(item)">删除</button>
              </div>
            </div>
          </li>
        </ol>
      </section>

      <CommentSection kind="cat" :target-id="cat.id" />

      <p class="detail-foot text-muted">
        信息由同学共同维护，可能存在偏差。发现错误可以
        <button type="button" class="detail-report" @click="reportOpen = true">举报</button>
        ；请勿在公开内容里填写联系方式。
      </p>

      <ReportSheet
        v-model:open="reportOpen"
        target-type="CAT"
        :target-id="cat.id"
        :target-title="cat.name ?? '未命名的猫'"
      />
      <SharePoster v-model:open="posterOpen" :cat="cat" />
    </template>
  </div>
</template>

<style scoped>
.detail-page {
  max-width: 640px;
  width: 100%;
  margin: 0 auto;
  padding: 0 var(--page-pad) 24px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.detail-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 0 2px;
}

.detail-back {
  font-size: 14px;
  color: var(--c-text-2);
  text-decoration: none;
}

.detail-share {
  border: none;
  background: transparent;
  font-size: 14px;
  color: var(--c-primary-dark);
  cursor: pointer;
}

.detail-state {
  margin: 48px 0;
  text-align: center;
  font-size: 14px;
  color: var(--c-text-muted);
}

.detail-hero {
  background: var(--c-surface);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 12px;
}

.detail-hero__media {
  width: 100%;
  aspect-ratio: 4 / 3;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: #eee;
}

.detail-hero__media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.detail-hero__placeholder {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 56px;
}

.detail-hero__head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
}

.detail-hero__name {
  margin: 0;
  font-size: 21px;
  line-height: 1.25;
}

.detail-hero__status {
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  font-weight: 600;
}

.detail-hero__sub {
  margin: 6px 0 0;
  font-size: 12px;
  color: var(--c-text-muted);
}

.detail-actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
  flex-wrap: wrap;
}

.detail-actions .btn {
  min-height: 36px;
  font-size: 12px;
  padding: 0 12px;
}

.detail-danger {
  color: var(--c-danger);
}

.timeline__actions {
  display: flex;
  gap: 12px;
  margin-top: 6px;
}

.timeline__actions button {
  border: none;
  background: transparent;
  padding: 0;
  font-size: 12px;
  color: var(--c-text-muted);
  text-decoration: underline;
  cursor: pointer;
}

.detail-gallery {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
}

.detail-gallery img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 10px;
  display: block;
}

.section-title {
  margin: 0;
  font-size: 15px;
}

.detail-grid {
  margin: 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 12px;
}

.detail-grid__row {
  display: flex;
  gap: 6px;
  font-size: 13px;
}

.detail-grid dt {
  color: var(--c-text-muted);
  flex: 0 0 auto;
}

.detail-grid dd {
  margin: 0;
  color: var(--c-text);
}

.detail-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: var(--c-text-2);
  white-space: pre-wrap;
}

.detail-fuzzy {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--c-primary-dark);
  background: var(--c-primary-soft);
  padding: 8px 10px;
  border-radius: 10px;
}

.detail-map-link {
  text-align: center;
  text-decoration: none;
}

.timeline-count {
  font-size: 12px;
}

.timeline {
  list-style: none;
  margin: 0;
  padding: 0 0 0 6px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.timeline__item {
  position: relative;
  padding-left: 16px;
  border-left: 2px solid var(--c-border);
}

.timeline__dot {
  position: absolute;
  left: -5px;
  top: 4px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--c-primary);
}

.timeline__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.timeline__kind {
  font-size: 12px;
  font-weight: 600;
  color: var(--c-text);
}

.timeline__kind.is-checkin {
  color: var(--c-primary-dark);
}

.timeline__time {
  font-size: 11px;
  color: var(--c-text-muted);
}

.timeline__review {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 999px;
  background: #fef3c7;
  color: #92400e;
}

.timeline__note {
  margin: 6px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--c-text-2);
  white-space: pre-wrap;
}

.timeline__photos {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  margin-top: 8px;
}

.timeline__photos img {
  width: 100%;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 8px;
  display: block;
}

.timeline__author {
  margin: 6px 0 0;
  font-size: 11px;
  color: var(--c-text-muted);
}

.detail-foot {
  margin: 4px 0 0;
  font-size: 11px;
  line-height: 1.7;
  text-align: center;
}

/* 已点赞/已关注的按钮用浅橙底表示选中，不额外加勾选图标，视觉更轻 */
.detail-actions .btn.is-active {
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
  border-color: var(--c-primary);
}

.detail-note {
  margin: 0;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: #fef2f2;
  color: var(--c-danger);
  font-size: 12px;
  line-height: 1.6;
}

.detail-report {
  border: none;
  background: none;
  padding: 0;
  font-size: 11px;
  color: var(--c-primary-dark);
  text-decoration: underline;
  cursor: pointer;
}
</style>
