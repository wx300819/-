import { describe, expect, it } from 'vitest';
import { CAMPUS_BY_CODE, CAMPUS_META, CAT_STATUS_META, LIMITS, DEFAULT_MAP_VIEW } from '../src/constants';
import { CAMPUS_CODES, CAT_STATUSES, enumValues } from '../src/enums';

describe('校区常量', () => {
  it('六个校区齐全且 code 唯一', () => {
    const codes = enumValues(CAMPUS_CODES);
    expect(codes).toHaveLength(6);
    expect(new Set(codes).size).toBe(6);
    for (const code of codes) {
      expect(CAMPUS_BY_CODE[code]).toBeDefined();
      expect(CAMPUS_BY_CODE[code].name.length).toBeGreaterThan(0);
    }
  });

  it('每个校区都有元信息', () => {
    expect(Object.keys(CAMPUS_META)).toHaveLength(6);
  });
});

describe('状态配色', () => {
  it('每种地图状态都有 label 与颜色', () => {
    for (const status of enumValues(CAT_STATUSES)) {
      const meta = CAT_STATUS_META[status];
      expect(meta.label.length).toBeGreaterThan(0);
      expect(meta.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });
});

describe('默认地图视野', () => {
  it('落在长沙市范围内（防止坐标写反或落到海里）', () => {
    expect(DEFAULT_MAP_VIEW.lat).toBeGreaterThan(27.5);
    expect(DEFAULT_MAP_VIEW.lat).toBeLessThan(29);
    expect(DEFAULT_MAP_VIEW.lng).toBeGreaterThan(112);
    expect(DEFAULT_MAP_VIEW.lng).toBeLessThan(114);
  });
});

describe('上限配置', () => {
  it('图片数量与需求一致（1~9 张）', () => {
    expect(LIMITS.maxImagesPerSighting).toBe(9);
    expect(LIMITS.fuzzyRadiusMinM).toBeLessThan(LIMITS.fuzzyRadiusMaxM);
  });
});
