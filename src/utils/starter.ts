/**
 * 上手四件事（第 48 批 c）：新客人首页上「今日任务」那一格，点一件就带着走一遍，做成一件给 1 点，四件都成了解锁「熟门熟路」。
 *
 * 做没做成是真的去看：任务打过勾、写过一条记录、转盘转开过、小组件摆上了，不用自己点。
 * 老客人不上首页、不补点数，只数着，成就页上看得到还差哪件。
 */
import { showLkToast } from '@/components/ledger/ui/toast';
import { copyFill } from '@/i18n/source';
import { copyTable, copyText } from '@/i18n/core';
import { openSettingsAt } from '@/pages/settings/nav';
import { toLocalDateKey, useAppStore } from '@/store';
import type { Activity, AttributeId, Settings, StarterId } from '@/types';
import { startCoach, openGuide, type CoachStep } from './guide';
import { widgetDesk, type WidgetName } from './nativeWidget';
import { pickStarter } from './starterPick';
import { tickableOf, todayTodosOf } from './todayTodos';

type State = ReturnType<typeof useAppStore.getState>;
const now = (): State => useAppStore.getState();

export const STARTER: Record<StarterId, { title: string; note: string; attr: AttributeId }> = copyTable({
  todo: { title: '加一件任务，再把它做完', note: '从这里开始', attr: 'guts' },
  record: { title: '写一条记录', note: '用大白话就行', attr: 'knowledge' },
  wheel: { title: '按住底部中间的键', note: '转盘会出来', attr: 'dexterity' },
  widget: { title: '把一块小组件放到桌面', note: '七种可选', attr: 'charm' },
  tarot: { title: '抽一张今天的塔罗', note: '每天一张', attr: 'kindness' },
  theme: { title: '换个主题色看看', note: '整个房间跟着换', attr: 'charm' },
} as const);

/** 首页要不要摆出来：新客人、没收起、还有没做完的 */
export const starterUp = (s: Pick<State, 'settings'>): boolean => { const st = s.settings.starter; return !!st?.guide && !st.closed && st.done.length < st.items.length; };
/** 「熟门熟路」要做的是哪四件：手机 App 有小组件和转盘，网页版、电脑上是塔罗和主题色 */
export const starterWhy = (st: Settings['starter']): string => copyFill(copyText('上手四件事：{0}'), (st?.items ?? pickStarter()).map((id) => copyText(STARTER[id].title)).join('；'));
export const starterDone = (id: StarterId): boolean => !!now().settings.starter?.done.includes(id);

// ── 做成了没有 ──────────────────────────────────────────────────────

/** 自己动笔写的那种：不是做任务带出来的，也不是 App 自己记的 */
const byHand = (a: Activity) => a.method === 'local' && !a.category && !/^(成就解锁|技能解锁)[:：]/.test(a.description);
const ticked = (s: State) => s.todoCompletions.some((c) => { const t = s.todos.find((x) => x.id === c.todoId); return c.count >= (t?.targetCount ?? 1); });

let line: Promise<void> = Promise.resolve();
/** 记一件（做过的不重复记）。排着队写：两件一起成的时候，后写的不会把先写的盖掉 */
export const noteStarter = (id: StarterId): Promise<void> => (line = line.then(() => note(id)).catch((e) => console.warn('[starter]', e)));

// @copy
async function note(id: StarterId): Promise<void> {
  const s = now();
  if (!s.user) return;
  const st = s.settings.starter ?? { items: pickStarter(), done: [] };
  if (!st.items.includes(id) || st.done.includes(id)) return;
  const done = [...st.done, id], left = st.items.filter((x) => !done.includes(x));
  await s.updateSettings({ starter: { ...st, done } });
  if (!st.guide || st.closed) return;
  const { attr, title } = STARTER[id];
  await now().addActivity(copyFill('上手：{0}', copyText(title)), { [attr]: 1 }, 'local', { category: 'starter' });
  if (!left.length) { await now().unlockAchievement('starter_four'); return; }
  // 「今日完成」那张还在眼前就等它收了再说
  for (let i = 0; i < 40 && now().modalBlocker; i++) await new Promise((r) => setTimeout(r, 250));
  showLkToast({ text: copyFill('{0} +1，还差 {1} 件', now().settings.attributeNames[attr], left.length), action: { label: '下一件', run: () => startStarter(left[0]) }, ms: 6000 });
}

/** 小组件那页问过桌面以后告诉这里 */
export const noteWidgetsPlaced = (on: Partial<Record<WidgetName, number>> | undefined): void => { if (on && Object.values(on).some((n) => (n ?? 0) > 0)) void noteStarter('widget'); };

/** 开机挂上：盯着仓库里那几样，齐了就记。都做完了就只剩一次比较 */
export function watchStarter(): () => void {
  const look = (s: State, was?: State) => {
    if (!s.user || was === s) return;
    const st = s.settings.starter, items = st?.items ?? pickStarter(), want = (id: StarterId) => items.includes(id) && !st?.done.includes(id);
    if (want('todo') && s.todoCompletions !== was?.todoCompletions && ticked(s)) void noteStarter('todo');
    if (want('record') && s.activities !== was?.activities && s.activities.some(byHand)) void noteStarter('record');
    if (want('tarot') && s.dailyDivination !== was?.dailyDivination && s.dailyDivination?.date === toLocalDateKey()) void noteStarter('tarot');
    if (want('theme') && was?.user && was.user.theme !== s.user.theme) void noteStarter('theme');
  };
  const desk = () => { const st = now().settings.starter; if (document.visibilityState === 'visible' && now().user && (st?.items ?? pickStarter()).includes('widget') && !st?.done.includes('widget')) void widgetDesk().then((d) => noteWidgetsPlaced(d?.on)); };
  look(now()); desk();
  const off = useAppStore.subscribe(look);
  document.addEventListener('visibilitychange', desk);
  return () => { off(); document.removeEventListener('visibilitychange', desk); };
}

// ── 带着走 ──────────────────────────────────────────────────────────

const goTo = (page: string, tab?: 'todos' | 'activities') => () => {
  const s = now();
  if (tab) { if (s.currentPage === 'actions') { if (s.actionsSubTab !== tab) s.setActionsSubTab(tab); } else s.setCurrentPage(tab); } else if (s.currentPage !== page) s.setCurrentPage(page);
};
const openToday = () => { const s = now(), at = (id: string) => s.getTodayTodoProgress(id); return tickableOf(todayTodosOf(s.todos, (id) => at(id).count, new Date())).some((t) => !at(t.id).isComplete); };

// @copy
const WALK: Record<Exclude<StarterId, 'widget'>, () => CoachStep[]> = {
  todo: () => [
    ...(openToday() ? [] : [{ go: goTo('actions', 'todos'), at: 'add', hand: 'tap' as const, text: '点这里，加一件今天的小事', note: '越小越好，比如「喝一杯水」', until: openToday }]),
    { go: goTo('actions', 'todos'), at: 'todo-box', hand: 'tap', text: '做完了，点它前面的框', note: '点数当场加上。点名字是改它、排它', until: () => starterDone('todo') },
  ],
  record: () => [{ go: goTo('actions', 'activities'), at: 'add', hand: 'tap', text: '点这里，写一句今天做过的事', note: '用大白话就行，点数可以让它自己配', until: () => starterDone('record') }],
  wheel: () => [{ at: 'nav-center', hand: 'hold', text: '按住它，先别松手', note: '转盘出来以后，滑到哪儿松手就去哪儿', until: () => starterDone('wheel') }],
  tarot: () => [{ go: goTo('astrology'), at: 'tarot', hand: 'tap', text: '三张里挑一张翻开', note: '今天的运势和加成都写在牌后面', until: () => starterDone('tarot') }],
  theme: () => [{ go: () => openSettingsAt('appearance'), at: '[data-setting-row="theme"]', hand: 'tap', text: '点一个颜色试试', note: '界面、动画、牌面都跟着换', until: () => starterDone('theme') }],
};
export const startStarter = (id: StarterId): void => { if (id === 'widget') openGuide('widgets'); else startCoach({ id: `starter-${id}-${Date.now()}`, steps: WALK[id]() }); };

/** 收起来：首页换回普通的今日任务，做过的还算数 */
export const closeStarter = async (): Promise<void> => {
  const st = now().settings.starter;
  if (!st) return;
  await now().updateSettings({ starter: { ...st, closed: true } });
  showLkToast({ text: copyText('收起来了。设置最底下的「小窍门」里都有'), action: { label: copyText('放回来'), run: () => now().updateSettings({ starter: { ...now().settings.starter!, closed: false } }) } });
};
