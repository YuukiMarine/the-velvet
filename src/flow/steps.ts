/**
 * 流程：早上先抽牌再看任务、睡前写一句话这类。到了时间首页出现那几步，做没做 App 自己看，不用点「完成」。
 */
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { db } from '@/db';
import { toLocalDateKey, useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import type { Act, Routine, Step } from '@/themepack/contract';
import { useNow } from '@/utils/dayTime';
import { usePageLive } from '@/ui/pageLive';

const minutes = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
/** 现在在不在这段里；to 比 from 早 = 跨过零点 */
export const inRoutine = (r: Pick<Routine, 'from' | 'to'>, now: Date): boolean => {
  const at = now.getHours() * 60 + now.getMinutes(), a = minutes(r.from), b = minutes(r.to);
  return a < b ? at >= a && at < b : at >= a || at < b;
};
/** 这会儿该走哪一份：几份的时间重叠时，先开始得最晚的那份 */
export const routineNow = (list: readonly Routine[], now: Date): Routine | null => {
  const at = now.getHours() * 60 + now.getMinutes(), since = (r: Routine) => (at - minutes(r.from) + 1440) % 1440;
  return list.filter((r) => inRoutine(r, now)).sort((a, b) => since(a) - since(b))[0] ?? null;
};
/** 这一份从什么时候算起。跨零点的那种，零点以后还算昨晚那一份 */
export const routineSince = (r: Pick<Routine, 'from' | 'to'>, now: Date): Date => {
  const d = new Date(now); d.setHours(0, 0, 0, 0);
  if (minutes(r.to) < minutes(r.from) && now.getHours() * 60 + now.getMinutes() < minutes(r.to)) d.setDate(d.getDate() - 1);
  return d;
};

export const STEP_ACT: Record<Step, Act> = { tarot: 'tarot', today: 'go.todos', record: 'record', ledger: 'ledger', trial: 'trial', assistant: 'assistant', plan: 'todo' };

/** 今天和助手说过话没有：聊天窗没开过时内存里没有消息，到库里看一眼 */
const useChatted = (on: boolean, since: number): boolean => {
  const last = useNavigatorStore((s) => s.messages.length), live = usePageLive(), [yes, setYes] = useState(false);
  useEffect(() => {
    if (!on || !live) return;
    let alive = true;
    void db.navigatorMessages.orderBy('createdAt').reverse().limit(40).toArray()
      .then((rows) => { if (alive) setYes(rows.some((m) => m.role === 'user' && new Date(m.createdAt).getTime() >= since)); }).catch(() => undefined);
    return () => { alive = false; };
  }, [on, live, last, since]);
  return yes;
};

/** 每一步做没做 */
export const useSteps = (r: Routine | null): boolean[] => {
  const s = useAppStore(useShallow((x) => ({ activities: x.activities, ticks: x.todoCompletions, todos: x.todos, ledger: x.ledgerEntries, draw: x.dailyDivination, progress: x.getTodayTodoProgress })));
  const now = useNow(), from = r ? routineSince(r, now) : now, since = from.getTime(), day = toLocalDateKey(from), today = toLocalDateKey(now);
  const chatted = useChatted(!!r?.steps.some((x) => x.do === 'assistant'), since);
  if (!r) return [];
  const mine = s.activities.filter((a) => new Date(a.date).getTime() >= since);
  const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);
  const done: Record<Step, () => boolean> = {
    tarot: () => !!s.draw && s.draw.date >= day,
    today: () => s.ticks.some((c) => c.date >= day && c.count > 0) || s.todos.some((x) => !x.isBigDeal && s.progress(x.id).isComplete),
    record: () => mine.some((a) => a.method === 'local' && !a.category && !a.trial),
    ledger: () => s.ledger.some((e) => new Date(e.createdAt ?? e.date).getTime() >= since),
    trial: () => mine.some((a) => !!a.trial),
    assistant: () => chatted,
    plan: () => s.todos.some((x) => x.startDate !== undefined && x.startDate > today && x.startDate <= toLocalDateKey(tomorrow) && new Date(x.createdAt).getTime() >= since),
  };
  return r.steps.map((x) => done[x.do]());
};
