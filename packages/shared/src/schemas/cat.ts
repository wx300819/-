import { z } from 'zod';
import {
  CAT_STATUSES,
  CAMPUS_CODES,
  COAT_COLORS,
  HEALTH_STATUSES,
  LOCATION_PRIVACIES,
  SEXES,
  TEMPERAMENTS,
  enumValues,
} from '../enums';
import { LIMITS } from '../constants';
import { latitudeSchema, longitudeSchema, paginationSchema, splitCsv, uuidSchema } from './common';

/** `?status=NORMAL,MISSING` 或 `?status=NORMAL&status=MISSING` 都接受，非法值直接 400 */
function csvEnum<T extends Record<string, string>>(obj: T, message: string) {
  const values = enumValues(obj);
  return z
    .preprocess(
      splitCsv,
      z
        .array(z.enum(values, { errorMap: () => ({ message }) }))
        .min(1)
        .optional(),
    )
    .optional();
}

const bboxSchema = z
  .object({
    minLat: latitudeSchema.optional(),
    maxLat: latitudeSchema.optional(),
    minLng: longitudeSchema.optional(),
    maxLng: longitudeSchema.optional(),
  })
  .refine(
    (v) => v.minLat === undefined || v.maxLat === undefined || v.minLat <= v.maxLat,
    { message: 'minLat 不能大于 maxLat', path: ['minLat'] },
  )
  .refine(
    (v) => v.minLng === undefined || v.maxLng === undefined || v.minLng <= v.maxLng,
    { message: 'minLng 不能大于 maxLng', path: ['minLng'] },
  );

/**
 * 地图视野查询。
 *
 * 为什么同时要 bbox 和 lat/lng：
 * - bbox 决定「看哪些点」——用户拖到哪儿看哪儿，不能把全校 500 只都塞给手机；
 * - lat/lng 决定「离我多远」——按距离排序时用它算 haversine，bbox 中心不等于用户位置。
 */
export const catMapQuerySchema = z
  .object({
    campusCode: z.enum(enumValues(CAMPUS_CODES)).optional(),
    status: csvEnum(CAT_STATUSES, '状态只能是 NORMAL/NEUTERED/NEEDS_RESCUE/HOSPITALIZED/MISSING/DECEASED'),
    coatColor: csvEnum(COAT_COLORS, '花色取值不合法'),
    /** 视野框；缩放很小（或首次加载）时可以不给，后端按校区兜底 */
    bbox: bboxSchema.optional(),
    /** 用户当前定位，用于 distanceM 与距离排序 */
    lat: latitudeSchema.optional(),
    lng: longitudeSchema.optional(),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    message: 'lat 与 lng 必须同时提供',
    path: ['lat'],
  });

export type CatMapQuery = z.infer<typeof catMapQuerySchema>;

/** 列表视图查询：在视野查询之上增加排序与分页 */
export const catListQuerySchema = catMapQuerySchema.and(
  z.object({
    sort: z.enum(['latest', 'distance']).default('latest'),
  }),
).and(paginationSchema).refine(
  (v) => v.sort !== 'distance' || (v.lat !== undefined && v.lng !== undefined),
  { message: '按距离排序时需提供 lat / lng', path: ['sort'] },
);

export type CatListQuery = z.infer<typeof catListQuerySchema>;

/** 时间线分页（详情页用） */
export const catSightingsQuerySchema = paginationSchema;

/** 路径参数：猫 id */
export const catIdParamSchema = z.object({ id: uuidSchema });

/** 最近校区查询 */
export const nearestCampusQuerySchema = z.object({
  lat: latitudeSchema,
  lng: longitudeSchema,
});

/** 视野点数量上限（防止有人把 viewport 拉到全国） */
export const CAT_MAP_MAX_POINTS = LIMITS.mapMaxPoints;

// ---------------------------------------------------------------------------
// 上传：建档 / 追加观测 / 编辑
//
// 前端校验是为了体验，服务端校验才是安全边界；这里两个地方都用同一份 schema。
// ---------------------------------------------------------------------------

/** 观测时间：不能是未来（容忍 10 分钟设备时差），也不接受 2000 年以前 */
export const sightedAtSchema = z.coerce
  .date({ errorMap: () => ({ message: '观测时间格式不正确' }) })
  .refine((d) => !Number.isNaN(d.getTime()), { message: '观测时间格式不正确' })
  .refine((d) => d.getTime() <= Date.now() + 10 * 60 * 1000, { message: '观测时间不能是未来' })
  .refine((d) => d.getTime() >= Date.parse('2000-01-01T00:00:00Z'), { message: '观测时间太早了' });

/** 照片 id 列表：1-9 张，顺序就是展示顺序（第一张是封面） */
export const mediaIdsSchema = z
  .array(uuidSchema)
  .max(LIMITS.maxImagesPerSighting, `最多 ${LIMITS.maxImagesPerSighting} 张照片`)
  .optional();

const enumOf = <T extends Record<string, string>>(obj: T, message: string) =>
  z.enum(enumValues(obj), { errorMap: () => ({ message }) });

/** 猫档案字段（建档时全量，编辑时部分） */
const catProfileShape = {
  campusCode: enumOf(CAMPUS_CODES, '校区取值不合法'),
  name: z
    .string()
    .trim()
    .min(1, '昵称至少 1 个字')
    .max(24, '昵称最多 24 个字')
    .optional(),
  // 这四项是"能确定就选、不能确定就留空"的字段，全部给默认值。
  // 否则用 curl 直调接口时少传一个花色就整单被拒，而用户实际也不知道花色该填什么。
  sex: enumOf(SEXES, '性别取值不合法').default('UNKNOWN'),
  coatColor: enumOf(COAT_COLORS, '花色取值不合法').default('OTHER'),
  health: enumOf(HEALTH_STATUSES, '健康状况取值不合法').default('UNKNOWN'),
  temperament: enumOf(TEMPERAMENTS, '性格取值不合法').default('UNKNOWN'),
  neutered: z.boolean().default(false),
  earTip: z.boolean().default(false),
  isMissing: z.boolean().default(false),
  isDeceased: z.boolean().default(false),
  activeTime: z.string().trim().max(40, '常出没时间最多 40 个字').optional(),
  description: z.string().trim().max(LIMITS.descriptionMax, '简介最多 500 个字').optional(),
  locationPrivacy: enumOf(LOCATION_PRIVACIES, '位置隐私取值不合法').default('DEFAULT'),
};

/** 一次观测的字段（建档时的首次观测与追加观测共用） */
const observationShape = {
  sightedAt: sightedAtSchema,
  note: z.string().trim().max(LIMITS.noteMax, '备注最多 500 个字').optional(),
  lat: latitudeSchema,
  lng: longitudeSchema,
  observedHealth: enumOf(HEALTH_STATUSES, '健康状况取值不合法').optional(),
  observedNeutered: z.boolean().optional(),
  observedEarTip: z.boolean().optional(),
  mediaIds: mediaIdsSchema,
};

/**
 * 新建档案：档案字段 + 首次观测（照片、时间、坐标）一次提交。
 *
 * 为什么合成一个请求：新猫建档和第一条观测必须原子成功，否则会出现
 * 「有档案没观测」的鬼数据，档案页时间线是空的。
 */
export const createCatSchema = z
  .object({ ...catProfileShape, ...observationShape })
  .refine((v) => !(v.isMissing && v.isDeceased), {
    message: '不能同时标记「失踪」和「已故」',
    path: ['isMissing'],
  });

export type CreateCatInput = z.input<typeof createCatSchema>;
export type CreateCatPayload = z.output<typeof createCatSchema>;

/** 追加观测：只提交这次看到的内容，档案字段不在这里改 */
export const createSightingSchema = z.object({ ...observationShape });

export type CreateSightingInput = z.input<typeof createSightingSchema>;
export type CreateSightingPayload = z.output<typeof createSightingSchema>;

/**
 * 编辑档案：所有字段可选，但至少要改一项。
 *
 * 注意 lat/lng 也允许改——用户第一次选点选歪了（点到了河对岸），
 * 不该逼他删档重建；改了坐标同样会回到待审核。
 */
export const updateCatSchema = z
  .object({
    ...catProfileShape,
    lat: latitudeSchema.optional(),
    lng: longitudeSchema.optional(),
  })
  .partial()
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    message: 'lat 与 lng 必须同时提供',
    path: ['lat'],
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: '没有需要更新的字段',
  });

export type UpdateCatInput = z.input<typeof updateCatSchema>;
export type UpdateCatPayload = z.output<typeof updateCatSchema>;

/** 编辑观测：备注、时间、坐标、观测到的状态、照片都可以改 */
export const updateSightingSchema = z
  .object({
    sightedAt: sightedAtSchema.optional(),
    note: z.string().trim().max(LIMITS.noteMax, '备注最多 500 个字').optional(),
    lat: latitudeSchema.optional(),
    lng: longitudeSchema.optional(),
    observedHealth: enumOf(HEALTH_STATUSES, '健康状况取值不合法').optional(),
    observedNeutered: z.boolean().optional(),
    observedEarTip: z.boolean().optional(),
    mediaIds: z.array(uuidSchema).max(LIMITS.maxImagesPerSighting).optional(),
  })
  .refine((v) => (v.lat === undefined) === (v.lng === undefined), {
    message: 'lat 与 lng 必须同时提供',
    path: ['lat'],
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: '没有需要更新的字段',
  });

export type UpdateSightingInput = z.input<typeof updateSightingSchema>;
export type UpdateSightingPayload = z.output<typeof updateSightingSchema>;

/** 观测 id 路径参数 */
export const sightingIdParamSchema = z.object({ id: uuidSchema });
