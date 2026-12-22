/**
 * 年终总结的放映口（第 38 批 bb）：挂在 App 顶层，谁叫开场（utils/annualShow）就在这里放。
 * 把「写信那条任务现在怎么样了」翻译成末页要的样子：排着队、在想、在写、写好了、断在半截、没写成。
 */
import { useRef } from 'react';
import { useAppStore } from '@/store';
import { archiveDraft, archiveRecap, retryYearLetter, yearJobOf } from '@/utils/annualRun';
import { type AnnualStage, closeAnnualShow, useAnnualShow } from '@/utils/annualShow';
import { useWatchAIJob } from '@/utils/aiJobs';
import { markAnnualRead, markAnnualShown } from '@/utils/reportNotice';
import { annualWindowYear } from '@/utils/summaryAI';
import { SUMMARY_CONTINUE_LIMIT, continueSummaryJob, useSummaryJobs } from '@/utils/summaryJobs';
import { useThinkProgress } from '@/utils/thinkProgress';
import type { LetterInfo } from './LetterSheet';
import YearRecapStage, { type RecapLetterState } from './YearRecapStage';
import { useLetterWriter } from './writer';

function Host({ stage, open }: { stage: AnnualStage; open: boolean }) {
  const { recap, mode, summary, recapSaved, atLetter } = stage, year = recap.year;
  const settings = useAppStore(s => s.settings), userName = useAppStore(s => s.user?.name);
  const queued = useAnnualShow(s => s.queued), job = useSummaryJobs(s => yearJobOf(s.job, year));
  const progress = useThinkProgress(job?.tracker ?? null, job?.status === 'thinking');
  // 开场开着 = 人就在这儿等信：顶上的横幅不另外提
  useWatchAIJob('summary', open && mode === 'live');

  const writer = useLetterWriter(year, summary);
  const busy = useRef(false);
  const once = (f: () => Promise<unknown>) => () => { if (busy.current) return; busy.current = true; void f().catch(e => console.warn('[annual] 没存上', e)).finally(() => { busy.current = false; }); };
  const saveLetter = once(async () => { if (job?.draft) await archiveDraft(job.draft); });
  const saveRecap = once(async () => { await archiveRecap(recap); useAnnualShow.setState(p => (p.stage ? { stage: { ...p.stage, recapSaved: true } } : p)); });

  const letter: RecapLetterState = mode === 'local' ? { kind: 'none', saved: recapSaved }
    : summary || job?.status === 'done' ? { kind: 'ready' }
      : job?.status === 'error' ? { kind: 'error', message: job.error, saved: recapSaved }
        : job ? { kind: 'writing', phase: job.status === 'streaming' ? 'streaming' : job.status === 'thinking' ? 'thinking' : 'preparing', progress: job.status === 'thinking' ? progress : undefined, chars: job.text.length }
          : queued ? { kind: 'writing', phase: 'queued' } : { kind: 'error', saved: recapSaved };
  const paper: LetterInfo | undefined = summary ? { text: summary.content, date: summary.createdAt, writing: false, state: mode === 'live' ? 'saved' : 'kept' }
    : mode === 'live' && job && job.status !== 'error' && job.text.trim() ? {
      text: job.text, date: job.draft?.createdAt, writing: job.status !== 'done', state: 'draft',
      cut: job.status === 'done' && job.truncated ? (job.continues >= SUMMARY_CONTINUE_LIMIT ? 'last' : 'more') : undefined, trouble: job.error,
    } : undefined;
  /** 首页那张卡只管入口开着的这一年；翻归档里往年的不算数 */
  const current = year === annualWindowYear();

  return (
    <YearRecapStage open={open} recap={recap} writer={writer} userName={userName} letter={letter} paper={paper} atLetter={atLetter}
      onSaveLetter={saveLetter} onContinue={() => continueSummaryJob(settings)} onRetry={mode === 'live' ? () => void retryYearLetter(recap) : undefined} onSaveRecap={saveRecap}
      onReachEnd={current ? () => markAnnualShown(year) : undefined} onRead={current ? () => markAnnualRead(year) : undefined} onClose={closeAnnualShow} />
  );
}

export default function AnnualShowHost() {
  const stage = useAnnualShow(s => s.stage), open = useAnnualShow(s => s.open);
  return stage ? <Host key={stage.id} stage={stage} open={open} /> : null;
}
