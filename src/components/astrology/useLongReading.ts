/**
 * 中长期占卜的流程：问题 → （长远打算先注入底色）→ 六张里选三张 → 翻开 → 后台解读 → 详情、追问。画面在 LongReadingFlow.tsx。
 * 请求跑在模块级任务里（utils/tarotJobs），这里只订阅：切页不打断，回来接着看；进程被杀过，参数还存着，可以用同一副牌重来。
 */
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ALL_TAROT, MAJOR_ARCANA, TAROT_BY_ID, drawRandomCards, periodHasBase, randomOrientation, spreadPositionsFor, type TarotCardData } from '@/constants/tarot';
import { copyText } from '@/i18n/core';
import { useAppStore, toLocalDateKey } from '@/store';
import type { DrawnCard, LongReading, LongReadingPeriod, TarotOrientation } from '@/types';
import { aiConfigured } from '@/utils/aiClient';
import { useWatchAIJob } from '@/utils/aiJobs';
import {
  TAROT_CONTINUE_LIMIT, acceptFollowJob, acceptLongJob, ackFollowJob, ackLongJob, clearLongPending, continueFollowJob, continueLongJob,
  readLongPending, restoreFollowJob, retryFollowJob, startFollowJob, startLongJob, useTarotJobs, type LongPending,
} from '@/utils/tarotJobs';
import { useThinkProgress } from '@/utils/thinkProgress';

export type LongPhase =
  | 'form'        // 问题 + 周期
  | 'base'        // 长远打算：长按注入命运的波纹，抽一张「底色」（先不翻开）
  | 'pick'        // 六张里选三张
  | 'turn'        // 选中的依次翻开
  | 'read'        // 后台在写
  | 'done';       // 看详情

export interface Seat { card: TarotCardData; orientation: TarotOrientation }

/** 同时最多两条没到期的 */
export const LONG_CAP = 2;
/** 底色抽好以后停这么久，再把六张牌摆出来 */
const BASE_HOLD_MS = 900;
/** 依次翻开用的时间 */
const TURN_MS = 1500;

const toSeat = (d: DrawnCard): Seat | null => { const card = TAROT_BY_ID[d.cardId]; return card ? { card, orientation: d.orientation } : null; };
export const toSeats = (list: DrawnCard[]): Seat[] => list.map(toSeat).filter((c): c is Seat => !!c);
const toDrawn = (c: Seat): DrawnCard => ({ cardId: c.card.id, orientation: c.orientation });
const roll = (n: number, pool: TarotCardData[] = ALL_TAROT): Seat[] => drawRandomCards(n, pool).map((card) => ({ card, orientation: randomOrientation() }));

export function useLongReading(opened: LongReading | null, onBack: () => void) {
  const { settings, countActiveReadings } = useAppStore(useShallow((s) => ({ settings: s.settings, countActiveReadings: s.countActiveReadings })));
  const job = useTarotJobs((s) => s.long), noKey = !aiConfigured(settings);
  // 新占卜挂着 = 在看中长期占卜；归档详情挂着 = 在看这条的追问（顶部横幅不再提，写完不另发通知）
  useWatchAIJob('long', !opened);
  const [phase, setPhase] = useState<LongPhase>(opened ? 'done' : 'form');
  const [reading, setReading] = useState<LongReading | null>(opened);
  const [question, setQuestion] = useState(''), [period, setPeriod] = useState<LongReadingPeriod>('midterm');
  const [seats, setSeats] = useState<Seat[]>([]), [picked, setPicked] = useState<number[]>([]), [base, setBase] = useState<Seat | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 进程被杀过、参数还在：表单上给「用同一副牌继续」
  const [kept, setKept] = useState<LongPending | null>(() => (job || opened ? null : readLongPending()));
  const progress = useThinkProgress(job?.tracker ?? null, !!job && job.status === 'thinking');

  // 挂上来时有任务就接上：跑着的 → 解读中；写完的 → 详情；断掉的 → 解读中加一行错误
  useEffect(() => {
    if (opened || !job) return;
    setQuestion(job.question); setPeriod(job.period); setSeats(toSeats(job.candidates)); setPicked(job.pickedIndices); setBase(job.base ? toSeat(job.base) : null);
    if (job.status === 'done' && job.result) { setReading(job.result); setPhase('done'); return; }
    if (job.status === 'error') setError(job.error ?? copyText('生成失败'));
    setPhase('read');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!job || (phase !== 'read' && phase !== 'turn')) return;
    if (job.status === 'done' && job.result) { setReading(job.result); setPhase('done'); }
    else if (job.status === 'error') { setError(job.error ?? copyText('生成失败')); setPhase('read'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.status]);

  // 手记晚一步到：只并手记。任务里那份 result 是主解读写完时的快照，整份换上会把这期间刚追加的追问冲掉
  useEffect(() => {
    const res = job?.result;
    if (job?.status === 'done' && res && reading && res.id === reading.id && res.memo !== reading.memo) setReading((cur) => (cur && cur.id === res.id ? { ...cur, memo: res.memo } : cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.result?.memo]);

  const full = !opened && countActiveReadings() >= LONG_CAP;
  const spread = useMemo(() => [...(base ? [base] : []), ...picked.map((i) => seats[i]).filter((c): c is Seat => !!c)], [base, picked, seats]);

  return {
    phase, reading, setReading, question, setQuestion, period, setPeriod, seats, picked, base, error, kept, noKey, full, progress,
    active: countActiveReadings(),
    /** 翻开以后的牌序：底色（有的话）在前，后面是牌阵三位 */
    spread, places: spreadPositionsFor(period, spread.length),
    text: job?.text ?? '', busy: !!job && (job.status === 'thinking' || job.status === 'streaming'), thinking: !!job?.thinking,
    toForm: () => setPhase('form'),
    start: () => {
      if (!question.trim() || full) return;
      setBase(null); setError(null);
      // 长远打算：先长按注入命运，抽出底色（牌背朝上），再从六张里选三张
      if (periodHasBase(period)) { setPhase('base'); return; }
      setSeats(roll(6)); setPicked([]); setPhase('pick');
    },
    /** 长按注满：从大阿卡纳里抽一张作底色，先不翻开；停一拍再进选牌 */
    infuse: () => {
      setBase(roll(1, MAJOR_ARCANA)[0]);
      window.setTimeout(() => { setSeats(roll(6)); setPicked([]); setPhase('pick'); }, BASE_HOLD_MS);
    },
    toggle: (i: number) => setPicked((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : cur.length >= 3 ? cur : [...cur, i])),
    reveal: () => {
      if (picked.length !== 3) return;
      if (noKey) { setError(copyText('请先在「设置 → AI 服务」中配置 API 密钥。中长期占卜无法离线完成。')); return; }
      setError(null); setPhase('turn');
      // 翻牌的时候任务已经在跑；翻完切到解读中（多半还在思考）
      startLongJob({ settings, question: question.trim(), period, candidates: seats.map(toDrawn), pickedIndices: picked, base: base ? toDrawn(base) : undefined });
      window.setTimeout(() => setPhase((p) => (p === 'turn' ? 'read' : p)), TURN_MS);
    },
    /** 进程被杀后回来：同一副牌、同一个问题重跑 */
    resume: () => {
      if (!kept) return;
      setQuestion(kept.question); setPeriod(kept.period); setSeats(toSeats(kept.candidates)); setPicked(kept.pickedIndices); setBase(kept.base ? toSeat(kept.base) : null);
      setError(null); setKept(null); setPhase('read');
      startLongJob({ settings, question: kept.question, period: kept.period, candidates: kept.candidates, pickedIndices: kept.pickedIndices, base: kept.base, id: kept.id });
    },
    discard: () => { clearLongPending(); setKept(null); },
    // 写到一半断了：接着写（最多三次）/ 已写的部分直接存成解读 / 回去重新选
    canGoOn: !!job && job.truncated && job.continues < TAROT_CONTINUE_LIMIT, canKeep: !!job && job.truncated && !!job.full.trim(),
    goOn: () => { setError(null); continueLongJob(settings); },
    keep: () => { setError(null); void acceptLongJob(settings); },
    redo: () => { ackLongJob(); setError(null); setPhase('pick'); },
    close: () => { ackLongJob(); onBack(); },
    /** 主解读那次请求的 user 消息（带简报）还在就复用；归档详情里没有，追问按 reading 重建 */
    promptUser: job?.result && reading && job.result.id === reading.id ? job.promptUser : undefined,
  };
}

/** 追问：每条解读只有一次。面板关掉、切页都不影响后台那一条 */
export function useFollowUp(reading: LongReading | null, setReading: (fn: (r: LongReading | null) => LongReading | null) => void, opened: boolean, promptUser?: string) {
  const settings = useAppStore((s) => s.settings), job = useTarotJobs((s) => s.follow);
  useWatchAIJob('follow', opened);
  const [open, setOpen] = useState(false), [phase, setPhase] = useState<'form' | 'pick' | 'read' | 'done'>('form');
  const [question, setQuestion] = useState(''), [seats, setSeats] = useState<Seat[]>([]), [picked, setPicked] = useState<number | null>(null), [error, setError] = useState<string | null>(null);
  const progress = useThinkProgress(job?.tracker ?? null, !!job && job.status === 'thinking');
  const mine = !!job && !!reading && job.readingId === reading.id;

  // 打开归档详情：正在跑 / 刚断掉的追问接回来。内存里没有、盘上有上次没写完的 → 先按解读内容把任务重建回内存
  useEffect(() => {
    if (!opened || !reading) return;
    const j = job && job.readingId === reading.id ? job : restoreFollowJob(settings, reading) ? useTarotJobs.getState().follow : null;
    if (!j || j.readingId !== reading.id || j.status === 'done') return;
    setOpen(true); setQuestion(j.question); setSeats(toSeats(j.candidates)); setPicked(j.pickedIndex); setPhase('read');
    if (j.status === 'error') setError(j.error ?? copyText('回应失败'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!job || !mine) return;
    if (job.status === 'done' && job.result) {
      const f = job.result;
      setReading((r) => (r && !(r.followUps ?? []).some((x) => x.id === f.id) ? { ...r, followUps: [...(r.followUps ?? []), f] } : r));
      setPhase('done'); ackFollowJob();
    } else if (job.status === 'error') setError(job.error ?? copyText('回应失败'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.status]);

  const live = useAppStore((s) => (reading ? s.longReadings.find((r) => r.id === reading.id) : undefined)) ?? reading;
  const can = !!live && !live.archived && live.expiresAt >= toLocalDateKey() && (live.followUps?.length ?? 0) < 1;

  return {
    // 写完就不再留面板：上面的追问列表已经从 store 拿到这一条，原地接上
    open: open && phase !== 'done', can: can && !open, phase, question, setQuestion, seats, picked, error, progress,
    text: mine ? job.text : '', busy: mine && (job.status === 'thinking' || job.status === 'streaming'), thinking: mine && !!job.thinking,
    ask: () => { setOpen(true); setPhase('form'); setQuestion(''); setError(null); },
    close: () => setOpen(false),
    draw: () => { if (!question.trim()) return; setSeats(roll(3)); setPicked(null); setPhase('pick'); },
    pick: (i: number) => {
      if (!reading) return;
      setPicked(i); setPhase('read'); setError(null);
      startFollowJob({ settings, reading, question: question.trim(), candidates: seats.map(toDrawn), pickedIndex: i, promptUser });
    },
    // 断在半截：接着写（最多三次）/ 已写的部分直接存成追问；一开头就没连上：同一个问题、同一张牌重问
    canGoOn: mine && job.truncated && job.continues < TAROT_CONTINUE_LIMIT, canKeep: mine && job.status === 'error' && job.truncated && !!job.full.trim(), canRetry: mine && job.status === 'error' && !job.truncated,
    goOn: () => { setError(null); continueFollowJob(); },
    keep: () => { setError(null); void acceptFollowJob(); },
    retry: () => { if (!reading) return; setError(null); void retryFollowJob(settings, reading, promptUser); },
  };
}
