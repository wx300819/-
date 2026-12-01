/**
 * 种子数据：六个校区 + 一个可选的开发管理员。
 *
 * 运行：pnpm db:seed（在根目录）或 pnpm --filter @catmap/api db:seed
 *
 * 注意：校区中心坐标是**待校准**的初值（isVerified=false），
 * 需求文档 D5 里已说明「天心/开福/杏林具体指哪个院区」还需确认，
 * 校准办法见 scripts/calibrate-campuses.ts 与 docs/02。
 */
import { PrismaClient, type CampusCode } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { CAMPUS_BY_CODE } from '@catmap/shared';

const prisma = new PrismaClient();

interface CampusSeed {
  code: CampusCode;
  centerLat: string;
  centerLng: string;
  defaultZoom: number;
  isVerified: boolean;
  note: string;
}

/**
 * 坐标来源：高德地图拾取器人工近似（GCJ-02）。
 * 换正式坐标时请用 scripts/calibrate-campuses.ts，不要手改这里。
 */
const CAMPUS_SEEDS: CampusSeed[] = [
  { code: 'MAIN', centerLat: '28.186600', centerLng: '112.935200', defaultZoom: 16, isVerified: false, note: '岳麓山校区（校本部），麓山南路932号一带' },
  { code: 'LUNAN', centerLat: '28.173800', centerLng: '112.926500', defaultZoom: 16, isVerified: false, note: '麓南（新校区/南校区）一带' },
  { code: 'XIAOXIANG', centerLat: '28.223000', centerLng: '112.938000', defaultZoom: 16, isVerified: false, note: '潇湘校区（湘雅新校区桐梓坡路一带，待确认）' },
  { code: 'TIANXIN', centerLat: '28.130000', centerLng: '112.993000', defaultZoom: 16, isVerified: false, note: '天心校区（铁道校区韶山南路一带，待确认）' },
  { code: 'KAIFU', centerLat: '28.218000', centerLng: '112.972000', defaultZoom: 16, isVerified: false, note: '开福校区（湘雅医院湘雅路一带，待确认）' },
  { code: 'XINGLIN', centerLat: '28.201000', centerLng: '112.956000', defaultZoom: 16, isVerified: false, note: '杏林校区（湘雅医学院一带，待确认）' },
];

async function seedCampuses(): Promise<void> {
  for (const [index, seed] of CAMPUS_SEEDS.entries()) {
    const meta = CAMPUS_BY_CODE[seed.code];
    await prisma.campus.upsert({
      where: { code: seed.code },
      update: {
        name: meta.name,
        shortName: meta.shortName,
        district: meta.district,
        centerLat: seed.centerLat,
        centerLng: seed.centerLng,
        defaultZoom: seed.defaultZoom,
        sortOrder: index,
        isVerified: seed.isVerified,
      },
      create: {
        code: seed.code,
        name: meta.name,
        shortName: meta.shortName,
        district: meta.district,
        centerLat: seed.centerLat,
        centerLng: seed.centerLng,
        defaultZoom: seed.defaultZoom,
        sortOrder: index,
        isVerified: seed.isVerified,
      },
    });
    console.log(`[seed] 校区 ${meta.name} (${seed.code}) -> ${seed.centerLat},${seed.centerLng} ${seed.isVerified ? '✅已校准' : '⚠️待校准'} — ${seed.note}`);
  }
  console.log(`[seed] 共 ${CAMPUS_SEEDS.length} 个校区`);
}

async function seedAdmin(): Promise<void> {
  const identifier = process.env.SEED_ADMIN_IDENTIFIER;
  const password = process.env.SEED_ADMIN_PASSWORD;

  if (!identifier || !password) {
    console.log('[seed] 未提供 SEED_ADMIN_IDENTIFIER / SEED_ADMIN_PASSWORD，跳过管理员创建');
    return;
  }
  if (password.length < 8) {
    throw new Error('[seed] SEED_ADMIN_PASSWORD 至少 8 位');
  }

  const normalized = identifier.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(password, 10);

  const admin = await prisma.user.upsert({
    where: { identifier: normalized },
    update: { role: 'ADMIN', passwordHash },
    create: {
      identifier: normalized,
      email: normalized.includes('@') ? normalized : null,
      phone: /^1[3-9]\d{9}$/.test(normalized) ? normalized : null,
      passwordHash,
      displayName: process.env.SEED_ADMIN_DISPLAY_NAME ?? '管理员',
      role: 'ADMIN',
      status: 'ACTIVE',
    },
  });
  console.log(`[seed] 管理员就绪：${admin.identifier}（displayName=${admin.displayName}）`);
}

async function main(): Promise<void> {
  await seedCampuses();
  await seedAdmin();
}

main()
  .catch((err) => {
    console.error('[seed] 失败：', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
