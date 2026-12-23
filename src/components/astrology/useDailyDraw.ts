/**
 * 今日塔罗的流程：三张大阿卡纳里抽一张，解读在后台跑（utils/tarotJobs），画面在 DailyDraw.tsx。
 *   · 三张候选一抽出来就存盘：中途退出、切页、进程被杀，回来还是同一副牌
 *   · 选中哪一张也马上存；没接上 AI、或者用户自己要离线，就用牌面写好的通用解读
 */
import { useEffect, useRef, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useShallow } from 'zustand/react/shallow';
import { MAJOR_ARCANA, TAROT_BY_ID, drawRandomCards, randomBonusMultiplier, randomOrientation, type TarotCardData } from '@/constants/tarot';
import { copyText } from '@/i18n/core';
import { useAppStore, toLocalDateKey } from '@/store';
import type { DailyDivination, TarotOrientation } from '@/types';
import { aiConfigured } from '@/utils/aiClient';
import { useWatchAIJob } from '@/utils/aiJobs';
import { TAROT_CONTINUE_LIMIT, clearDailyPending, continueDailyJob, readDailyPending, startDailyJob, useTarotJobs, writeDailyPending } from '@/utils/tarotJobs';
import { buildOfflineDaily } from '@/utils/tarotOffline';
import { useThinkProgress } from '@/utils/thinkProgress';

export type DrawPhase =
  | 'init'        // 还没算出该停在哪
  | 'mix'         // 还没抽：正在洗牌
  | 'pick'        // 三张等着点
  | 'flip'        // 点中的那张正在翻
  | 'read'        // 解读在后台跑（思维链 / 一个字一个字地写）
  | 'done'
  | 'error';

export interface Drawn { card: TarotCardData; orientation: TarotOrientation }

/** 点中到翻完的时间：等牌翻过来再发请求，画面和数据对得上 */
export const FLIP_MS = 700;

export function useDailyDraw() {
  const { daily, settings, saveDailyDivination } = useAppStore(useShallow((s) => ({ daily: s.dailyDivination, settings: s.settings, saveDailyDivination: s.saveDailyDivination })));
  const job = useTarotJobs((s) => s.daily);
  // 这一页挂着 = 人就在看今日塔罗：顶部横幅不再提它，写完也不另发通知
  useWatchAIJob('daily');
  const today = toLocalDateKey(), jobToday = job && job.date === today ? job : null;
  const progress = useThinkProgress(jobToday?.tracker ?? null, !!jobToday && jobToday.status === 'thinking');
  const [phase, setPhase] = useState<DrawPhase>('init');
  const [cards, setCards] = useState<Drawn[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const noKey = !aiConfigured(settings);
  /** 桌上这副牌是这次进来现洗的 */
  const rolled = useRef(false);

  const roll = () => {
    const list = drawRandomCards(3, MAJOR_ARCANA).map((card) => ({ card, orientation: randomOrientation() }));
    setCards(list); setPicked(null);
    writeDailyPending({ date: today, cards: list.map((c) => ({ id: c.card.id, orientation: c.orientation })), pickedIndex: null });
  };

  // 今天抽过了就直接是结果；有后台任务就接上；有存着的牌就拿出来；都没有才洗牌。
  // 依赖里带 date：跨日的时候 id 可能没变，date 不等于今天也要重来
  useEffect(() => {
    if (daily && daily.date === today) { rolled.current = false; clearDailyPending(); setPhase('done'); return; }
    // 牌刚洗下去就又跑到这儿（开发模式每次进页都会把这段跑两遍）：接着洗，别跳到「挑一张」
    if (rolled.current) return;
    const kept = readDailyPending();
    if (kept) {
      const list = kept.cards.map((c) => ({ card: TAROT_BY_ID[c.id], orientation: c.orientation })).filter((c): c is Drawn => !!c.card);
      if (list.length === kept.cards.length) {
        setCards(list);
        if (jobToday && list[jobToday.pickedIndex]) {
          setPicked(jobToday.pickedIndex);
          if (jobToday.status === 'error') { setError(jobToday.error ?? copyText('解读失败')); setPhase('error'); } else setPhase('read');
        } else if (kept.pickedIndex !== null && list[kept.pickedIndex]) {
          // 选过牌，任务却不在内存里（进程被杀过）：牌不变，直接给「重试 / 离线」
          setPicked(kept.pickedIndex); setError(copyText('上次的解读没能完成——这张牌已经为你留着，直接继续就好。')); setPhase('error');
        } else { setPicked(null); setPhase('pick'); }
        return;
      }
    }
    roll(); rolled.current = true; setPhase('mix');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daily?.id, daily?.date]);

  // 任务出错 → 停在出错那一步（写成了会进 store，由上面那条切到结果）
  useEffect(() => {
    if (jobToday?.status !== 'error' || phase !== 'read') return;
    setError(jobToday.error ?? copyText('解读失败')); setPhase('error');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobToday?.status]);

  /** again：从出错那一步重来。那时 phase 还是闭包里的旧值，不能拿它当门槛 */
  const pick = async (i: number, offline = false, again = false) => {
    if (!again && phase !== 'pick') return;
    setPicked(i); setPhase('flip');
    // 先把「选了哪张」存下来：从这一刻起怎么中断都不丢牌
    const kept = readDailyPending();
    if (kept) writeDailyPending({ ...kept, pickedIndex: i });
    const { card, orientation } = cards[i], drawnFrom = cards.map((c) => c.card.id);
    await new Promise((r) => setTimeout(r, FLIP_MS));
    if (offline || noKey) {
      const o = buildOfflineDaily(card, orientation);
      const row: DailyDivination = { id: uuidv4(), date: today, drawnFrom, pickedIndex: i, cardId: card.id, orientation, effect: { attribute: o.attribute, multiplier: randomBonusMultiplier(orientation) }, narration: o.narration, advice: o.advice, fortune: o.fortune, source: 'offline', createdAt: new Date() };
      await saveDailyDivination(row);
      clearDailyPending(); setPhase('done');
      return;
    }
    setError(null); setPhase('read');
    startDailyJob({ settings, cardId: card.id, orientation, drawnFrom, pickedIndex: i });
  };
  const again = (offline: boolean) => { if (picked === null) return; setError(null); void pick(picked, offline, true); };
  // 写到一半断了不作废：半截留着，从断处接着写（最多三次）
  const canGoOn = !!jobToday && jobToday.status === 'error' && jobToday.truncated && jobToday.continues < TAROT_CONTINUE_LIMIT;

  return {
    phase, cards, picked, error, noKey, canGoOn, progress,
    today: daily && daily.date === today ? daily : null,
    text: jobToday?.text ?? '', thinking: !!jobToday?.thinking,
    /** 洗完了，或者等不及点了一下 */
    ready: () => setPhase((p) => (p === 'mix' ? 'pick' : p)),
    pick: (i: number) => void pick(i),
    retry: () => again(false), offline: () => again(true),
    goOn: () => { if (!canGoOn) return; setError(null); setPhase('read'); continueDailyJob(settings); },
  };
}
