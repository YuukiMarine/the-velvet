/**
 * ledgerCalendar.ts — 记账日历弹层（第 38 批 s）的纯逻辑：一个月的格子、日期块上的短标签。
 * 日期一律 'YYYY-MM-DD' 本地日期，月份 'YYYY-MM'。
 */
import { shiftDay } from '@/utils/ledgerPeriods';
import { shiftMonth, weekdayCN } from '@/utils/ledgerFormat';

/** 周一打头 @copy */
export const WEEK_HEAD = ['一', '二', '三', '四', '五', '六', '日'] as const;

const pad = (n: number) => String(n).padStart(2, '0');
export const monthOfDay = (day: string): string => day.slice(0, 7);

/** 这个月的格子：开头按周几补空位（null），后面是一天天的日期 */
export function monthCells(month: string): Array<string | null> {
  const [y, m] = month.split('-').map(Number);
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const days = new Date(y, m, 0).getDate();
  return [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`),
  ];
}

/** 最近三天有名字；其余没有 @copy */
export function nearDayName(day: string, today: string): '今天' | '昨天' | '前天' | null {
  if (day === today) return '今天';
  if (day === shiftDay(today, -1)) return '昨天';
  return day === shiftDay(today, -2) ? '前天' : null;
}

/** 日期块上的字：{ main: '今天', sub: '12/21' }、{ main: '12/19', sub: '周六' }、去年的 { main: '2025/12/19' } */
export function dayChip(day: string, today: string): { main: string; sub?: string } {
  const [y, m, d] = day.split('-').map(Number);
  const near = nearDayName(day, today);
  if (near) return { main: near, sub: `${m}/${d}` };
  return y === Number(today.slice(0, 4)) ? { main: `${m}/${d}`, sub: weekdayCN(day) } : { main: `${y}/${m}/${d}` };
}

/** 一行小字里的日期：「今天」「12/19 周六」「2025/12/19」 */
export function dayWord(day: string, today: string): string {
  const near = nearDayName(day, today);
  if (near) return near;
  const c = dayChip(day, today);
  return c.sub ? `${c.main} ${c.sub}` : c.main;
}

/** 一句话里的日期：「12 月 19 日 周六」；不是今年的带上年份 @copy */
export function dayText(day: string, today: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return `${y === Number(today.slice(0, 4)) ? '' : `${y} 年 `}${m} 月 ${d} 日 ${weekdayCN(day)}`;
}

/** 翻月 / 翻年时的边界：早到 2000 年，晚到一年以后（提前记房租、年费） */
export const CAL_MIN_MONTH = '2000-01';
export const calMaxMonth = (today: string): string => shiftMonth(monthOfDay(today), 12);
export const clampMonth = (month: string, today: string): string => {
  const max = calMaxMonth(today);
  return month < CAL_MIN_MONTH ? CAL_MIN_MONTH : month > max ? max : month;
};
