/**
 * 成长总结弹层里和年终总结有关的几块（第 38 批 bb）：入口、手上正写着的那封、换成信纸的正文。
 * 单独一个文件、用到才下载——画城的那部分不跟着记录页一起进来。
 */
import { useAppStore } from '@/store';
import type { PeriodSummary, YearRecap } from '@/types';
import { yearJobOf } from '@/utils/annualRun';
import { openAnnualShow, replayAnnual, useAnnualShow } from '@/utils/annualShow';
import { isLocalRecap } from '@/utils/summaryAI';
import { useSummaryJobs } from '@/utils/summaryJobs';
import { LetterPaper } from './LetterPaper';
import { YearCard, YearKeptCard, YearOpenCard, useYearGlance } from './YearCard';
import { TAROT_BY_ID } from '@/constants/tarot';
import { useRecapSkin } from './paint';
import { useLetterWriter } from './writer';

export { YearKeptCard, YearTeaseCard } from './YearCard';

const md = (d: Date | string): string => { const x = new Date(typeof d === 'string' && d.length === 10 ? `${d}T12:00:00` : d); return `${x.getMonth() + 1} 月 ${x.getDate()} 日`; };

/** 这一年已经有一份了：什么时候写的、说到哪天 */
function noteOf(s: PeriodSummary, year: number): string {
  if (isLocalRecap(s)) return `${md(s.createdAt)}存的，只有开场，没有信。`;
  const asOf = s.recap?.asOf;
  return asOf && asOf < `${year}-12-31` && new Date().getFullYear() > year
    ? `信是 ${md(s.createdAt)}写的，只说到 ${md(asOf)}。这一年已经过完，可以再写一封完整的，旧的也留着。`
    : `信是 ${md(s.createdAt)}写的。再写一封会另存，旧的也留着。`;
}

/** 生成页最上面：没看过 → 大卡，点开直接放；这一年已经有一份 → 归档里那张卡，还可以再写一封 */
export function AnnualEntry({ year, saved, canWrite, onRead }: { year: number; saved?: PeriodSummary; canWrite: boolean; onRead: (s: PeriodSummary) => void }) {
  const busy = useAnnualShow(s => s.busy), who = useLetterWriter(year).name, small = 'text-[11px] leading-relaxed text-gray-500 dark:text-gray-400';
  if (!saved) {
    return (
      <div className="space-y-2">
        <YearOpenCard year={year} busy={busy} onOpen={() => void openAnnualShow(year)} />
        <p className={small}>{canWrite ? `末页的信由「${who}」来写，想换人就在下面选。` : '不配 AI 也能看；配好以后，末页会多一封信。'}</p>
      </div>
    );
  }
  const local = isLocalRecap(saved);
  return (
    <div className="space-y-2">
      <YearKeptCard summary={saved} onRead={() => onRead(saved)} />
      <div className="flex items-center gap-3">
        <p className={`min-w-0 flex-1 ${small}`}>{noteOf(saved, year)}</p>
        {canWrite && <button type="button" disabled={busy} onClick={() => void openAnnualShow(year, local ? { atLetter: true } : { again: true })} data-testid="annual-write-again" className="shrink-0 px-1 py-1 text-xs font-bold text-primary disabled:opacity-50">{local ? '写一封信 ›' : '再写一封 ›'}</button>}
      </div>
    </div>
  );
}

/** 手上有一封年度的信，还没影子（在想、没写成）：弹层里先给一张卡，能回开场里看。有了字就换成信纸 */
export function AnnualJobCard({ year }: { year: number }) {
  const glance = useYearGlance(year), busy = useAnnualShow(s => s.busy), who = useLetterWriter(year).name;
  const recap = useSummaryJobs(s => yearJobOf(s.job, year)?.recap), status = useSummaryJobs(s => yearJobOf(s.job, year)?.status);
  const card = recap?.card && TAROT_BY_ID[recap.card.id]?.name, bad = status === 'error';
  const again = { label: '再放一遍', onClick: () => void openAnnualShow(year) };
  return (
    <YearCard size="small" seed={recap ?? glance} busy={busy} testid="annual-job" title={card ? `${year} · ${card}` : `${year} 年`}
      sub={bad ? '信没写成，数字都在' : `${who}还在写信`}
      act={bad ? again : { label: '看它写', onClick: () => void openAnnualShow(year, { atLetter: true }) }} second={bad ? undefined : again} />
  );
}

/** 年度的信：和开场里拆开的是同一张纸，只是小一号；夜间模式纸也暗下来。纸上头就是那座城，不再另外摆一张卡，角上留个「再放一遍」 */
export function AnnualPaper({ year, saved, recap, text, date, writing, unsigned }: {
  year: number; saved?: PeriodSummary; recap?: YearRecap; text: string; date?: Date | string; writing?: boolean; unsigned?: boolean;
}) {
  const busy = useAnnualShow(s => s.busy);
  const skin = useRecapSkin(), glance = useYearGlance(year), writer = useLetterWriter(year, saved);
  const user = useAppStore(s => s.user?.name), night = useAppStore(s => !!s.settings.darkMode) && skin !== 'p5';
  return (
    <div className={`lp-box k-${skin}`}>
      <LetterPaper skin={skin} seed={recap ?? glance} user={user} writer={writer} date={date} text={text} writing={writing} unsigned={unsigned} night={night} em={15} />
      <button type="button" className="lp-re" disabled={busy} onClick={() => void (saved ? replayAnnual(saved) : openAnnualShow(year))} data-testid="annual-paper-replay"><svg viewBox="0 0 24 24" aria-hidden><path d="M6 4l14 8-14 8z" /></svg>再放一遍</button>
    </div>
  );
}
