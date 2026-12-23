import { describe, expect, it } from 'vitest';
import { buildTrack, pick } from '@/components/status/track';

const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);
const now = at(2026, 12, 23);
const add = (date: Date, n: number, id: 'knowledge' | 'guts' = 'knowledge') => ({ date, pointsAwarded: { [id]: n } });

describe('成长轨迹的时间轴', () => {
  it('7 天：七格，今天在最后；更早的算进起点', () => {
    const t = buildTrack([add(at(2026, 12, 1), 5), add(at(2026, 12, 17), 2), add(at(2026, 12, 23), 3, 'guts')], '7', now);
    expect(t.unit).toBe('day');
    expect(t.bins.map((b) => b.label)).toEqual(['12/17', '12/18', '12/19', '12/20', '12/21', '12/22', '12/23']);
    expect(t.base.knowledge).toBe(5);
    expect(t.bins[0].add.knowledge).toBe(2);
    expect(t.bins[6].add.guts).toBe(3);
    expect(pick(t.bins[6].add, 'all')).toBe(3);
  });

  it('30 天：今天凌晨和昨天深夜各归各的那天', () => {
    const t = buildTrack([add(at(2026, 12, 23, 0), 1), add(at(2026, 12, 22, 23), 4)], '30', now);
    expect(t.bins).toHaveLength(30);
    expect(t.bins[29].sum).toBe(1);
    expect(t.bins[28].sum).toBe(4);
  });

  it('全部：一个月以内按天，再长按周（最后一格到今天为止），半年以上按月', () => {
    const days = buildTrack([add(at(2026, 12, 1), 1)], 'all', now);
    expect([days.unit, days.bins.length]).toEqual(['day', 23]);

    const weeks = buildTrack([add(at(2026, 10, 1), 1), add(at(2026, 12, 16), 2), add(at(2026, 12, 17), 4)], 'all', now);
    expect(weeks.unit).toBe('week');
    expect(weeks.bins[weeks.bins.length - 1].label).toBe('12/17 – 12/23');
    expect(weeks.bins[weeks.bins.length - 1].sum).toBe(4);
    expect(weeks.bins[weeks.bins.length - 2].sum).toBe(2);
    expect(weeks.bins[0].sum).toBe(1);

    const months = buildTrack([add(at(2025, 11, 30), 1), add(at(2026, 1, 1), 2), add(at(2026, 12, 31), 3)], 'all', now);
    expect(months.unit).toBe('month');
    expect(months.bins).toHaveLength(14);
    expect(months.bins[0]).toMatchObject({ label: '2025/11', sum: 1 });
    expect(months.bins[2]).toMatchObject({ label: '2026/1', sum: 2 });
    // 记录写在明天以后（改过系统时间）也收得进来
    expect(months.bins[13]).toMatchObject({ label: '2026/12', sum: 3 });
  });

  it('一条记录都没有：至少摊开七格，不出错', () => {
    const t = buildTrack([], 'all', now);
    expect(t.any).toBe(false);
    expect(t.bins).toHaveLength(7);
    expect(t.bins.every((b) => b.sum === 0)).toBe(true);
  });

  it('哪一格都不漏点数', () => {
    const list = Array.from({ length: 400 }, (_, i) => add(new Date(at(2026, 12, 23).getTime() - i * 86400000), (i % 5) - 1, i % 2 ? 'guts' : 'knowledge'));
    const sum = list.reduce((s, a) => s + (a.pointsAwarded.knowledge ?? a.pointsAwarded.guts ?? 0), 0);
    for (const range of ['7', '30', 'all'] as const) {
      const t = buildTrack(list, range, now);
      expect(t.bins.reduce((s, b) => s + b.sum, 0) + pick(t.base, 'all')).toBe(sum);
    }
  });
});
