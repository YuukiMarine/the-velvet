/**
 * 年终总结背后的活（第 38 批 bb，utils/annualRun）：什么时候写信、什么时候不写、排队、存归档。
 * 写信那条任务和仓都换成假的；数字照真的算（库是空的）。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PeriodSummary, YearRecap } from '@/types';

interface Job { id: string; status: string; period: string; startDate: string; endDate: string; draft?: PeriodSummary; recap?: YearRecap; [k: string]: unknown }

const w = vi.hoisted(() => ({
  state: { attributes: [{ id: 'knowledge' }] as unknown[], activities: [] as unknown[], summaries: [] as Array<Record<string, unknown>>, settings: {} as Record<string, unknown> },
  subs: new Set<(s: unknown) => void>(),
  ai: true,
  /** startSummaryJob 收到的参数 */
  started: [] as Array<Record<string, unknown>>,
  /** 先后顺序：存了谁、删了谁、任务清了没有 */
  log: [] as string[],
}));

vi.mock('@/db', () => ({ db: new Proxy({}, { get: () => ({ toArray: async () => [], orderBy: () => ({ uniqueKeys: async () => [] }) }) }) }));
vi.mock('@/utils/aiClient', () => ({ aiConfigured: () => w.ai }));
vi.mock('@/store', () => {
  const api = {
    saveSummary: async (s: Record<string, unknown>) => { w.log.push(`save ${String(s.id)}`); w.state.summaries = [...w.state.summaries.filter(x => x.id !== s.id), s]; },
    deleteSummary: async (id: string) => { w.log.push(`delete ${id}`); w.state.summaries = w.state.summaries.filter(x => x.id !== id); },
  };
  return { useAppStore: { getState: () => ({ ...w.state, ...api }), subscribe: (f: (s: unknown) => void) => { w.subs.add(f); return () => w.subs.delete(f); } } };
});
vi.mock('@/utils/summaryJobs', async () => {
  const { create } = await import('zustand');
  const useSummaryJobs = create<{ job: Job | null }>(() => ({ job: null }));
  return {
    useSummaryJobs,
    isSummaryJobRunning: (j: Job | null) => !!j && ['preparing', 'thinking', 'streaming'].includes(j.status),
    startSummaryJob: (a: Record<string, unknown>) => { w.started.push(a); useSummaryJobs.setState({ job: { id: `j${w.started.length}`, status: 'preparing', period: a.period as string, startDate: a.startDate as string, endDate: a.endDate as string, recap: a.recap as YearRecap } }); },
    cancelSummaryJob: () => { w.log.push('cancel'); useSummaryJobs.setState({ job: null }); },
    restoreSummaryDraft: () => undefined,
    markSummaryJobSaved: () => { w.log.push('job cleared'); useSummaryJobs.setState({ job: null }); },
  };
});

import { archiveDraft, archiveRecap, retryYearLetter, stageForYear, stageOfSummary, yearJobOf } from '@/utils/annualRun';
import { useAnnualShow } from '@/utils/annualShow';
import { summaryJobViews, annualYearOf } from '@/utils/aiJobs';
import { type SummaryJob, useSummaryJobs } from '@/utils/summaryJobs';

const jobs = useSummaryJobs as unknown as { getState: () => { job: Job | null }; setState: (s: { job: Job | null }) => void };
const letter = (id: string, over: Partial<PeriodSummary> = {}): PeriodSummary => ({
  id, period: 'year', startDate: '2026-01-01', endDate: '2026-12-31', label: '2026年度总结', content: '信', promptPresetId: 'igor', promptPresetName: '馆长',
  totalPoints: 0, attributePoints: {}, activityCount: 0, createdAt: new Date(2026, 11, 25), ...over,
} as unknown as PeriodSummary);
const put = (...s: PeriodSummary[]) => { w.state.summaries = s as unknown as Array<Record<string, unknown>>; };
const job = (over: Partial<Job>): Job => ({ id: 'x', status: 'streaming', period: 'year', startDate: '2026-01-01', endDate: '2026-12-31', ...over });
const ids = () => w.state.summaries.map(s => s.id);
const settle = () => new Promise(ok => setTimeout(ok, 0));

beforeEach(() => {
  w.state = { attributes: [{ id: 'knowledge' }], activities: [], summaries: [], settings: { attributeNames: {} } };
  w.ai = true; w.started = []; w.log = [];
  jobs.setState({ job: null });
  useAnnualShow.setState({ stage: null, open: false, busy: false, queued: false });
});

describe('点开的时候写不写信', () => {
  it('头一回：当场算数、马上叫人写，数字也一起递过去', async () => {
    const s = await stageForYear(2026);
    expect(s).toMatchObject({ mode: 'live', recapSaved: false, atLetter: false });
    expect(w.started).toHaveLength(1);
    expect(w.started[0]).toMatchObject({ period: 'year', startDate: '2026-01-01', endDate: '2026-12-31' });
    expect(w.started[0].recap).toBe(s!.recap);
  });

  it('没配 AI：只有开场，不去写', async () => {
    w.ai = false;
    expect(await stageForYear(2026)).toMatchObject({ mode: 'local', recapSaved: false });
    expect(w.started).toHaveLength(0);
  });

  it('归档里已经有信：放那一份，不再写；点「再写一封」才写', async () => {
    put(letter('a'));
    expect(await stageForYear(2026, { atLetter: true })).toMatchObject({ mode: 'kept', summary: { id: 'a' }, atLetter: true });
    expect(w.started).toHaveLength(0);
    expect(await stageForYear(2026, { again: true })).toMatchObject({ mode: 'live' });
    expect(w.started).toHaveLength(1);
  });

  it('只存过开场：配好以后照样写信，也记得开场已经存了', async () => {
    put(letter('local-recap-2026', { promptPresetId: 'local-recap' }));
    expect(await stageForYear(2026)).toMatchObject({ mode: 'live', recapSaved: true });
    expect(w.started).toHaveLength(1);
  });

  it('手上这封还在写、或者写好没存：接着那一封，不重写；没写成的点「再写一次」才重来', async () => {
    const recap = { year: 2026, records: 7, daysMap: '1', growth: [], stream: [], card: { id: 'fool', why: '' } } as unknown as YearRecap;
    for (const status of ['streaming', 'done', 'error']) {
      jobs.setState({ job: job({ status, recap }) });
      const s = await stageForYear(2026, { atLetter: true });
      expect(s).toMatchObject({ mode: 'live', atLetter: true });
      expect(s!.recap).toBe(recap); // 数字用那一封开工时算的
    }
    expect(w.started).toHaveLength(0);
    await stageForYear(2026, { again: true });
    expect(w.started).toHaveLength(1);
    // 别的年份的那封不算「手上这封」
    const other = (o: Partial<Job>) => yearJobOf(job(o) as unknown as SummaryJob, 2026);
    expect(other({ startDate: '2025-01-01' })).toBeNull();
    expect(other({ period: 'week', startDate: '2026-01-01' })).toBeNull();
  });

  it('数据还没读完就点进来（冷启动）：等一等，不会以为什么都没有又写一封', async () => {
    vi.stubGlobal('window', globalThis);
    put(letter('a'));
    w.state = { ...w.state, attributes: [] };
    let got: unknown = null;
    const wait = stageForYear(2026).then(s => { got = s; });
    await settle();
    expect(got).toBeNull();
    w.state = { ...w.state, attributes: [{ id: 'knowledge' }] };
    for (const f of [...w.subs]) f(w.state);
    await wait;
    expect(got).toMatchObject({ mode: 'kept' });
    expect(w.started).toHaveLength(0);
    vi.unstubAllGlobals();
  });
});

describe('手上还有别的总结', () => {
  const week = (over: Partial<Job> = {}) => job({ id: 'wk', period: 'week', startDate: '2026-12-21', endDate: '2026-12-27', ...over });

  it('正在写：排着队，写完了先把那份收进归档，再写这一封', async () => {
    jobs.setState({ job: week() });
    expect(await stageForYear(2026)).toMatchObject({ mode: 'live' });
    expect(useAnnualShow.getState().queued).toBe(true);
    expect(w.started).toHaveLength(0);
    jobs.setState({ job: week({ status: 'done', draft: letter('week-draft', { period: 'week', startDate: '2026-12-21' }) }) });
    await settle();
    expect(ids()).toEqual(['week-draft']);
    expect(w.started).toHaveLength(1);
    expect(useAnnualShow.getState().queued).toBe(false);
  });

  it('排着队又点了一次：还是只写一封', async () => {
    jobs.setState({ job: week() });
    await stageForYear(2026);
    await stageForYear(2026);
    jobs.setState({ job: week({ status: 'error' }) });
    await settle();
    expect(w.started).toHaveLength(1);
  });

  it('写好没存的那份：不会被顶掉，先替客人存好', async () => {
    jobs.setState({ job: week({ status: 'done', draft: letter('week-draft', { period: 'week', startDate: '2026-12-21' }) }) });
    await stageForYear(2026);
    expect(ids()).toEqual(['week-draft']);
    expect(w.started).toHaveLength(1);
  });

  it('没写成再来一次：用刚才放过的那份数字', async () => {
    const recap = { year: 2026, records: 9 } as unknown as YearRecap;
    jobs.setState({ job: job({ status: 'error' }) });
    await retryYearLetter(recap);
    expect(w.log[0]).toBe('cancel');
    expect(w.started[0].recap).toBe(recap);
  });
});

describe('存归档', () => {
  it('带信的存好：开场那份占位删掉；先把存好的递给正放着的开场，再清手上的任务', async () => {
    put(letter('local-recap-2026', { promptPresetId: 'local-recap' }), letter('old-year', { startDate: '2025-01-01' }));
    const draft = letter('new'), order: string[] = [];
    jobs.setState({ job: job({ status: 'done', draft }) });
    useAnnualShow.setState({ stage: { id: 1, mode: 'live', recap: { year: 2026 } as YearRecap, recapSaved: true, atLetter: false }, open: true });
    const off = useAnnualShow.subscribe(s => { if (s.stage?.summary) order.push(jobs.getState().job ? 'stage first' : 'too late'); });
    const saved = await archiveDraft(draft);
    off();
    expect(saved.viewedAt).toBeInstanceOf(Date);
    expect(ids().sort()).toEqual(['new', 'old-year']);
    expect(order).toEqual(['stage first']);
    expect(jobs.getState().job).toBeNull();
  });

  it('周总结走同一条路：不碰年度的东西', async () => {
    put(letter('local-recap-2026', { promptPresetId: 'local-recap' }));
    useAnnualShow.setState({ stage: { id: 1, mode: 'live', recap: { year: 2026 } as YearRecap, recapSaved: false, atLetter: false } });
    await archiveDraft(letter('wk', { period: 'week', startDate: '2026-12-21', label: '第 52 周' }));
    expect(ids()).toContain('local-recap-2026');
    expect(useAnnualShow.getState().stage!.summary).toBeUndefined();
  });

  it('只存开场：同一年只留一份，重温时当没有信的放', async () => {
    const { recap } = (await stageForYear(2026))!;
    await archiveRecap(recap);
    const again = await archiveRecap(recap);
    expect(ids()).toEqual(['local-recap-2026']);
    expect(await stageOfSummary(again)).toMatchObject({ mode: 'local', summary: undefined, recapSaved: true });
    expect(await stageOfSummary(letter('a', { recap }))).toMatchObject({ mode: 'kept', summary: { id: 'a' }, recapSaved: false });
  });
});

describe('「信写好了」的提醒', () => {
  it('年度的叫「年终的信」，记着是哪一年；周、月的照旧', () => {
    const base = { startedAt: 1 };
    const [y] = summaryJobViews({ job: job({ ...base, status: 'done' }) } as never), [k] = summaryJobViews({ job: job({ ...base, status: 'thinking', period: 'week', startDate: '2026-12-21' }) } as never);
    expect(y).toMatchObject({ label: '年终的信', state: 'done', ref: 'year:2026' });
    expect(annualYearOf(y.ref)).toBe(2026);
    expect(k.state).toBe('running');
    expect(k.ref).toBeUndefined();
    for (const x of [undefined, null, '', 'year:', 'year:26', 'abc']) expect(annualYearOf(x)).toBeNull();
    expect(summaryJobViews({ job: null } as never)).toEqual([]);
  });
});
