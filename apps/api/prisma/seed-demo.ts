/**
 * 演示数据：一个演示账号 + 若干只猫 + 它们的观测记录。
 *
 * 为什么单独一个脚本而不是塞进 seed.ts：
 * 真实部署不该凭空出现「橘子」「煤球」这些假猫；演示数据只在本地/演示环境用，
 * 所以做成显式命令 `pnpm db:seed:demo`，跑两次也不会重复插入（按「演示账号 + 猫名」判重）。
 *
 * 运行：pnpm db:seed:demo
 */
import { createHash } from 'node:crypto';
import { PrismaClient, type CampusCode, type CatStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { CAMPUS_BY_CODE, deriveMapStatus } from '@catmap/shared';

const prisma = new PrismaClient();

const DEMO_IDENTIFIER = 'demo@catmap.local';
const DEMO_PASSWORD = 'Catmap1234';

interface CatSeed {
  name: string;
  campusCode: CampusCode;
  /** 相对校区中心的偏移（度），约 0.001° ≈ 110 米 */
  dLat: number;
  dLng: number;
  sex: 'MALE' | 'FEMALE' | 'UNKNOWN';
  coatColor: 'ORANGE' | 'TABBY' | 'CALICO' | 'TORTOISESHELL' | 'COW' | 'BLACK' | 'WHITE' | 'GRAY' | 'OTHER';
  health: 'HEALTHY' | 'INJURED' | 'ILL' | 'UNDER_TREATMENT' | 'UNKNOWN';
  temperament: 'FRIENDLY' | 'WARY' | 'AGGRESSIVE' | 'UNKNOWN';
  neutered: boolean;
  earTip: boolean;
  isMissing?: boolean;
  isDeceased?: boolean;
  activeTime: string;
  description: string;
  locationPrivacy?: 'DEFAULT' | 'FUZZY_ALWAYS';
  /** 距离今天多少天前最后被看到 */
  lastSeenDaysAgo: number;
  notes: string[];
}

const CATS: CatSeed[] = [
  {
    name: '橘子',
    campusCode: 'MAIN',
    dLat: 0.0012,
    dLng: -0.0008,
    sex: 'MALE',
    coatColor: 'ORANGE',
    health: 'HEALTHY',
    temperament: 'FRIENDLY',
    neutered: true,
    earTip: true,
    activeTime: '傍晚 17:00-19:00，图书馆后门',
    description: '最亲人的一只，听到塑料袋响就会跑过来。已经做过绝育，左耳有耳标。',
    lastSeenDaysAgo: 1,
    notes: ['在图书馆后面等投喂，蹲在花坛边上', '今天主动蹭了裤腿，精神很好'],
  },
  {
    name: '煤球',
    campusCode: 'MAIN',
    dLat: -0.0009,
    dLng: 0.0014,
    sex: 'FEMALE',
    coatColor: 'BLACK',
    health: 'INJURED',
    temperament: 'WARY',
    neutered: false,
    earTip: false,
    activeTime: '夜里 21:00 之后，三教垃圾房附近',
    description: '左后腿有点跛，靠近会跑。需要有人帮忙送医。',
    lastSeenDaysAgo: 2,
    notes: ['左后腿明显不敢着地，躲在电动车底下'],
  },
  {
    name: '芝麻',
    campusCode: 'LUNAN',
    dLat: 0.0007,
    dLng: 0.0011,
    sex: 'FEMALE',
    coatColor: 'TABBY',
    health: 'HEALTHY',
    temperament: 'WARY',
    neutered: true,
    earTip: true,
    activeTime: '中午 12:00 前后，食堂侧门',
    description: '很警惕，只能远远看。耳标说明已经有人带它做过绝育。',
    lastSeenDaysAgo: 4,
    notes: ['在食堂侧门的台阶上晒太阳'],
  },
  {
    name: '奶糖',
    campusCode: 'LUNAN',
    dLat: -0.0013,
    dLng: -0.0006,
    sex: 'UNKNOWN',
    coatColor: 'WHITE',
    health: 'UNDER_TREATMENT',
    temperament: 'FRIENDLY',
    neutered: false,
    earTip: false,
    activeTime: '不定时，宿舍 7 栋楼下',
    description: '上周被同学发现流鼻涕，已经送去医院检查，目前在观察。',
    lastSeenDaysAgo: 6,
    notes: ['流鼻涕、打喷嚏，已由同学送医'],
  },
  {
    name: '三花',
    campusCode: 'XIAOXIANG',
    dLat: 0.001,
    dLng: 0.0009,
    sex: 'FEMALE',
    coatColor: 'CALICO',
    health: 'HEALTHY',
    temperament: 'FRIENDLY',
    neutered: true,
    earTip: true,
    activeTime: '早上 7:00-9:00，教学楼门口',
    description: '很会讨食，早上会在教学楼门口拦人。',
    lastSeenDaysAgo: 3,
    notes: ['在门口蹭人，看起来胖了'],
  },
  {
    name: '小灰',
    campusCode: 'TIANXIN',
    dLat: -0.0008,
    dLng: 0.0012,
    sex: 'MALE',
    coatColor: 'GRAY',
    health: 'HEALTHY',
    temperament: 'WARY',
    neutered: false,
    earTip: false,
    activeTime: '傍晚，球场边',
    description: '只在球场附近活动，看到人会先观察很久。',
    locationPrivacy: 'FUZZY_ALWAYS',
    lastSeenDaysAgo: 9,
    notes: ['在球场围栏边趴着'],
  },
  {
    name: '奶牛',
    campusCode: 'KAIFU',
    dLat: 0.0011,
    dLng: -0.0013,
    sex: 'MALE',
    coatColor: 'COW',
    health: 'HEALTHY',
    temperament: 'FRIENDLY',
    neutered: true,
    earTip: true,
    activeTime: '全天，门诊楼后的小花园',
    description: '黑白花色，尾巴尖是白的。常在小花园的石凳上睡觉。',
    lastSeenDaysAgo: 12,
    notes: ['在石凳上睡觉，被摸也不醒'],
  },
  {
    name: '老玳瑁',
    campusCode: 'XINGLIN',
    dLat: -0.001,
    dLng: -0.0009,
    sex: 'FEMALE',
    coatColor: 'TORTOISESHELL',
    health: 'UNKNOWN',
    temperament: 'UNKNOWN',
    neutered: true,
    earTip: true,
    isMissing: true,
    activeTime: '曾经固定在实验楼后',
    description: '几个月前还在实验楼后面，最近没人再见到，先标记为失踪。',
    lastSeenDaysAgo: 96,
    notes: ['最后一次见到是在实验楼后面的纸箱里'],
  },
];

/** 演示用的模糊点：真实实现用 HMAC + 服务端密钥，这里用猫 id 的哈希保证稳定即可 */
function fuzzyOffset(catId: string): { dLat: number; dLng: number } {
  const digest = createHash('sha256').update(`demo:${catId}`).digest();
  const angle = (digest[0] / 255) * Math.PI * 2;
  const radius = 40 + (digest[1] / 255) * 60; // 40~100 米
  const dLat = (radius * Math.cos(angle)) / 111_320;
  const dLng = (radius * Math.sin(angle)) / (111_320 * Math.cos((28.19 * Math.PI) / 180));
  return { dLat, dLng };
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 3600 * 1000);
}

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const demo = await prisma.user.upsert({
    where: { identifier: DEMO_IDENTIFIER },
    update: {},
    create: {
      identifier: DEMO_IDENTIFIER,
      email: DEMO_IDENTIFIER,
      passwordHash,
      displayName: '演示投喂员',
      role: 'USER',
      status: 'ACTIVE',
    },
  });
  console.log(`[seed:demo] 演示账号：${DEMO_IDENTIFIER} / ${DEMO_PASSWORD}`);

  const campuses = await prisma.campus.findMany();
  const campusByCode = new Map(campuses.map((c) => [c.code, c]));
  if (campuses.length === 0) {
    throw new Error('[seed:demo] 还没有校区数据，请先运行 pnpm db:seed');
  }

  let created = 0;
  for (const seed of CATS) {
    const campus = campusByCode.get(seed.campusCode);
    if (!campus) {
      console.warn(`[seed:demo] 跳过 ${seed.name}：找不到校区 ${seed.campusCode}`);
      continue;
    }
    const exists = await prisma.cat.findFirst({
      where: { name: seed.name, createdById: demo.id },
      select: { id: true },
    });
    if (exists) {
      console.log(`[seed:demo] 已存在，跳过：${seed.name}`);
      continue;
    }

    const meta = CAMPUS_BY_CODE[seed.campusCode];
    void meta;
    const lat = Number(campus.centerLat) + seed.dLat;
    const lng = Number(campus.centerLng) + seed.dLng;
    const lastSeenAt = daysAgo(seed.lastSeenDaysAgo);
    const status: CatStatus = deriveMapStatus(seed);

    const cat = await prisma.cat.create({
      data: {
        campusId: campus.id,
        createdById: demo.id,
        name: seed.name,
        description: seed.description,
        sex: seed.sex,
        coatColor: seed.coatColor,
        health: seed.health,
        temperament: seed.temperament,
        neutered: seed.neutered,
        earTip: seed.earTip,
        isMissing: seed.isMissing ?? false,
        isDeceased: seed.isDeceased ?? false,
        activeTime: seed.activeTime,
        locationPrivacy: seed.locationPrivacy ?? 'DEFAULT',
        lat: lat.toFixed(6),
        lng: lng.toFixed(6),
        // 先占位成精确点，拿到 cat.id 后再按 id 派生稳定的模糊点写回
        fuzzyLat: lat.toFixed(6),
        fuzzyLng: lng.toFixed(6),
        status,
        reviewStatus: 'APPROVED',
        lastSeenAt,
        createdAt: daysAgo(seed.lastSeenDaysAgo + 30),
      },
    });

    // 模糊点：真实业务在写入时就落库，这里按猫 id 稳定派生后写回
    const offset = fuzzyOffset(cat.id);
    await prisma.cat.update({
      where: { id: cat.id },
      data: {
        fuzzyLat: (lat + offset.dLat).toFixed(6),
        fuzzyLng: (lng + offset.dLng).toFixed(6),
      },
    });

    // 观测记录：第一条是最新（决定 lastSeenAt），后面几条按天往前推
    for (const [index, note] of seed.notes.entries()) {
      const sightedAt = daysAgo(seed.lastSeenDaysAgo + index * 3);
      await prisma.sighting.create({
        data: {
          catId: cat.id,
          userId: demo.id,
          kind: 'OBSERVATION',
          note,
          sightedAt,
          lat: lat.toFixed(6),
          lng: lng.toFixed(6),
          observedHealth: seed.health,
          reviewStatus: 'APPROVED',
        },
      });
    }
    await prisma.cat.update({
      where: { id: cat.id },
      data: { sightingCount: seed.notes.length },
    });

    created += 1;
    console.log(`[seed:demo] 建档：${seed.name}（${status}，${seed.notes.length} 条观测）`);
  }

  console.log(`[seed:demo] 完成，新建 ${created} 只猫`);
}

main()
  .catch((err) => {
    console.error('[seed:demo] 失败：', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
