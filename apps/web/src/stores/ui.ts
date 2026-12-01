import { ref } from 'vue';
import { defineStore } from 'pinia';

export type ToastKind = 'info' | 'success' | 'error';

export interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}

let seq = 0;

/** 全局轻提示。移动端用顶部胶囊，不用 alert（微信内 alert 很丑） */
export const useUiStore = defineStore('ui', () => {
  const toasts = ref<Toast[]>([]);

  function push(text: string, kind: ToastKind = 'info', durationMs = 2600): void {
    const id = ++seq;
    toasts.value.push({ id, kind, text });
    window.setTimeout(() => {
      toasts.value = toasts.value.filter((t) => t.id !== id);
    }, durationMs);
  }

  const success = (text: string) => push(text, 'success');
  const error = (text: string) => push(text, 'error');
  const info = (text: string) => push(text, 'info');

  return { toasts, push, success, error, info };
});
