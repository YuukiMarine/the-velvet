import { describe, expect, it } from 'vitest';
import {
  NAV_DEFAULT, NAV_ENTRIES, NAV_SLOT_COUNT, activeNavId, assignNavSlot, isDefaultBottomNav,
  navEntryAvailable, navPress, resolveBottomNav, sidebarNavIds,
} from '@/utils/bottomNav';

describe('底部栏：设置里存的那份 → 真正显示的三格', () => {
  it('没设置过：出厂的 行动 / 羁绊 / 菜单', () => {
    expect(resolveBottomNav({})).toEqual(['actions', 'cooperation', 'menu']);
    expect(isDefaultBottomNav(resolveBottomNav({}))).toBe(true);
  });

  it('设置过：按存的顺序来', () => {
    expect(resolveBottomNav({ bottomNavItems: ['ledger', 'statistics', 'settings'] })).toEqual(['ledger', 'statistics', 'settings']);
    expect(isDefaultBottomNav(['ledger', 'statistics', 'settings'])).toBe(false);
  });

  it('永远是三格、不重复', () => {
    for (const raw of [[], ['menu'], ['menu', 'menu', 'menu'], ['a', 'b', 'c', 'd'], ['ledger', 'ledger'], ['todos', 'activities', 'actions', 'menu']]) {
      const out = resolveBottomNav({ bottomNavItems: raw });
      expect(out).toHaveLength(NAV_SLOT_COUNT);
      expect(new Set(out).size).toBe(NAV_SLOT_COUNT);
    }
  });

  it('不认识的 id（别的版本写的）/ 脏数据：那一格换回默认项，别的格不动', () => {
    expect(resolveBottomNav({ bottomNavItems: ['pomodoro', 'statistics', 'menu'] })).toEqual(['actions', 'statistics', 'menu']);
    expect(resolveBottomNav({ bottomNavItems: ['statistics', 'statistics', 'menu'] })).toEqual(['statistics', 'actions', 'menu']);
    expect(resolveBottomNav({ bottomNavItems: 'menu' as unknown as string[] })).toEqual([...NAV_DEFAULT]);
    expect(resolveBottomNav({ bottomNavItems: [null, 7, {}] as unknown as string[] })).toEqual([...NAV_DEFAULT]);
  });

  it('默认项已经被别的格占了：补下一个默认项，再不够才往后找', () => {
    expect(resolveBottomNav({ bottomNavItems: ['cooperation', 'x', 'actions'] })).toEqual(['cooperation', 'menu', 'actions']);
    expect(resolveBottomNav({ bottomNavItems: ['menu', 'actions', 'cooperation', 'x'] })).toEqual(['menu', 'actions', 'cooperation']);
    expect(resolveBottomNav({ bottomNavItems: ['x', 'cooperation', 'menu'] })).toEqual(['actions', 'cooperation', 'menu']);
    // 三个默认项都在别的格里 → 往候选清单后面找第一个没用过的
    expect(resolveBottomNav({ bottomNavItems: ['actions', 'cooperation'] })).toEqual(['actions', 'cooperation', 'menu']);
  });

  it('关掉记账 / 战场：放着它的那一格自己变回默认项；重新打开就回来（存的那份没被改）', () => {
    const saved = { bottomNavItems: ['ledger', 'battle', 'menu'] };
    expect(resolveBottomNav(saved)).toEqual(['ledger', 'battle', 'menu']);
    expect(resolveBottomNav({ ...saved, ledgerEnabled: false })).toEqual(['actions', 'battle', 'menu']);
    expect(resolveBottomNav({ ...saved, battleEnabled: false })).toEqual(['ledger', 'actions', 'menu']);
    expect(resolveBottomNav({ ...saved, ledgerEnabled: false, battleEnabled: false })).toEqual(['actions', 'cooperation', 'menu']);
    expect(navEntryAvailable('ledger', { ledgerEnabled: false })).toBe(false);
    expect(navEntryAvailable('ledger', {})).toBe(true);
    expect(navEntryAvailable('battle', { battleEnabled: false })).toBe(false);
    expect(navEntryAvailable('menu', { ledgerEnabled: false, battleEnabled: false })).toBe(true);
    // 逆境试炼（第 38 批 m）：跟着它自己的总开关；没设过算开着
    expect(navEntryAvailable('trial', {})).toBe(true);
    expect(navEntryAvailable('trial', { trialEnabled: false })).toBe(false);
    expect(resolveBottomNav({ bottomNavItems: ['trial', 'actions', 'menu'] })).toEqual(['trial', 'actions', 'menu']);
    expect(resolveBottomNav({ bottomNavItems: ['trial', 'actions', 'menu'], trialEnabled: false })).not.toContain('trial');
  });

  it('候选清单：两个字的名字、id 不重复、出厂三格都在里面', () => {
    expect(new Set(NAV_ENTRIES.map(e => e.id)).size).toBe(NAV_ENTRIES.length);
    for (const e of NAV_ENTRIES) expect(e.label).toHaveLength(2);
    for (const id of NAV_DEFAULT) expect(NAV_ENTRIES.some(e => e.id === id)).toBe(true);
  });
});

describe('底部栏：在设置里换一格', () => {
  it('换成没在栏上的：只动这一格', () => {
    expect(assignNavSlot(['actions', 'cooperation', 'menu'], 1, 'ledger')).toEqual(['actions', 'ledger', 'menu']);
  });

  it('换成已经在别的格里的：两格对调，不会重复、不会把别的挤没', () => {
    expect(assignNavSlot(['actions', 'cooperation', 'menu'], 0, 'menu')).toEqual(['menu', 'cooperation', 'actions']);
    expect(assignNavSlot(['actions', 'cooperation', 'menu'], 2, 'cooperation')).toEqual(['actions', 'menu', 'cooperation']);
  });

  it('选的就是这一格现在的 / 格号不对：原样', () => {
    expect(assignNavSlot(['actions', 'cooperation', 'menu'], 0, 'actions')).toEqual(['actions', 'cooperation', 'menu']);
    expect(assignNavSlot(['actions', 'cooperation', 'menu'], 5, 'ledger')).toEqual(['actions', 'cooperation', 'menu']);
    expect(assignNavSlot(['actions', 'cooperation', 'menu'], -1, 'ledger')).toEqual(['actions', 'cooperation', 'menu']);
  });

  it('不改传进来的数组', () => {
    const cur = ['actions', 'cooperation', 'menu'] as const;
    assignNavSlot(cur, 0, 'ledger');
    expect(cur).toEqual(['actions', 'cooperation', 'menu']);
  });
});

describe('左侧栏：跟着底部栏走，再补上记账和菜单', () => {
  it('出厂：行动 / 羁绊 / 记账 / 菜单（和改之前的侧栏一样）', () => {
    expect(sidebarNavIds({})).toEqual(['actions', 'cooperation', 'ledger', 'menu']);
  });

  it('关了记账：不补记账', () => {
    expect(sidebarNavIds({ ledgerEnabled: false })).toEqual(['actions', 'cooperation', 'menu']);
  });

  it('菜单被换下去了：侧栏最后还是有菜单；记账已经在三格里就不重复', () => {
    expect(sidebarNavIds({ bottomNavItems: ['ledger', 'statistics', 'settings'] })).toEqual(['ledger', 'statistics', 'settings', 'menu']);
    expect(sidebarNavIds({ bottomNavItems: ['todos', 'activities', 'astrology'] })).toEqual(['todos', 'activities', 'astrology', 'ledger', 'menu']);
  });

  it('菜单不在最后一格：记账补在三格后面，菜单不重复', () => {
    expect(sidebarNavIds({ bottomNavItems: ['menu', 'actions', 'cooperation'] })).toEqual(['menu', 'actions', 'cooperation', 'ledger']);
  });
});

describe('底部栏：当前页亮哪一格（最多一格）', () => {
  const bar = (...ids: string[]) => ['dashboard', ...ids];

  it('普通页：id 对上的那一格；栏上没有这页就都不亮', () => {
    expect(activeNavId(bar('actions', 'cooperation', 'menu'), 'dashboard', 'todos')).toBe('dashboard');
    expect(activeNavId(bar('actions', 'cooperation', 'menu'), 'menu', 'todos')).toBe('menu');
    expect(activeNavId(bar('actions', 'cooperation', 'menu'), 'statistics', 'todos')).toBeNull();
    expect(activeNavId(bar('ledger', 'statistics', 'settings'), 'statistics', 'todos')).toBe('statistics');
    expect(activeNavId(bar('ledger', 'statistics', 'settings'), 'account', 'todos')).toBeNull();
  });

  it('行动页：只有「行动」时亮行动（旧路由 todos / activities 也算）', () => {
    for (const page of ['actions', 'todos', 'activities']) {
      expect(activeNavId(bar('actions', 'cooperation', 'menu'), page, 'todos')).toBe('actions');
    }
  });

  it('行动页：栏上有单独的「任务」「记录」就亮当前子页那一格', () => {
    expect(activeNavId(bar('todos', 'activities', 'menu'), 'actions', 'todos')).toBe('todos');
    expect(activeNavId(bar('todos', 'activities', 'menu'), 'actions', 'activities')).toBe('activities');
    // 旧路由 id 还没归一的那一瞬：按路由 id 算，不按上一次的子页
    expect(activeNavId(bar('todos', 'activities', 'menu'), 'activities', 'todos')).toBe('activities');
  });

  it('行动页：「行动」和「任务」同时在栏上，也只亮一格', () => {
    expect(activeNavId(bar('actions', 'todos', 'menu'), 'actions', 'todos')).toBe('todos');
    expect(activeNavId(bar('actions', 'todos', 'menu'), 'actions', 'activities')).toBe('actions');
  });

  it('行动页：栏上只有「任务」，现在在记录子页 → 都不亮', () => {
    expect(activeNavId(bar('todos', 'cooperation', 'menu'), 'actions', 'activities')).toBeNull();
  });

  it('据点页归在「羁绊」名下', () => {
    expect(activeNavId(bar('actions', 'cooperation', 'menu'), 'hideout', 'todos')).toBe('cooperation');
    expect(activeNavId(bar('actions', 'ledger', 'menu'), 'hideout', 'todos')).toBeNull();
  });
});

describe('底部栏：点一格去哪', () => {
  const at = (currentPage: string, actionsSubTab: 'todos' | 'activities' = 'todos', menuReachable = true) => ({ currentPage, actionsSubTab, menuReachable });

  it('不在这页：换过去', () => {
    expect(navPress('menu', at('dashboard'))).toEqual({ kind: 'go', page: 'menu' });
    expect(navPress('ledger', at('menu'))).toEqual({ kind: 'go', page: 'ledger' });
    expect(navPress('dashboard', at('menu'))).toEqual({ kind: 'go', page: 'dashboard' });
    expect(navPress('actions', at('dashboard'))).toEqual({ kind: 'go', page: 'actions' });
    expect(navPress('cooperation', at('dashboard'))).toEqual({ kind: 'go', page: 'cooperation' });
  });

  it('已经在这页：原地不动', () => {
    expect(navPress('menu', at('menu'))).toEqual({ kind: 'none' });
    expect(navPress('statistics', at('statistics'))).toEqual({ kind: 'none' });
    expect(navPress('dashboard', at('dashboard'))).toEqual({ kind: 'none' });
  });

  it('行动：已经在行动页再点 = 记录 ⇄ 任务 互切', () => {
    expect(navPress('actions', at('actions', 'todos'))).toEqual({ kind: 'subTab', tab: 'activities' });
    expect(navPress('actions', at('actions', 'activities'))).toEqual({ kind: 'subTab', tab: 'todos' });
  });

  it('任务 / 记录：不在行动页 → 去行动页并落到那个子页；在行动页 → 只换子页；已经是它 → 不动', () => {
    expect(navPress('todos', at('dashboard', 'activities'))).toEqual({ kind: 'go', page: 'actions', subTab: 'todos' });
    expect(navPress('activities', at('menu', 'todos'))).toEqual({ kind: 'go', page: 'actions', subTab: 'activities' });
    expect(navPress('activities', at('actions', 'todos'))).toEqual({ kind: 'subTab', tab: 'activities' });
    expect(navPress('todos', at('actions', 'todos'))).toEqual({ kind: 'none' });
  });

  it('羁绊：已经在羁绊 / 据点再点 = 同伴 ⇄ 组织 互切', () => {
    expect(navPress('cooperation', at('cooperation'))).toEqual({ kind: 'bond' });
    expect(navPress('cooperation', at('hideout'))).toEqual({ kind: 'bond' });
  });

  it('菜单不在栏上：在首页再点一次「首页」就去菜单（总入口不能没有明面上的路）', () => {
    expect(navPress('dashboard', at('dashboard', 'todos', false))).toEqual({ kind: 'go', page: 'menu' });
    // 不在首页时照常回首页
    expect(navPress('dashboard', at('ledger', 'todos', false))).toEqual({ kind: 'go', page: 'dashboard' });
    // 菜单在栏上：不多这个动作
    expect(navPress('dashboard', at('dashboard', 'todos', true))).toEqual({ kind: 'none' });
  });
});
