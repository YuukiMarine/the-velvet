/**
 * 「按一下做什么」：底部中间的键、小卡片上的按钮、流程里的一步，都从这里走。
 * 记录、任务、记账三张表单在哪一页都能直接弹（components/flow/ActHost 挂在最外层），不用先换页。
 */
import { create } from 'zustand';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import type { Act, FlowPage } from '@/themepack/contract';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { navEntryAvailable, type NavEntryId } from '@/utils/bottomNav';
import type { Settings } from '@/types';

export type ActForm = 'record' | 'todo' | 'ledger';
/** wheel 每加一次，底部栏就把转盘打开一次 */
export const useActs = create<{ form: ActForm | null; wheel: number }>(() => ({ form: null, wheel: 0 }));
export const closeForm = (): void => useActs.setState({ form: null });

/** 去某一页；任务、记录是「行动」页的两面 */
export const goPage = (page: FlowPage): void => {
  const st = useAppStore.getState();
  if (page === 'todos' || page === 'activities') {
    if (st.actionsSubTab !== page) st.setActionsSubTab(page);
    if (st.currentPage !== 'actions') st.setCurrentPage('actions');
  } else if (st.currentPage !== page) st.setCurrentPage(page);
};

type Switches = Pick<Settings, 'ledgerEnabled' | 'battleEnabled' | 'trialEnabled'>;
export const pageOpen = (page: FlowPage, s: Switches): boolean => page === 'dashboard' || navEntryAvailable(page as NavEntryId, s);
/** 关掉的功能（记账、战场、试炼）对应的按钮就不摆出来 */
export const actOpen = (act: Act, s: Switches): boolean =>
  act.startsWith('go.') ? pageOpen(act.slice(3) as FlowPage, s) : act === 'ledger' || act === 'trial' ? pageOpen(act, s) : true;

export const runAct = (act: Act): void => {
  if (act.startsWith('go.')) { goPage(act.slice(3) as FlowPage); return; }
  switch (act) {
    case 'assistant': useNavigatorStore.getState().open(); return;
    case 'record': case 'todo': case 'ledger': useActs.setState({ form: act }); return;
    case 'trial': goPage('trial'); return;
    case 'tarot': goPage('astrology'); return;
    case 'wheel': useActs.setState((s) => ({ wheel: s.wheel + 1 })); return;
  }
};

// @copy
const PAGE_NAME: Record<FlowPage, string> = {
  dashboard: '首页', actions: '行动', todos: '任务', activities: '记录', cooperation: '羁绊', menu: '菜单', ledger: '记账', trial: '试炼', statistics: '统计', achievements: '成就', astrology: '占卜', battle: '战场', settings: '设置',
};
// @copy
const ACT_NAME: Record<Exclude<Act, `go.${string}`>, string> = { assistant: '打开助手', record: '写一条记录', todo: '加一件任务', ledger: '记一笔账', trial: '去试炼', tarot: '抽今天的牌', wheel: '打开转盘' };
export const pageName = (page: FlowPage): string => copyText(PAGE_NAME[page]);
/** 说给人听：打开助手、写一条记录、去首页…… */
export const actName = (act: Act): string => (act.startsWith('go.') ? copyFill('去{0}', pageName(act.slice(3) as FlowPage)) : copyText(ACT_NAME[act as keyof typeof ACT_NAME]));
