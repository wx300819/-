-- 0004：审核理由落库
--
-- R5 的批量审核只把理由写进了通知正文和审计日志，作者在「我的标记」里
-- 看不到为什么被驳回。这里补一列存最近一次的审核说明：
--   * 驳回 / 下架时写入管理员填的理由；
--   * 重新通过时清空（旧理由不该跟着一条已经合格的内容）。
ALTER TABLE "cats" ADD COLUMN "reviewNote" VARCHAR(300);
ALTER TABLE "sightings" ADD COLUMN "reviewNote" VARCHAR(300);
