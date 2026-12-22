/**
 * 首页那张年终总结卡（第 38 批 bb）：12 月 24 日到 1 月 31 日。
 *
 * 没看过 → 大卡，点开直接放；放到过最后一页 → 收成小的，只说信写到哪儿了；信拆开看过、点了叉、已经进归档 → 整个撤掉。
 * 这一层只管要不要出现（首页在主包里，得轻），画城的那部分用到才下载；高度先占好，卡来了页面不跳。
 */
import { Suspense, lazy, useMemo } from 'react';
import { useAppStore } from '@/store';
import { aiConfigured } from '@/utils/aiClient';
import { useAnnualNotice } from '@/utils/reportNotice';
import { annualSummaryOf, annualWindowYear, annualWorthTelling } from '@/utils/summaryAI';

const Inner = lazy(() => import('./HomeYearCardInner'));

export function HomeYearCard({ className }: { className?: string }) {
  const year = annualWindowYear();
  const shown = useAnnualNotice(s => s.shown), read = useAnnualNotice(s => s.read);
  const acts = useAppStore(s => s.activities), summaries = useAppStore(s => s.summaries), special = useAppStore(s => s.settings.summaryIncludeSpecial === true);
  const wanted = useMemo(() => year !== null && !annualSummaryOf(summaries, year) && annualWorthTelling(acts, year, special), [year, summaries, acts, special]);
  const canWrite = useAppStore(s => aiConfigured(s.settings));
  if (year === null || !wanted || read === year || (shown === year && !canWrite)) return null;
  const big = shown !== year;
  return (
    <section className={className} aria-label="年终总结">
      <Suspense fallback={<div style={{ height: big ? 178 : 104 }} />}><Inner year={year} big={big} /></Suspense>
    </section>
  );
}
