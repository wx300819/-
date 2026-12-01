import type { ErrorCode } from './error-codes';
import type {
  CampusCode,
  CatStatus,
  CoatColor,
  HealthStatus,
  LocationPrivacy,
  NotificationType,
  ReportReason,
  ReportStatus,
  ReportTargetType,
  ReviewStatus,
  Role,
  Sex,
  SightingKind,
  Temperament,
  UserStatus,
} from './enums';

/** 统一响应包：成功 */
export interface ApiSuccess<T> {
  ok: true;
  data: T;
  requestId: string;
}

/** 统一响应包：失败 */
export interface ApiFailure {
  ok: false;
  error: {
    code: ErrorCode;
    message: string;
    /** 逐字段错误，key 为字段路径，用于表单高亮 */
    fields?: Record<string, string>;
  };
  requestId: string;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

/** 分页响应 */
export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

/** 双 token */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** 秒 */
  accessTokenExpiresIn: number;
  /** 秒 */
  refreshTokenExpiresIn: number;
}

/**
 * 本人视角的用户信息（只在自己的接口里下发）。
 * 学号永不下发明文，只用 `studentNoMasked` 让本人确认填对了。
 */
export interface UserSelf {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  role: Role;
  status: UserStatus;
  email: string | null;
  phone: string | null;
  hasStudentNo: boolean;
  studentNoMasked: string | null;
  studentNoVerified: boolean;
  enrollYear: number | null;
  defaultLocationPrivacy: LocationPrivacy;
  createdAt: string;
  unreadNotificationCount: number;
}

/**
 * 公开视角的用户信息（分享页、猫卡片、评论区都用它）。
 * 刻意不含 email / phone / studentNo —— 这是隐私红线的最后一层保险。
 */
export interface UserPublic {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  studentNoVerified: boolean;
  enrollYear: number | null;
  createdAt: string;
  /** 公开的已过审档案数 */
  publicCatCount?: number;
}

export interface AuthResult {
  user: UserSelf;
  tokens: AuthTokens;
}

/** 客户端运行期开关（GET /config 下发，避免前后端写死不同数字） */
export interface ClientConfig {
  autoApprove: {
    cat: boolean;
    sighting: boolean;
    checkin: boolean;
  };
  requireVerification: boolean;
  maxImages: number;
  maxImageMB: number;
  fuzzyRadiusM: number;
  appBaseUrl: string;
}

/** 校区 DTO（R3 地图模块使用，这里先定好形状，前端不用改类型） */
export interface CampusDto {
  id: string;
  code: CampusCode;
  name: string;
  shortName: string;
  district: string | null;
  centerLat: number;
  centerLng: number;
  defaultZoom: number;
  sortOrder: number;
  /** 中心坐标是否已人工校准；false 时前端提示"定位可能不准" */
  isVerified: boolean;
}

/** 健康探针结果 */
export interface HealthResult {
  status: 'ok' | 'degraded';
  uptimeSec: number;
  db: 'up' | 'down';
  version: string;
}

/* ==========================================================================
 * R3 地图与猫档案
 * ========================================================================== */

/** 图片 DTO（前端口径；不暴露存储 key 与原作者） */
export interface MediaDto {
  id: string;
  url: string;
  thumbUrl: string | null;
  width: number;
  height: number;
}

/**
 * 地图点：一只猫在地图上的**唯一**代表。
 *
 * 注意它不含 Sighting —— 同一只猫的多条观测如果各出一个点，地图会糊成一团，
 * 所以地图只出猫档案点；观测只出现在详情页时间线里。
 */
export interface CatMapPoint {
  id: string;
  name: string | null;
  campusCode: CampusCode;
  campusName: string;
  /** 派生状态（决定颜色与图标） */
  status: CatStatus;
  coatColor: CoatColor;
  sex: Sex;
  neutered: boolean;
  earTip: boolean;
  /** 封面缩略图；没有照片时为 null，前端显示花色色块 */
  coverUrl: string | null;
  sightingCount: number;
  likeCount: number;
  followCount: number;
  lastSeenAt: string;
  /** 坐标：已按可见性规则替换为模糊点或精确点 */
  lat: number;
  lng: number;
  /** true = 这是模糊点，前端必须显示"位置已模糊"提示 */
  locationFuzzy: boolean;
  /** 按距离排序时才有值（米）；否则 null */
  distanceM: number | null;
}

/** 地图点集合（一次最多 mapMaxPoints 个，超出时 truncated 为 true） */
export interface CatMapResult {
  items: CatMapPoint[];
  truncated: boolean;
}

/** 观测时间线条目 */
export interface SightingTimelineItem {
  id: string;
  kind: SightingKind;
  note: string | null;
  sightedAt: string;
  createdAt: string;
  /** 访客为 null（观测级坐标从不下发给访客） */
  lat: number | null;
  lng: number | null;
  locationFuzzy: boolean;
  photos: MediaDto[];
  observedHealth: HealthStatus | null;
  observedNeutered: boolean | null;
  observedEarTip: boolean | null;
  author: UserPublic;
  reviewStatus: ReviewStatus;
  likeCount: number;
  commentCount: number;
  /** 当前浏览者能否编辑/删除这条观测（作者或管理员） */
  canEdit: boolean;
}

/** 猫档案详情 */
export interface CatDetail {
  id: string;
  name: string | null;
  description: string | null;
  /** 当前审核状态：作者能在档案页看到自己内容的处分结果 */
  reviewStatus: ReviewStatus;
  /** 审核意见（驳回/下架时管理员填写） */
  reviewNote: string | null;
  campusCode: CampusCode;
  campusName: string;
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
  locationFuzzy: boolean;
  photos: MediaDto[];
  likeCount: number;
  followCount: number;
  commentCount: number;
  sightingCount: number;
  lastSeenAt: string;
  createdAt: string;
  createdBy: UserPublic;
  /** 当前浏览者是否有权编辑（作者或管理员） */
  canEdit: boolean;
  /** 当前浏览者是否已点赞 / 已关注（未登录一律 false） */
  liked: boolean;
  followed: boolean;
  /** 今天是否已经给这只猫打过卡（未登录一律 false） */
  checkedInToday: boolean;
  /** 观测时间线（分页，新的在前） */
  sightings: Paginated<SightingTimelineItem>;
}

/** 图片上传结果：服务端重新编码后的最终地址与字节数 */
export interface UploadedMedia {
  media: MediaDto;
  /** 用户上传的原始字节数 */
  originalSizeBytes: number;
  /** 服务端重新编码后的字节数（去 EXIF + 转 webp） */
  compressedSizeBytes: number;
}

/** 新建档案（建档 + 首次观测）的返回 */
export interface CatCreatedResult {
  catId: string;
  sightingId: string;
  /** 猫档案的审核状态；PENDING 时地图与列表里暂时看不到 */
  reviewStatus: ReviewStatus;
  /** 现在是否已经能在地图上看到（自动过审时为 true） */
  visibleOnMap: boolean;
}

/** 追加观测的返回 */
export interface SightingCreatedResult {
  catId: string;
  sightingId: string;
  reviewStatus: ReviewStatus;
  /** 追加后重新派生的地图状态 */
  status: CatStatus;
  lastSeenAt: string;
  sightingCount: number;
  visibleOnMap: boolean;
}

/**
 * 编辑观测时用的一次性读取结果。
 *
 * 为什么不复用 CatDetail 里的时间线：时间线只给「已公开」内容，
 * 而作者要修改自己那条待审/被拒的观测，必须能读到它本身。
 */
export interface SightingEditDto {
  id: string;
  catId: string;
  catName: string | null;
  sightedAt: string;
  note: string | null;
  lat: number | null;
  lng: number | null;
  /** 已关联的照片，顺序即展示顺序 */
  photos: MediaDto[];
  reviewStatus: ReviewStatus;
}

// ------------------------------------------------------------------ 后台

/** 审核队列里的猫档案（管理员看精确坐标，不做模糊） */
export interface AdminCatReviewItem {
  id: string;
  name: string | null;
  coverUrl: string | null;
  campusCode: CampusCode;
  campusName: string;
  status: CatStatus;
  reviewStatus: ReviewStatus;
  lat: number;
  lng: number;
  sightingCount: number;
  createdAt: string;
  author: UserPublic;
  /** 最近一条观测的备注，审核时用来判断内容是否离谱 */
  lastNote: string | null;
}

/** 审核队列里的一条观测 */
export interface AdminSightingReviewItem {
  id: string;
  catId: string;
  catName: string | null;
  catReviewStatus: ReviewStatus;
  kind: SightingKind;
  note: string | null;
  sightedAt: string;
  lat: number | null;
  lng: number | null;
  photos: MediaDto[];
  author: UserPublic;
  reviewStatus: ReviewStatus;
  createdAt: string;
}

export type ReviewAction = 'APPROVE' | 'REJECT' | 'HIDE';

export interface ReviewBatchResult {
  action: ReviewAction;
  updated: number;
  /** 驳回/下架时回传理由，前端用来即时提示 */
  reason: string | null;
}

export interface AdminUserItem {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  /** 登录标识脱敏：邮箱 a***@x.com / 手机 138****8000 */
  identifierMasked: string;
  role: Role;
  status: UserStatus;
  studentNoVerified: boolean;
  enrollYear: number | null;
  banReason: string | null;
  bannedUntil: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  catCount: number;
  sightingCount: number;
  pendingCount: number;
}

/** 单校区看板行 */
export interface CampusStats {
  campusCode: CampusCode;
  campusName: string;
  /** 已过审、未删除的猫档案数 */
  totalCats: number;
  /** 有耳标（= 确认绝育）的数量 */
  earTipCats: number;
  /** 用户勾了"已绝育"的数量（口径更宽，可能高估） */
  claimedNeuteredCats: number;
  newCats30d: number;
  newSightings30d: number;
  /** 0~1，earTipCats / totalCats */
  neuterRateByEarTip: number;
  /** 0~1，(earTip 或 claimed) / totalCats */
  neuterRateByClaim: number;
}

export interface AdminStats {
  generatedAt: string;
  /** 统计窗口天数（默认 30） */
  windowDays: number;
  totals: {
    cats: number;
    sightings: number;
    users: number;
    earTipCats: number;
    claimedNeuteredCats: number;
    newCats: number;
    newSightings: number;
    pendingCats: number;
    pendingSightings: number;
    neuterRateByEarTip: number;
    neuterRateByClaim: number;
  };
  campuses: CampusStats[];
}

// ------------------------------------------------------------------ 通知

export interface NotificationDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  linkPath: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationList {
  items: NotificationDto[];
  unreadCount: number;
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

// ------------------------------------------------------------------ 互动与分享（R6）

/** 点赞 / 关注的开关结果 */
export interface ToggleResult {
  /** 操作后是否处于"已点赞 / 已关注" */
  active: boolean;
  /** 操作后的总数 */
  count: number;
}

/** "我今天也见到它了"的结果 */
export interface CheckinResult {
  sightingId: string;
  catId: string;
  lastSeenAt: string;
  sightingCount: number;
  /** true = 今天已经打过卡，这次没有新建记录 */
  alreadyCheckedIn: boolean;
}

export interface CommentDto {
  id: string;
  content: string;
  createdAt: string;
  author: UserPublic;
  /** 回复的上一层评论 id（顶层为 null） */
  parentId: string | null;
  /** 被回复者昵称，便于前端显示"回复 @xxx" */
  replyToName: string | null;
  likeCount: number;
  /** 作者本人或管理员可以删除 */
  canDelete: boolean;
}

export interface CommentList {
  items: CommentDto[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

/**
 * "我的标记"列表项。
 *
 * 和地图点位的区别：这里**包含未过审与已驳回**的内容，
 * 并且带 `reviewNote`，作者能看到为什么被驳回。
 */
export interface MyCatItem {
  id: string;
  name: string | null;
  campusCode: CampusCode;
  campusName: string;
  status: CatStatus;
  reviewStatus: ReviewStatus;
  /** 驳回 / 下架时管理员填的理由 */
  reviewNote: string | null;
  coverUrl: string | null;
  sightingCount: number;
  likeCount: number;
  lastSeenAt: string | null;
  createdAt: string;
}

export interface MyCatList {
  items: MyCatItem[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

/** "我关注的猫"：比 MyCatItem 多关注时间与"有新动态"标记 */
export interface FollowedCatItem extends MyCatItem {
  followedAt: string;
  /** 关注之后这只猫有过新的已过审观测 */
  hasUpdate: boolean;
}

export interface ShortLinkDto {
  code: string;
  targetPath: string;
  /** 完整短链，如 https://cat.example.com/s/ab3d9f2 */
  url: string;
  visitCount: number;
}

export interface ReportCreatedResult {
  id: string;
  status: ReportStatus;
  /** 同一个人对同一对象重复举报时为 true（不会新建记录） */
  duplicate: boolean;
}

export interface AdminReportItem {
  id: string;
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  detail: string | null;
  status: ReportStatus;
  createdAt: string;
  reporter: UserPublic;
  /** 被举报对象的可读标题（猫名 / 评论摘要），取不到时为 null */
  targetTitle: string | null;
  /** 点进内容能看到的站内路径 */
  targetPath: string | null;
  resolutionNote: string | null;
}
