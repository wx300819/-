import { describe, expect, it } from 'vitest';
import {
  adminStatsQuerySchema,
  adminUsersQuerySchema,
  batchReviewSchema,
  notificationListQuerySchema,
  resolveReportSchema,
  reviewQueueQuerySchema,
} from '../src/schemas/admin';
import { LIMITS } from '../src/constants';

describe('reviewQueueQuerySchema', () => {
  it('默认看待审、第 1 页', () => {
    const parsed = reviewQueueQuerySchema.parse({});
    expect(parsed.status).toBe('PENDING');
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(LIMITS.pageSizeDefault);
  });

  it('可以按校区过滤，非法校区码被拒绝', () => {
    expect(reviewQueueQuerySchema.parse({ campusCode: 'MAIN' }).campusCode).toBe('MAIN');
    expect(reviewQueueQuerySchema.safeParse({ campusCode: 'NOPE' }).success).toBe(false);
  });
});

describe('batchReviewSchema', () => {
  const ids = ['11111111-1111-4111-8111-111111111111'];

  it('通过不需要理由', () => {
    expect(batchReviewSchema.safeParse({ ids, action: 'APPROVE' }).success).toBe(true);
  });

  it('驳回、下架必须填理由', () => {
    // 作者在通知里能看到这句话，所以不能留空
    expect(batchReviewSchema.safeParse({ ids, action: 'REJECT' }).success).toBe(false);
    expect(batchReviewSchema.safeParse({ ids, action: 'HIDE', reason: '   ' }).success).toBe(false);
    expect(batchReviewSchema.safeParse({ ids, action: 'REJECT', reason: '重复档案' }).success).toBe(
      true,
    );
  });

  it('至少选一条，且不能超过批量上限', () => {
    expect(batchReviewSchema.safeParse({ ids: [], action: 'APPROVE' }).success).toBe(false);

    const tooMany = Array.from({ length: LIMITS.reviewBatchMax + 1 }, (_, i) =>
      `11111111-1111-4111-8111-${String(i).padStart(12, '0')}`,
    );
    expect(batchReviewSchema.safeParse({ ids: tooMany, action: 'APPROVE' }).success).toBe(false);

    const justEnough = tooMany.slice(0, LIMITS.reviewBatchMax);
    expect(batchReviewSchema.safeParse({ ids: justEnough, action: 'APPROVE' }).success).toBe(true);
  });

  it('id 必须是 uuid，理由不能超长', () => {
    expect(batchReviewSchema.safeParse({ ids: ['not-a-uuid'], action: 'APPROVE' }).success).toBe(
      false,
    );
    expect(
      batchReviewSchema.safeParse({
        ids,
        action: 'REJECT',
        reason: 'x'.repeat(LIMITS.reviewReasonMax + 1),
      }).success,
    ).toBe(false);
  });

  it('未知 action 被拒绝', () => {
    expect(batchReviewSchema.safeParse({ ids, action: 'DELETE' }).success).toBe(false);
  });
});

describe('adminUsersQuerySchema', () => {
  it('空查询合法，搜索词会 trim', () => {
    expect(adminUsersQuerySchema.parse({})).toMatchObject({ page: 1 });
    expect(adminUsersQuerySchema.parse({ q: '  橘子  ' }).q).toBe('橘子');
  });

  it('角色与状态只接受枚举值', () => {
    expect(adminUsersQuerySchema.safeParse({ role: 'ADMIN' }).success).toBe(true);
    expect(adminUsersQuerySchema.safeParse({ status: 'BANNED' }).success).toBe(true);
    expect(adminUsersQuerySchema.safeParse({ role: 'ROOT' }).success).toBe(false);
    expect(adminUsersQuerySchema.safeParse({ status: 'WHATEVER' }).success).toBe(false);
  });
});

describe('adminStatsQuerySchema', () => {
  it('默认看 30 天，字符串会被转成数字', () => {
    expect(adminStatsQuerySchema.parse({}).days).toBe(30);
    expect(adminStatsQuerySchema.parse({ days: '7' }).days).toBe(7);
  });

  it('0 天和 366 天都不合理', () => {
    expect(adminStatsQuerySchema.safeParse({ days: '0' }).success).toBe(false);
    expect(adminStatsQuerySchema.safeParse({ days: '366' }).success).toBe(false);
  });
});

describe('notificationListQuerySchema', () => {
  it('unreadOnly 的字符串形式都能正确转换', () => {
    expect(notificationListQuerySchema.parse({}).unreadOnly).toBe(false);
    expect(notificationListQuerySchema.parse({ unreadOnly: '1' }).unreadOnly).toBe(true);
    expect(notificationListQuerySchema.parse({ unreadOnly: 'true' }).unreadOnly).toBe(true);
    expect(notificationListQuerySchema.parse({ unreadOnly: '0' }).unreadOnly).toBe(false);
  });
});

describe('resolveReportSchema', () => {
  it('处理结果不能还是 PENDING', () => {
    expect(resolveReportSchema.safeParse({ status: 'PENDING' }).success).toBe(false);
    expect(resolveReportSchema.safeParse({ status: 'RESOLVED', note: '已下架' }).success).toBe(true);
  });
});
