/** 首页那张卡里头的东西（第 38 批 bb）：要不要出现由 HomeYearCard 定，这里只管现在该说什么 */
import { useEffect } from 'react';
import { yearJobOf } from '@/utils/annualRun';
import { openAnnualShow, useAnnualShow } from '@/utils/annualShow';
import { markAnnualRead } from '@/utils/reportNotice';
import { restoreSummaryDraft, useSummaryJobs } from '@/utils/summaryJobs';
import { YearCard, YearOpenCard, useYearGlance } from './YearCard';
import { useLetterWriter } from './writer';
import { copyText } from '@/i18n/core';

/** 开场放过了，信还没拆：写到哪儿了 */
function LetterNote({ year, busy }: { year: number; busy: boolean }) {
  const seed = useYearGlance(year), who = useLetterWriter(year).name;
  const status = useSummaryJobs(s => yearJobOf(s.job, year)?.status), queued = useAnnualShow(s => s.queued);
  // 上次写好没拆就关掉软件的：草稿在本机，接回来才知道已经写好了
  useEffect(() => { restoreSummaryDraft(); }, []);
  const say = status === 'done' ? { title: `${who}的信写好了`, sub: '写给你的，还没拆开', go: copyText('拆开看') }
    : status && status !== 'error' ? { title: `${who}还在写信`, sub: '写好了会在这儿说一声', go: copyText('看它写') }
      : queued ? { title: `${who}还没动笔`, sub: '手上那份总结写完就写你的', go: copyText('去看看') }
        : { title: '信没写成', sub: '数字都在，信可以再写一次', go: copyText('再写一次') };
  return (
    <YearCard size="small" seed={seed} busy={busy} testid="annual-note" title={say.title} sub={say.sub} onDismiss={() => markAnnualRead(year)}
      act={{ label: say.go, onClick: () => void openAnnualShow(year, { atLetter: true, again: status === 'error' }), testid: 'annual-note-go' }}
      second={{ label: '再放一遍', onClick: () => void openAnnualShow(year), testid: 'annual-note-again' }} />
  );
}

export default function HomeYearCardInner({ year, big }: { year: number; big: boolean }) {
  const busy = useAnnualShow(s => s.busy);
  return big ? <YearOpenCard year={year} busy={busy} onOpen={() => void openAnnualShow(year)} /> : <LetterNote year={year} busy={busy} />;
}
