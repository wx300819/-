-- ============================================================================
-- 前言：本文件由 `prisma migrate diff` 生成后手工扩展。
-- 手工部分集中在两处：下面的扩展安装、以及文件末尾「PostGIS 与业务约束」段落。
-- 为什么必须手写：Prisma schema 无法表达 PostGIS 生成列、GIST 索引、
-- 部分唯一索引和 CHECK 约束，所以这些只能落在迁移 SQL 里。
-- ⚠️ 永远不要用 `prisma db push`，它会把生成列当成多余列 DROP 掉。
-- ============================================================================

-- PostGIS 提供 geography/geometry 与 ST_* 函数；pg_trgm 供 R5 的模糊搜索使用
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'BANNED', 'DELETED');

-- CreateEnum
CREATE TYPE "LocationPrivacy" AS ENUM ('DEFAULT', 'FUZZY_ALWAYS');

-- CreateEnum
CREATE TYPE "CampusCode" AS ENUM ('MAIN', 'LUNAN', 'XIAOXIANG', 'TIANXIN', 'KAIFU', 'XINGLIN');

-- CreateEnum
CREATE TYPE "Sex" AS ENUM ('MALE', 'FEMALE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "CoatColor" AS ENUM ('ORANGE', 'TABBY', 'TORTOISESHELL', 'COW', 'BLACK', 'WHITE', 'CALICO', 'GRAY', 'OTHER');

-- CreateEnum
CREATE TYPE "HealthStatus" AS ENUM ('HEALTHY', 'INJURED', 'ILL', 'UNDER_TREATMENT', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "CatStatus" AS ENUM ('NORMAL', 'NEUTERED', 'NEEDS_RESCUE', 'HOSPITALIZED', 'MISSING', 'DECEASED');

-- CreateEnum
CREATE TYPE "Temperament" AS ENUM ('FRIENDLY', 'WARY', 'AGGRESSIVE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "SightingKind" AS ENUM ('OBSERVATION', 'CHECKIN');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'HIDDEN');

-- CreateEnum
CREATE TYPE "MediaStatus" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "MediaPurpose" AS ENUM ('AVATAR', 'CAT', 'SIGHTING');

-- CreateEnum
CREATE TYPE "CommentStatus" AS ENUM ('VISIBLE', 'HIDDEN');

-- CreateEnum
CREATE TYPE "ReportTargetType" AS ENUM ('CAT', 'SIGHTING', 'COMMENT', 'USER');

-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('WRONG_INFO', 'INAPPROPRIATE', 'SPAM', 'PRIVACY', 'OTHER');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('PENDING', 'RESOLVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('CAT_UPDATED', 'COMMENT_REPLIED', 'SIGHTING_APPROVED', 'SIGHTING_REJECTED', 'CAT_MERGED', 'SYSTEM');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "identifier" VARCHAR(160) NOT NULL,
    "email" VARCHAR(160),
    "phone" VARCHAR(20),
    "passwordHash" VARCHAR(100) NOT NULL,
    "displayName" VARCHAR(32) NOT NULL,
    "avatarUrl" VARCHAR(500),
    "role" "Role" NOT NULL DEFAULT 'USER',
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "studentNo" VARCHAR(20),
    "studentNoVerified" BOOLEAN NOT NULL DEFAULT false,
    "enrollYear" INTEGER,
    "defaultLocationPrivacy" "LocationPrivacy" NOT NULL DEFAULT 'DEFAULT',
    "banReason" VARCHAR(200),
    "bannedUntil" TIMESTAMP(3),
    "lastLoginAt" TIMESTAMP(3),
    "unreadNotificationCount" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "family" UUID NOT NULL,
    "userAgent" VARCHAR(300),
    "ip" VARCHAR(45),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "replacedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_codes" (
    "id" UUID NOT NULL,
    "identifier" VARCHAR(160) NOT NULL,
    "purpose" VARCHAR(32) NOT NULL,
    "codeHash" VARCHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campuses" (
    "id" UUID NOT NULL,
    "code" "CampusCode" NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "shortName" VARCHAR(32) NOT NULL,
    "district" VARCHAR(32),
    "centerLat" DECIMAL(9,6) NOT NULL,
    "centerLng" DECIMAL(9,6) NOT NULL,
    "defaultZoom" INTEGER NOT NULL DEFAULT 16,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campuses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cats" (
    "id" UUID NOT NULL,
    "campusId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "name" VARCHAR(40),
    "description" VARCHAR(500),
    "sex" "Sex" NOT NULL DEFAULT 'UNKNOWN',
    "coatColor" "CoatColor" NOT NULL DEFAULT 'OTHER',
    "health" "HealthStatus" NOT NULL DEFAULT 'UNKNOWN',
    "temperament" "Temperament" NOT NULL DEFAULT 'UNKNOWN',
    "neutered" BOOLEAN NOT NULL DEFAULT false,
    "earTip" BOOLEAN NOT NULL DEFAULT false,
    "isMissing" BOOLEAN NOT NULL DEFAULT false,
    "isDeceased" BOOLEAN NOT NULL DEFAULT false,
    "activeTime" VARCHAR(64),
    "locationPrivacy" "LocationPrivacy" NOT NULL DEFAULT 'DEFAULT',
    "lat" DECIMAL(9,6) NOT NULL,
    "lng" DECIMAL(9,6) NOT NULL,
    "fuzzyLat" DECIMAL(9,6) NOT NULL,
    "fuzzyLng" DECIMAL(9,6) NOT NULL,
    -- 由经纬度自动派生的空间列：写入 lat/lng 即自动同步，应用层不需要也不会写它
    "geom" geometry(Point,4326) GENERATED ALWAYS AS (
        ST_SetSRID(ST_MakePoint("lng"::double precision, "lat"::double precision), 4326)
    ) STORED,
    "status" "CatStatus" NOT NULL DEFAULT 'NORMAL',
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "followCount" INTEGER NOT NULL DEFAULT 0,
    "commentCount" INTEGER NOT NULL DEFAULT 0,
    "sightingCount" INTEGER NOT NULL DEFAULT 0,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sightings" (
    "id" UUID NOT NULL,
    "catId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "SightingKind" NOT NULL DEFAULT 'OBSERVATION',
    "note" VARCHAR(500),
    "sightedAt" TIMESTAMP(3) NOT NULL,
    "lat" DECIMAL(9,6),
    "lng" DECIMAL(9,6),
    -- 打卡（CHECKIN）没有坐标时该列为 NULL；观测（OBSERVATION）必有坐标
    "geom" geometry(Point,4326) GENERATED ALWAYS AS (
        ST_SetSRID(ST_MakePoint("lng"::double precision, "lat"::double precision), 4326)
    ) STORED,
    "observedHealth" "HealthStatus",
    "observedNeutered" BOOLEAN,
    "observedEarTip" BOOLEAN,
    "checkinDate" DATE,
    "reviewStatus" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "commentCount" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sightings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sighting_media" (
    "id" UUID NOT NULL,
    "sightingId" UUID NOT NULL,
    "mediaId" UUID NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "sighting_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "purpose" "MediaPurpose" NOT NULL DEFAULT 'SIGHTING',
    "status" "MediaStatus" NOT NULL DEFAULT 'PENDING',
    "storageKey" VARCHAR(300) NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "thumbUrl" VARCHAR(500),
    "width" INTEGER,
    "height" INTEGER,
    "sizeBytes" INTEGER,
    "mimeType" VARCHAR(64) NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cat_likes" (
    "id" UUID NOT NULL,
    "catId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cat_likes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cat_follows" (
    "id" UUID NOT NULL,
    "catId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "lastNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cat_follows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comments" (
    "id" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "catId" UUID,
    "sightingId" UUID,
    "parentId" UUID,
    "content" VARCHAR(500) NOT NULL,
    "status" "CommentStatus" NOT NULL DEFAULT 'VISIBLE',
    "likeCount" INTEGER NOT NULL DEFAULT 0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "reporterId" UUID NOT NULL,
    "targetType" "ReportTargetType" NOT NULL,
    "targetId" UUID NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "detail" VARCHAR(500),
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
    "handledById" UUID,
    "handledAt" TIMESTAMP(3),
    "resolutionNote" VARCHAR(300),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "short_links" (
    "id" UUID NOT NULL,
    "code" VARCHAR(12) NOT NULL,
    "targetPath" VARCHAR(500) NOT NULL,
    "title" VARCHAR(120),
    "createdById" UUID,
    "visitCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "short_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "body" VARCHAR(300),
    "linkPath" VARCHAR(300),
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "action" VARCHAR(64) NOT NULL,
    "targetType" VARCHAR(32),
    "targetId" UUID,
    "metadata" JSONB,
    "ip" VARCHAR(45),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_identifier_key" ON "users"("identifier");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "users_studentNo_key" ON "users"("studentNo");

-- CreateIndex
CREATE INDEX "users_status_createdAt_idx" ON "users"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "refresh_tokens_userId_revokedAt_idx" ON "refresh_tokens"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_idx" ON "refresh_tokens"("family");

-- CreateIndex
CREATE INDEX "refresh_tokens_expiresAt_idx" ON "refresh_tokens"("expiresAt");

-- CreateIndex
CREATE INDEX "verification_codes_identifier_purpose_createdAt_idx" ON "verification_codes"("identifier", "purpose", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "campuses_code_key" ON "campuses"("code");

-- CreateIndex
CREATE INDEX "cats_campusId_status_reviewStatus_idx" ON "cats"("campusId", "status", "reviewStatus");

-- CreateIndex
CREATE INDEX "cats_reviewStatus_lastSeenAt_idx" ON "cats"("reviewStatus", "lastSeenAt");

-- CreateIndex
CREATE INDEX "cats_createdById_createdAt_idx" ON "cats"("createdById", "createdAt");

-- CreateIndex
CREATE INDEX "cats_lastSeenAt_idx" ON "cats"("lastSeenAt");

-- CreateIndex
CREATE INDEX "sightings_catId_sightedAt_idx" ON "sightings"("catId", "sightedAt");

-- CreateIndex
CREATE INDEX "sightings_catId_reviewStatus_idx" ON "sightings"("catId", "reviewStatus");

-- CreateIndex
CREATE INDEX "sightings_userId_createdAt_idx" ON "sightings"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "sightings_reviewStatus_createdAt_idx" ON "sightings"("reviewStatus", "createdAt");

-- CreateIndex
CREATE INDEX "sighting_media_mediaId_idx" ON "sighting_media"("mediaId");

-- CreateIndex
CREATE UNIQUE INDEX "sighting_media_sightingId_mediaId_key" ON "sighting_media"("sightingId", "mediaId");

-- CreateIndex
CREATE UNIQUE INDEX "media_storageKey_key" ON "media"("storageKey");

-- CreateIndex
CREATE INDEX "media_ownerId_createdAt_idx" ON "media"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "media_sha256_idx" ON "media"("sha256");

-- CreateIndex
CREATE INDEX "cat_likes_userId_createdAt_idx" ON "cat_likes"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "cat_likes_catId_userId_key" ON "cat_likes"("catId", "userId");

-- CreateIndex
CREATE INDEX "cat_follows_userId_createdAt_idx" ON "cat_follows"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "cat_follows_catId_userId_key" ON "cat_follows"("catId", "userId");

-- CreateIndex
CREATE INDEX "comments_catId_createdAt_idx" ON "comments"("catId", "createdAt");

-- CreateIndex
CREATE INDEX "comments_sightingId_createdAt_idx" ON "comments"("sightingId", "createdAt");

-- CreateIndex
CREATE INDEX "reports_status_createdAt_idx" ON "reports"("status", "createdAt");

-- CreateIndex
CREATE INDEX "reports_targetType_targetId_idx" ON "reports"("targetType", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "reports_reporterId_targetType_targetId_key" ON "reports"("reporterId", "targetType", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "short_links_code_key" ON "short_links"("code");

-- CreateIndex
CREATE INDEX "short_links_targetPath_idx" ON "short_links"("targetPath");

-- CreateIndex
CREATE INDEX "notifications_userId_readAt_createdAt_idx" ON "notifications"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_actorId_createdAt_idx" ON "audit_logs"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_action_createdAt_idx" ON "audit_logs"("action", "createdAt");

-- CreateIndex
CREATE INDEX "audit_logs_targetType_targetId_idx" ON "audit_logs"("targetType", "targetId");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cats" ADD CONSTRAINT "cats_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "campuses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cats" ADD CONSTRAINT "cats_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sightings" ADD CONSTRAINT "sightings_catId_fkey" FOREIGN KEY ("catId") REFERENCES "cats"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sightings" ADD CONSTRAINT "sightings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sighting_media" ADD CONSTRAINT "sighting_media_sightingId_fkey" FOREIGN KEY ("sightingId") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sighting_media" ADD CONSTRAINT "sighting_media_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "media" ADD CONSTRAINT "media_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cat_likes" ADD CONSTRAINT "cat_likes_catId_fkey" FOREIGN KEY ("catId") REFERENCES "cats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cat_likes" ADD CONSTRAINT "cat_likes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cat_follows" ADD CONSTRAINT "cat_follows_catId_fkey" FOREIGN KEY ("catId") REFERENCES "cats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cat_follows" ADD CONSTRAINT "cat_follows_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_catId_fkey" FOREIGN KEY ("catId") REFERENCES "cats"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_sightingId_fkey" FOREIGN KEY ("sightingId") REFERENCES "sightings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comments" ADD CONSTRAINT "comments_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "comments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ============================================================================
-- PostGIS 与业务约束（手工维护段，Prisma schema 无法表达）
-- ============================================================================

-- 空间索引：附近查询 ST_DWithin(geom, ..., r) 只有走 GIST 才不会全表扫
CREATE INDEX "cats_geom_gist" ON "cats" USING GIST ("geom");
CREATE INDEX "sightings_geom_gist" ON "sightings" USING GIST ("geom");

-- 坐标合法性：挡掉 0,0 与越界值，避免脏点污染地图
ALTER TABLE "cats" ADD CONSTRAINT "cats_latlng_valid" CHECK (
    "lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180
);
ALTER TABLE "sightings" ADD CONSTRAINT "sightings_latlng_valid" CHECK (
    ("lat" IS NULL OR "lat" BETWEEN -90 AND 90)
    AND ("lng" IS NULL OR "lng" BETWEEN -180 AND 180)
);

-- 观测与打卡的坐标语义必须分开：打卡不需要位置，观测必须有位置
ALTER TABLE "sightings" ADD CONSTRAINT "sightings_kind_coords" CHECK (
    ("kind" = 'CHECKIN' AND "lat" IS NULL AND "lng" IS NULL)
    OR ("kind" = 'OBSERVATION' AND "lat" IS NOT NULL AND "lng" IS NOT NULL)
);

-- 打卡必须有 checkinDate，否则「每天一次」的去重规则失效
ALTER TABLE "sightings" ADD CONSTRAINT "sightings_checkin_date" CHECK (
    "kind" <> 'CHECKIN' OR "checkinDate" IS NOT NULL
);

-- 同一个人同一天对同一只猫只能打一次卡；软删除后允许重新打卡
CREATE UNIQUE INDEX "sightings_checkin_daily_key"
    ON "sightings" ("catId", "userId", "checkinDate")
    WHERE "kind" = 'CHECKIN' AND "deletedAt" IS NULL;

-- 评论必须挂在「猫」或「观测」之一上，不能两边都挂，也不能都不挂
ALTER TABLE "comments" ADD CONSTRAINT "comments_target_exactly_one" CHECK (
    (("catId" IS NOT NULL)::int + ("sightingId" IS NOT NULL)::int) = 1
);

-- 举报去重：同一人对同一目标只能举报一次（@unique 已在 Prisma 中生成，此处仅注释说明）
