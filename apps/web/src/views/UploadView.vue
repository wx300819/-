<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  CAMPUS_META,
  COAT_COLOR_META,
  HEALTH_META,
  LIMITS,
  SEX_META,
  TEMPERAMENT_META,
  createCatSchema,
  createSightingSchema,
  updateCatSchema,
  updateSightingSchema,
  type CampusCode,
  type ClientConfig,
  type CoatColor,
  type HealthStatus,
  type MediaDto,
  type Sex,
  type Temperament,
} from '@catmap/shared';
import { campusesApi, catsApi, mediaApi, metaApi, sightingsApi } from '../api';
import { useAuthStore } from '../stores/auth';
import { useUiStore } from '../stores/ui';
import { firstError, toFieldErrors } from '../utils/errors';
import FormField from '../components/FormField.vue';
import MapPicker from '../components/MapPicker.vue';
import PhotoPicker from '../components/PhotoPicker.vue';
import type { CompressedImage } from '../lib/image-compress';

/**
 * 上传/编辑页。
 *
 * 一个组件承载四种模式，因为四者的表单结构 90% 重合：
 *   create        /upload                      新建档案 + 首次观测
 *   append        /cats/:id/sightings/new      给已有猫追加观测
 *   edit-cat      /cats/:id/edit               只改档案（不动观测）
 *   edit-sighting /sightings/:id/edit          只改某一条观测
 * 拆成四个组件会把「字段校验、照片上传、错误映射」抄四遍，
 * 而这几段恰恰是最容易改出不一致的地方。
 */

type Mode = 'create' | 'append' | 'edit-cat' | 'edit-sighting';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const ui = useUiStore();

const mode = computed<Mode>(() => {
  if (route.name === 'cat-sighting-new') return 'append';
  if (route.name === 'cat-edit') return 'edit-cat';
  if (route.name === 'sighting-edit') return 'edit-sighting';
  return 'create';
});
const catId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''));
const sightingId = computed(() => (typeof route.params.sightingId === 'string' ? route.params.sightingId : ''));

const showsProfile = computed(() => mode.value === 'create' || mode.value === 'edit-cat');
const showsObservation = computed(() => mode.value !== 'edit-cat');

const title = computed(() => {
  switch (mode.value) {
    case 'append':
      return catName.value ? `给「${catName.value}」加一次观测` : '追加观测';
    case 'edit-cat':
      return '编辑猫档案';
    case 'edit-sighting':
      return '编辑观测记录';
    default:
      return '记录一只猫';
  }
});

const submitLabel = computed(() => (mode.value.startsWith('edit') ? '保存修改' : '提交'));

const loading = ref(false);
const submitting = ref(false);
const uploadProgress = ref(0);
const errors = ref<Record<string, string>>({});
const catName = ref('');
const config = ref<ClientConfig | null>(null);

/** 编辑观测时，已关联在观测上的照片（顺序即展示顺序） */
const existingMedia = ref<{ id: string; url: string; thumbUrl: string }[]>([]);
const photos = ref<CompressedImage[]>([]);

function nowLocal(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

function toLocalInput(iso: string): string {
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const form = reactive({
  campusCode: 'MAIN' as string,
  name: '',
  sex: 'UNKNOWN' as Sex,
  coatColor: 'OTHER' as CoatColor,
  health: 'UNKNOWN' as HealthStatus,
  temperament: 'UNKNOWN' as Temperament,
  neutered: false,
  earTip: false,
  isMissing: false,
  isDeceased: false,
  activeTime: '',
  description: '',
  locationPrivacy: 'DEFAULT' as 'DEFAULT' | 'FUZZY_ALWAYS',

  sightedAt: nowLocal(),
  note: '',
  observedHealth: '' as HealthStatus | '',
  observedNeutered: null as boolean | null,
  observedEarTip: null as boolean | null,
});

const point = ref<{ lat: number; lng: number } | null>(null);
const campusCenter = computed(() => {
  const campus = campuses.value.find((item) => item.code === form.campusCode);
  return campus ? { lat: campus.centerLat, lng: campus.centerLng } : undefined;
});
const campuses = ref<{ code: string; centerLat: number; centerLng: number }[]>([]);

const campusOptions = CAMPUS_META.map((item) => ({ value: item.code, label: item.name }));
const sexOptions = Object.entries(SEX_META).map(([value, meta]) => ({ value, label: meta.label }));
const coatOptions = Object.entries(COAT_COLOR_META).map(([value, meta]) => ({ value, label: meta.label }));
const healthOptions = Object.entries(HEALTH_META).map(([value, meta]) => ({ value, label: meta.label }));
const temperamentOptions = Object.entries(TEMPERAMENT_META).map(([value, meta]) => ({ value, label: meta.label }));

/** 预计审核结果，用于提交按钮下方的提示；拿不到配置时不编造 */
const reviewHint = computed(() => {
  const auto = config.value?.autoApprove;
  if (!auto) return '提交后进入待审核，管理员通过后会显示在地图上。';
  const autoNow = mode.value === 'edit-cat' ? auto.cat : auto.sighting;
  return autoNow
    ? '当前已开启自动过审：提交后立即公开，管理员会抽查。'
    : '提交后进入待审核，管理员通过后会显示在地图上。';
});

function setField(field: keyof typeof form, value: unknown): void {
  (form as Record<string, unknown>)[field] = value;
}

onMounted(async () => {
  loading.value = true;
  try {
    campuses.value = await campusesApi.list();
    metaApi
      .config()
      .then((value) => {
        config.value = value;
      })
      .catch(() => {
        config.value = null;
      });

    if (mode.value === 'create') {
      return;
    }

    if (mode.value === 'edit-sighting') {
      const detail = await sightingsApi.detail(sightingId.value);
      catName.value = detail.catName ?? '';
      form.sightedAt = toLocalInput(detail.sightedAt);
      form.note = detail.note ?? '';
      if (detail.lat !== null && detail.lng !== null) {
        point.value = { lat: detail.lat, lng: detail.lng };
      }
      existingMedia.value = detail.photos.map(toMediaRef);
      return;
    }

    const detail = await catsApi.detail(catId.value);
    catName.value = detail.name ?? '';
    form.campusCode = detail.campusCode;
    form.locationPrivacy = detail.locationPrivacy;
    if (detail.lat !== null && detail.lng !== null) {
      point.value = { lat: detail.lat, lng: detail.lng };
    }

    if (mode.value === 'edit-cat') {
      if (!detail.canEdit) {
        ui.error('只有建档人或管理员能编辑这只猫的档案');
        await router.replace(`/cats/${catId.value}`);
        return;
      }
      form.name = detail.name ?? '';
      form.sex = detail.sex;
      form.coatColor = detail.coatColor;
      form.health = detail.health;
      form.temperament = detail.temperament;
      form.neutered = detail.neutered;
      form.earTip = detail.earTip;
      form.isMissing = detail.isMissing;
      form.isDeceased = detail.isDeceased;
      form.activeTime = detail.activeTime ?? '';
      form.description = detail.description ?? '';
    }
  } catch (error) {
    ui.error(firstError(toFieldErrors(error)));
    await router.replace(mode.value === 'edit-sighting' ? '/me' : `/cats/${catId.value}`);
  } finally {
    loading.value = false;
  }
});

function toMediaRef(media: MediaDto): { id: string; url: string; thumbUrl: string } {
  return { id: media.id, url: media.url, thumbUrl: media.thumbUrl ?? media.url };
}

/** 上传新照片，返回 mediaId；失败直接抛出，让上层给出可读提示 */
async function uploadPhotos(): Promise<string[]> {
  const ids: string[] = [];
  for (let index = 0; index < photos.value.length; index += 1) {
    const photo = photos.value[index];
    if (!photo) continue;
    const result = await mediaApi.upload(photo.file, 'SIGHTING', (percent) => {
      uploadProgress.value = Math.round(((index + percent / 100) / photos.value.length) * 100);
    });
    ids.push(result.media.id);
  }
  uploadProgress.value = 0;
  return ids;
}

function removeExisting(index: number): void {
  existingMedia.value = existingMedia.value.filter((_, i) => i !== index);
}

async function submit(): Promise<void> {
  if (submitting.value) return;
  errors.value = {};

  if (!auth.isLoggedIn) {
    await router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  if (showsObservation.value && !point.value) {
    errors.value = { lat: '请在地图上点选位置（或使用当前位置）' };
    ui.error('还差一个位置：在地图上点一下');
    return;
  }

  submitting.value = true;
  try {
    const newIds = showsObservation.value ? await uploadPhotos() : [];
    const mediaIds = [...existingMedia.value.map((item) => item.id), ...newIds];

    if (mode.value === 'create') {
      const payload = {
        campusCode: form.campusCode as CampusCode,
        name: form.name.trim() || undefined,
        sex: form.sex,
        coatColor: form.coatColor,
        health: form.health,
        temperament: form.temperament,
        neutered: form.neutered,
        earTip: form.earTip,
        isMissing: form.isMissing,
        isDeceased: form.isDeceased,
        activeTime: form.activeTime.trim() || undefined,
        description: form.description.trim() || undefined,
        locationPrivacy: form.locationPrivacy,
        sightedAt: new Date(form.sightedAt),
        note: form.note.trim() || undefined,
        lat: point.value!.lat,
        lng: point.value!.lng,
        observedHealth: form.observedHealth || undefined,
        observedNeutered: form.observedNeutered ?? undefined,
        observedEarTip: form.observedEarTip ?? undefined,
        mediaIds,
      };
      const parsed = createCatSchema.safeParse(payload);
      if (!parsed.success) {
        errors.value = toFieldErrors(parsed.error);
        ui.error(firstError(errors.value));
        return;
      }
      const result = await catsApi.create(parsed.data);
      ui.success(
        result.visibleOnMap ? '记录已发布，地图上能看到它了' : '已提交，等待管理员审核通过',
      );
      await router.replace(result.visibleOnMap ? `/cats/${result.catId}` : '/me');
      return;
    }

    if (mode.value === 'append') {
      const payload = {
        sightedAt: new Date(form.sightedAt),
        note: form.note.trim() || undefined,
        lat: point.value!.lat,
        lng: point.value!.lng,
        observedHealth: form.observedHealth || undefined,
        observedNeutered: form.observedNeutered ?? undefined,
        observedEarTip: form.observedEarTip ?? undefined,
        mediaIds,
      };
      const parsed = createSightingSchema.safeParse(payload);
      if (!parsed.success) {
        errors.value = toFieldErrors(parsed.error);
        ui.error(firstError(errors.value));
        return;
      }
      const result = await catsApi.addSighting(catId.value, parsed.data);
      ui.success(result.visibleOnMap ? '观测已记录' : '已提交，等待管理员审核');
      await router.replace(`/cats/${result.catId}`);
      return;
    }

    if (mode.value === 'edit-cat') {
      const payload = {
        campusCode: form.campusCode as CampusCode,
        name: form.name.trim() || undefined,
        sex: form.sex,
        coatColor: form.coatColor,
        health: form.health,
        temperament: form.temperament,
        neutered: form.neutered,
        earTip: form.earTip,
        isMissing: form.isMissing,
        isDeceased: form.isDeceased,
        activeTime: form.activeTime.trim() || undefined,
        description: form.description.trim() || undefined,
        locationPrivacy: form.locationPrivacy,
        // 只有用户重新选了点才提交坐标；否则保持原样（否则会把模糊点当精确点写回去）
        ...(point.value ? { lat: point.value.lat, lng: point.value.lng } : {}),
      };
      const parsed = updateCatSchema.safeParse(payload);
      if (!parsed.success) {
        errors.value = toFieldErrors(parsed.error);
        ui.error(firstError(errors.value));
        return;
      }
      const result = await catsApi.update(catId.value, parsed.data);
      ui.success(result.reviewStatus === 'APPROVED' ? '档案已更新' : '已提交修改，等待重新审核');
      await router.replace(`/cats/${catId.value}`);
      return;
    }

    // edit-sighting
    const payload = {
      sightedAt: new Date(form.sightedAt),
      note: form.note.trim() || '',
      ...(point.value ? { lat: point.value.lat, lng: point.value.lng } : {}),
      observedHealth: form.observedHealth || undefined,
      observedNeutered: form.observedNeutered ?? undefined,
      observedEarTip: form.observedEarTip ?? undefined,
      mediaIds,
    };
    const parsed = updateSightingSchema.safeParse(payload);
    if (!parsed.success) {
      errors.value = toFieldErrors(parsed.error);
      ui.error(firstError(errors.value));
      return;
    }
    await sightingsApi.update(sightingId.value, parsed.data);
    ui.success('观测已更新，等待重新审核');
    await router.replace(`/cats/${catId.value}`);
  } catch (error) {
    errors.value = toFieldErrors(error);
    ui.error(firstError(errors.value));
  } finally {
    submitting.value = false;
    uploadProgress.value = 0;
  }
}

const coverPhoto = computed(() => existingMedia.value[0]?.thumbUrl ?? photos.value[0]?.previewUrl ?? null);
</script>

<template>
  <div class="page upload-page">
    <header class="upload-head">
      <h1>{{ title }}</h1>
      <p class="upload-sub">
        {{ mode === 'edit-cat' ? '改动会重新进入审核（自动过审开启时除外）' : '照片会自动压缩到长边 1600px，原图里的拍摄地点不会上传' }}
      </p>
    </header>

    <p v-if="loading" class="text-muted">加载中…</p>

    <form v-else class="stack" novalidate @submit.prevent="submit">
      <!-- 档案字段 -->
      <section v-if="showsProfile" class="card stack">
        <h2 class="section-title">这只猫是谁</h2>

        <label class="field">
          <span class="field__label">校区 <i class="req">*</i></span>
          <select v-model="form.campusCode" class="select">
            <option v-for="item in campusOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
        </label>

        <FormField
          v-model="form.name"
          label="昵称（选填）"
          placeholder="比如「橘子」，不知道就不填"
          :maxlength="24"
          :error="errors.name"
          hint="同一只猫有多个外号很正常，管理员后续可以合并重复档案"
        />

        <div class="grid-2">
          <label class="field">
            <span class="field__label">性别</span>
            <select v-model="form.sex" class="select">
              <option v-for="item in sexOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
            </select>
          </label>
          <label class="field">
            <span class="field__label">花色</span>
            <select v-model="form.coatColor" class="select">
              <option v-for="item in coatOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
            </select>
          </label>
        </div>

        <div class="grid-2">
          <label class="field">
            <span class="field__label">健康</span>
            <select v-model="form.health" class="select">
              <option v-for="item in healthOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
            </select>
          </label>
          <label class="field">
            <span class="field__label">性格</span>
            <select v-model="form.temperament" class="select">
              <option v-for="item in temperamentOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
            </select>
          </label>
        </div>

        <div class="checks">
          <label class="check"><input v-model="form.neutered" type="checkbox" /> 已绝育</label>
          <label class="check"><input v-model="form.earTip" type="checkbox" /> 有耳标</label>
          <label class="check"><input v-model="form.isMissing" type="checkbox" /> 失踪</label>
          <label class="check"><input v-model="form.isDeceased" type="checkbox" /> 已离世</label>
        </div>
        <p v-if="form.isMissing && form.isDeceased" class="field__error">「失踪」和「已离世」不能同时勾选</p>

        <FormField
          v-model="form.activeTime"
          label="常出没时间（选填）"
          placeholder="比如「傍晚 18:00 后」「中午食堂后门」"
          :maxlength="40"
          :error="errors.activeTime"
        />

        <label class="field">
          <span class="field__label">简介（选填）</span>
          <textarea
            v-model="form.description"
            class="textarea"
            rows="3"
            :maxlength="LIMITS.descriptionMax"
            placeholder="性格、习惯、和谁亲、有没有固定猫窝……不要写个人联系方式"
          />
          <span class="field__hint">{{ form.description.length }}/{{ LIMITS.descriptionMax }}</span>
        </label>
        <p v-if="errors.description" class="field__error">{{ errors.description }}</p>

        <label class="field">
          <span class="field__label">位置精度</span>
          <select v-model="form.locationPrivacy" class="select">
            <option value="DEFAULT">默认：访客看到约 100 米模糊位置，登录用户看到精确位置</option>
            <option value="FUZZY_ALWAYS">始终模糊：所有人都只看到约 100 米范围</option>
          </select>
          <span class="field__hint">如果这是投喂点或猫窝，建议选「始终模糊」</span>
        </label>
      </section>

      <!-- 观测字段 -->
      <section v-if="showsObservation" class="card stack">
        <h2 class="section-title">
          {{ mode === 'append' ? '这次看到了什么' : mode === 'edit-sighting' ? '这条观测' : '第一次见到它' }}
        </h2>

        <label class="field">
          <span class="field__label">时间 <i class="req">*</i></span>
          <input v-model="form.sightedAt" type="datetime-local" class="select" />
          <span class="field__hint">补录以前的目击也可以，但不能填未来时间</span>
        </label>
        <p v-if="errors.sightedAt" class="field__error">{{ errors.sightedAt }}</p>

        <div class="field">
          <span class="field__label">位置 <i class="req">*</i></span>
          <MapPicker v-model="point" :center="campusCenter" />
          <span class="field__hint">在图上点选，或点「用当前位置」。不要精确到猫窝本身，留点余量</span>
        </div>
        <p v-if="errors.lat || errors.lng" class="field__error">{{ errors.lat || errors.lng }}</p>

        <div class="field">
          <span class="field__label">照片（最多 {{ LIMITS.maxImagesPerSighting }} 张）</span>
          <div v-if="existingMedia.length" class="existing-photos">
            <div v-for="(media, index) in existingMedia" :key="media.id" class="existing-photo">
              <img :src="media.thumbUrl" alt="已上传的照片" />
              <span v-if="index === 0" class="photo-cover">封面</span>
              <button type="button" aria-label="移除这张照片" @click="removeExisting(index)">×</button>
            </div>
          </div>
          <PhotoPicker v-model="photos" :max="LIMITS.maxImagesPerSighting - existingMedia.length" @error="ui.error" />
        </div>

        <label class="field">
          <span class="field__label">这次的状态（选填，会覆盖档案）</span>
          <select v-model="form.observedHealth" class="select">
            <option value="">不变</option>
            <option v-for="item in healthOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
          </select>
        </label>

        <div class="checks">
          <label class="check">
            <input
              :checked="form.observedNeutered === true"
              type="checkbox"
              @change="form.observedNeutered = ($event.target as HTMLInputElement).checked ? true : null"
            />
            这次看到已绝育
          </label>
          <label class="check">
            <input
              :checked="form.observedEarTip === true"
              type="checkbox"
              @change="form.observedEarTip = ($event.target as HTMLInputElement).checked ? true : null"
            />
            这次看到耳标
          </label>
        </div>

        <label class="field">
          <span class="field__label">备注（选填）</span>
          <textarea
            v-model="form.note"
            class="textarea"
            rows="3"
            :maxlength="LIMITS.noteMax"
            placeholder="它在做什么、和谁在一起、有没有受伤……"
          />
          <span class="field__hint">{{ form.note.length }}/{{ LIMITS.noteMax }}</span>
        </label>
        <p v-if="errors.note" class="field__error">{{ errors.note }}</p>
      </section>

      <p v-if="coverPhoto" class="cover-hint text-muted">第一张照片会作为卡片封面</p>

      <button type="submit" class="btn btn--primary btn--block" :disabled="submitting">
        {{ submitting ? (uploadProgress ? `上传中 ${uploadProgress}%` : '提交中…') : submitLabel }}
      </button>
      <p class="text-muted review-hint">{{ reviewHint }}</p>
      <p v-if="errors._" class="field__error">{{ errors._ }}</p>
    </form>
  </div>
</template>

<style scoped>
.upload-page {
  padding-bottom: 40px;
}
.upload-head h1 {
  margin: 0;
  font-size: 22px;
}
.upload-sub {
  margin: 6px 0 16px;
  font-size: 13px;
  color: var(--c-text-muted);
  line-height: 1.5;
}
.section-title {
  margin: 0 0 4px;
  font-size: 15px;
  color: var(--c-text-2);
}
.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field__label {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-2);
}
.field__hint {
  font-size: 12px;
  color: var(--c-text-muted);
  line-height: 1.4;
}
.field__error {
  margin: 0;
  font-size: 12px;
  color: var(--c-danger);
}
.req {
  color: var(--c-danger);
  font-style: normal;
}
.select,
.textarea {
  width: 100%;
  padding: 0 12px;
  border-radius: 12px;
  border: 1px solid var(--c-border);
  background: #fff;
  color: var(--c-text);
  font-size: 16px;
  font-family: inherit;
}
.select {
  height: 46px;
}
.textarea {
  padding: 12px;
  line-height: 1.5;
  resize: vertical;
}
.checks {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 16px;
}
.check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: var(--c-text-2);
}
.check input {
  width: 18px;
  height: 18px;
  accent-color: var(--c-primary);
}
.existing-photos {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.existing-photo {
  position: relative;
  aspect-ratio: 1;
  border-radius: var(--radius-sm);
  overflow: hidden;
  border: 1px solid var(--c-border);
}
.existing-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.existing-photo button {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: none;
  background: rgba(17, 24, 39, 0.6);
  color: #fff;
  font-size: 16px;
  line-height: 1;
}
.photo-cover {
  position: absolute;
  left: 6px;
  bottom: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  color: #fff;
  background: rgba(249, 115, 22, 0.92);
}
.cover-hint {
  font-size: 12px;
  margin: 0;
}
.review-hint {
  margin: 0;
  text-align: center;
  font-size: 12px;
}
</style>
