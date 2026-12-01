/**
 * 校区中心坐标校准脚本。
 *
 * 用法：
 *   # 1) 只看当前库里的值
 *   pnpm campus:calibrate
 *
 *   # 2) 用高德 Web 服务地理编码拿候选坐标（需要 AMAP_WEB_KEY，与服务端 Key 不同）
 *   AMAP_WEB_KEY=xxxx pnpm campus:calibrate --geocode
 *
 *   # 3) 直接把候选坐标写库，并标记为"已人工确认"
 *   AMAP_WEB_KEY=xxxx pnpm campus:calibrate --geocode --write
 *
 * ⚠️ 高德 Web 服务返回的坐标已经是 GCJ-02，可以直接入库，不要再做 WGS-84 转换，
 *    否则会整体偏移 300~600 米（见 docs/01 §3.7）。
 */
import { PrismaClient, type CampusCode } from '@prisma/client';
import { CAMPUS_BY_CODE } from '@catmap/shared';

const prisma = new PrismaClient();
const args = new Set(process.argv.slice(2));

/** 用于地理编码的检索词；确认具体院区后改这里即可 */
const QUERY_BY_CAMPUS: Record<CampusCode, string> = {
  MAIN: '中南大学校本部 长沙市岳麓区麓山南路932号',
  LUNAN: '中南大学南校区 长沙市岳麓区',
  XIAOXIANG: '中南大学湘雅新校区 长沙市岳麓区桐梓坡路',
  TIANXIN: '中南大学铁道学院 长沙市天心区韶山南路',
  KAIFU: '中南大学湘雅医院 长沙市开福区湘雅路',
  XINGLIN: '中南大学湘雅医学院 长沙市',
};

interface AmapGeocodeResponse {
  status: string;
  info: string;
  geocodes?: Array<{ location: string; formatted_address: string }>;
}

async function geocode(key: string, address: string): Promise<{ lat: number; lng: number; formatted: string } | null> {
  const url = new URL('https://restapi.amap.com/v3/geocode/geo');
  url.searchParams.set('key', key);
  url.searchParams.set('address', address);
  url.searchParams.set('city', '长沙');

  const res = await fetch(url.toString());
  if (!res.ok) {
    throw new Error(`高德地理编码 HTTP ${res.status}`);
  }
  const json = (await res.json()) as AmapGeocodeResponse;
  if (json.status !== '1' || !json.geocodes?.length) return null;

  const first = json.geocodes[0]!;
  const [lngStr, latStr] = first.location.split(',');
  const lat = Number(latStr);
  const lng = Number(lngStr);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, formatted: first.formatted_address };
}

async function main(): Promise<void> {
  const campuses = await prisma.campus.findMany({ orderBy: { sortOrder: 'asc' } });

  if (!campuses.length) {
    console.log('数据库里还没有校区记录，请先执行 pnpm db:seed');
    return;
  }

  console.log('当前校区中心坐标：');
  for (const c of campuses) {
    console.log(
      `  ${c.code.padEnd(10)} ${c.name.padEnd(14)} ${c.centerLat},${c.centerLng}  默认缩放 ${c.defaultZoom}  ${c.isVerified ? '✅已校准' : '⚠️待校准'}`,
    );
  }

  if (!args.has('--geocode')) {
    console.log('\n提示：加 --geocode 可用高德 Web 服务拿候选坐标（需 AMAP_WEB_KEY）');
    return;
  }

  const key = process.env.AMAP_WEB_KEY;
  if (!key) {
    console.error('\n缺少 AMAP_WEB_KEY（高德「Web服务」类型 Key，不是 JS API Key）');
    process.exitCode = 1;
    return;
  }

  for (const campus of campuses) {
    const query = QUERY_BY_CAMPUS[campus.code as CampusCode] ?? `${CAMPUS_BY_CODE[campus.code as CampusCode].name} 长沙`;
    const hit = await geocode(key, query);
    if (!hit) {
      console.log(`  ${campus.code}: 未命中（${query}）`);
      continue;
    }
    console.log(`  ${campus.code}: ${hit.lat},${hit.lng}  ← ${hit.formatted}`);

    if (args.has('--write')) {
      await prisma.campus.update({
        where: { id: campus.id },
        data: {
          centerLat: hit.lat.toFixed(6),
          centerLng: hit.lng.toFixed(6),
          // 机器拿到的坐标仍可能落在校门口，标记为待人工确认更安全
          isVerified: false,
        },
      });
    }
  }

  if (!args.has('--write')) {
    console.log('\n以上为候选坐标，未写库。确认后再加 --write 执行。');
  }
}

main()
  .catch((err) => {
    console.error('[calibrate] 失败：', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
