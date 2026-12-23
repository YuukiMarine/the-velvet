/** 多久以前：刚刚 / n 分钟前 / n 小时前 / n 天前，一周以上写日期。以前同步、通知、冲突、同伴名片各抄一份 */
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

const MIN = 60_000, two = (n: number): string => String(n).padStart(2, '0');

/** at 读不出来（没有、坏日期）就给 none */
export const agoText = (at: Date | string | number | null | undefined, now = Date.now(), none = '—'): string => {
  if (at === null || at === undefined || at === '') return none;
  const d = at instanceof Date ? at : new Date(at), min = Math.floor((now - d.getTime()) / MIN);
  if (Number.isNaN(min)) return none;
  if (min < 1) return copyText('刚刚');
  if (min < 60) return copyFill('{0} 分钟前', min);
  if (min < 1440) return copyFill('{0} 小时前', Math.floor(min / 60));
  if (min < 10080) return copyFill('{0} 天前', Math.floor(min / 1440));
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
