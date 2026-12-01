import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';

/**
 * 这些用例不需要数据库：只验证「路由挂载 / 响应包统一 / 参数校验 / 404 兜底」
 * 这条骨架是否成立。真正要访问数据库的路径在 docker compose 起库后再手工联调。
 */
const app = createApp();

describe('应用骨架', () => {
  it('GET /api/v1/config 返回统一成功包，且带上运行期配置', async () => {
    const res = await request(app).get('/api/v1/config').expect(200);

    expect(res.body.ok).toBe(true);
    expect(typeof res.body.requestId).toBe('string');
    expect(res.body.data.autoApprove).toEqual({
      cat: expect.any(Boolean),
      sighting: expect.any(Boolean),
      checkin: expect.any(Boolean),
    });
    expect(res.body.data.maxImages).toBe(9);
    expect(res.body.data.fuzzyRadiusM).toBe(100);
  });

  it('响应头里带 x-request-id，方便前后端对日志', async () => {
    const res = await request(app).get('/api/v1/config').expect(200);
    expect(res.headers['x-request-id']).toMatch(/[0-9a-f-]{8,}/i);
  });

  it('未知路由返回统一失败包而不是 HTML', async () => {
    const res = await request(app).get('/api/v1/definitely-not-here').expect(404);
    expect(res.body.ok).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('注册参数不合法时在触碰数据库前就返回 400 与字段级错误', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ identifier: 'not-an-identifier', password: 'short', displayName: '' })
      .expect(400);

    expect(res.body.ok).toBe(false);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    // 字段级错误供前端直接标注到输入框
    expect(Object.keys(res.body.error.fields ?? {}).length).toBeGreaterThan(0);
  });

  it('请求体不是合法 JSON 时返回 400 而不是 500', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"identifier": ')
      .expect(400);

    expect(res.body.ok).toBe(false);
  });
});
