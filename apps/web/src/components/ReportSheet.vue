<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  enumValues,
  REPORT_REASON_META,
  REPORT_REASONS,
  type ReportReason,
  type ReportTargetType,
} from '@catmap/shared';
import { reportsApi } from '@/api';
import { WebApiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { useRouter, useRoute } from 'vue-router';

/**
 * 举报抽屉。
 *
 * 理由用固定选项而不是自由文本：管理员在队列里需要按理由排序处理，
 * 「位置错了」和「有人发广告」的处置方式完全不同。
 */
const props = defineProps<{
  open: boolean;
  targetType: ReportTargetType;
  targetId: string;
  targetTitle?: string;
}>();

const emit = defineEmits<{
  (event: 'update:open', value: boolean): void;
  (event: 'submitted'): void;
}>();

const auth = useAuthStore();
const ui = useUiStore();
const router = useRouter();
const route = useRoute();

const reason = ref<ReportReason>('WRONG_INFO');
const detail = ref('');
const submitting = ref(false);

const reasons = computed(() =>
  enumValues(REPORT_REASONS).map((value) => ({ value, ...REPORT_REASON_META[value] })),
);

watch(
  () => props.open,
  (open) => {
    if (open) {
      reason.value = 'WRONG_INFO';
      detail.value = '';
    }
  },
);

function close(): void {
  emit('update:open', false);
}

async function submit(): Promise<void> {
  if (!auth.isLoggedIn) {
    close();
    await router.push({ name: 'login', query: { redirect: route.fullPath } });
    return;
  }
  if (submitting.value) return;
  submitting.value = true;
  try {
    const result = await reportsApi.create({
      targetType: props.targetType,
      targetId: props.targetId,
      reason: reason.value,
      detail: detail.value.trim() || undefined,
    });
    close();
    if (result.duplicate) {
      ui.info('你已经举报过这条内容，管理员会一并处理');
    } else {
      ui.success('已提交举报，感谢你帮忙维护信息');
    }
    emit('submitted');
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '举报失败，请稍后重试');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="sheet">
      <div v-if="open" class="report-mask" @click.self="close">
        <div class="report-sheet" role="dialog" aria-modal="true" aria-label="举报">
          <div class="report-head">
            <h2>举报{{ targetTitle ? `「${targetTitle}」` : '这条内容' }}</h2>
            <button type="button" class="report-close" aria-label="关闭" @click="close">×</button>
          </div>

          <p class="text-muted report-hint">
            举报会进入管理员队列。请只举报确实有问题的情况，恶意举报可能被限制使用。
          </p>

          <ul class="report-reasons">
            <li v-for="item in reasons" :key="item.value">
              <button
                type="button"
                class="report-reason"
                :class="{ 'is-active': reason === item.value }"
                @click="reason = item.value"
              >
                <span class="report-reason__label">{{ item.label }}</span>
                <span class="report-reason__hint">{{ item.hint }}</span>
              </button>
            </li>
          </ul>

          <label class="report-detail">
            <span class="text-muted">补充说明（选填，最多 300 字）</span>
            <textarea
              v-model="detail"
              rows="3"
              maxlength="300"
              placeholder="例如：坐标标到了隔壁小区，实际在二食堂后面"
            />
          </label>

          <div class="report-actions">
            <button type="button" class="btn btn--ghost" @click="close">取消</button>
            <button type="button" class="btn btn--primary" :disabled="submitting" @click="submit">
              {{ submitting ? '提交中…' : '提交举报' }}
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.report-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgb(15 23 42 / 42%);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.report-sheet {
  width: 100%;
  max-width: 560px;
  max-height: 88vh;
  overflow-y: auto;
  background: var(--c-surface);
  border-radius: 20px 20px 0 0;
  padding: 16px var(--page-pad) calc(18px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.report-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.report-head h2 {
  margin: 0;
  font-size: 16px;
}

.report-close {
  border: none;
  background: none;
  font-size: 22px;
  line-height: 1;
  color: var(--c-text-muted);
  cursor: pointer;
}

.report-hint {
  margin: 0;
  font-size: 13px;
  line-height: 1.6;
}

.report-reasons {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.report-reason {
  width: 100%;
  text-align: left;
  border: 1px solid var(--c-border);
  background: #fff;
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  cursor: pointer;
}

.report-reason.is-active {
  border-color: var(--c-primary);
  background: var(--c-primary-soft);
}

.report-reason__label {
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text);
}

.report-reason__hint {
  font-size: 12px;
  color: var(--c-text-muted);
}

.report-detail {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}

.report-detail textarea {
  width: 100%;
  border: 1px solid var(--c-border);
  border-radius: var(--radius-sm);
  padding: 10px 12px;
  font-size: 15px;
  font-family: inherit;
  line-height: 1.6;
  resize: vertical;
  background: #fff;
  color: var(--c-text);
}

.report-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.sheet-enter-active,
.sheet-leave-active {
  transition: opacity 0.18s ease;
}

.sheet-enter-from,
.sheet-leave-to {
  opacity: 0;
}
</style>
