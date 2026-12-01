import { describe, expect, it } from 'vitest';
import { anonymousViewer, toCatDetail, toCatMapPoint, toSightingTimelineItem } from '../src/serializers/cat';
import type { CatLike, SightingLike } from '../src/serializers/cat';

const campus = { code: 'MAIN' as const, name: '岳麓山校区（校本部）' };

/** 一只精度到 6 位的猫：精确点与模糊点刻意相差几百米，便于断言用的是哪一套 */
function makeCat<T extends Partial<CatLike> = Record<string, never>>(overrides: T = {} as T): CatLike & T {
  const base: CatLike = {
    id: 'cat-1',
    name: '橘子',
    description: null,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    campusId: 'campus-1',
    createdById: 'user-owner',
    status: 'NEUTERED',
    sex: 'FEMALE',
    coatColor: 'ORANGE',
    health: 'HEALTHY',
    temperament: 'FRIENDLY',
    neutered: true,
    earTip: true,
    isMissing: false,
    isDeceased: false,
    activeTime: '傍晚',
    locationPrivacy: 'DEFAULT',
    lat: 28.186612,
    lng: 112.935219,
    fuzzyLat: 28.1879, // 约 150 米外
    fuzzyLng: 112.9361,
    likeCount: 3,
    followCount: 1,
    commentCount: 2,
    sightingCount: 5,
    lastSeenAt: new Date('2026-11-20T10:00:00Z'),
    createdAt: new Date('2026-09-01T10:00:00Z'),
    campus,
    sightings: [],
  };

  return { ...base, ...overrides };
}

const owner = { userId: 'user-owner', role: 'USER' as const };
const otherUser = { userId: 'user-other', role: 'USER' as const };
const admin = { userId: 'user-admin', role: 'ADMIN' as const };

describe('地图点坐标可见性', () => {
  it('访客拿模糊点，并标记 locationFuzzy', () => {
    const point = toCatMapPoint(makeCat(), anonymousViewer);
    expect(point.lat).toBeCloseTo(28.1879, 4);
    expect(point.locationFuzzy).toBe(true);
  });

  it('登录用户拿精确点（DEFAULT 策略）', () => {
    const point = toCatMapPoint(makeCat(), otherUser);
    expect(point.lat).toBeCloseTo(28.186612, 6);
    expect(point.locationFuzzy).toBe(false);
  });

  it('FUZZY_ALWAYS 时连登录用户也只拿模糊点', () => {
    const point = toCatMapPoint(makeCat({ locationPrivacy: 'FUZZY_ALWAYS' }), otherUser);
    expect(point.lat).toBeCloseTo(28.1879, 4);
    expect(point.locationFuzzy).toBe(true);
  });

  it('自己的猫即使是 FUZZY_ALWAYS 也看精确点（否则自己都找不到）', () => {
    const point = toCatMapPoint(makeCat({ locationPrivacy: 'FUZZY_ALWAYS' }), owner);
    expect(point.lat).toBeCloseTo(28.186612, 6);
    expect(point.locationFuzzy).toBe(false);
  });

  it('管理员看精确点', () => {
    const point = toCatMapPoint(makeCat({ locationPrivacy: 'FUZZY_ALWAYS' }), admin);
    expect(point.locationFuzzy).toBe(false);
  });
});

describe('地图点其它字段', () => {
  it('封面取最近一次观测的第一张图，优先缩略图', () => {
    const point = toCatMapPoint(
      makeCat({
        sightings: [
          {
            media: [
              {
                media: { id: 'm1', url: 'https://x/a.webp', thumbUrl: 'https://x/a-thumb.webp', width: 1200, height: 900 },
              },
            ],
          },
        ],
      }),
      anonymousViewer,
    );
    expect(point.coverUrl).toBe('https://x/a-thumb.webp');
  });

  it('没有照片时 coverUrl 为 null（前端用花色色块兜底）', () => {
    expect(toCatMapPoint(makeCat(), anonymousViewer).coverUrl).toBeNull();
  });

  it('距离四舍五入到整数米', () => {
    const point = toCatMapPoint(makeCat(), anonymousViewer, 123.6);
    expect(point.distanceM).toBe(124);
  });

  it('不按距离排序时不编造距离', () => {
    expect(toCatMapPoint(makeCat(), anonymousViewer).distanceM).toBeNull();
  });
});

function makeSighting(overrides: Partial<SightingLike> = {}): SightingLike {
  return {
    id: 'sighting-1',
    userId: 'user-owner',
    kind: 'OBSERVATION',
    note: '在食堂后面看到它',
    sightedAt: new Date('2026-11-20T10:00:00Z'),
    createdAt: new Date('2026-11-20T10:01:00Z'),
    lat: 28.186612,
    lng: 112.935219,
    observedHealth: 'HEALTHY',
    observedNeutered: null,
    observedEarTip: null,
    reviewStatus: 'APPROVED',
    likeCount: 0,
    commentCount: 0,
    media: [],
    ...overrides,
  };
}

describe('观测时间线', () => {
  it('访客拿不到观测坐标，但知道"这里本来有坐标"', () => {
    const item = toSightingTimelineItem(makeSighting(), anonymousViewer);
    expect(item.lat).toBeNull();
    expect(item.lng).toBeNull();
    expect(item.locationFuzzy).toBe(true);
  });

  it('登录用户能拿到观测坐标', () => {
    const item = toSightingTimelineItem(makeSighting(), otherUser);
    expect(item.lat).toBeCloseTo(28.186612, 6);
    expect(item.locationFuzzy).toBe(false);
  });

  it('打卡没有坐标时 locationFuzzy 为 false（本来就没有位置）', () => {
    const item = toSightingTimelineItem(makeSighting({ kind: 'CHECKIN', lat: null, lng: null }), anonymousViewer);
    expect(item.lat).toBeNull();
    expect(item.locationFuzzy).toBe(false);
  });

  it('没有作者信息时不崩，退化成占位作者', () => {
    const item = toSightingTimelineItem(makeSighting(), anonymousViewer);
    expect(item.author.displayName).toBe('未知用户');
  });
});

describe('详情页', () => {
  it('待审内容的作者能打开自己的档案（canEdit 为 true）', () => {
    const detail = toCatDetail({
      cat: makeCat({
        createdBy: {
          id: 'user-owner',
          displayName: '投喂员',
          avatarUrl: null,
          studentNoVerified: false,
          enrollYear: null,
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
      }),
      viewer: owner,
      sightings: [],
      sightingsTotal: 0,
      page: 1,
      pageSize: 20,
      liked: true,
      followed: false,
      checkedInToday: false,
    });
    expect(detail.canEdit).toBe(true);
    expect(detail.liked).toBe(true);
    expect(detail.followed).toBe(false);
    expect(detail.sightings.hasMore).toBe(false);
  });

  it('相册最多 9 张，取最近一次有图的观测', () => {
    const mk = (i: number) => ({
      media: { id: `m${i}`, url: `https://x/${i}.webp`, thumbUrl: null, width: 100, height: 100 },
    });
    const detail = toCatDetail({
      cat: makeCat({
        createdBy: {
          id: 'user-owner',
          displayName: '投喂员',
          avatarUrl: null,
          studentNoVerified: false,
          enrollYear: null,
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
        sightings: [{ media: Array.from({ length: 12 }, (_, i) => mk(i)) }],
      }),
      viewer: anonymousViewer,
      sightings: [],
      sightingsTotal: 0,
      page: 1,
      pageSize: 20,
      liked: false,
      followed: false,
      checkedInToday: false,
    });
    expect(detail.photos).toHaveLength(9);
  });

  it('分页 hasMore 由 total 推出', () => {
    const detail = toCatDetail({
      cat: makeCat({
        createdBy: {
          id: 'user-owner',
          displayName: '投喂员',
          avatarUrl: null,
          studentNoVerified: false,
          enrollYear: null,
          createdAt: new Date('2026-01-01T00:00:00Z'),
        },
      }),
      viewer: anonymousViewer,
      sightings: [],
      sightingsTotal: 45,
      page: 2,
      pageSize: 20,
      liked: false,
      followed: false,
      checkedInToday: false,
    });
    expect(detail.sightings.hasMore).toBe(true);
  });
});
