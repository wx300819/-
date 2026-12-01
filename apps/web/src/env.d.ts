/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 高德地图 JS API Key（Web端 JS API，需在高德控制台配置域名白名单） */
  readonly VITE_AMAP_KEY?: string;
  /** 高德地图安全密钥（2021-12 之后申请的 Key 必须配） */
  readonly VITE_AMAP_SECURITY_CODE?: string;
  /** '1' 时启用演示模式：所有接口由浏览器内存应答，用于无服务器预览 */
  readonly VITE_DEMO_MODE?: string;
  /** 部署在子路径（如 GitHub Pages 的 /repo/）时设为 './' */
  readonly VITE_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
