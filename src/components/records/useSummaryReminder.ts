import { toLocalDateKey, useAppStore } from '@/store';
import type { SummaryPeriod } from '@/types';
import { annualEntrySeen, freshUnreadSummary } from '@/utils/reportNotice';
import { annualPromptYear, annualSummaryOf, summaryKindOf } from '@/utils/summaryAI';

/**
 * 「成长总结」上的红点（v2.7.0.6 定的口径）：
 *   · 有新写好、还没看的总结（7 天内）→ 亮，意思是「可以查看了」；
 *   · 自动撰写关着时，周日 / 每月 1 号 / 12-31 仍提醒去写，但当期已经写过就不亮；
 *   · 年度总结不自动写：12/24～1/7 这一年的还没写、入口也还没看过就亮（与自动撰写开关无关）。
 *     看过入口（开过总结弹层）就不再亮——不然没配 AI 服务的人会亮足两周。
 */
export function useSummaryReminder(): { dot: boolean; period: SummaryPeriod } {
  const summaries = useAppStore((s) => s.summaries), autoWrite = useAppStore((s) => s.settings.summaryAutoWrite !== false);
  const today = new Date(), y = today.getFullYear(), dow = today.getDay(), yearEnd = today.getMonth() === 11 && today.getDate() === 31, monthDay = today.getDate() === 1 || yearEnd;
  const monday = new Date(today); monday.setDate(today.getDate() - ((dow + 6) % 7));
  const month = toLocalDateKey(yearEnd ? new Date(y, 11, 1) : new Date(y, today.getMonth() - 1, 1));
  const written = (kind: 'week' | 'month', from: string) => summaries.some((x) => summaryKindOf(x) === kind && x.startDate === from);
  const annual = annualPromptYear(today);
  const dot = !!freshUnreadSummary(summaries)
    || (!autoWrite && ((dow === 0 && !written('week', toLocalDateKey(monday))) || (monthDay && !written('month', month))))
    || (annual !== null && !annualSummaryOf(summaries, annual) && !annualEntrySeen(annual));
  return { dot, period: monthDay && dow !== 0 ? 'month' : 'week' };
}
