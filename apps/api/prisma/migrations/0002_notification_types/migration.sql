-- R5：审核通知需要区分「猫档案」与「观测」两种对象。
-- Postgres 12+ 允许在事务里 ALTER TYPE ... ADD VALUE，只要同一个事务里不使用新值；
-- 这里只加值，不改动已有数据，向前兼容。
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CAT_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CAT_REJECTED';
