-- 首次初始化数据库时执行（仅当 pgdata 为空）。
-- postgis 扩展由 postgis/postgis 镜像自带，这里统一显式创建，保证 migrations 之外也一致。
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- 模糊搜索（中文比 to_tsvector 好用）
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()

-- 确认版本，便于排查
DO $$
BEGIN
  RAISE NOTICE 'PostGIS version: %', postgis_version();
END $$;
