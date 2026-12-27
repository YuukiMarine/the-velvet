/** 三套日期动画共用的：今天前后几天、星期、月份、今年过了多少。全是真的今天 */
export const WEEK = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
export const WEEKDAY = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
export const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 离今天 add 天的那天正午（躲开夏令时那一小时） */
export const noon = (from: Date, add: number): Date => new Date(from.getFullYear(), from.getMonth(), from.getDate() + add, 12);

export interface DayRow { /** 离今天几天 */ j: number; n: number; w: number; date: Date }
export const daysAround = (now: Date, from: number, to: number): DayRow[] => Array.from({ length: to - from + 1 }, (_, i) => { const j = from + i, date = noon(now, j); return { j, n: date.getDate(), w: date.getDay(), date }; });

/** 今年过了多少（0–1），算到今天这一天过完 */
export const yearShare = (d: Date): number => { const y = d.getFullYear(), a = Date.UTC(y, 0, 1), b = Date.UTC(y + 1, 0, 1); return (Date.UTC(y, d.getMonth(), d.getDate() + 1) - a) / (b - a); };

/** 三套日期动画的快慢：稿子上的毫秒一律乘这个（作者嫌原来的三秒多慢了点） */
export const PACE = 0.85;
