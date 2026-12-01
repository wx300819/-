import type {
  AdminCatReviewItem,
  AdminSightingReviewItem,
  AdminStats,
  AdminUpdateUserInput,
  AdminReportItem,
  AdminUserItem,
  AuthResult,
  AuthTokens,
  BatchReviewPayload,
  CatCreatedResult,
  CatDetail,
  CatMapPoint,
  CatMapResult,
  CampusDto,
  CheckinResult,
  ClientConfig,
  CommentDto,
  CommentList,
  CreateCatPayload,
  CreateSightingPayload,
  FollowedCatItem,
  LoginInput,
  MyCatList,
  NotificationDto,
  NotificationList,
  Paginated,
  RegisterInput,
  ReportCreatedResult,
  ReviewBatchResult,
  ShortLinkDto,
  SightingCreatedResult,
  SightingEditDto,
  UpdateCatPayload,
  UpdateSightingPayload,
  UploadedMedia,
  UserPublic,
  ToggleResult,
  UserSelf,
} from '@catmap/shared';
import { api } from './http';

export const authApi = {
  register: (input: RegisterInput) => api.post<AuthResult>('/auth/register', input),
  login: (input: LoginInput) => api.post<AuthResult>('/auth/login', input),
  refresh: (refreshToken: string) =>
    api.post<AuthResult>('/auth/refresh', { refreshToken }),
  logout: (refreshToken?: string) => api.post<{ loggedOut: boolean }>('/auth/logout', { refreshToken }),
  me: () => api.get<{ user: UserSelf }>('/auth/me'),
};

export const usersApi = {
  updateProfile: (input: {
    displayName?: string;
    avatarMediaId?: string | null;
    enrollYear?: number;
    defaultLocationPrivacy?: 'DEFAULT' | 'FUZZY_ALWAYS';
  }) => api.patch<UserSelf>('/users/me', input),
  changePassword: (input: { oldPassword: string; newPassword: string }) =>
    api.post<AuthResult>('/users/me/password', input),
  submitStudentNo: (input: { studentNo: string; enrollYear?: number }) =>
    api.post<UserSelf>('/users/me/student-no', input),
  publicProfile: (id: string) => api.get<UserPublic>(`/users/${id}`),
};

export const metaApi = {
  config: () => api.get<ClientConfig>('/config'),
};

export const campusesApi = {
  list: () => api.get<CampusDto[]>('/campuses'),
  nearest: (lat: number, lng: number) =>
    api.get<{ campus: CampusDto; distanceM: number } | null>('/campuses/nearest', {
      params: { lat, lng },
    }),
};

/** 地图点查询参数（数组按逗号拼，后端两种形式都接受） */
export interface CatMapParams {
  campusCode?: string;
  status?: string[];
  coatColor?: string[];
  bbox?: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  lat?: number;
  lng?: number;
}

function toQuery(params: CatMapParams): Record<string, string | number | undefined> {
  return {
    campusCode: params.campusCode,
    status: params.status?.length ? params.status.join(',') : undefined,
    coatColor: params.coatColor?.length ? params.coatColor.join(',') : undefined,
    minLat: params.bbox?.minLat,
    maxLat: params.bbox?.maxLat,
    minLng: params.bbox?.minLng,
    maxLng: params.bbox?.maxLng,
    lat: params.lat,
    lng: params.lng,
  };
}

export const catsApi = {
  /** 视野内的猫（地图模式，最多 500 个点） */
  map: (params: CatMapParams) =>
    api.get<CatMapResult>('/cats/map', { params: toQuery(params) }),
  /** 列表模式（分页 + 排序） */
  list: (
    params: CatMapParams & { sort?: 'latest' | 'distance'; page?: number; pageSize?: number },
  ) =>
    api.get<Paginated<CatMapPoint>>('/cats', {
      params: {
        ...toQuery(params),
        sort: params.sort,
        page: params.page,
        pageSize: params.pageSize,
      },
    }),
  detail: (id: string, page = 1, pageSize = 20) =>
    api.get<CatDetail>(`/cats/${id}`, { params: { page, pageSize } }),

  /** 新建档案 + 首次观测（一个表单一次提交） */
  create: (payload: CreateCatPayload) => api.post<CatCreatedResult>('/cats', payload),
  /** 给已有猫追加一次观测 */
  addSighting: (catId: string, payload: CreateSightingPayload) =>
    api.post<SightingCreatedResult>(`/cats/${catId}/sightings`, payload),
  update: (catId: string, payload: UpdateCatPayload) =>
    api.patch<{ reviewStatus: string; status: string }>(`/cats/${catId}`, payload),
  remove: (catId: string) => api.delete<{ deleted: true }>(`/cats/${catId}`),
};

export const sightingsApi = {
  detail: (sightingId: string) => api.get<SightingEditDto>(`/sightings/${sightingId}`),
  update: (sightingId: string, payload: UpdateSightingPayload) =>
    api.patch<{ reviewStatus: string }>(`/sightings/${sightingId}`, payload),
  remove: (sightingId: string) => api.delete<{ deleted: true }>(`/sightings/${sightingId}`),
};

export const mediaApi = {
  /**
   * 上传一张图片（multipart，字段名必须叫 file）。
   * 服务端会重新编码成 webp 并去掉 EXIF，所以这里传什么都不用担心元数据泄露。
   */
  upload: (file: File, purpose: 'SIGHTING' | 'CAT' | 'AVATAR' = 'SIGHTING', onProgress?: (percent: number) => void) => {
    const form = new FormData();
    form.append('file', file);
    form.append('purpose', purpose);
    return api.post<UploadedMedia>('/media', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000,
      onUploadProgress: (event) => {
        if (!onProgress || !event.total) return;
        onProgress(Math.round((event.loaded / event.total) * 100));
      },
    });
  },
};

export type { AuthTokens };

export const notificationsApi = {
  list: (params: { page?: number; pageSize?: number; unreadOnly?: boolean } = {}) =>
    api.get<NotificationList>('/notifications', { params }),
  read: (id: string) => api.post<NotificationDto>(`/notifications/${id}/read`, {}),
  readAll: () => api.post<{ updated: number }>('/notifications/read-all', {}),
};

/** 后台队列的查询参数（status 默认 PENDING，与 schema 一致） */
export interface AdminReviewParams {
  status?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'HIDDEN';
  campusCode?: string;
  page?: number;
  pageSize?: number;
}

export const adminApi = {
  catReviews: (params: AdminReviewParams = {}) =>
    api.get<Paginated<AdminCatReviewItem>>('/admin/reviews/cats', { params }),
  sightingReviews: (params: AdminReviewParams & { kind?: 'OBSERVATION' | 'CHECKIN' } = {}) =>
    api.get<Paginated<AdminSightingReviewItem>>('/admin/reviews/sightings', { params }),

  reviewCats: (payload: BatchReviewPayload) =>
    api.post<ReviewBatchResult>('/admin/reviews/cats/batch', payload),
  reviewSightings: (payload: BatchReviewPayload) =>
    api.post<ReviewBatchResult>('/admin/reviews/sightings/batch', payload),

  users: (params: { q?: string; status?: string; role?: string; page?: number; pageSize?: number } = {}) =>
    api.get<Paginated<AdminUserItem>>('/admin/users', { params }),
  updateUser: (userId: string, input: AdminUpdateUserInput) =>
    api.patch<UserSelf>(`/admin/users/${userId}`, input),

  stats: (days = 30) => api.get<AdminStats>('/admin/stats', { params: { days } }),

  reports: (params: { status?: 'PENDING' | 'RESOLVED' | 'DISMISSED'; page?: number; pageSize?: number } = {}) =>
    api.get<Paginated<AdminReportItem>>('/admin/reports', { params }),
  /**
   * 处理举报。hideTarget 为 true 时顺手处置内容（猫/观测下架、评论删除），
   * 不传就只是标记「已处理 / 已忽略」。
   */
  resolveReport: (
    reportId: string,
    input: { status: 'PENDING' | 'RESOLVED' | 'DISMISSED'; note?: string | null; hideTarget?: boolean },
  ) => api.patch<AdminReportItem>(`/admin/reports/${reportId}`, input),
};
/* ------------------------------------------------ R6 互动 */

/** 点赞 / 关注 / 打卡：三个都是「开关式」接口，返回最新状态与计数 */
export const interactionsApi = {
  like: (catId: string) => api.post<ToggleResult>(`/cats/${catId}/like`, {}),
  follow: (catId: string) => api.post<ToggleResult>(`/cats/${catId}/follow`, {}),
  checkin: (catId: string) => api.post<CheckinResult>(`/cats/${catId}/checkin`, {}),
};

/** 评论既能挂在猫上，也能挂在某条观测上，用 kind 区分路径 */
export type CommentTarget = 'cat' | 'sighting';

function commentBase(kind: CommentTarget, id: string): string {
  return `/${kind === 'cat' ? 'cats' : 'sightings'}/${id}/comments`;
}

export const commentsApi = {
  list: (kind: CommentTarget, id: string, params: { page?: number; pageSize?: number } = {}) =>
    api.get<CommentList>(commentBase(kind, id), { params }),
  create: (kind: CommentTarget, id: string, input: { content: string; parentId?: string | null }) =>
    api.post<CommentDto>(commentBase(kind, id), input),
  remove: (commentId: string) => api.delete<{ deleted: true }>(`/comments/${commentId}`),
};

export const reportsApi = {
  create: (input: {
    targetType: 'CAT' | 'SIGHTING' | 'COMMENT' | 'USER';
    targetId: string;
    reason: string;
    detail?: string;
  }) => api.post<ReportCreatedResult>('/reports', input),
};

export const shortLinksApi = {
  create: (input: { targetPath: string; title?: string }) =>
    api.post<ShortLinkDto>('/short-links', input),
  resolve: (code: string) => api.get<{ targetPath: string }>(`/short-links/${code}`),
};

export const meApi = {
  cats: (params: { page?: number; pageSize?: number } = {}) =>
    api.get<MyCatList>('/me/cats', { params }),
  follows: (params: { page?: number; pageSize?: number } = {}) =>
    api.get<Paginated<FollowedCatItem>>('/me/follows', { params }),
};
