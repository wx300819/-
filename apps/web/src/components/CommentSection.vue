<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { CommentDto } from '@catmap/shared';
import { commentsApi, type CommentTarget } from '@/api';
import { WebApiError } from '@/api/http';
import { useAuthStore } from '@/stores/auth';
import { useUiStore } from '@/stores/ui';
import { formatRelative } from '@/utils/format';

/**
 * 评论区。
 *
 * 两个刻意的选择：
 * 1. 只做一层回复。校园场景的讨论基本是「问一句、答一句」，
 *    嵌套三层以后手机屏幕上根本读不清，还容易触发后端的分页边界问题。
 * 2. 先发后审。评论提交即可见，靠举报与管理员下架兜底 ——
 *    逐条审核会让本来就不多的留言直接沉底。
 */
const props = defineProps<{ kind: CommentTarget; targetId: string }>();

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const ui = useUiStore();

const items = ref<CommentDto[]>([]);
const total = ref(0);
const page = ref(1);
const hasMore = ref(false);
const loading = ref(false);
const submitting = ref(false);
const content = ref('');
const replyTo = ref<{ id: string; name: string } | null>(null);
const error = ref('');

const placeholder = computed(() =>
  replyTo.value ? `回复 ${replyTo.value.name}…` : '说点什么，比如它今天在哪、状态怎么样',
);

async function load(reset = false): Promise<void> {
  if (loading.value) return;
  loading.value = true;
  error.value = '';
  try {
    const nextPage = reset ? 1 : page.value;
    const result = await commentsApi.list(props.kind, props.targetId, { page: nextPage, pageSize: 20 });
    items.value = reset ? result.items : [...items.value, ...result.items];
    total.value = result.total;
    hasMore.value = result.hasMore;
    page.value = nextPage + 1;
  } catch (err) {
    error.value = err instanceof WebApiError ? err.message : '评论加载失败';
  } finally {
    loading.value = false;
  }
}

function startReply(comment: CommentDto): void {
  if (!auth.isLoggedIn) {
    void goLogin();
    return;
  }
  // 回复「回复」时挂到它所属的顶层评论下，保证只有一层
  const parentId = comment.parentId ?? comment.id;
  replyTo.value = { id: parentId, name: comment.author.displayName };
}

function cancelReply(): void {
  replyTo.value = null;
}

async function submit(): Promise<void> {
  const text = content.value.trim();
  if (!text) {
    ui.error('先写点什么再发吧');
    return;
  }
  if (!auth.isLoggedIn) {
    await goLogin();
    return;
  }
  if (submitting.value) return;
  submitting.value = true;
  try {
    const created = await commentsApi.create(props.kind, props.targetId, {
      content: text,
      parentId: replyTo.value?.id ?? null,
    });
    items.value = [...items.value, created];
    total.value += 1;
    content.value = '';
    replyTo.value = null;
    ui.success('评论已发布');
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '评论发布失败，请稍后重试');
  } finally {
    submitting.value = false;
  }
}

async function remove(comment: CommentDto): Promise<void> {
  if (!window.confirm('删除这条评论？')) return;
  try {
    await commentsApi.remove(comment.id);
    // 顶层评论删除时会连带它的回复一起隐藏，所以直接重新拉一次更稳
    await load(true);
    ui.success('评论已删除');
  } catch (err) {
    ui.error(err instanceof WebApiError ? err.message : '删除失败，请稍后重试');
  }
}

async function goLogin(): Promise<void> {
  await router.push({ name: 'login', query: { redirect: route.fullPath } });
}

onMounted(() => void load(true));
watch(() => [props.kind, props.targetId], () => void load(true));
</script>

<template>
  <section class="card stack comment-section">
    <div class="row-between">
      <h2 class="section-title">留言</h2>
      <span class="text-muted comment-count">{{ total }} 条</span>
    </div>

    <p v-if="error" class="comment-error">{{ error }}</p>

    <ol v-if="items.length" class="comments">
      <li
        v-for="comment in items"
        :key="comment.id"
        class="comment"
        :class="{ 'comment--reply': comment.parentId }"
      >
        <div class="comment__head">
          <span class="comment__author">{{ comment.author.displayName }}</span>
          <span v-if="comment.author.studentNoVerified && comment.author.enrollYear" class="comment__badge">
            {{ comment.author.enrollYear }} 级
          </span>
          <span class="comment__time">{{ formatRelative(comment.createdAt) }}</span>
        </div>
        <p class="comment__body">
          <span v-if="comment.replyToName" class="comment__to">回复 @{{ comment.replyToName }}：</span>
          {{ comment.content }}
        </p>
        <div class="comment__actions">
          <button type="button" class="comment__action" @click="startReply(comment)">回复</button>
          <button
            v-if="comment.canDelete"
            type="button"
            class="comment__action comment__action--danger"
            @click="remove(comment)"
          >
            删除
          </button>
        </div>
      </li>
    </ol>

    <p v-else-if="!loading" class="text-muted">还没有人留言。你可以做第一个。</p>

    <button
      v-if="hasMore"
      type="button"
      class="btn btn--ghost comment-more"
      :disabled="loading"
      @click="load()"
    >
      {{ loading ? '加载中…' : '查看更多留言' }}
    </button>

    <div class="comment-form">
      <p v-if="replyTo" class="comment-form__reply">
        正在回复 {{ replyTo.name }}
        <button type="button" @click="cancelReply">取消</button>
      </p>
      <textarea
        v-model="content"
        class="comment-form__input"
        rows="3"
        maxlength="500"
        :placeholder="placeholder"
      />
      <div class="row-between">
        <span class="text-muted comment-form__hint">
          {{ content.length }}/500 · 请勿留联系方式
        </span>
        <button type="button" class="btn btn--primary" :disabled="submitting" @click="submit">
          {{ submitting ? '发送中…' : '发送' }}
        </button>
      </div>
      <p v-if="!auth.isLoggedIn" class="text-muted comment-form__login">
        登录后才能留言，<button type="button" class="link-btn" @click="goLogin">去登录</button>
      </p>
    </div>
  </section>
</template>

<style scoped>
.comment-section {
  gap: 12px;
}

.comment-count {
  font-size: 13px;
}

.comment-error {
  margin: 0;
  color: var(--c-danger);
  font-size: 13px;
}

.comments {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.comment {
  padding: 10px 12px;
  border-radius: var(--radius-sm);
  background: var(--c-bg);
}

.comment--reply {
  margin-left: 22px;
  background: #fff;
  border: 1px solid var(--c-border);
}

.comment__head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.comment__author {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text);
}

.comment__badge {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--c-primary-soft);
  color: var(--c-primary-dark);
}

.comment__time {
  font-size: 12px;
  color: var(--c-text-muted);
}

.comment__body {
  margin: 6px 0 4px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--c-text-2);
  white-space: pre-wrap;
  word-break: break-word;
}

.comment__to {
  color: var(--c-primary-dark);
}

.comment__actions {
  display: flex;
  gap: 12px;
}

.comment__action {
  border: none;
  background: none;
  padding: 0;
  font-size: 12px;
  color: var(--c-text-muted);
  cursor: pointer;
}

.comment__action--danger {
  color: var(--c-danger);
}

.comment-more {
  align-self: center;
  font-size: 13px;
}

.comment-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  border-top: 1px solid var(--c-border);
  padding-top: 12px;
}

.comment-form__reply {
  margin: 0;
  font-size: 12px;
  color: var(--c-primary-dark);
  display: flex;
  gap: 8px;
  align-items: center;
}

.comment-form__reply button {
  border: none;
  background: none;
  color: var(--c-text-muted);
  font-size: 12px;
  cursor: pointer;
}

.comment-form__input {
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

.comment-form__input:focus {
  outline: 2px solid var(--c-primary-soft);
  border-color: var(--c-primary);
}

.comment-form__hint {
  font-size: 12px;
}

.comment-form__login {
  margin: 0;
  font-size: 12px;
}

.link-btn {
  border: none;
  background: none;
  padding: 0;
  color: var(--c-primary-dark);
  font-size: 12px;
  cursor: pointer;
  text-decoration: underline;
}
</style>
