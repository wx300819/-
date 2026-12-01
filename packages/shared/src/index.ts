/**
 * @catmap/shared —— 前后端共享的唯一事实来源
 *
 * 为什么要有这个包：枚举、上限、派生规则、校验 schema 如果前后端各写一份，
 * 三个月后必然出现「前端限制 8 张图、后端限制 9 张」这种事故。
 */
export * from './enums';
export * from './constants';
export * from './derive';
export * from './error-codes';
export * from './types';
export * from './schemas';
