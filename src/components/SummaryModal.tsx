/**
 * 成长总结弹窗（第 38 批 dd 重做）。
 *
 * 以前三张皮都是同一块白底圆角的面板，打开先选周期、选风格，看不见这一期记了什么；归档、详情挤在同一套灰块里。
 * 现在走标准弹窗外壳 + 记账那套零件，四层：
 *   home   先看见这一期的数，再决定请谁写、写不写（components/summary/HomeView）
 *   job    正在写 / 写好还没存的那封（任务在后台跑，关了弹窗也接着写，见 utils/summaryJobs）
 *   list   写过的信（ListView）
 *   letter 看其中一封，底下直接接着问（letter.tsx、utils/summaryAsk）
 * 年终总结的几张卡、信纸还是原来那套（components/annual）。
 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { SheetModal } from '@/components/SheetModal';
import { LkBtn, LkHint, cx } from '@/components/ledger/ui/parts';
import { LkToastHost, showLkToast } from '@/components/ledger/ui/toast';
import { HomeFoot, HomeView, type HomePick, firstPick, goSettings } from '@/components/summary/HomeView';
import { ListView } from '@/components/summary/ListView';
import { AskBar, LetterText, Rounds, Strip, Waiting } from '@/components/summary/letter';
import { letterTitle, useWriters } from '@/components/summary/writers';
import '@/components/summary/summary.css';
import { useAppStore } from '@/store';
import type { PeriodSummary, SummaryPeriod } from '@/types';
import { aiConfigured } from '@/utils/aiClient';
import { useWatchAIJob } from '@/utils/aiJobs';
import { archiveDraft, archiveRecap } from '@/utils/annualRun';
import { useBoldness } from '@/utils/boldness';
import { forOthers } from '@/utils/healthBorn';
import { markAnnualEntrySeen } from '@/utils/reportNotice';
import { annualWindowYear, isLocalRecap, summaryKindOf, voiceNameOf } from '@/utils/summaryAI';
import {
  SUMMARY_CONTINUE_LIMIT, type SummaryJob, cancelSummaryJob, continueSummaryJob, isSummaryJobRunning, restoreSummaryDraft, startSummaryJob, useSummaryJobs,
} from '@/utils/summaryJobs';
import { type PeriodRange, periodAt, periodStats, rangeShort } from '@/utils/summaryPeriods';

// 年终总结的几块（第 38 批 bb）：归档卡、信纸。用到才下载；高度先占好，卡来了不跳
const annual = () => import('@/components/annual/SummaryAnnual');
const AnnualKept = lazy(() => annual().then(m => ({ default: m.YearKeptCard })));
const AnnualJobCard = lazy(() => annual().then(m => ({ default: m.AnnualJobCard })));
const AnnualPaper = lazy(() => annual().then(m => ({ default: m.AnnualPaper })));
const hold = <div style={{ height: 104 }} />;
const yearOf = (s: { startDate: string }): number => Number(s.startDate.slice(0, 4));
const rangeOf = (s: PeriodSummary): PeriodRange => ({ period: summaryKindOf(s), startDate: s.startDate, endDate: s.endDate });
/** 写信的人现在叫什么：自带的几位跟着主题包走 */
const writerOf = (s: Pick<PeriodSummary, 'promptPresetId' | 'promptPresetName'>): string => voiceNameOf({ id: s.promptPresetId, name: s.promptPresetName });
// @copy
const md = (d: Date | string): string => { const x = new Date(d); return `${x.getMonth() + 1} 月 ${x.getDate()} 日`; };

type View = 'home' | 'job' | 'list' | 'letter';

/** 正在写 / 写好还没存的那封 */
function JobBody({ job, onSavedRecap }: { job: SummaryJob; onSavedRecap: (s: PeriodSummary) => void }) {
  const { acts, settings } = useAppStore(useShallow(s => ({ acts: s.activities, settings: s.settings })));
  const src = job.req ?? job.draft, year = job.period === 'year', writing = isSummaryJobRunning(job), text = job.status === 'streaming' || job.status === 'done';
  // 简报还没组好的那一小会儿：先按同一个口径自己数
  const stats = useMemo(() => (src || year ? null : periodStats(forOthers(acts), job, settings.summaryIncludeSpecial === true)), [src, year, acts, job, settings.summaryIncludeSpecial]);
  const more = job.continues < SUMMARY_CONTINUE_LIMIT;
  return (
    <>
      {!year ? <Strip count={src?.activityCount ?? stats!.count} points={src?.totalPoints ?? stats!.points} {...(src ? { attrs: src.attributePoints } : { top: stats!.top })} writing={writing} tag={job.status === 'done' ? '还没存' : undefined} />
        // 年度的：信还没影子时给一张卡，回开场里去看；有了字，纸上头自己就有那座城
        : !text && <Suspense fallback={hold}><AnnualJobCard year={yearOf(job)} /></Suspense>}
      {(job.status === 'preparing' || job.status === 'thinking') && <Waiting job={job} />}
      {text && (year
        ? <Suspense fallback={<LetterText text={job.text} writing={writing} />}><AnnualPaper year={yearOf(job)} recap={job.recap} text={job.text} date={job.draft?.createdAt} writing={writing} unsigned={job.truncated && more} /></Suspense>
        : <LetterText text={job.text} writing={writing} />)}
      {job.status === 'error' && (
        <>
          <LkHint tone="bad" role="alert"><span className="whitespace-pre-line">{job.error}</span></LkHint>
          {/* 信没写成，开场的数字还在：先单独存下来，免得返回 / 重试时一起丢了 */}
          {year && job.recap && <LkBtn icon="cal" onClick={() => { const r = job.recap!; void archiveRecap(r).then(s => { cancelSummaryJob(); onSavedRecap(s); }); }} data-testid="summary-save-recap">只把这一年的数存下来</LkBtn>}
        </>
      )}
      {job.status === 'done' && job.truncated && (
        <LkHint tone="warn" data-testid="summary-cut">
          <span className="block">{!more ? '接过三次了，剩下的就这样吧。存下来，或者重写。' : job.error ? `没接上：${job.error}` : '写到一半断了，可以从断的地方接着写。'}</span>
          {more && <LkBtn size="xs" tone="pri" className="mt-2" onClick={() => continueSummaryJob(settings)} data-testid="summary-continue">接着写</LkBtn>}
        </LkHint>
      )}
      {job.status === 'done' && !job.truncated && job.draft && (
        <>
          <Rounds letter={job.draft} />
          <AskBar letter={job.draft} writer={writerOf(job.draft)} question={job.draft.question} />
        </>
      )}
    </>
  );
}

/** 归档里的一封 */
function LetterBody({ s }: { s: PeriodSummary }) {
  const ai = useAppStore(x => aiConfigured(x.settings)), year = summaryKindOf(s) === 'year';
  if (isLocalRecap(s)) {
    return (
      <>
        <Suspense fallback={hold}><AnnualKept summary={s} /></Suspense>
        <LetterText text={s.content} />
        <LkHint>这一份只存了数字，没有信。{annualWindowYear() === yearOf(s) ? `${ai ? '' : '配好 AI 服务以后，'}在「成长总结」头一页那张卡下面点「写一封信」，存好就换掉这一份。` : ''}</LkHint>
      </>
    );
  }
  return (
    <>
      {year
        ? <Suspense fallback={<LetterText text={s.content} />}><AnnualPaper year={yearOf(s)} saved={s} recap={s.recap} text={s.content} date={s.createdAt} /></Suspense>
        : <><Strip count={s.activityCount} points={s.totalPoints} attrs={s.attributePoints} /><LetterText text={s.content} /></>}
      <Rounds letter={s} />
      <p className="sm-foot-note">{[`${md(s.createdAt)}写的`, s.autoWritten && '自动写好的', s.deliberate && '用的深思熟虑'].filter(Boolean).join(' · ')}</p>
    </>
  );
}

export interface SummaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultPeriod?: SummaryPeriod;
  /** 打开时直达这一封（助手的「看总结」/ 点通知）；找不到就照常从头一页开始 */
  openSummaryId?: string;
}

export default function SummaryModal({ isOpen, onClose, defaultPeriod = 'week', openSummaryId }: SummaryModalProps) {
  const { summaries, loadSummaries, markSummaryViewed, deleteSummary, saveSummary } = useAppStore(useShallow(s => ({
    summaries: s.summaries, loadSummaries: s.loadSummaries, markSummaryViewed: s.markSummaryViewed, deleteSummary: s.deleteSummary, saveSummary: s.saveSummary,
  })));
  const job = useSummaryJobs(s => s.job), running = isSummaryJobRunning(job), anim = useBoldness(), writers = useWriters();
  // 第 27 批：弹层开着 = 人在看总结（顶部横幅不再提、写完不另发通知）
  useWatchAIJob('summary', isOpen);

  const [view, setView] = useState<View>('home');
  const [pick, setPick] = useState<HomePick>({ period: 'week', offset: 0 });
  const [letterId, setLetterId] = useState<string | null>(null);
  const [tidy, setTidy] = useState(false);
  /** 要点第二下才算数的：停下（已经写了字）、重写（丢掉草稿） */
  const [sure, setSure] = useState<'stop' | 'redo' | null>(null);
  const [saving, setSaving] = useState(false);
  const body = useRef<HTMLDivElement>(null), stick = useRef(true), listAt = useRef(0);

  const letter = useMemo(() => summaries.find(s => s.id === letterId) ?? null, [summaries, letterId]);
  // 那封被删了 / 那条任务已经没了：退到还站得住的那一层
  const shown: View = view === 'job' && !job ? 'home' : view === 'letter' && !letter ? 'list' : view;

  useEffect(() => {
    if (!isOpen) return;
    void loadSummaries();
    setTidy(false); setSure(null); setLetterId(null); setPick(firstPick(defaultPeriod === 'month' ? 'month' : 'week'));
    listAt.current = 0;
    // 年度入口挂着的时候开过弹层 = 看到入口了：记录页的红点不必再亮
    const y = annualWindowYear();
    if (y !== null) markAnnualEntrySeen(y);
    // 指定了某一封 → 由下面那个 effect 直达；不然有在写的 / 没存的就先给它
    if (openSummaryId) { setView('home'); return; }
    setView(!!useSummaryJobs.getState().job || restoreSummaryDraft() ? 'job' : 'home');
  // 只在打开的那一下摆位置；开着的时候 defaultPeriod 变了（过了零点）不把人拽走
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, openSummaryId]);

  const open = (s: PeriodSummary) => {
    if (shown === 'list') listAt.current = body.current?.closest('[data-sheet-body]')?.scrollTop ?? 0;
    void markSummaryViewed(s.id);
    setLetterId(s.id); setView('letter');
  };
  // 直达指定的那一封：读到了就打开（只跳一次）
  const jumped = useRef<string | null>(null);
  useEffect(() => {
    if (!isOpen) { jumped.current = null; return; }
    if (!openSummaryId || jumped.current === openSummaryId) return;
    const target = summaries.find(x => x.id === openSummaryId);
    if (!target) return;
    jumped.current = openSummaryId;
    void markSummaryViewed(target.id);
    setLetterId(target.id); setView('letter');
  }, [isOpen, openSummaryId, summaries, markSummaryViewed]);

  // 换一层就回到顶上；从信回到列表，停在刚才那一行
  useEffect(() => {
    const box = body.current?.closest('[data-sheet-body]');
    if (!isOpen || !box) return;
    box.scrollTop = shown === 'list' ? listAt.current : 0;
    stick.current = true;
    const onScroll = () => { stick.current = box.scrollHeight - box.scrollTop - box.clientHeight < 48; };
    box.addEventListener('scroll', onScroll, { passive: true });
    return () => box.removeEventListener('scroll', onScroll);
  }, [isOpen, shown, letterId]);
  // 写的时候跟着往下走；人往回翻着读了，就不追
  useEffect(() => {
    const box = body.current?.closest('[data-sheet-body]');
    if (shown === 'job' && job?.status === 'streaming' && box && stick.current) box.scrollTop = box.scrollHeight;
  }, [shown, job?.text, job?.status]);
  useEffect(() => { if (!sure) return; const t = window.setTimeout(() => setSure(null), 4000); return () => window.clearTimeout(t); }, [sure]);
  useEffect(() => { setSure(null); }, [job?.status, shown]);

  const write = (r: PeriodRange) => { startSummaryJob({ settings: useAppStore.getState().settings, ...r }); setView('job'); };
  /** 没写成，再来一次：还是这一期；年度的数用刚才放过的那一份 */
  const retry = () => {
    if (!job) return;
    const { period, startDate, endDate, recap } = job;
    cancelSummaryJob();
    startSummaryJob({ settings: useAppStore.getState().settings, period, startDate, endDate, recap });
  };
  /** 丢掉手上这份，回到头一页，还停在它那一期 */
  const drop = () => {
    if (job && job.period !== 'year') {
      const period = job.period;
      for (let o = 0; o > -60; o--) if (periodAt(period, o).startDate === job.startDate) { setPick({ period, offset: o }); break; }
    }
    cancelSummaryJob(); setView('home');
  };
  const keep = async () => {
    if (!job?.draft || saving) return;
    setSaving(true);
    try { const s = await archiveDraft(job.draft); setLetterId(s.id); setView('letter'); showLkToast({ text: '存进「写过的信」了', icon: 'okc' }); } finally { setSaving(false); }
  };
  const remove = (id: string) => {
    const s = summaries.find(x => x.id === id);
    void deleteSummary(id).then(() => { if (s) showLkToast({ text: '删掉了一封', icon: 'trash', action: { label: '放回去', run: () => saveSummary(s) } }); });
  };

  const back = shown === 'letter' ? () => setView('list') : shown === 'list' ? () => (tidy ? setTidy(false) : setView(job ? 'job' : 'home')) : undefined;
  const by = job?.req ? voiceNameOf(job.req.preset) : job?.draft ? writerOf(job.draft) : writers.active.name;
  const title = shown === 'home' ? '成长总结' : shown === 'list' ? '写过的信'
    : shown === 'letter' ? (letter && isLocalRecap(letter) ? `${yearOf(letter)} 年` : letterTitle(letter ? writerOf(letter) : ''))
      : running ? ([...by].length <= 5 ? `${by}在写` : '正在写') : job?.status === 'error' ? '没写成' : letterTitle(by);
  const side = shown === 'home' ? (summaries.length > 0 && <button type="button" className="lk-link" onClick={() => { listAt.current = 0; setView('list'); }} data-testid="summary-list">写过的 {summaries.length} 封</button>)
    : shown === 'list' ? (summaries.length > 0 && <button type="button" className="lk-link" onClick={() => setTidy(t => !t)} data-testid="summary-tidy">{tidy ? '好了' : '整理'}</button>)
      : <span className="lk-fine lk-tn">{shown === 'letter' ? letter && !isLocalRecap(letter) && rangeShort(rangeOf(letter)) : job && rangeShort(job)}</span>;

  const foot = shown === 'home' ? <HomeFoot pick={pick} job={job ? (running ? 'running' : 'draft') : null} onWrite={write} onJob={() => setView('job')} onSettings={goSettings} />
    : shown === 'list' ? (tidy ? undefined : <div className="lk lk-form"><LkBtn icon="pen" onClick={() => setView(job ? 'job' : 'home')}>{job ? (running ? '回到正在写的那封' : '回到还没存的那封') : '写新的'}</LkBtn></div>)
      : shown === 'letter' ? (letter && !isLocalRecap(letter) ? <div className="lk lk-form"><AskBar key={letter.id} letter={letter} writer={writerOf(letter)} question={letter.question} /></div> : undefined)
        : job && (
          <div className="lk lk-form">
            {running ? <LkBtn tone={sure === 'stop' ? 'dng' : 'sec'} icon={sure === 'stop' ? undefined : 'x'} onClick={() => { if (job.text.trim() && sure !== 'stop') setSure('stop'); else drop(); }} data-testid="summary-stop">{sure === 'stop' ? '再点一下就停，写的不留' : '停下'}</LkBtn>
              : job.status === 'error' ? <div className="lk-btns"><LkBtn onClick={drop}>返回</LkBtn><LkBtn tone="pri" main icon="loop" onClick={retry} data-testid="summary-retry">再试一次</LkBtn></div>
                : <div className="lk-btns"><LkBtn tone={sure === 'redo' ? 'dng' : 'sec'} onClick={() => (sure === 'redo' ? drop() : setSure('redo'))} data-testid="summary-redo">{sure === 'redo' ? '丢掉重写' : '重写'}</LkBtn><LkBtn tone="pri" main icon="check" disabled={!job.draft || saving} onClick={() => void keep()} data-testid="summary-save">{saving ? '在存…' : '存下来'}</LkBtn></div>}
          </div>
        );

  return (
    <>
      <SheetModal isOpen={isOpen} onClose={onClose} onBack={back} title={title} tight titleSide={<div className="lk shrink-0">{side}</div>} footer={foot}>
        <motion.div ref={body} key={shown === 'letter' ? letterId : shown} data-summary-view={shown} initial={anim ? { opacity: 0, y: 8 } : false} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18 }}>
          {shown === 'home' ? <HomeView pick={pick} onPick={setPick} onOpen={open} onSettings={goSettings} />
            : shown === 'list' ? <ListView summaries={summaries} tidy={tidy} onOpen={open} onDelete={remove} />
              : (
                <div className={cx('lk lk-form sm-view', shown === 'job' && running && 'job')}>
                  {shown === 'job' && job && <JobBody job={job} onSavedRecap={s => { setLetterId(s.id); setView('letter'); }} />}
                  {shown === 'letter' && letter && <LetterBody s={letter} />}
                </div>
              )}
        </motion.div>
      </SheetModal>
      {isOpen && <LkToastHost />}
    </>
  );
}
