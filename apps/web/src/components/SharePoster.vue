<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import QRCode from 'qrcode';
import { CAT_STATUS_META, COAT_COLOR_META, type CatDetail } from '@catmap/shared';
import { shortLinksApi } from '@/api';
import { WebApiError } from '@/api/http';
import { useUiStore } from '@/stores/ui';

/**
 * 分享海报。
 *
 * 为什么在浏览器里画而不是服务端出图：
 * - 少一次服务端图片处理（sharp 已经在上传链路里跑，没必要再引一套字体渲染）；
 * - 家长群/班级群里转发时，点一下就能拿到图，不用等接口；
 * - 缺点也写在这里：图片若是跨域且没带 CORS 头，canvas 会被污染、无法导出，
 *   这种情况下我们退化成「截图保存」的提示，而不是给一个坏掉的下载按钮。
 */
const props = defineProps<{ open: boolean; cat: CatDetail }>();
const emit = defineEmits<{ (event: 'update:open', value: boolean): void }>();

const ui = useUiStore();

const canvasRef = ref<HTMLCanvasElement | null>(null);
const posterUrl = ref('');
const shortUrl = ref('');
const building = ref(false);
const error = ref('');

const WIDTH = 750;
const HEIGHT = 1000;

const statusMeta = computed(() => CAT_STATUS_META[props.cat.status]);

function close(): void {
  emit('update:open', false);
}

/** 圆角矩形，海报里到处都要用 */
function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 按最大宽度截断文字，超出部分用省略号（中文按字符切，不会切断字形） */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

/** 加载封面图；失败返回 null，让海报退化成花色色块 */
function loadCover(url: string | undefined): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    // 带这个属性才能在不污染 canvas 的前提下绘制跨域图片（对方需返回 CORS 头）
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

async function build(): Promise<void> {
  const canvas = canvasRef.value;
  if (!canvas) return;
  building.value = true;
  error.value = '';
  posterUrl.value = '';

  try {
    // 1. 先拿一个短链：海报上的二维码指向 /s/xxxx，比长 URL 更适合印刷和口述
    let url = `${window.location.origin}/cats/${props.cat.id}`;
    try {
      const link = await shortLinksApi.create({ targetPath: `/cats/${props.cat.id}` });
      shortUrl.value = link.url;
      url = link.url;
    } catch (err) {
      // 短链失败不影响分享，退化成直链（未登录也能打开）
      shortUrl.value = url;
      if (err instanceof WebApiError) error.value = '';
    }

    const qrDataUrl = await QRCode.toDataURL(url, {
      margin: 1,
      width: 320,
      errorCorrectionLevel: 'M',
      color: { dark: '#1f2937', light: '#ffffff' },
    });
    const qrImage = await loadCover(qrDataUrl);
    const cover = await loadCover(props.cat.photos[0]?.url);

    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unavailable');

    // 2. 背景与照片区
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const photoH = 560;
    if (cover) {
      // 等比裁切填满（cover），避免猫被拉扁
      const scale = Math.max(WIDTH / cover.width, photoH / cover.height);
      const drawW = cover.width * scale;
      const drawH = cover.height * scale;
      ctx.drawImage(cover, (WIDTH - drawW) / 2, (photoH - drawH) / 2, drawW, drawH);
    } else {
      ctx.fillStyle = COAT_COLOR_META[props.cat.coatColor].swatch;
      ctx.fillRect(0, 0, WIDTH, photoH);
      ctx.font = '120px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(statusMeta.value.emoji, WIDTH / 2, photoH / 2 + 40);
    }

    // 3. 照片底部渐隐，保证压在照片上的文字可读
    const fade = ctx.createLinearGradient(0, photoH - 180, 0, photoH);
    fade.addColorStop(0, 'rgba(0,0,0,0)');
    fade.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = fade;
    ctx.fillRect(0, photoH - 180, WIDTH, 180);

    // 4. 状态胶囊（放在照片左上角）
    const pillText = statusMeta.value.label;
    ctx.font = '600 28px system-ui, sans-serif';
    const pillW = ctx.measureText(pillText).width + 48;
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    roundRect(ctx, 40, 40, pillW, 56, 28);
    ctx.fill();
    ctx.fillStyle = statusMeta.value.color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, 64, 69);

    // 5. 猫名与校区：名字太长就截断，避免压到二维码
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 56px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif';
    const name = fitText(ctx, props.cat.name || '未命名的猫', WIDTH - 120);
    ctx.fillText(name, 40, photoH - 60);

    ctx.fillStyle = '#1f2937';
    ctx.font = '500 30px system-ui, "PingFang SC", sans-serif';
    ctx.fillText(`${props.cat.campusName} · 已记录 ${props.cat.sightingCount} 次`, 40, 660);

    // 6. 二维码放右下角
    const qrSize = 220;
    const qrX = WIDTH - qrSize - 40;
    const qrY = 700;
    if (qrImage) {
      ctx.drawImage(qrImage, qrX, qrY, qrSize, qrSize);
    } else {
      ctx.strokeStyle = '#e5e1da';
      ctx.strokeRect(qrX, qrY, qrSize, qrSize);
    }

    // 7. 底部说明与品牌
    ctx.fillStyle = '#6b7280';
    ctx.font = '400 26px system-ui, "PingFang SC", sans-serif';
    ctx.fillText('扫码查看这只猫的档案', 40, 800);
    ctx.fillText('发现信息有误？进档案页点「举报」', 40, 840);

    ctx.fillStyle = '#1f2937';
    ctx.font = '600 28px system-ui, "PingFang SC", sans-serif';
    ctx.fillText('中南大学流浪猫地图', 40, 940);

    ctx.fillStyle = '#9ca3af';
    ctx.font = '400 22px system-ui, sans-serif';
    ctx.fillText('信息由同学共同维护 · 请勿公开联系方式', 40, 976);

    posterUrl.value = canvas.toDataURL('image/png');
  } catch (err) {
    error.value =
      err instanceof Error && err.message.includes('tainted')
        ? '图片跨域导致无法导出，请直接截图保存，或让管理员检查对象存储的 CORS 配置'
        : '海报生成失败，可以先复制分享链接';
  } finally {
    building.value = false;
  }
}

function download(): void {
  if (!posterUrl.value) return;
  const link = document.createElement('a');
  link.href = posterUrl.value;
  link.download = `catmap-${props.cat.id.slice(0, 8)}.png`;
  link.click();
}

async function copyLink(): Promise<void> {
  const url = shortUrl.value || `${window.location.origin}/cats/${props.cat.id}`;
  try {
    await navigator.clipboard.writeText(url);
    ui.success('分享链接已复制');
  } catch {
    // 旧浏览器 / 非 HTTPS 下 clipboard 不可用，退化成提示用户手动复制
    ui.info(`请手动复制：${url}`);
  }
}

watch(
  () => props.open,
  (open) => {
    if (open) void build();
  },
);
</script>

<template>
  <Teleport to="body">
    <Transition name="poster">
      <div v-if="open" class="poster-mask" @click.self="close">
        <div class="poster-panel" role="dialog" aria-modal="true" aria-label="分享海报">
          <div class="poster-head">
            <h2>分享这只猫</h2>
            <button type="button" class="poster-close" aria-label="关闭" @click="close">×</button>
          </div>

          <p v-if="building" class="text-muted poster-state">正在生成海报…</p>
          <p v-else-if="error" class="poster-error">{{ error }}</p>

          <img v-if="posterUrl" class="poster-image" :src="posterUrl" alt="分享海报" />

          <p class="text-muted poster-tip">
            微信里可以长按图片保存，或直接转发给同学。扫码的人不用登录也能看档案。
          </p>

          <div class="poster-actions">
            <button type="button" class="btn btn--ghost" @click="copyLink">复制链接</button>
            <button type="button" class="btn btn--primary" :disabled="!posterUrl" @click="download">
              保存图片
            </button>
          </div>

          <!-- 离屏画布：只用来生成图片，不参与布局 -->
          <canvas ref="canvasRef" class="poster-canvas" aria-hidden="true" />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.poster-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgb(15 23 42 / 46%);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.poster-panel {
  width: 100%;
  max-width: 560px;
  max-height: 90vh;
  overflow-y: auto;
  background: var(--c-surface);
  border-radius: 20px 20px 0 0;
  padding: 16px var(--page-pad) calc(18px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.poster-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.poster-head h2 {
  margin: 0;
  font-size: 16px;
}

.poster-close {
  border: none;
  background: none;
  font-size: 22px;
  line-height: 1;
  color: var(--c-text-muted);
  cursor: pointer;
}

.poster-state,
.poster-error {
  margin: 0;
  font-size: 13px;
}

.poster-error {
  color: var(--c-danger);
}

.poster-image {
  width: 100%;
  border-radius: var(--radius);
  border: 1px solid var(--c-border);
  display: block;
}

.poster-tip {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
}

.poster-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.poster-canvas {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.poster-enter-active,
.poster-leave-active {
  transition: opacity 0.18s ease;
}

.poster-enter-from,
.poster-leave-to {
  opacity: 0;
}
</style>
