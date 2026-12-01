import { describe, expect, it } from 'vitest';
import {
  adminReportQuerySchema,
  commentCreateSchema,
  reportCreateSchema,
  shortCodeParamSchema,
  shortLinkCreateSchema,
} from '../src/schemas/interaction';
import { uuidSchema } from '../src/schemas/common';

const catId = '3f0b0f9e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

describe('commentCreateSchema', () => {
  it('接受一条普通评论', () => {
    const result = commentCreateSchema.safeParse({ content: '今天也看到它了！' });
    expect(result.success).toBe(true);
  });

  it('内容首尾空白会被去掉', () => {
    const result = commentCreateSchema.parse({ content: '  好可爱  ' });
    expect(result.content).toBe('好可爱');
  });

  it('空内容 / 纯空白被拒绝', () => {
    expect(commentCreateSchema.safeParse({ content: '' }).success).toBe(false);
    expect(commentCreateSchema.safeParse({ content: '   ' }).success).toBe(false);
  });

  it('超过 500 字被拒绝', () => {
    expect(commentCreateSchema.safeParse({ content: '喵'.repeat(501) }).success).toBe(false);
    expect(commentCreateSchema.safeParse({ content: '喵'.repeat(500) }).success).toBe(true);
  });

  it('parentId 可以是合法 uuid，也可以是 null', () => {
    expect(commentCreateSchema.safeParse({ content: '回复', parentId: catId }).success).toBe(true);
    expect(commentCreateSchema.safeParse({ content: '回复', parentId: null }).success).toBe(true);
    expect(commentCreateSchema.safeParse({ content: '回复', parentId: 'not-uuid' }).success).toBe(false);
  });
});

describe('reportCreateSchema', () => {
  it('接受最小的合法举报', () => {
    const result = reportCreateSchema.safeParse({
      targetType: 'CAT',
      targetId: catId,
      reason: 'WRONG_INFO',
    });
    expect(result.success).toBe(true);
  });

  it('targetType / reason 必须是枚举内取值', () => {
    expect(
      reportCreateSchema.safeParse({ targetType: 'PHOTO', targetId: catId, reason: 'WRONG_INFO' }).success,
    ).toBe(false);
    expect(
      reportCreateSchema.safeParse({ targetType: 'CAT', targetId: catId, reason: 'UGLY' }).success,
    ).toBe(false);
  });

  it('补充说明最多 300 字', () => {
    expect(
      reportCreateSchema.safeParse({
        targetType: 'CAT',
        targetId: catId,
        reason: 'OTHER',
        detail: '喵'.repeat(301),
      }).success,
    ).toBe(false);
    expect(
      reportCreateSchema.safeParse({
        targetType: 'CAT',
        targetId: catId,
        reason: 'OTHER',
        detail: '喵'.repeat(300),
      }).success,
    ).toBe(true);
  });

  it('targetId 必须是 uuid', () => {
    expect(
      reportCreateSchema.safeParse({ targetType: 'CAT', targetId: '123', reason: 'SPAM' }).success,
    ).toBe(false);
    expect(uuidSchema.safeParse(catId).success).toBe(true);
  });
});

describe('shortLinkCreateSchema', () => {
  it('接受站内路径', () => {
    expect(shortLinkCreateSchema.safeParse({ targetPath: '/cats/' + catId }).success).toBe(true);
  });

  it('必须 / 开头', () => {
    expect(shortLinkCreateSchema.safeParse({ targetPath: 'cats/1' }).success).toBe(false);
  });

  it('拒绝 // 开头（协议相对 URL 会变成开放跳转）', () => {
    expect(shortLinkCreateSchema.safeParse({ targetPath: '//evil.example.com' }).success).toBe(false);
  });

  it('拒绝绝对 URL', () => {
    expect(shortLinkCreateSchema.safeParse({ targetPath: 'https://evil.example.com' }).success).toBe(
      false,
    );
  });
});

describe('shortCodeParamSchema', () => {
  it('接受小写字母数字组合', () => {
    expect(shortCodeParamSchema.safeParse({ code: 'ab3k9xy' }).success).toBe(true);
  });

  it('拒绝大写、过短、过长、特殊字符', () => {
    expect(shortCodeParamSchema.safeParse({ code: 'AB3K9XY' }).success).toBe(false);
    expect(shortCodeParamSchema.safeParse({ code: 'abc' }).success).toBe(false);
    expect(shortCodeParamSchema.safeParse({ code: 'abcdefghijklm' }).success).toBe(false);
    expect(shortCodeParamSchema.safeParse({ code: 'ab-3k9' }).success).toBe(false);
  });
});

describe('adminReportQuerySchema', () => {
  it('不传参数时给默认分页', () => {
    const query = adminReportQuerySchema.parse({});
    expect(query.page).toBe(1);
    expect(query.pageSize).toBe(20);
  });

  it('status 只接受三种状态', () => {
    expect(adminReportQuerySchema.safeParse({ status: 'PENDING' }).success).toBe(true);
    expect(adminReportQuerySchema.safeParse({ status: 'RESOLVED' }).success).toBe(true);
    expect(adminReportQuerySchema.safeParse({ status: 'DISMISSED' }).success).toBe(true);
    expect(adminReportQuerySchema.safeParse({ status: 'REJECTED' }).success).toBe(false);
  });
});
