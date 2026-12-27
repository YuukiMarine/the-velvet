import { useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useShallow } from 'zustand/react/shallow';
import { create } from 'zustand';
import { db } from '@/db';
import { useAppStore, toLocalDateKey } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { getAIConfig } from '@/utils/aiClient';
import { isKnownQuestTemplate, questBoardUnlocked, questProgress, weekRangeOf, type QuestData } from '@/utils/questBoard';
import type { ActivityImage, DailyDivination, LedgerEntry, Quest } from '@/types';
import { usePageLive } from '@/ui/pageLive';
export interface QuestBoardItem { quest: Quest; progress: number; done: boolean; claimed: boolean }

/**
 * 「本周委托看过了没」（第 14 批）：周一刷出新的三张后，任务页的「委托」入口挂红点，打开抽屉就消。
 * 记在本机（按设备）；用一个小 store 让入口和抽屉同步刷新。
 */
const QUEST_SEEN_KEY = 'velvet:questBoardSeenWeek.v1';
const readSeenWeek = (): string => { try { return localStorage.getItem(QUEST_SEEN_KEY) ?? ''; } catch { return ''; } };
export const useQuestSeen = create<{ week: string; mark: (week: string) => void }>((set) => ({
  week: readSeenWeek(),
  mark: (week) => { try { localStorage.setItem(QUEST_SEEN_KEY, week); } catch { /* 存不了就只在这次运行里消 */ } set({ week }); },
}));

interface Aux { divinations: DailyDivination[]; images: ActivityImage[]; ledger: LedgerEntry[] }

export function useQuestBoard() {
  const { activities, todos, todoCompletions, summaries, battleState, settings } = useAppStore(useShallow((s) => ({
    activities: s.activities, todos: s.todos, todoCompletions: s.todoCompletions, summaries: s.summaries, battleState: s.battleState, settings: s.settings,
  })));
  const pacts = useCloudSocialStore((s) => s.pacts);
  const myId = useCloudStore((s) => s.cloudUser?.id);
  const todayKey = toLocalDateKey();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const range = useMemo(() => weekRangeOf(new Date()), [todayKey]);
  const quests = useLiveQuery(() => db.quests.where('weekKey').equals(range.weekKey).sortBy('slot'), [range.weekKey]);
  const claimedTotal = useLiveQuery(() => db.quests.filter((q) => !!q.claimedAt).count(), []);
  // 收起来的时候不跟着数据库重读（每记一笔账都要把几张表整张读一遍），回来再读
  const live = usePageLive(), kept = useRef<Aux>();
  const aux = useLiveQuery(async (): Promise<Aux | undefined> => {
    if (!live) return kept.current;
    const [divinations, images, ledger] = await Promise.all([
      db.dailyDivinations.toArray(),
      db.activityImages.where('createdAt').aboveOrEqual(range.start).toArray(),
      db.ledgerEntries.toArray(),
    ]);
    return (kept.current = { divinations, images, ledger });
  }, [range.weekKey, live]);
  const unlocked = useMemo(() => questBoardUnlocked(activities), [activities]);
  const items = useMemo<QuestBoardItem[]>(() => {
    if (!quests || !aux) return [];
    const data: QuestData = {
      activities, todos, completions: todoCompletions, summaries, battleState, pacts, myId,
      divinations: aux.divinations, images: aux.images, ledger: aux.ledger,
      aiReady: !!getAIConfig(settings), trialEnabled: settings.trialEnabled, now: new Date(),
    };
    // 本版本认不出的模板（新版同步 / 备份带来的）不进列表：不显示、不计可领、不挂红点
    return quests.filter(isKnownQuestTemplate).map((q) => {
      const progress = questProgress(q, data, range);
      return { quest: q, progress: Math.min(progress, q.target), done: progress >= q.target, claimed: !!q.claimedAt };
    });
  }, [quests, aux, activities, todos, todoCompletions, summaries, battleState, pacts, myId, settings, range]);
  /** 本周里本版本认不出的委托条数（第 22 批）：委托板上提示一句「更新后可见」 */
  const foreign = useMemo(() => (quests ?? []).filter((q) => !isKnownQuestTemplate(q)).length, [quests]);
  const claimable = items.filter((i) => i.done && !i.claimed).length;
  const seenWeek = useQuestSeen((s) => s.week);
  /** 这周刷出了新委托、还没打开看过 → 入口挂红点 */
  const unseen = unlocked && items.length > 0 && seenWeek !== range.weekKey;
  return { unlocked, range, items, foreign, claimable, unseen, claimedTotal: claimedTotal ?? 0, loaded: !!quests && !!aux, attributeNames: settings.attributeNames };
}
