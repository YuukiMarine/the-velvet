/**
 * 底部栏自定义（第 38 批 j）：首页和助手固定，其余三格由用户在设置里挑。
 *
 * 这里只有纯逻辑——有哪些候选、设置里存的那份怎么解析成真正显示的三格、哪一格算「当前页」、点一下该做什么。
 * 图标和长相在 components/Navigation，换底部栏在 components/nav/NavEditor。
 *
 * 宽屏的左侧栏跟着同一份设置走（见 sidebarNavIds）：三格之外补上「记账」和「菜单」，侧栏地方够，入口不能少。
 */
import type { Settings } from '@/types';
import { packFlow } from '@/themepack/runtime';

/** 能放进底部栏的入口（首页、助手不在里面：它们固定） */
export type NavEntryId =
  | 'actions' | 'todos' | 'activities' | 'cooperation' | 'menu'
  | 'ledger' | 'trial' | 'statistics' | 'achievements' | 'astrology' | 'battle' | 'settings';

export interface NavEntry {
  id: NavEntryId;
  /** 栏上的两个字 */
  label: string;
  /** 设置里选的时候给的一句说明 */
  hint: string;
}

/** 候选清单，顺序 = 设置里的排列顺序 @copy */
export const NAV_ENTRIES: readonly NavEntry[] = [
  { id: 'actions', label: '行动', hint: '任务和记录合在一页，在这页再点一次互相切换' },
  { id: 'todos', label: '任务', hint: '直接到任务清单' },
  { id: 'activities', label: '记录', hint: '直接到记录' },
  { id: 'cooperation', label: '羁绊', hint: '同伴与组织，在这页再点一次互相切换' },
  { id: 'menu', label: '菜单', hint: '全部功能的入口' },
  { id: 'ledger', label: '记账', hint: '心相记账' },
  { id: 'trial', label: '试炼', hint: '逆境试炼：番茄钟，专注的时间折成属性点' },
  { id: 'statistics', label: '统计', hint: '成长曲线与分布' },
  { id: 'achievements', label: '成就', hint: '成就与技能' },
  { id: 'astrology', label: '占卜', hint: '每日塔罗与长占' },
  { id: 'battle', label: '战场', hint: '逆影战场' },
  { id: 'settings', label: '设置', hint: '设置页' },
];

/** 可自定义的格数：首页右边一格 + 助手右边两格 */
export const NAV_SLOT_COUNT = 3;

/** 出厂的三格（改之前就是这三个） */
export const NAV_DEFAULT: readonly NavEntryId[] = ['actions', 'cooperation', 'menu'];

type NavSettings = Pick<Settings, 'bottomNavItems' | 'ledgerEnabled' | 'battleEnabled' | 'trialEnabled'>;
type ActionsSubTab = 'todos' | 'activities';

const ENTRY_IDS = new Set<string>(NAV_ENTRIES.map(e => e.id));
const isEntryId = (v: unknown): v is NavEntryId => typeof v === 'string' && ENTRY_IDS.has(v);

export const navEntry = (id: NavEntryId): NavEntry => NAV_ENTRIES.find(e => e.id === id) as NavEntry;

/** 这个入口现在能不能用：记账 / 战场 / 试炼跟着各自的总开关 */
export function navEntryAvailable(id: NavEntryId, s: Pick<Settings, 'ledgerEnabled' | 'battleEnabled' | 'trialEnabled'>): boolean {
  if (id === 'ledger') return s.ledgerEnabled !== false;
  if (id === 'battle') return s.battleEnabled !== false;
  if (id === 'trial') return s.trialEnabled !== false;
  return true;
}

/**
 * 设置里存的那份 → 真正显示的三格。
 * 存的东西不可信（旧版本、别的设备、手改的备份）：不认识的、重复的、已经关掉的功能都丢掉，
 * 空出来的格子按位置补出厂的那几个——所以关掉记账后，原来放记账的那一格会自己变回默认项，别的格不动。
 * 自己没排过、身上的主题包排过（flow.nav）：照包的。换包、关掉包的用法时 store 会跟着刷一遍，用选择器读的地方自己会变。
 */
export function resolveBottomNav(s: NavSettings): NavEntryId[] {
  const raw: unknown[] = Array.isArray(s.bottomNavItems) ? s.bottomNavItems : packFlow()?.nav ?? [];
  const slots: Array<NavEntryId | null> = [];
  const used = new Set<NavEntryId>();
  for (let i = 0; i < NAV_SLOT_COUNT; i++) {
    const v = raw[i];
    if (isEntryId(v) && !used.has(v) && navEntryAvailable(v, s)) {
      slots.push(v);
      used.add(v);
    } else {
      slots.push(null);
    }
  }
  const spare = [...NAV_DEFAULT, ...NAV_ENTRIES.map(e => e.id)];
  return slots.map((v) => {
    if (v) return v;
    const pick = spare.find(id => !used.has(id) && navEntryAvailable(id, s)) as NavEntryId;
    used.add(pick);
    return pick;
  });
}

export const isDefaultBottomNav = (ids: readonly string[]): boolean =>
  ids.length === NAV_DEFAULT.length && NAV_DEFAULT.every((id, i) => ids[i] === id);

/**
 * 把 id 放进第 slot 格。它已经在别的格里 → 两格对调（不会出现重复，也不会把别的格挤没）。
 */
export function assignNavSlot(current: readonly NavEntryId[], slot: number, id: NavEntryId): NavEntryId[] {
  const next = [...current];
  if (slot < 0 || slot >= next.length || next[slot] === id) return next;
  const from = next.indexOf(id);
  if (from >= 0) next[from] = next[slot];
  next[slot] = id;
  return next;
}

/**
 * 左侧栏的条目（不含首页和助手）：栏上的三格，再补上没放进去的「记账」（开着才有）和「菜单」。
 * 菜单垫底：它在最后一格时记账插在它上面（出厂配置下和改之前的侧栏一模一样），不在栏上就补在最后。
 */
export function sidebarNavIds(s: NavSettings): NavEntryId[] {
  const ids = resolveBottomNav(s);
  if (!ids.includes('ledger') && navEntryAvailable('ledger', s)) {
    if (ids[ids.length - 1] === 'menu') ids.splice(ids.length - 1, 0, 'ledger');
    else ids.push('ledger');
  }
  if (!ids.includes('menu')) ids.push('menu');
  return ids;
}

const onActionsPage = (page: string): boolean => page === 'actions' || page === 'todos' || page === 'activities';

/**
 * 当前页该亮哪一格（最多一格——栏上的指示块是同一个滑动的元素，两格同时亮会打架）。
 * ids 传栏上实际有的条目（含 'dashboard'）。
 * 行动页：栏上有「任务」/「记录」单独的格就亮它，没有才亮「行动」；据点页归在「羁绊」名下。
 */
export function activeNavId(ids: readonly string[], currentPage: string, actionsSubTab: ActionsSubTab): string | null {
  if (onActionsPage(currentPage)) {
    const sub: ActionsSubTab = currentPage === 'todos' || currentPage === 'activities' ? currentPage : actionsSubTab;
    if (ids.includes(sub)) return sub;
    return ids.includes('actions') ? 'actions' : null;
  }
  if (currentPage === 'hideout') return ids.includes('cooperation') ? 'cooperation' : null;
  return ids.includes(currentPage) ? currentPage : null;
}

/** 点一格该做什么 */
export type NavPress =
  /** 原地不动 */
  | { kind: 'none' }
  /** 已经在行动页：只换子页，不换页 */
  | { kind: 'subTab'; tab: ActionsSubTab }
  /** 已经在羁绊 / 据点：同伴 ⇄ 组织 互切 */
  | { kind: 'bond' }
  /** 换页；subTab = 落到行动页的哪个子页 */
  | { kind: 'go'; page: string; subTab?: ActionsSubTab };

/**
 * 点一格的去向。
 * menuReachable：栏上（或侧栏里）有没有「菜单」。没有的话，在首页再点一次「首页」就去菜单——
 * 菜单是所有功能的总入口，不能因为被换下去就没有明面上的路。
 */
export function navPress(id: string, st: { currentPage: string; actionsSubTab: ActionsSubTab; menuReachable: boolean }): NavPress {
  const { currentPage, actionsSubTab } = st;
  if (id === 'actions') {
    if (onActionsPage(currentPage)) return { kind: 'subTab', tab: actionsSubTab === 'activities' ? 'todos' : 'activities' };
    return { kind: 'go', page: 'actions' };
  }
  if (id === 'todos' || id === 'activities') {
    if (onActionsPage(currentPage)) return actionsSubTab === id && currentPage === 'actions' ? { kind: 'none' } : { kind: 'subTab', tab: id };
    return { kind: 'go', page: 'actions', subTab: id };
  }
  if (id === 'cooperation') {
    if (currentPage === 'cooperation' || currentPage === 'hideout') return { kind: 'bond' };
    return { kind: 'go', page: 'cooperation' };
  }
  if (id === 'dashboard') {
    if (currentPage !== 'dashboard') return { kind: 'go', page: 'dashboard' };
    return st.menuReachable ? { kind: 'none' } : { kind: 'go', page: 'menu' };
  }
  return currentPage === id ? { kind: 'none' } : { kind: 'go', page: id };
}
