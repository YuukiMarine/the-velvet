/**
 * 年度简报（喂给角色写信的素材）的口径（第 38 批 c）：
 * 年中才来的客人不被写成缺席、例行打卡不刷屏逐月亮点、月手记不再只取单数月。
 * buildSummaryBrief 直接读库：这里把 @/db 换成内存表。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tables = vi.hoisted(() => ({ rows: {} as Record<string, unknown[]> }));
vi.mock('@/db', () => ({
  db: new Proxy({}, { get: (_t, name: string) => ({ toArray: async () => tables.rows[name] ?? [] }) }),
}));

import type { Activity, Attribute, PeriodSummary, Settings } from '@/types';
import { buildSummaryBrief } from '@/utils/summaryAI';

const settings = {
  attributeNames: { knowledge: '知识', guts: '勇气', dexterity: '灵巧', kindness: '体贴', charm: '魅力' },
  summaryIncludeSpecial: false,
} as unknown as Settings;
const attributes = [] as Attribute[];

let seq = 0;
function act(date: Date, description: string, o: Partial<Activity> & { pts?: Partial<Activity['pointsAwarded']> } = {}): Activity {
  const { pts, ...rest } = o;
  return {
    id: `a${++seq}`, userId: 'u', date, description,
    pointsAwarded: { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0, ...pts },
    method: 'local', ...rest,
  };
}
const NOW = new Date(2026, 11, 24, 12, 0, 0);
const annual = () => buildSummaryBrief({ period: 'year', startDate: '2026-01-01', endDate: '2026-12-31', settings, attributes, presetId: 'igor', now: NOW });

beforeEach(() => { tables.rows = {}; });

describe('年度简报：年中才开始用的客人', () => {
  it('从第一条记录那天算起，之前的月份不列、不算空白', async () => {
    tables.rows.activities = Array.from({ length: 71 }, (_x, i) => act(new Date(2026, 8, 10 + i, 9, 0, 7), `第 ${i + 1} 天`));
    const { text } = await annual();
    expect(text).toContain('9月10日才开始在这里记录');
    expect(text).not.toMatch(/- 1月：/);
    expect(text).not.toMatch(/- 8月：/);
    expect(text).toMatch(/- 9月：21 条/);
    expect(text).toContain('有记录的日子 71/106');
    expect(text).not.toContain('1/1～9/9');
    // 71 天连着记完之后空了 35 天（11/20～12/24），这段空白是真的
    expect(text).toContain('最长的一段空白是 11/20～12/24（35 天）');
    // 抬头的「第几天」仍按日历算
    expect(text).toContain('到今天是第 358 天');
  });

  it('往年就在用的：照旧从 1 月列起', async () => {
    tables.rows.activities = [act(new Date(2025, 5, 1, 9), '去年的'), act(new Date(2026, 5, 1, 9), '今年的')];
    const { text } = await annual();
    expect(text).not.toContain('才开始在这里记录');
    expect(text).toMatch(/- 1月：0 条/);
    expect(text).toMatch(/- 6月：1 条/);
  });
});

describe('年度简报：亮点', () => {
  it('标了重要的每日待办不再把十二个月的亮点刷成同一句', async () => {
    const daily = Array.from({ length: 300 }, (_x, i) => act(new Date(2026, 0, 1 + i, 21, 0, 7), '完成任务: 背单词', { method: 'todo', important: true, pts: { knowledge: 3 } }));
    const real = [
      act(new Date(2026, 0, 12, 10), '搬进了新家', { important: true, pts: { charm: 2 } }),
      act(new Date(2026, 0, 20, 10), '第一次做了一桌菜', { pts: { dexterity: 4 } }),
      act(new Date(2026, 5, 6, 10), '跑完了半程马拉松', { important: true, pts: { guts: 9 } }),
    ];
    tables.rows.activities = [...daily, ...real];
    const { text } = await annual();
    const jan = text.split('\n').find(l => l.startsWith('- 1月：'))!;
    // 一月的三条亮点里「背单词」最多出现一次，两件真事都在
    expect(jan.match(/完成任务: 背单词/g)?.length ?? 0).toBeLessThanOrEqual(1);
    expect(jan).toContain('搬进了新家');
    expect(jan).toContain('第一次做了一桌菜');
    const jun = text.split('\n').find(l => l.startsWith('- 6月：'))!;
    expect(jun).toContain('跑完了半程马拉松');
    // 「标了重要」只数亲手标的两条，不是三百多条
    expect(text).toContain('这一年亲手标了重要的 2 条');
    expect(text).not.toMatch(/标了重要的 30\d 条/);
  });

  it('回归条目不当亮点，也不算进「走到头的事」', async () => {
    tables.rows.activities = [
      act(new Date(2026, 3, 2, 10), '你时隔 21 天重新叩响了靛蓝色房间的房门，第 1 次回到了更生的旅途上。', { important: true, category: 'return' }),
      act(new Date(2026, 3, 3, 10), '重新开始记录', { pts: { guts: 1 } }),
      act(new Date(2026, 6, 7, 10), '愿望实现：去看一次海', { important: true, category: 'wish_fulfilled' }),
    ];
    const { text } = await annual();
    const apr = text.split('\n').find(l => l.startsWith('- 4月：'))!;
    expect(apr).toContain('重新开始记录');
    expect(apr).not.toContain('叩响');
    expect(text).toContain('走到头的事（愿望实现 / 大事收官 / 倒计时达成）1 件');
    expect(text).not.toContain('亲手标了重要的');
  });

  it('月报：里程碑那一行同样不被例行打卡占满', async () => {
    const daily = Array.from({ length: 20 }, (_x, i) => act(new Date(2026, 10, 1 + i, 21, 0, 7), '完成任务: 背单词', { method: 'todo', important: true, pts: { knowledge: 3 } }));
    const big = act(new Date(2026, 10, 25, 10), '通过了面试', { important: true, pts: { guts: 6 } });
    tables.rows.activities = [...daily, big];
    const { text } = await buildSummaryBrief({ period: 'month', startDate: '2026-11-01', endDate: '2026-11-30', settings, attributes, presetId: 'igor', now: NOW });
    const line = text.split('\n').find(l => l.startsWith('里程碑 / 标了重要的：'))!;
    expect(line).toContain('通过了面试');
    expect(line).not.toContain('背单词');
  });
});

describe('简报里的逆境试炼（第 38 批 y）', () => {
  const trial = (date: Date, label: string, min: number, passed = true): Activity => ({
    ...act(date, `${label}（专注 ${min} 分钟）`, { pts: { knowledge: 1 } }),
    trial: { id: `t${++seq}`, sec: min * 60, plannedMin: min, passed, mode: 'countdown', base: 1, startedAt: date.getTime() - min * 60_000, todoId: 'big' },
  });

  it('合起来说一行：几场、多久、花在哪；没试炼过就一个字不提', async () => {
    tables.rows.todos = [{ id: 'big', title: '毕业论文' }];
    tables.rows.activities = [trial(new Date(2026, 11, 22, 9, 25), '论文：查资料', 25), trial(new Date(2026, 11, 23, 9, 50), '论文：查资料', 50), trial(new Date(2026, 11, 24, 9, 20), '论文：查资料', 20, false)];
    const week = () => buildSummaryBrief({ period: 'week', startDate: '2026-12-21', endDate: '2026-12-27', settings, attributes, presetId: 'igor', now: NOW });
    expect((await week()).text).toContain('【逆境试炼】（专注计时，走满约好的时间才算通过）本期 3 场，共 1 小时 35 分，通过 2 场；花时间最多的是「毕业论文」1 小时 35 分；上午 9 点前后最稳');
    tables.rows.activities = [act(new Date(2026, 11, 22, 9), '看书')];
    expect((await week()).text).not.toContain('试炼');
  });
});

describe('年度简报：这一年留下的手记', () => {
  const memo = (m: number): PeriodSummary => ({
    id: `s${m}`, period: 'month', startDate: `2026-${String(m).padStart(2, '0')}-01`, endDate: `2026-${String(m).padStart(2, '0')}-28`,
    label: `2026年${m}月`, content: 'x', promptPresetId: 'igor', promptPresetName: '馆长', totalPoints: 0, attributePoints: {}, activityCount: 1,
    createdAt: new Date(2026, m, 1), memo: `${m} 月说过的话`,
  });

  it('十一份月手记全列出来（以前隔一份取一份，只剩六份）', async () => {
    tables.rows.activities = [act(new Date(2025, 5, 1, 9), '早就来了')];
    tables.rows.summaries = Array.from({ length: 11 }, (_x, i) => memo(i + 1));
    const { text } = await annual();
    for (let m = 1; m <= 11; m++) expect(text).toContain(`${m} 月说过的话`);
  });

  it('多于十二份时等距抽十二份，首尾都留', async () => {
    tables.rows.activities = [act(new Date(2025, 5, 1, 9), '早就来了')];
    // 30 份周手记（没有月手记时用全部）
    tables.rows.summaries = Array.from({ length: 30 }, (_x, i): PeriodSummary => {
      const d = new Date(2026, 0, 5 + i * 7, 12);
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { ...memo(1), id: `w${i}`, period: 'week', startDate: k, endDate: k, label: `第 ${i + 1} 周`, memo: `周手记#${i + 1}#` };
    });
    const { text } = await annual();
    const shown = text.match(/周手记#\d+#/g) ?? [];
    expect(shown).toHaveLength(12);
    expect(shown[0]).toBe('周手记#1#');
    expect(shown[11]).toBe('周手记#30#');
    expect(new Set(shown).size).toBe(12);
  });
});
