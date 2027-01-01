/**
 * 引导那几样（第 48 批 c）的总开关：桌面小组件、小窍门、软件简介、这一版多了什么，还有高亮着带人走一遍的「跟我来」。
 * 哪一页都能叫出来（设置、首页的上手四件事、更新后那张弹窗），画面统一挂在 App 最外层的 GuideHost，用到才下载。
 */
import { create } from 'zustand';

export type GuideSheet = 'widgets' | 'tips' | 'intro' | 'news';

export interface CoachStep {
  /** 先去哪：切页、切子页。已经在那儿就什么也不做 */
  go?: () => void;
  /** 亮哪一块：元素上写的 data-coach。给几个就按先后找第一个看得见的 */
  at: string | string[];
  /** 一句要做什么、半句为什么 */
  text: string;
  note?: string;
  /** 手指怎么动 */
  hand?: 'tap' | 'hold' | 'swipe';
  /** 做到了没有：给了就等到它成立，自己往下走；不给就点「知道了」 */
  until?: () => boolean;
  /** 做不做都行（小窍门）：做了照样往下走，键上写「知道了」 */
  soft?: boolean;
  /** 找不到那一块时说的话；不给就跳过这一步 */
  lost?: string;
}
export interface CoachRun {
  id: string;
  steps: CoachStep[];
  /** 全部走完（不是中途不看了） */
  done?: () => void;
}

interface GuideState { sheet: GuideSheet | null; run: CoachRun | null }
export const useGuide = create<GuideState>(() => ({ sheet: null, run: null }));

export const openGuide = (sheet: GuideSheet): void => useGuide.setState({ sheet, run: null });
export const closeGuide = (): void => useGuide.setState({ sheet: null });
/** 带人走一遍：先把开着的那张收掉，不然要亮的东西被它盖着 */
export const startCoach = (run: CoachRun): void => useGuide.setState({ sheet: null, run });
export const stopCoach = (): void => useGuide.setState({ run: null });

/** 转盘转开过几次：小窍门里那一条要看「这一次」有没有试，不是以前有没有 */
let turns = 0;
export const wheelTurned = (): void => { turns++; };
export const wheelTurns = (): number => turns;
