/** 小卡片上能写的那些数（名单在 themepack/contract 的 FACTS）：要哪个算哪个，没用到的不算 */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { toLocalDateKey, useAppStore } from '@/store';
import type { CardRow, Fact, PackCard } from '@/themepack/contract';
import type { AttributeId } from '@/types';
import { useNow } from '@/utils/dayTime';
import { budgetPulse } from '@/utils/ledgerBudget';
import { fmtMoney, sym } from '@/utils/ledgerFormat';
import { computeTotalLv } from '@/utils/lvTiers';
import { calcCurrentStreak, streakDates } from '@/utils/streak';
import { tickableOf, todayTodosOf } from '@/utils/todayTodos';
import { trialMinutes } from '@/utils/trial';

/** n 拿去画进度条；text 写在卡上。没有这个数（没设预算、没置顶目标）就是一横，none 记一笔 */
export interface Num { n: number; text: string; none?: boolean }
const NONE: Num = { n: 0, text: '—', none: true };
const num = (n: number): Num => ({ n, text: n.toLocaleString('en-US') });

type State = ReturnType<typeof useAppStore.getState>;
type Source = Pick<State, 'todos' | 'activities' | 'attributes' | 'ledgerEntries' | 'callingCards' | 'confidants' | 'settings' | 'getTodayTodoProgress' | 'getCallingCardProgress' | 'getLedgerPeriod' | 'getBudget'>;

export const factReader = (s: Source, now: Date): ((key: Fact) => Num) => {
  const today = toLocalDateKey(now), money = (n: number): Num => ({ n, text: `${n < 0 ? '−' : ''}${sym(s.settings.currency)}${fmtMoney(n)}` });
  const held = new Map<string, unknown>();
  const once = <T>(key: string, make: () => T): T => { if (!held.has(key)) held.set(key, make()); return held.get(key) as T; };
  const todos = () => once('todos', () => {
    const list = tickableOf(todayTodosOf(s.todos, (id) => s.getTodayTodoProgress(id).count, now));
    return { total: list.length, done: list.filter((x) => s.getTodayTodoProgress(x.id).isComplete).length };
  });
  // 升级、解锁这些是 App 自己写的，不算他记的
  const records = () => once('records', () => s.activities.filter((a) => a.method === 'local' && !a.category).map((a) => toLocalDateKey(new Date(a.date))));
  const pulse = () => once('pulse', () => {
    const period = s.getLedgerPeriod(today), limit = s.getBudget(period.key)?.monthlyLimit ?? 0;
    return { ...budgetPulse(s.ledgerEntries, period, limit || 1, today), set: limit > 0 };
  });
  const read = (key: Fact): Num => {
    if (key.startsWith('level.')) return num(s.attributes.find((a) => a.id === (key.slice(6) as AttributeId))?.level ?? 0);
    switch (key) {
      case 'today.total': return num(todos().total);
      case 'today.done': return num(todos().done);
      case 'today.left': return num(todos().total - todos().done);
      case 'streak': return num(calcCurrentStreak(streakDates(s.activities)));
      case 'points': return num(s.attributes.reduce((n, a) => n + a.points, 0));
      case 'level': return num(computeTotalLv(s.attributes));
      case 'records.today': return num(records().filter((d) => d === today).length);
      case 'records.week': { const from = new Date(now); from.setDate(from.getDate() - 6); const since = toLocalDateKey(from); return num(records().filter((d) => d >= since && d <= today).length); }
      case 'records.total': return num(records().length);
      case 'trial.today': return num(s.activities.reduce((n, a) => (a.trial && toLocalDateKey(new Date(a.date)) === today ? n + trialMinutes(a) : n), 0));
      case 'ledger.today': return money(pulse().today);
      case 'ledger.month': return money(pulse().spent);
      case 'ledger.left': return pulse().set ? money(pulse().left) : NONE;
      case 'goal.days': {
        const card = s.callingCards.find((c) => c.pinned && !c.terminal && !c.archived), left = card && s.getCallingCardProgress(card.id)?.daysLeft;
        return left === undefined ? NONE : num(Math.max(0, left));
      }
      case 'mates': return num(s.confidants.length);
      default: return NONE;
    }
  };
  return (key) => once(`= ${key}`, () => read(key));
};

/** 一直跟着变的那份读数器 */
export const useFacts = (): ((key: Fact) => Num) => {
  const s = useAppStore(useShallow((x) => ({
    todos: x.todos, activities: x.activities, attributes: x.attributes, ledgerEntries: x.ledgerEntries, callingCards: x.callingCards, confidants: x.confidants, settings: x.settings,
    getTodayTodoProgress: x.getTodayTodoProgress, getCallingCardProgress: x.getCallingCardProgress, getLedgerPeriod: x.getLedgerPeriod, getBudget: x.getBudget, budgets: x.budgets, ticks: x.todoCompletions,
  })));
  const now = useNow();
  return useMemo(() => factReader(s, now), [s, now]);
};

/** 一句话里的 {today.left} 换成数。里面有哪个数现在没有（没置顶目标……），整句不说，不留半句「还有 — 天」 */
export const fillFacts = (text: string, fact: (key: Fact) => Num): string | null => {
  let miss = false;
  const out = text.replace(/\{([^{}]*)\}/g, (_, k: string) => { const v = fact(k as Fact); miss ||= !!v.none; return v.text; });
  return miss ? null : out;
};

/** 和记账有关的数：记账关掉时，这一行就不画 */
const LEDGER = /^ledger\./;
const usesLedger = (r: CardRow): boolean => ('text' in r ? /\{ledger\./.test(r.text) : 'num' in r ? LEDGER.test(r.num) : 'bar' in r ? LEDGER.test(r.bar) || (typeof r.of === 'string' && LEDGER.test(r.of)) : false);
export const rowsOf = (card: PackCard, ledgerOn: boolean): CardRow[] => card.rows.filter((r) => ledgerOn || !usesLedger(r));
