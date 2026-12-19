import { describe, expect, it } from 'vitest';
import { describeImagesSettled, imageBlockForTurn, joinImageDescriptions, DESCRIBE_CONCURRENCY } from '@/utils/visionIntake';
import type { Settings } from '@/types';

const settings = {} as Settings;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('describeImagesSettled：逐张转述、允许个别失败', () => {
  it('全部成功：按原顺序给回', async () => {
    const out = await describeImagesSettled(['a', 'b', 'c'], settings, undefined, {
      describe: async (u) => { await sleep(u === 'a' ? 20 : 1); return `读到 ${u}`; },
    });
    expect(out).toEqual([{ ok: true, text: '读到 a' }, { ok: true, text: '读到 b' }, { ok: true, text: '读到 c' }]);
  });

  it('个别失败不连累别的：失败的带上原因', async () => {
    const out = await describeImagesSettled(['a', 'b', 'c'], settings, undefined, {
      describe: async (u) => { if (u === 'b') throw new Error('请求超时'); return `读到 ${u}`; },
    });
    expect(out[0]).toEqual({ ok: true, text: '读到 a' });
    expect(out[1]).toEqual({ ok: false, error: '请求超时' });
    expect(out[2]).toEqual({ ok: true, text: '读到 c' });
  });

  it('读回来是空的也算没读出来', async () => {
    const out = await describeImagesSettled(['a'], settings, undefined, { describe: async () => '   ' });
    expect(out[0].ok).toBe(false);
  });

  it(`同时在路上的不超过 ${DESCRIBE_CONCURRENCY} 张`, async () => {
    let live = 0;
    let peak = 0;
    const out = await describeImagesSettled(['1', '2', '3', '4', '5', '6'], settings, undefined, {
      describe: async (u) => { live += 1; peak = Math.max(peak, live); await sleep(8); live -= 1; return u; },
    });
    expect(peak).toBeLessThanOrEqual(DESCRIBE_CONCURRENCY);
    expect(peak).toBeGreaterThan(1);
    expect(out.every((r) => r.ok)).toBe(true);
  });

  it('每读完一张回调一次（成功失败都算）', async () => {
    let beats = 0;
    await describeImagesSettled(['a', 'b', 'c', 'd'], settings, undefined, {
      describe: async (u) => { if (u === 'c') throw new Error('x'); return u; },
      onEach: () => { beats += 1; },
    });
    expect(beats).toBe(4);
  });

  it('没配视觉档：整批直接抛（调用方如实告诉模型没看到图）', async () => {
    await expect(describeImagesSettled(['a'], settings)).rejects.toThrow(/视觉/);
  });

  it('空列表：空结果', async () => {
    expect(await describeImagesSettled([], settings, undefined, { describe: async (u) => u })).toEqual([]);
  });
});

describe('imageBlockForTurn：转述并进当轮消息的那一段', () => {
  it('一张、读出来了：不标号', () => {
    const b = imageBlockForTurn(['一张超市小票，合计 38.5 元']);
    expect(b).toBe('【随消息附上的图片，以下是视觉模型的转述】\n一张超市小票，合计 38.5 元');
  });

  it('多张、都读出来了：逐张标号', () => {
    const b = imageBlockForTurn(['课表', '小票', '聊天截图']);
    expect(b).toContain('图1：课表');
    expect(b).toContain('图2：小票');
    expect(b).toContain('图3：聊天截图');
    expect(b).not.toContain('没读出来');
  });

  it('一张都没读出来：告诉模型没看到图，带上原因', () => {
    const b = imageBlockForTurn(['', ''], '请求超时');
    expect(b).toContain('发了 2 张图片');
    expect(b).toContain('请求超时');
    expect(b).toContain('你没有看到图片内容');
    expect(b).not.toContain('图1：');
  });

  it('读出来一部分：读到的照列，没读到的点名', () => {
    const b = imageBlockForTurn(['课表', '', '聊天截图', ''], '429 Too Many Requests');
    expect(b).toContain('发了 4 张图片');
    expect(b).toContain('第 2、4 张没读出来');
    expect(b).toContain('429');
    expect(b).toContain('图1：课表');
    expect(b).toContain('图2：（这一张没读出来）');
    expect(b).toContain('图3：聊天截图');
    expect(b).toContain('别装作看过');
  });

  it('只差一张时用「那一张」', () => {
    expect(imageBlockForTurn(['课表', ''])).toContain('那一张你没有看到');
    expect(imageBlockForTurn(['', '课表', ''])).toContain('那几张你没有看到');
  });

  it('没有图：空串', () => {
    expect(imageBlockForTurn([])).toBe('');
  });
});

describe('joinImageDescriptions', () => {
  it('多张按原来的序号标（空的跳过、序号不重排）', () => {
    expect(joinImageDescriptions(['甲', '', '丙'])).toBe('图1：甲\n图3：丙');
  });
  it('只有一张不标号', () => {
    expect(joinImageDescriptions(['甲'])).toBe('甲');
  });
});
