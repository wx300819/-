<script setup lang="ts">
import { computed, ref } from 'vue';
import { LIMITS } from '@catmap/shared';
import { compressImage, formatBytes, type CompressedImage } from '../lib/image-compress';

/**
 * 照片选择器：选图 → 浏览器端压缩 → 预览 → 可删除 / 设为封面。
 *
 * 为什么在选图时就压缩，而不是提交时：
 * 用户选完图立刻能看到「4.2MB → 320KB」，知道上传会很快；
 * 如果拖到提交才压，点了提交要干等十几秒，体感像卡死。
 */

const props = withDefaults(
  defineProps<{
    modelValue: CompressedImage[];
    max?: number;
  }>(),
  { max: LIMITS.maxImagesPerSighting },
);

const emit = defineEmits<{
  (event: 'update:modelValue', value: CompressedImage[]): void;
  (event: 'error', message: string): void;
}>();

const inputRef = ref<HTMLInputElement | null>(null);
const busy = ref(false);
const remaining = computed(() => props.max - props.modelValue.length);

async function onFiles(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = ''; // 允许再次选同一张（清空 value，否则 change 不触发）
  if (files.length === 0) return;

  if (files.length > remaining.value) {
    emit('error', `最多只能选 ${props.max} 张照片`);
    return;
  }

  busy.value = true;
  const next = [...props.modelValue];
  for (const file of files) {
    try {
      next.push(await compressImage(file));
    } catch (error) {
      emit('error', error instanceof Error ? error.message : '这张图片处理失败');
    }
  }
  busy.value = false;
  emit('update:modelValue', next.slice(0, props.max));
}

function remove(index: number): void {
  const next = [...props.modelValue];
  const [removed] = next.splice(index, 1);
  if (removed) URL.revokeObjectURL(removed.previewUrl);
  emit('update:modelValue', next);
}

/** 设为封面：第一张即封面，顺序就是展示顺序 */
function makeCover(index: number): void {
  if (index <= 0) return;
  const next = [...props.modelValue];
  const [item] = next.splice(index, 1);
  if (!item) return;
  next.unshift(item);
  emit('update:modelValue', next);
}

const totalOriginal = computed(() =>
  props.modelValue.reduce((sum, item) => sum + item.originalSize, 0),
);
const totalCompressed = computed(() =>
  props.modelValue.reduce((sum, item) => sum + item.compressedSize, 0),
);
</script>

<template>
  <div class="photo-picker">
    <div class="photo-grid">
      <div v-for="(photo, index) in modelValue" :key="photo.previewUrl" class="photo">
        <img :src="photo.previewUrl" :alt="`第 ${index + 1} 张照片`" />
        <span v-if="index === 0" class="photo__cover">封面</span>
        <button type="button" class="photo__remove" aria-label="删除这张照片" @click="remove(index)">
          ×
        </button>
        <button
          v-if="index !== 0"
          type="button"
          class="photo__cover-btn"
          @click="makeCover(index)"
        >
          设为封面
        </button>
      </div>

      <button
        v-if="modelValue.length < max"
        type="button"
        class="photo-add"
        :disabled="busy"
        @click="inputRef?.click()"
      >
        <span class="photo-add__plus">+</span>
        <span>{{ busy ? '处理中…' : `添加照片 ${modelValue.length}/${max}` }}</span>
      </button>
    </div>

    <p v-if="modelValue.length" class="photo-meta">
      原图 {{ formatBytes(totalOriginal) }} → 上传 {{ formatBytes(totalCompressed) }}（第一张为封面）
    </p>

    <input
      ref="inputRef"
      class="sr-only"
      type="file"
      accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
      multiple
      @change="onFiles"
    />
  </div>
</template>

<style scoped>
.photo-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.photo {
  position: relative;
  aspect-ratio: 1;
  border-radius: var(--radius-sm);
  overflow: hidden;
  background: var(--c-bg);
  border: 1px solid var(--c-border);
}
.photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.photo__cover {
  position: absolute;
  left: 6px;
  bottom: 6px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  color: #fff;
  background: rgba(249, 115, 22, 0.92);
}
.photo__remove {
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
  cursor: pointer;
}
.photo__cover-btn {
  position: absolute;
  right: 4px;
  bottom: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  border: none;
  background: rgba(17, 24, 39, 0.55);
  color: #fff;
  font-size: 11px;
  cursor: pointer;
}
.photo-add {
  aspect-ratio: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px dashed var(--c-border);
  border-radius: var(--radius-sm);
  background: var(--c-surface);
  color: var(--c-text-muted);
  font-size: 12px;
  cursor: pointer;
}
.photo-add__plus {
  font-size: 22px;
  line-height: 1;
}
.photo-meta {
  margin: 8px 0 0;
  font-size: 12px;
  color: var(--c-text-muted);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
