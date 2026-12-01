# 中南大学流浪猫地图

多人协作的校园流浪猫档案地图：看别人标记的猫、给猫建档案、追加观测、分享给朋友。
移动端优先（手机浏览器是主场景），国内合规（高德地图、ICP 备案域名）。

> 六个校区：岳麓山（校本部）、麓南、潇湘、天心、开福、杏林。

---

## 当前进度

| 轮次 | 内容 | 状态 |
| --- | --- | --- |
| R1 | 需求拆解、表结构、API 清单、路由结构 → `docs/01-需求拆解与设计.md` | ✅ |
| R2 | 工程骨架 + 15 张表 + 用户系统 + 前后端登录注册 → `docs/02-模块一-用户系统.md` | ✅ |
| R3 | 地图与猫档案（高德地图、筛选、列表视图） → `docs/03-模块二-地图与猫档案.md` | ✅ |
| R4 | 上传流程（建猫/追加观测、图片压缩去 EXIF、审核） → `docs/04-模块三-上传与审核.md` | ✅ |
| R5 | 管理后台（审核队列、批量处理、用户封禁、数据看板）与站内通知 → `docs/05-模块四-管理后台与通知.md` | ✅ |
| R6 | 互动与分享（点赞/评论/打卡/关注/举报/短链海报） → `docs/06-模块五-互动与分享.md` | ✅ |
| R7 | 无服务器在线预览（演示模式 + GitHub Pages、本机全栈 + 隧道） → `docs/07-在线预览与部署.md` | ✅ |
| R8 | 正式部署（Docker 生产编排、Nginx + HTTPS、备份） | ⏳ 等服务器/域名 |

---

## 不看代码，先看效果

没有服务器也能拿到一个能发群、手机扫码就打开的在线版本：

**① 在线演示站（推荐先做这个）**：推到 GitHub → 仓库 Settings → Pages 选 *GitHub Actions* →
自动跑 `pnpm build:demo` → 访问 `https://<用户名>.github.io/<仓库名>/`。
演示账号 `demo@catmap.local` / `Catmap1234`（登录页已预填），十只猫 + 评论 + 通知 + 后台都在，
但**数据只存在浏览器内存里，刷新即重置**。

**② 本地看演示站**：

```bash
pnpm build:demo
pnpm --filter @catmap/web preview:demo   # http://localhost:4173
```

**③ 要真实数据库、多人协作**：按下面「快速开始」起全栈，再用 `cloudflared` 开一条临时隧道。
三种方案怎么选、各自要改哪些配置、有哪些坑，都写在
[`docs/07-在线预览与部署.md`](docs/07-在线预览与部署.md)。

> 演示模式靠 `apps/web/src/demo/adapter.ts` 在浏览器里假装成后端，开关是
> `apps/web/.env.demo` 的 `VITE_DEMO_MODE=1`。正式构建（`pnpm build`）不会带上它。

---

## 技术栈

- **前端**：Vue 3 + Vite + TypeScript + Pinia，移动端优先
- **地图**：高德地图 JS API 2.0 + AMap.Geolocation（坐标系统一 GCJ-02）
- **后端**：Node.js + Express + TypeScript
- **数据库**：PostgreSQL 16 + PostGIS（地理查询）+ Prisma（ORM）
- **存储**：S3 协议 —— 开发用 MinIO，生产用阿里云 OSS（同一套 SDK）
- **鉴权**：JWT（access 15 分钟）+ 轮换 refresh token（30 天）+ bcryptjs
- **部署**：Docker Compose

---

## 目录结构

```
猫猫地图/
├─ apps/
│  ├─ api/                    # Express 后端
│  │  ├─ prisma/              # schema.prisma、迁移、seed
│  │  ├─ src/modules/         # 按业务域分模块（auth/users/cats/media/…）
│  │  ├─ scripts/             # 运维脚本（校区坐标校准等）
│  │  └─ test/                # vitest
│  └─ web/                    # Vue 前端
│     └─ src/{api,components,demo,router,stores,styles,utils,views}
├─ packages/
│  └─ shared/                 # 前后端共享：枚举、常量、派生规则、zod schema
├─ docs/                      # 设计文档与每轮验收说明
├─ deploy/                    # 部署相关（数据库初始化脚本等）
├─ docker-compose.dev.yml     # 本地：Postgres+PostGIS + MinIO
└─ pnpm-workspace.yaml
```

---

## 快速开始

### 0. 前置

- Node.js ≥ 20.11（本仓库在 v24 上验证）
- pnpm ≥ 9（本仓库在 pnpm 11 上验证）
- Docker Desktop（跑 PostgreSQL/PostGIS 与 MinIO）

### 1. 装依赖

```bash
pnpm install          # 会自动构建 packages/shared
```

> pnpm 11 默认不执行依赖的安装脚本。本仓库在 `pnpm-workspace.yaml` 用
> `allowBuilds`（对象形式）显式放行 `prisma`、`@prisma/engines`、`esbuild`、`vue-demi`。

### 2. 起数据库

```bash
pnpm infra:up         # postgres(postgis) + minio，MinIO 控制台 :9001
```

### 3. 配后端环境变量

```bash
cp apps/api/.env.example apps/api/.env
# 两个密钥都要换，且不要用同一个：
#   JWT_ACCESS_SECRET  登录令牌签名
#   FUZZY_SECRET       模糊坐标派生（改了它，所有猫的模糊点会整体移位）
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

对象存储默认指向本地 MinIO（`S3_ENDPOINT=http://127.0.0.1:9000`、`S3_BUCKET=catmap`、
`S3_PUBLIC_BASE_URL=http://127.0.0.1:9000/catmap`），由 `docker-compose.dev.yml` 里的
`minio-init` 自动建桶并开放匿名读。生产环境换成阿里云 OSS / 腾讯云 COS 的 S3 兼容参数即可。

### 4. 建表 + 灌数据

```bash
pnpm db:deploy        # 应用迁移（建表 + PostGIS 生成列 + 索引）
pnpm db:seed          # 六个校区
```

需要一个管理员账号来进后台（R5 起有管理后台）：

```bash
# 在 apps/api/.env 里设好，再跑 db:seed；同名账号已存在时会被更新为管理员并重置密码
SEED_ADMIN_IDENTIFIER=admin@catmap.local
SEED_ADMIN_PASSWORD=Admin12345
SEED_ADMIN_DISPLAY_NAME=管理员        # 可选
```

### 5. 起开发服务器

```bash
pnpm dev              # 同时起 api(3000) 与 web(5173)
# 或分开：pnpm dev:api / pnpm dev:web
```

打开 <http://localhost:5173>。

想看地图上的猫，再灌一份演示数据：

```bash
pnpm db:seed:demo     # 8 只猫 + 观测记录 + 演示账号 demo@catmap.local / Catmap1234
```

前端需要高德 Key（无 Key 时地图区域降级为提示面板，列表视图仍可用）：

```bash
cp apps/web/.env.example apps/web/.env.local   # 填 VITE_AMAP_KEY 与 VITE_AMAP_SECURITY_CODE
```

接口文档与验收清单见 `docs/02-模块一-用户系统.md`、`docs/03-模块二-地图与猫档案.md`、`docs/04-模块三-上传与审核.md`、`docs/05-模块四-管理后台与通知.md`、`docs/06-模块五-互动与分享.md`。

---

## 常用命令

| 命令 | 作用 |
| --- | --- |
| `pnpm dev` | 并起前后端 |
| `pnpm build` | shared → api → web 全量构建 |
| `pnpm build:demo` | 构建演示站（浏览器内存假后端）到 `apps/web/dist-demo` |
| `pnpm --filter @catmap/web preview:demo` | 本地预览演示站（:4173） |
| `pnpm typecheck` | 全仓 TypeScript 检查 |
| `pnpm test` | shared + api 单测（不需要数据库） |
| `pnpm db:deploy` | 应用已有迁移（不改 schema） |
| `pnpm db:migrate` | 生成并应用新迁移（改了 schema 后） |
| `pnpm db:seed` | 灌六校区 / 可选管理员 |
| `pnpm db:seed:demo` | 灌演示猫（8 只 + 观测 + `demo@catmap.local`），仅本地用 |
| `pnpm db:studio` | Prisma Studio 看数据 |
| `pnpm campus:calibrate --geocode` | 用高德 Web 服务取六校区坐标初值（需 `AMAP_WEB_KEY`） |
| `pnpm infra:up/down/logs` | 本地容器 |

---

## 几个不能踩的坑

1. **不要跑 `prisma db push`**。`cats.geom` / `sightings.geom` 是 PostGIS 生成列，`db push` 会把它当多余列删掉。
   表结构变更只走 `pnpm db:migrate`。
2. **坐标系只有 GCJ-02**（高德系）。任何 WGS-84 来源（GPS 原始坐标、部分开源数据）必须先转换，否则整体偏 300~600 米。
3. **访客拿不到观测级坐标**，只拿猫级模糊点（由 `Cat.id` 派生、稳定不变）。逐条模糊观测会被平均还原真实位置。
4. **改 `packages/shared` 后要重建**（`pnpm build:shared`）；`pnpm dev` 已内置。
5. 图片上传会在服务端重新编码（sharp：分档尺寸 + 去 EXIF + 转 webp）。前端压缩只是省流量，不是安全边界。
6. **高德 JS API 必须配安全密钥**（`VITE_AMAP_SECURITY_CODE`），且 Key 要加域名白名单；否则地图不加载、定位不可用。
7. **`FUZZY_SECRET` 上线后不要改**。猫的模糊点由 `HMAC(FUZZY_SECRET, cat:${catId})` 派生，换密钥等于让全站猫点集体移位；未配置时回退用 `JWT_ACCESS_SECRET`（所以换 JWT 密钥也会连带移位）。
8. **图片地址来自 `S3_PUBLIC_BASE_URL`**，它必须和 bucket 的真实公开路径一致（MinIO 是 `http://127.0.0.1:9000/catmap`）。写错时接口正常、图片全 404。

---

## 文档

- [`docs/01-需求拆解与设计.md`](docs/01-需求拆解与设计.md) —— 需求拆解、15 张表、约 50 个 API、路由结构、13 条决策与理由
- [`docs/02-模块一-用户系统.md`](docs/02-模块一-用户系统.md) —— 用户系统：迁移说明、接口、鉴权要点、验收步骤
- [`docs/03-模块二-地图与猫档案.md`](docs/03-模块二-地图与猫档案.md) —— 地图与猫档案：高德接入、隐私落点、列表排序、验收步骤
- [`docs/04-模块三-上传与审核.md`](docs/04-模块三-上传与审核.md) —— 上传与审核：两步上传、去 EXIF、模糊坐标、审核状态机、验收步骤
- [`docs/05-模块四-管理后台与通知.md`](docs/05-模块四-管理后台与通知.md) —— 管理后台与通知：审核队列、批量处理、封禁、看板口径、验收步骤
- [`docs/06-模块五-互动与分享.md`](docs/06-模块五-互动与分享.md) —— 互动与分享：打卡判重、留言、举报处理、短链与海报、验收步骤
- [`docs/07-在线预览与部署.md`](docs/07-在线预览与部署.md) —— 无服务器预览：演示模式原理、GitHub Pages 五步、隧道方案、正式部署缺什么

---

## 许可与免责

本项目为校园公益项目，猫档案由志愿者共同维护，信息可能存在误差。
请勿上传他人隐私信息（个人联系方式、精确住址）；投喂点位置默认对访客模糊 100 米。
内容协议与免责声明见站内 `/terms`（文案为通用模板，上线前需法务确认）。
