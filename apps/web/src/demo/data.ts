import type {
  CampusCode,
  CatStatus,
  CampusDto,
  CoatColor,
  CommentDto,
  HealthStatus,
  LocationPrivacy,
  MediaDto,
  NotificationDto,
  ReviewStatus,
  Sex,
  SightingKind,
  Temperament,
  UserPublic,
  UserSelf,
} from '@catmap/shared';

/**
 * 演示模式的数据。
 *
 * 目的：**没有服务器、没有数据库也能在线看整个站**。
 * 所有请求都由 `./adapter.ts` 在浏览器内存里应答，不会发出任何网络请求，
 * 所以可以直接把构建产物丢到 GitHub Pages / Netlify 这类静态托管上。
 *
 * 数据写死在这里，刷新页面会回到初始状态（除非你在页面上做了修改，
 * 修改只存在当前这次会话的内存里）。
 */

/** 演示用登录用户：管理员，方便一次性看完整后台 */
export const DEMO_USER: UserSelf = {
  id: 'demo-user-admin',
  displayName: '演示投喂员',
  avatarUrl: null,
  role: 'ADMIN',
  status: 'ACTIVE',
  email: 'demo@catmap.local',
  phone: null,
  hasStudentNo: true,
  studentNoMasked: '82******01',
  studentNoVerified: true,
  enrollYear: 2023,
  defaultLocationPrivacy: 'DEFAULT',
  createdAt: '2026-09-01T02:00:00.000Z',
  unreadNotificationCount: 2,
};

/** 其他出镜的用户（只用于展示「谁标记的」，没有账号） */
export const DEMO_PEERS: Record<string, UserPublic> = {
  'demo-user-admin': {
    id: 'demo-user-admin',
    displayName: '演示投喂员',
    avatarUrl: null,
    studentNoVerified: true,
    enrollYear: 2023,
    createdAt: '2026-09-01T02:00:00.000Z',
    publicCatCount: 4,
  },
  'demo-user-lin': {
    id: 'demo-user-lin',
    displayName: '麓南小林',
    avatarUrl: null,
    studentNoVerified: true,
    enrollYear: 2022,
    createdAt: '2026-08-12T03:00:00.000Z',
    publicCatCount: 3,
  },
  'demo-user-zhou': {
    id: 'demo-user-zhou',
    displayName: '湘雅夜猫子',
    avatarUrl: null,
    studentNoVerified: false,
    enrollYear: null,
    createdAt: '2026-10-02T12:00:00.000Z',
    publicCatCount: 2,
  },
};

export const DEMO_CAMPUSES: CampusDto[] = [
  { id: 'campus-main', code: 'MAIN', name: '岳麓山校区（校本部）', shortName: '校本部', district: '岳麓区', centerLat: 28.1866, centerLng: 112.9352, defaultZoom: 16, sortOrder: 1, isVerified: true },
  { id: 'campus-lunan', code: 'LUNAN', name: '麓南校区', shortName: '麓南', district: '岳麓区', centerLat: 28.1738, centerLng: 112.9265, defaultZoom: 16, sortOrder: 2, isVerified: true },
  { id: 'campus-xiaoxiang', code: 'XIAOXIANG', name: '潇湘校区', shortName: '潇湘', district: '岳麓区', centerLat: 28.223, centerLng: 112.938, defaultZoom: 16, sortOrder: 3, isVerified: false },
  { id: 'campus-tianxin', code: 'TIANXIN', name: '天心校区', shortName: '天心', district: '天心区', centerLat: 28.13, centerLng: 112.993, defaultZoom: 16, sortOrder: 4, isVerified: false },
  { id: 'campus-kaifu', code: 'KAIFU', name: '开福校区', shortName: '开福', district: '开福区', centerLat: 28.218, centerLng: 112.972, defaultZoom: 16, sortOrder: 5, isVerified: false },
  { id: 'campus-xinglin', code: 'XINGLIN', name: '杏林校区', shortName: '杏林', district: '待校准', centerLat: 28.201, centerLng: 112.956, defaultZoom: 16, sortOrder: 6, isVerified: false },
];

export const DEMO_CAMPUS_BY_CODE = new Map(DEMO_CAMPUSES.map((c) => [c.code, c]));

/** 演示观测记录 */
export interface DemoSighting {
  id: string;
  kind: SightingKind;
  note: string | null;
  sightedAt: string;
  createdAt: string;
  /** CHECKIN 没有坐标；这里保持 null，和真实接口一致 */
  lat: number | null;
  lng: number | null;
  observedHealth: HealthStatus | null;
  observedNeutered: boolean | null;
  observedEarTip: boolean | null;
  photos: MediaDto[];
  authorId: string;
  reviewStatus: ReviewStatus;
}

/** 演示猫档案（对应后端 cats 表 + 时间线） */
export interface DemoCat {
  id: string;
  name: string | null;
  description: string | null;
  campusCode: CampusCode;
  status: CatStatus;
  sex: Sex;
  coatColor: CoatColor;
  health: HealthStatus;
  temperament: Temperament;
  neutered: boolean;
  earTip: boolean;
  isMissing: boolean;
  isDeceased: boolean;
  activeTime: string | null;
  locationPrivacy: LocationPrivacy;
  lat: number;
  lng: number;
  reviewStatus: ReviewStatus;
  reviewNote: string | null;
  createdById: string;
  createdAt: string;
  lastSeenAt: string;
  likeCount: number;
  followCount: number;
  commentCount: number;
  sightings: DemoSighting[];
  /** 演示用：是否在「我关注的」里 */
  followedByMe?: boolean;
  likedByMe?: boolean;
}

let seq = 0;
/** 造一条观测；时间用递减的小时数，保证「新的在前」 */
function sighting(
  catId: string,
  hoursAgo: number,
  note: string | null,
  authorId: string,
  extra: Partial<DemoSighting> = {},
): DemoSighting {
  seq += 1;
  const at = new Date(Date.UTC(2026, 11, 1, 12, 0, 0) - hoursAgo * 3600_000);
  return {
    id: `demo-sighting-${catId}-${seq}`,
    kind: 'OBSERVATION',
    note,
    sightedAt: at.toISOString(),
    createdAt: at.toISOString(),
    lat: null,
    lng: null,
    observedHealth: null,
    observedNeutered: null,
    observedEarTip: null,
    photos: [],
    authorId,
    reviewStatus: 'APPROVED',
    ...extra,
  };
}

/** 一条「我今天也见到它了」打卡 */
function checkin(catId: string, daysAgo: number, authorId: string): DemoSighting {
  seq += 1;
  const at = new Date(Date.UTC(2026, 11, 1, 4, 0, 0) - daysAgo * 24 * 3600_000);
  return {
    id: `demo-checkin-${catId}-${seq}`,
    kind: 'CHECKIN',
    note: null,
    sightedAt: at.toISOString(),
    createdAt: at.toISOString(),
    lat: null,
    lng: null,
    observedHealth: null,
    observedNeutered: null,
    observedEarTip: null,
    photos: [],
    authorId,
    reviewStatus: 'APPROVED',
  };
}

/**
 * 10 只演示猫，坐标都落在对应校区中心 200 米内。
 * 刻意混合了六种状态、不同花色、有/无耳标、精确/模糊位置，方便看筛选和配色。
 */
export const DEMO_CATS: DemoCat[] = [
  {
    id: 'demo-cat-juzi',
    name: '橘子',
    description: '校本部最有名的橘猫，常在二食堂后门蹭饭。左耳有剪耳标记，性格极亲人，会主动跳上人腿。',
    campusCode: 'MAIN',
    status: 'NEUTERED',
    sex: 'MALE',
    coatColor: 'ORANGE',
    health: 'HEALTHY',
    temperament: 'FRIENDLY',
    neutered: true,
    earTip: true,
    isMissing: false,
    isDeceased: false,
    activeTime: '中午 11:30-13:00，傍晚 17:30 左右',
    locationPrivacy: 'DEFAULT',
    lat: 28.1871,
    lng: 112.9364,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    createdById: 'demo-user-admin',
    createdAt: '2026-09-02T03:20:00.000Z',
    lastSeenAt: '2026-12-01T03:00:00.000Z',
    likeCount: 42,
    followCount: 18,
    commentCount: 2,
    likedByMe: true,
    followedByMe: true,
    sightings: [
      sighting('juzi', 6, '今天在二食堂后门，刚喂完一根火腿肠。', 'demo-user-admin', { lat: 28.1871, lng: 112.9364, observedHealth: 'HEALTHY' }),
      checkin('juzi', 1, 'demo-user-lin'),
      sighting('juzi', 30, '下雨天躲在快递柜下面，很干净。', 'demo-user-lin', { lat: 28.1872, lng: 112.9362 }),
    ],
  },
  {
    id: 'demo-cat-meiqiu',
    name: '煤球',
    description: '全黑的公猫，右前腿有一道旧伤，走路有点跛。怕人，需要慢慢靠近。',
    campusCode: 'MAIN',
    status: 'NEEDS_RESCUE',
    sex: 'MALE',
    coatColor: 'BLACK',
    health: 'INJURED',
    temperament: 'WARY',
    neutered: false,
    earTip: false,
    isMissing: false,
    isDeceased: false,
    activeTime: '夜里 21:00 之后',
    locationPrivacy: 'DEFAULT',
    lat: 28.1859,
    lng: 112.9341,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    createdById: 'demo-user-admin',
    createdAt: '2026-10-11T11:00:00.000Z',
    lastSeenAt: '2026-11-29T14:10:00.000Z',
    likeCount: 27,
    followCount: 21,
    commentCount: 1,
    followedByMe: true,
    sightings: [
      sighting('meiqiu', 48, '右前腿伤口还在渗血，已经联系了救助群。', 'demo-user-admin', { lat: 28.1859, lng: 112.9341, observedHealth: 'INJURED' }),
      sighting('meiqiu', 120, '第一次见到，在图书馆西侧围墙边。', 'demo-user-lin', { lat: 28.186, lng: 112.9343 }),
    ],
  },
  {
    id: 'demo-cat-zhima',
    name: '芝麻',
    description: '狸花，麓南宿舍区常客。已绝育，右耳有标记。见到人会先躲，但给吃的就贴过来。',
    campusCode: 'LUNAN',
    status: 'NEUTERED',
    sex: 'FEMALE',
    coatColor: 'TABBY',
    health: 'HEALTHY',
    temperament: 'WARY',
    neutered: true,
    earTip: true,
    isMissing: false,
    isDeceased: false,
    activeTime: '傍晚',
    locationPrivacy: 'DEFAULT',
    lat: 28.1743,
    lng: 112.9271,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    createdById: 'demo-user-lin',
    createdAt: '2026-09-18T09:30:00.000Z',
    lastSeenAt: '2026-11-30T10:20:00.000Z',
    likeCount: 15,
    followCount: 6,
    commentCount: 0,
    followedByMe: true,
    sightings: [
      sighting('zhima', 26, '在 3 栋楼下，尾巴尖有点白。', 'demo-user-lin', { lat: 28.1743, lng: 112.9271, observedNeutered: true, observedEarTip: true }),
      sighting('zhima', 200, '确认已剪耳，是之前 TNR 的那只。', 'demo-user-admin', { lat: 28.1744, lng: 112.927 }),
    ],
  },
  {
    id: 'demo-cat-naitang',
    name: '奶糖',
    description: '白色长毛，泪痕比较重，疑似上呼吸道感染。已送医，在麓南附近的宠物医院住院。',
    campusCode: 'LUNAN',
    status: 'HOSPITALIZED',
    sex: 'FEMALE',
    coatColor: 'WHITE',
    health: 'UNDER_TREATMENT',
    temperament: 'FRIENDLY',
    neutered: true,
    earTip: true,
    isMissing: false,
    isDeceased: false,
    activeTime: '不定',
    locationPrivacy: 'FUZZY_ALWAYS',
    lat: 28.1732,
    lng: 112.9258,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    createdById: 'demo-user-lin',
    createdAt: '2026-11-02T02:00:00.000Z',
    lastSeenAt: '2026-11-24T08:00:00.000Z',
    likeCount: 63,
    followCount: 34,
    commentCount: 1,
    followedByMe: true,
    sightings: [
      sighting('naitang', 170, '已在医院输液，医生说观察三天。', 'demo-user-lin', { lat: 28.1732, lng: 112.9258, observedHealth: 'UNDER_TREATMENT' }),
      sighting('naitang', 260, '眼睛分泌物很多，先送去医院了。', 'demo-user-admin', { lat: 28.1733, lng: 112.926 }),
    ],
  },
  {
    id: 'demo-cat-sanhua',
    name: '三花',
    description: '潇湘校区的三花，脾气大，会哈人但不会真挠。',
    campusCode: 'XIAOXIANG',
    status: 'NORMAL',
    sex: 'FEMALE',
    coatColor: 'CALICO',
    health: 'HEALTHY',
    temperament: 'WARY',
    neutered: false,
    earTip: false,
    isMissing: false,
    isDeceased: false,
    activeTime: '上午',
    locationPrivacy: 'DEFAULT',
    lat: 28.2234,
    lng: 112.9386,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    createdById: 'demo-user-zhou',
    createdAt: '2026-10-20T06:00:00.000Z',
    lastSeenAt: '2026-11-27T09:00:00.000Z',
    likeCount: 8,
    followCount: 2,
    commentCount: 0,
    sightings: [sighting('sanhua', 96, '在实验楼后面的花坛边晒太阳。', 'demo-user-zhou', { lat: 28.2234, lng: 112.9386 })],
  },
  {
    id: 'demo-cat-xiaohui',
    name: '小灰',
    description: '天心校区的灰猫，位置一直模糊处理（投喂点在教职工宿舍楼下，不希望被外人知道）。',
    campusCode: 'TIANXIN',
    status: 'NEUTERED',
    sex: 'UNKNOWN',
    coatColor: 'GRAY',
    health: 'HEALTHY',
    temperament: 'UNKNOWN',
    neutered: true,
    earTip: true,
    isMissing: false,
    isDeceased: false,
    activeTime: '清晨',
    locationPrivacy: 'FUZZY_ALWAYS',
    lat: 28.1304,
    lng: 112.9935,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    createdById: 'demo-user-zhou',
    createdAt: '2026-09-28T22:00:00.000Z',
    lastSeenAt: '2026-11-20T23:00:00.000Z',
    likeCount: 11,
    followCount: 4,
    commentCount: 0,
    sightings: [sighting('xiaohui', 250, '早上六点在教学楼东侧。', 'demo-user-zhou', { lat: 28.1304, lng: 112.9935 })],
  },
  {
    id: 'demo-cat-nainiu',
    name: '奶牛',
    description: '开福校区的黑白猫，脖子上有一圈白，像戴了围脖。',
    campusCode: 'KAIFU',
    status: 'NORMAL',
    sex: 'MALE',
    coatColor: 'COW',
    health: 'HEALTHY',
    temperament: 'FRIENDLY',
    neutered: false,
    earTip: false,
    isMissing: false,
    isDeceased: false,
    activeTime: '下午',
    locationPrivacy: 'DEFAULT',
    lat: 28.2185,
    lng: 112.9725,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    createdById: 'demo-user-admin',
    createdAt: '2026-11-05T05:00:00.000Z',
    lastSeenAt: '2026-11-25T07:30:00.000Z',
    likeCount: 19,
    followCount: 5,
    commentCount: 0,
    sightings: [sighting('nainiu', 150, '在一号门保安室旁边，很亲人。', 'demo-user-admin', { lat: 28.2185, lng: 112.9725 })],
  },
  {
    id: 'demo-cat-laodaimao',
    name: '老玳瑁',
    description: '杏林校区资历最老的猫，眼睛有点浑浊，最近一个月没人再见到。',
    campusCode: 'XINGLIN',
    status: 'MISSING',
    sex: 'FEMALE',
    coatColor: 'TORTOISESHELL',
    health: 'UNKNOWN',
    temperament: 'WARY',
    neutered: true,
    earTip: true,
    isMissing: true,
    isDeceased: false,
    activeTime: '以前常在中午出现',
    locationPrivacy: 'DEFAULT',
    lat: 28.2014,
    lng: 112.9564,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    createdById: 'demo-user-lin',
    createdAt: '2026-08-30T01:00:00.000Z',
    lastSeenAt: '2026-10-28T05:00:00.000Z',
    likeCount: 31,
    followCount: 12,
    commentCount: 1,
    sightings: [
      sighting('laodaimao', 800, '最后一次见到，在食堂侧门。', 'demo-user-lin', { lat: 28.2014, lng: 112.9564 }),
      sighting('laodaimao', 1200, '精神还不错，就是瘦了。', 'demo-user-zhou', { lat: 28.2015, lng: 112.9563 }),
    ],
  },
  {
    id: 'demo-cat-xiaohei',
    name: '小黑',
    description: '开福校区的黑猫，去年冬天确认离世，档案保留，提醒大家别再重复建档。',
    campusCode: 'KAIFU',
    status: 'DECEASED',
    sex: 'MALE',
    coatColor: 'BLACK',
    health: 'UNKNOWN',
    temperament: 'WARY',
    neutered: false,
    earTip: false,
    isMissing: false,
    isDeceased: true,
    activeTime: null,
    locationPrivacy: 'DEFAULT',
    lat: 28.2179,
    lng: 112.9718,
    reviewStatus: 'APPROVED',
    reviewNote: null,
    createdById: 'demo-user-admin',
    createdAt: '2026-01-10T03:00:00.000Z',
    lastSeenAt: '2026-02-14T09:00:00.000Z',
    likeCount: 7,
    followCount: 1,
    commentCount: 0,
    sightings: [sighting('xiaohei', 3500, '保安说它是在车底睡过去之后再没醒。', 'demo-user-admin', { lat: 28.2179, lng: 112.9718 })],
  },
  {
    id: 'demo-cat-pending',
    name: '待审的小猫',
    description: '这条是给演示「待审核」用的：普通访客在地图上、列表里都看不到它。',
    campusCode: 'MAIN',
    status: 'NEEDS_RESCUE',
    sex: 'UNKNOWN',
    coatColor: 'OTHER',
    health: 'ILL',
    temperament: 'UNKNOWN',
    neutered: false,
    earTip: false,
    isMissing: false,
    isDeceased: false,
    activeTime: '不确定',
    locationPrivacy: 'DEFAULT',
    lat: 28.188,
    lng: 112.9348,
    reviewStatus: 'PENDING',
    reviewNote: null,
    createdById: 'demo-user-lin',
    createdAt: '2026-12-01T01:00:00.000Z',
    lastSeenAt: '2026-12-01T01:00:00.000Z',
    likeCount: 0,
    followCount: 0,
    commentCount: 0,
    sightings: [sighting('pending', 2, '看起来很虚弱，在教工宿舍楼下。', 'demo-user-lin', { lat: 28.188, lng: 112.9348 })],
  },
];

/** 演示评论（挂在猫上，一层回复） */
export const DEMO_COMMENTS: CommentDto[] = [
  {
    id: 'demo-comment-1',
    content: '今天中午又看到它了，在二食堂后门蹭饭，胖了不少。',
    createdAt: '2026-11-30T04:30:00.000Z',
    author: DEMO_PEERS['demo-user-lin']!,
    parentId: null,
    replyToName: null,
    likeCount: 3,
    canDelete: false,
  },
  {
    id: 'demo-comment-2',
    content: '谢谢提醒！我明天带点湿粮过去。',
    createdAt: '2026-11-30T05:10:00.000Z',
    author: DEMO_PEERS['demo-user-admin']!,
    parentId: 'demo-comment-1',
    replyToName: '麓南小林',
    likeCount: 1,
    canDelete: true,
  },
];

/** 演示通知 */
export const DEMO_NOTIFICATIONS: NotificationDto[] = [
  {
    id: 'demo-notification-1',
    type: 'CAT_UPDATED',
    title: '「橘子」有新动态',
    body: '麓南小林 刚更新了 橘子 的观测记录。',
    linkPath: '/cats/demo-cat-juzi',
    readAt: null,
    createdAt: '2026-12-01T03:05:00.000Z',
  },
  {
    id: 'demo-notification-2',
    type: 'SYSTEM',
    title: '欢迎来到演示模式',
    body: '这里的数据都在浏览器内存里，随便点，刷新即还原。',
    linkPath: '/',
    readAt: null,
    createdAt: '2026-12-01T01:00:00.000Z',
  },
];
