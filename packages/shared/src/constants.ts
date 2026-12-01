import type { CampusCode, CatStatus, CoatColor, HealthStatus, Sex, Temperament } from './enums';

/** 六个校区的基础信息（DB 里还有中心坐标，这里只放前端渲染必需的部分） */
export interface CampusMeta {
  code: CampusCode;
  /** 展示全名 */
  name: string;
  /** 按钮上的短名 */
  shortName: string;
  /** 所属行政区 */
  district: string;
  /** 排序 */
  sortOrder: number;
}

export const CAMPUS_META: readonly CampusMeta[] = [
  { code: 'MAIN', name: '岳麓山校区（校本部）', shortName: '校本部', district: '岳麓区', sortOrder: 1 },
  { code: 'LUNAN', name: '麓南校区', shortName: '麓南', district: '岳麓区', sortOrder: 2 },
  { code: 'XIAOXIANG', name: '潇湘校区', shortName: '潇湘', district: '岳麓区', sortOrder: 3 },
  { code: 'TIANXIN', name: '天心校区', shortName: '天心', district: '天心区', sortOrder: 4 },
  { code: 'KAIFU', name: '开福校区', shortName: '开福', district: '开福区', sortOrder: 5 },
  { code: 'XINGLIN', name: '杏林校区', shortName: '杏林', district: '待校准', sortOrder: 6 },
] as const;

export const CAMPUS_BY_CODE: Record<CampusCode, CampusMeta> = Object.fromEntries(
  CAMPUS_META.map((c) => [c.code, c]),
) as Record<CampusCode, CampusMeta>;

/** 地图默认视野：长沙市区（六个校区中心校准前使用） */
export const DEFAULT_MAP_VIEW = {
  lat: 28.194,
  lng: 112.982,
  zoom: 14,
} as const;

/**
 * 六种地图状态的展示元数据。
 * 颜色同时用于 marker、列表徽章、后台看板，保证「同一状态全站同色」。
 */
export const CAT_STATUS_META: Record<
  CatStatus,
  { label: string; shortLabel: string; description: string; color: string; bg: string; iconKey: string; emoji: string }
> = {
  NORMAL: {
    label: '正常',
    shortLabel: '正常',
    description: '健康、未见耳标',
    color: '#16A34A',
    bg: '#DCFCE7',
    iconKey: 'cat-normal',
    emoji: '🐱',
  },
  NEUTERED: {
    label: '已绝育（有耳标）',
    shortLabel: '已绝育',
    description: '已做绝育，耳朵有标记',
    color: '#2563EB',
    bg: '#DBEAFE',
    iconKey: 'cat-neutered',
    emoji: '🏷️',
  },
  NEEDS_RESCUE: {
    label: '需救助',
    shortLabel: '需救助',
    description: '受伤或生病，需要帮助',
    color: '#D97706',
    bg: '#FEF3C7',
    iconKey: 'cat-rescue',
    emoji: '🆘',
  },
  HOSPITALIZED: {
    label: '已送医',
    shortLabel: '已送医',
    description: '已送医治疗中',
    color: '#7C3AED',
    bg: '#EDE9FE',
    iconKey: 'cat-hospital',
    emoji: '🏥',
  },
  MISSING: {
    label: '失踪',
    shortLabel: '失踪',
    description: '近期未再出现',
    color: '#64748B',
    bg: '#E2E8F0',
    iconKey: 'cat-missing',
    emoji: '❓',
  },
  DECEASED: {
    label: '已故',
    shortLabel: '已故',
    description: '已确认离世，档案保留',
    color: '#475569',
    bg: '#CBD5E1',
    iconKey: 'cat-deceased',
    emoji: '🕯️',
  },
};

export const COAT_COLOR_META: Record<CoatColor, { label: string; swatch: string }> = {
  ORANGE: { label: '橘猫', swatch: '#F59E0B' },
  TABBY: { label: '狸花', swatch: '#78716C' },
  CALICO: { label: '三花', swatch: '#F472B6' },
  TORTOISESHELL: { label: '玳瑁', swatch: '#57534E' },
  COW: { label: '奶牛', swatch: '#1F2937' },
  BLACK: { label: '全黑', swatch: '#111827' },
  WHITE: { label: '全白', swatch: '#F9FAFB' },
  GRAY: { label: '灰猫', swatch: '#9CA3AF' },
  OTHER: { label: '其他', swatch: '#A78BFA' },
};

export const SEX_META: Record<Sex, { label: string }> = {
  MALE: { label: '公' },
  FEMALE: { label: '母' },
  UNKNOWN: { label: '未知' },
};

export const HEALTH_META: Record<HealthStatus, { label: string }> = {
  HEALTHY: { label: '健康' },
  INJURED: { label: '受伤' },
  ILL: { label: '生病' },
  UNDER_TREATMENT: { label: '治疗中' },
  UNKNOWN: { label: '未知' },
};

export const TEMPERAMENT_META: Record<Temperament, { label: string }> = {
  FRIENDLY: { label: '亲人' },
  WARY: { label: '警惕' },
  AGGRESSIVE: { label: '凶' },
  UNKNOWN: { label: '未知' },
};

/** 业务上限（前后端共用，避免两边写死不同数字） */
export const LIMITS = {
  /** 一次上传最多几张照片 */
  maxImagesPerSighting: 9,
  /** 单张原图最大 MB（前端压缩前） */
  maxImageMB: 8,
  /** 前端压缩后长边像素 */
  clientCompressMaxEdge: 1600,
  /** 前端压缩质量 */
  clientCompressQuality: 0.82,
  /** 位置模糊半径下限/上限（米） */
  fuzzyRadiusMinM: 40,
  fuzzyRadiusMaxM: 100,
  /** 昵称长度 */
  displayNameMin: 1,
  displayNameMax: 32,
  /** 密码长度 */
  passwordMin: 8,
  passwordMax: 64,
  /** 备注/评论长度 */
  noteMax: 500,
  commentMax: 500,
  /** 描述长度 */
  descriptionMax: 500,
  /** 分页 */
  pageSizeDefault: 20,
  pageSizeMax: 50,
  /** 地图 bbox 查询上限条数 */
  mapMaxPoints: 500,
  /** 后台一次批量审核的最多条数（一次事务太大容易长时间锁表） */
  reviewBatchMax: 100,
  /** 审核理由 / 封禁理由的最大长度 */
  reviewReasonMax: 200,
  /** 举报补充说明的最大长度 */
  reportDetailMax: 300,
  /** 短链码长度 */
  shortCodeLength: 7,
} as const;

/**
 * 举报理由的展示文案。
 *
 * 与 `REPORT_REASONS` 一一对应；放在常量表里而不是组件里，
 * 是为了让「举报抽屉」「后台举报列表」「举报通知」三处说法一致。
 */
export const REPORT_REASON_META: Record<string, { label: string; hint: string }> = {
  WRONG_INFO: { label: '信息有误', hint: '花色、性别、位置等跟实际不符' },
  DUPLICATE: { label: '重复档案', hint: '这只猫已经有档案了' },
  ABUSIVE: { label: '不当内容', hint: '辱骂、引战或与猫无关的内容' },
  PRIVACY: { label: '侵犯隐私', hint: '暴露了具体住址、联系方式等' },
  SPAM: { label: '广告/灌水', hint: '推销、拉群、无意义刷屏' },
  OTHER: { label: '其他', hint: '在补充说明里写清楚' },
};

/** 举报对象的展示文案 */
export const REPORT_TARGET_META: Record<string, { label: string; hint: string }> = {
  CAT: { label: '猫档案', hint: '档案信息、坐标或照片有问题' },
  SIGHTING: { label: '观测记录', hint: '某一次打卡的坐标/照片/备注有问题' },
  COMMENT: { label: '评论', hint: '留言里有不当内容' },
  USER: { label: '用户', hint: '昵称或头像不合适、冒充他人' },
};
