/**
 * navigatorFresh — 他自己在 App 里新记下的事（12-31 作者：打开助手之前写的，问候里要接得住；聊到一半切出去记完回来，也要马上看得到）。
 *
 * 全在本机算，不多发一次请求。哪些已经看过，按人格记在本机：那一句话送到了才算看过；看过以后又改了字、改了点数的，当成新的再递一次。
 * 只看昨天零点到现在：再早的归记忆、日记和近况管。
 * 助手自己开的卡记下的不算（它本来就知道，见 markFresh 的调用处）；解锁、升级、击破这些 App 写的也不算（近况流管）。
 * 「让助手了解你的记录」关着时什么都不给；手机记的步数、运动照旧不给（utils/healthBorn）。
 */
import { useMemo, useSyncExternalStore } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { isAutoRecord } from '@/components/records/kinds';
import { useAppStore } from '@/store';
import type { Activity, AttributeId, LedgerEntry, Todo } from '@/types';
import { forAI } from '@/utils/healthBorn';
import { recordsLevelOf } from '@/utils/navigatorBriefing';
import { deadlineLabelCN, keyOfDate, relativeDayCN } from '@/utils/navigatorClock';
import { trialOf } from '@/utils/trial';

export interface FreshItem {
  id: string;
  kind: 'record' | 'todo' | 'ledger';
  at: number;
  /** 他写的那几个字（界面上那行小字、模板问候用） */
  title: string;
  /** 给模型看的一行，不带时刻 */
  line: string;
  /** 内容的指纹：变了 = 改过 */
  hash: string;
  /** 看过以后又改过 */
  edited: boolean;
}

// ── 看过哪些 ──

const STORE_KEY = 'navigator.fresh.v1';
/** 人格 → 条目 id → 看到时的指纹 */
type Seen = Record<string, Record<string, string>>;

const readSeen = (): Seen => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Seen;
    return v && typeof v === 'object' ? v : {};
  } catch { return {}; }
};
let seen: Seen | null = null;
const seenNow = (): Seen => (seen ??= readSeen());
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

const digest = (s: string): string => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

/** 昨天零点 */
const windowStart = (now: number): number => { const d = new Date(now); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 1); return d.getTime(); };

// ── 一条条认 ──

const cut = (s: string, n: number): string => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };
const ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

type Found = Omit<FreshItem, 'hash' | 'edited'>;

const ofRecord = (a: Activity, name: (id: AttributeId) => string): Found | null => {
  // 「心相投资」跟着那笔账走，不报两遍
  if (isAutoRecord(a) || a.category === 'ledger') return null;
  const gains = ATTRS.filter((id) => a.pointsAwarded[id] > 0).map((id) => `${name(id)}+${a.pointsAwarded[id]}`).join(' ');
  const done = a.method === 'todo' && !a.category ? a.description.replace(/^完成任务[:：]\s*/, '') : '';
  const title = done || a.description;
  const what = done ? '做完任务' : trialOf(a) ? '专注试炼' : '记录';
  return { id: a.id, kind: 'record', at: new Date(a.date).getTime(), title: cut(title, 24), line: `${what}「${cut(title, 60)}」${gains ? `（${gains}）` : ''}` };
};

const ofLedger = (e: LedgerEntry): Found | null => {
  if (e.direction === 'adjust') return null;
  const what = e.direction === 'income' ? '收入' : e.direction === 'transfer' ? '自己账户之间转账' : e.refund ? '退款' : '支出';
  const note = (e.note ?? '').trim();
  return { id: e.id, kind: 'ledger', at: new Date(e.createdAt).getTime(), title: note ? cut(note, 24) : `¥${e.amount}`, line: `记账：${what} ¥${e.amount}${note ? `（${cut(note, 40)}）` : ''}` };
};

const ofTodo = (t: Todo, todayKey: string): Found | null =>
  t.archivedAt || !t.isActive ? null
    : { id: t.id, kind: 'todo', at: new Date(t.createdAt).getTime(), title: cut(t.title, 24), line: `新加任务「${cut(t.title, 60)}」${t.deadline ? `（截止 ${deadlineLabelCN(t.deadline, todayKey, t.deadlineTime)}）` : ''}` };

type Source = Pick<ReturnType<typeof useAppStore.getState>, 'activities' | 'ledgerEntries' | 'todos' | 'todoCompletions' | 'getDueTodosToday' | 'settings'>;

const collect = (state: Source, presetId: string, now: number): FreshItem[] => {
  if (recordsLevelOf(state.settings) === 'off') return [];
  const s = forAI(state), from = windowStart(now), todayKey = keyOfDate(new Date(now)), known = seenNow()[presetId] ?? {};
  const name = (id: AttributeId) => s.settings.attributeNames?.[id] ?? id;
  const found = [
    ...s.activities.map((a) => (new Date(a.date).getTime() >= from ? ofRecord(a, name) : null)),
    ...(s.settings.ledgerEnabled === false ? [] : (s.ledgerEntries ?? []).map((e) => (new Date(e.createdAt).getTime() >= from ? ofLedger(e) : null))),
    ...s.todos.map((t) => (new Date(t.createdAt).getTime() >= from ? ofTodo(t, todayKey) : null)),
  ];
  return found
    .filter((x): x is Found => !!x && Number.isFinite(x.at))
    .map((x) => ({ ...x, hash: digest(x.line), edited: x.id in known }))
    .filter((x) => known[x.id] !== x.hash)
    .sort((a, b) => a.at - b.at);
};

/** 这位人格还没看过的，早的在前 */
export const freshItems = (presetId: string, now: number = Date.now()): FreshItem[] => collect(useAppStore.getState(), presetId, now);

/** 看过了。顺手把窗口外的旧账清掉 */
export function markFresh(presetId: string, items: readonly FreshItem[]): void {
  if (!items.length) return;
  const s = useAppStore.getState(), from = windowStart(Date.now());
  const alive = new Set([
    ...s.activities.filter((a) => new Date(a.date).getTime() >= from).map((a) => a.id),
    ...(s.ledgerEntries ?? []).filter((e) => new Date(e.createdAt).getTime() >= from).map((e) => e.id),
    ...s.todos.filter((t) => new Date(t.createdAt).getTime() >= from).map((t) => t.id),
  ]);
  const mine = Object.fromEntries(Object.entries(seenNow()[presetId] ?? {}).filter(([id]) => alive.has(id)));
  for (const x of items) mine[x.id] = x.hash;
  seen = { ...seenNow(), [presetId]: mine };
  try { localStorage.setItem(STORE_KEY, JSON.stringify(seen)); } catch { /* 存不了就只记这一次打开 */ }
  for (const l of listeners) l();
}

// ── 说给模型听 ──

const KEEP = 6;
const clock = (at: number, now: number): string => {
  const d = new Date(at), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, key = keyOfDate(d), today = keyOfDate(new Date(now));
  return key === today ? hm : `${relativeDayCN(key, today)} ${hm}`;
};
/** 最近的几条；早的只说还有几条 */
const rows = (items: readonly FreshItem[], now: number): string => {
  const late = items.slice(-KEEP), more = items.length - late.length;
  return [...(more > 0 ? [`- （更早还有 ${more} 条）`] : []), ...late.map((x) => `- ${clock(x.at, now)} ${x.line}${x.edited ? '（刚改过）' : ''}`)].join('\n');
};

/** 聊到一半：他切出去记的 */
export const freshTurnBlock = (items: readonly FreshItem[], now: number = Date.now()): string => (items.length
  ? `【他刚在 App 里记下的】（你上次说话之后新出现的，你已经看得到）\n${rows(items, now)}\n和他这句话有关就接住；没关系就放着，别逐条念，也别说自己看不到。`
  : '');

/** 打开时的第一句 */
export const freshGreetBlock = (items: readonly FreshItem[], now: number = Date.now()): string => (items.length
  ? `【他自己记下的】（上次聊完之后写的，你刚翻到）\n${rows(items, now)}\n问候里挑其中一件说一句你的反应——像朋友翻到他刚写的那样，用你自己的口气。只说一件，别报条数、别逐条念、别打分；记账只当背景，不评价他怎么花钱。`
  : '');

/** 「先想一遍」那一步只要名字 */
export const freshTitles = (items: readonly FreshItem[]): string[] => items.slice(-3).map((x) => x.title);

// ── 界面 ──

/** 聊天窗里用：这位人格还没看到的那几条；记了新的、看过了都会变 */
export function useFresh(presetId: string): FreshItem[] {
  const source = useAppStore(useShallow((s) => ({ activities: s.activities, ledgerEntries: s.ledgerEntries, todos: s.todos, todoCompletions: s.todoCompletions, getDueTodosToday: s.getDueTodosToday, settings: s.settings })));
  const mark = useSyncExternalStore(subscribe, seenNow, seenNow);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => collect(source, presetId, Date.now()), [source, presetId, mark]);
}

/** 测试用：忘掉「看过哪些」 */
export const _resetFresh = (): void => { seen = null; try { localStorage.removeItem(STORE_KEY); } catch { /* 没有就没有 */ } };
