/** 多久以前：刚刚 / n 分钟前 / n 小时前（今天之内）/ 昨天 / n 天前，一个月以上写日期。以前同步、通知、冲突、同伴名片各抄一份 */
import { copyText, dateLang } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

const MIN = 60_000, dayOf = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** at 读不出来（没有、坏日期）就给 none */
export const agoText = (at: Date | string | number | null | undefined, now = Date.now(), none = '—'): string => {
  if (at === null || at === undefined || at === '') return none;
  const d = at instanceof Date ? at : new Date(at), today = new Date(now), min = Math.floor((now - d.getTime()) / MIN);
  if (Number.isNaN(min)) return none;
  if (min < 1) return copyText('刚刚');
  if (min < 60) return copyFill('{0} 分钟前', min);
  const days = Math.round((dayOf(today) - dayOf(d)) / 86400_000), same = d.getFullYear() === today.getFullYear();
  if (days < 1) return copyFill('{0} 小时前', Math.floor(min / 60));
  if (days < 2) return copyText('昨天');
  if (days < 30) return copyFill('{0} 天前', days);
  if (dateLang() !== 'zh-CN') return d.toLocaleDateString(dateLang(), { month: 'short', day: 'numeric', year: same ? undefined : 'numeric' });
  return `${same ? '' : `${d.getFullYear()} 年 `}${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};
