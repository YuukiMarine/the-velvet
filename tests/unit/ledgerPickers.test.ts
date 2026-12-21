import { describe, expect, it } from 'vitest';
import { calMaxMonth, clampMonth, dayChip, dayText, monthCells, nearDayName } from '@/utils/ledgerCalendar';
import { subChoices, SUB_PRESETS } from '@/utils/ledgerSubs';
import type { LedgerEntry, LedgerExpenseType } from '@/types';

describe('日历格子', () => {
  it('周一打头：2026-12-01 是周二，前面补一格', () => {
    const cells = monthCells('2026-12');
    expect(cells.slice(0, 3)).toEqual([null, '2026-12-01', '2026-12-02']);
    expect(cells).toHaveLength(32);
    expect(cells[cells.length - 1]).toBe('2026-12-31');
  });

  it('1 号是周日的月份补六格；闰年二月 29 天', () => {
    expect(monthCells('2026-02').slice(0, 7)).toEqual([null, null, null, null, null, null, '2026-02-01']);
    expect(monthCells('2028-02').filter(Boolean)).toHaveLength(29);
  });

  it('日期块：最近三天有名字，其余写日期，去年的带年份', () => {
    expect(nearDayName('2026-12-19', '2026-12-21')).toBe('前天');
    expect(nearDayName('2026-12-18', '2026-12-21')).toBeNull();
    expect(dayChip('2026-12-21', '2026-12-21')).toEqual({ main: '今天', sub: '12/21' });
    expect(dayChip('2026-12-12', '2026-12-21')).toEqual({ main: '12/12', sub: '周六' });
    expect(dayChip('2025-12-19', '2026-12-21')).toEqual({ main: '2025/12/19' });
    // 跨年的昨天照样叫昨天
    expect(dayChip('2026-12-31', '2027-01-01')).toEqual({ main: '昨天', sub: '12/31' });
  });

  it('整句日期', () => {
    expect(dayText('2026-12-19', '2026-12-21')).toBe('12 月 19 日 周六');
    expect(dayText('2025-12-19', '2026-12-21')).toBe('2025 年 12 月 19 日 周五');
  });

  it('翻月不越界', () => {
    expect(calMaxMonth('2026-12-21')).toBe('2027-12');
    expect(clampMonth('2030-01', '2026-12-21')).toBe('2027-12');
    expect(clampMonth('1990-01', '2026-12-21')).toBe('2000-01');
    expect(clampMonth('2026-05', '2026-12-21')).toBe('2026-05');
  });
});

let n = 0;
const spend = (type: LedgerExpenseType, category: string, date: string): LedgerEntry => ({
  id: `e${n++}`, direction: 'expense', amount: 10, currency: 'CNY', date, source: 'manual', createdAt: new Date(date), type, category,
});

describe('细分怎么排', () => {
  it('没记过账：给这一类的常见细分', () => {
    expect(subChoices('food', [])).toEqual([...SUB_PRESETS.food]);
  });

  it('这一类用过的排最前，最近用的在先；别的类别用过的不混进来', () => {
    const list = subChoices('food', [
      spend('food', '夜宵', '2026-12-01'), spend('food', '咖啡', '2026-12-18'), spend('transport', '打车', '2026-12-20'),
    ]);
    expect(list.slice(0, 2)).toEqual(['咖啡', '夜宵']);
    expect(list).toContain('早餐');
    expect(list).not.toContain('打车');
    expect(new Set(list).size).toBe(list.length);
  });

  it('自己加过的：在别的类别里用过就不再到处出现，还没用过的每一类都给', () => {
    const entries = [spend('fun', '桌游', '2026-12-10')];
    expect(subChoices('food', entries, ['桌游', '下午茶'])).toContain('下午茶');
    expect(subChoices('food', entries, ['桌游', '下午茶'])).not.toContain('桌游');
  });

  it('现在选着的一定看得见，哪怕被上限截掉了', () => {
    const many = Array.from({ length: 20 }, (_, i) => spend('food', `店${i}`, `2026-11-${String(i + 1).padStart(2, '0')}`));
    const list = subChoices('food', many, [], '店0', 6);
    expect(list[0]).toBe('店0');
    expect(list).toHaveLength(7);
  });
});
