/**
 * 年终总结背后的活（第 38 批 bb）：算这一年的数、叫人写信、存进归档。界面不碰这里的细节，只管开关（annualShow）。
 *
 * 信走的还是成长总结那条写作任务（summaryJobs，同一时间只写一份）。手上正写着别的：排在后面；
 * 手上有一份写好没存的：先替客人收进归档，不让新开的一封把它顶掉。
 */
import { useAppStore } from '@/store';
import type { PeriodSummary, YearRecap } from '@/types';
import { aiConfigured } from '@/utils/aiClient';
import { type AnnualStage, useAnnualShow } from '@/utils/annualShow';
import { annualSummaryOf, isLocalRecap, summaryKindOf, summaryLabelOf, yearRangeOf } from '@/utils/summaryAI';
import {
  type SummaryJob, cancelSummaryJob, isSummaryJobRunning, markSummaryJobSaved, restoreSummaryDraft, startSummaryJob, useSummaryJobs,
} from '@/utils/summaryJobs';
import { LOCAL_RECAP_PRESET, buildYearRecap, composeLocalYearLetter, fillYearRecap } from '@/utils/yearRecap';

type Stage = Omit<AnnualStage, 'id'>;

/** 手上这份任务是不是这一年的年度信 */
export const yearJobOf = (job: SummaryJob | null, year: number): SummaryJob | null => (job && job.period === 'year' && job.startDate === `${year}-01-01` ? job : null);

/** 老存档缺的那几样（每天亮没亮、每月长了多少……）能对上就补，对不上就按没有的样子放 */
async function recapOf(year: number, old?: YearRecap): Promise<YearRecap> {
  const fresh = await buildYearRecap(year, useAppStore.getState().settings);
  return old ? fillYearRecap(old, fresh) : fresh;
}

export async function stageOfSummary(s: PeriodSummary): Promise<Stage> {
  const recap = await recapOf(Number(s.startDate.slice(0, 4)), s.recap), local = isLocalRecap(s);
  return { recap, mode: local ? 'local' : 'kept', summary: local ? undefined : s, recapSaved: local, atLetter: false };
}

/** 点通知冷启动进来的：手头的数据还没读完，先等一下——不然会以为这一年什么都没写过，又去写一封 */
const loaded = (): Promise<boolean> => new Promise(ok => {
  if (useAppStore.getState().attributes.length) { ok(true); return; }
  const end = (yes: boolean) => { off(); window.clearTimeout(t); ok(yes); };
  const off = useAppStore.subscribe(s => { if (s.attributes.length) end(true); }), t = window.setTimeout(() => end(false), 10_000);
});

export async function stageForYear(year: number, o: { atLetter?: boolean; again?: boolean } = {}): Promise<Stage | null> {
  if (!(await loaded())) return null;
  restoreSummaryDraft();
  const { settings, summaries } = useAppStore.getState(), saved = annualSummaryOf(summaries, year), job = yearJobOf(useSummaryJobs.getState().job, year);
  if (!job && saved && !isLocalRecap(saved) && !o.again) return { ...(await stageOfSummary(saved)), atLetter: !!o.atLetter };
  const recap = await recapOf(year, job?.recap), recapSaved = !!saved && isLocalRecap(saved);
  if (!job && !aiConfigured(settings)) return { recap, mode: 'local', recapSaved, atLetter: !!o.atLetter };
  // 没写成的那封，点的是「再写一次」就直接动笔，不用到末页再点一回
  if (!job || (o.again && job.status === 'error')) await writeYearLetter(year, recap);
  return { recap, mode: 'live', recapSaved, atLetter: !!o.atLetter };
}

// ── 写信 ──────────────────────────────────────────────────────────────────

let stopWaiting: (() => void) | null = null;

/** 写这一年的信。手上还有别的在写就等它写完 */
export async function writeYearLetter(year: number, recap: YearRecap): Promise<void> {
  stopWaiting?.();
  const begin = async () => {
    const j = useSummaryJobs.getState().job;
    if (j?.status === 'done' && j.draft) await useAppStore.getState().saveSummary(j.draft);
    startSummaryJob({ settings: useAppStore.getState().settings, period: 'year', ...yearRangeOf(year), recap });
    useAnnualShow.setState({ queued: false });
  };
  if (!isSummaryJobRunning(useSummaryJobs.getState().job)) { await begin(); return; }
  useAnnualShow.setState({ queued: true });
  const off = useSummaryJobs.subscribe(s => { if (!isSummaryJobRunning(s.job)) { stopWaiting?.(); void begin(); } });
  stopWaiting = () => { off(); stopWaiting = null; };
}
/** 没写成，再来一次；数字用刚才放过的那一份 */
export async function retryYearLetter(recap: YearRecap): Promise<void> {
  cancelSummaryJob();
  await writeYearLetter(recap.year, recap);
}

// ── 存归档 ────────────────────────────────────────────────────────────────

/** 写好的总结收进归档。年度的带信存好以后，之前只存了开场的那份占位就不用留了 */
export async function archiveDraft(draft: PeriodSummary): Promise<PeriodSummary> {
  const { saveSummary, deleteSummary } = useAppStore.getState(), s: PeriodSummary = { ...draft, viewedAt: draft.viewedAt ?? new Date() };
  await saveSummary(s);
  if (summaryKindOf(s) === 'year') {
    for (const x of useAppStore.getState().summaries) if (isLocalRecap(x) && x.startDate === s.startDate && x.id !== s.id) await deleteSummary(x.id);
    // 开场正放着的就是这一封：先把存好的那份递过去，再清手上的任务——反过来的话，信会当着面消失
    useAnnualShow.setState(p => (p.stage?.mode === 'live' && s.startDate === `${p.stage.recap.year}-01-01` ? { stage: { ...p.stage, summary: s } } : p));
  }
  markSummaryJobSaved();
  return s;
}

/** 只把开场的数字存成一份年度存档（没有信）。同一年只留一份：id 固定，再存就是覆盖 */
export async function archiveRecap(recap: YearRecap): Promise<PeriodSummary> {
  const range = yearRangeOf(recap.year);
  const s: PeriodSummary = {
    id: `local-recap-${recap.year}`, period: 'year', ...range, label: summaryLabelOf('year', range.startDate),
    content: composeLocalYearLetter(recap), promptPresetId: LOCAL_RECAP_PRESET.id, promptPresetName: LOCAL_RECAP_PRESET.name,
    totalPoints: recap.points, attributePoints: Object.fromEntries(recap.attrs.map(a => [a.id, a.points])), activityCount: recap.records,
    createdAt: new Date(), viewedAt: new Date(), recap,
  };
  await useAppStore.getState().saveSummary(s);
  return s;
}
