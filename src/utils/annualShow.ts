/**
 * 年终总结的开场从哪儿都能放（第 38 批 bb）：首页那张卡、成长总结里的卡、归档、「信写好了」的提醒，都走这里。
 *
 * 这个文件要轻（首页就用得到）：一个小仓，加几个「去叫人」的函数。算数、写信、存归档在 annualRun（用到才下载），
 * 画面挂在 App 顶层（AnnualShowHost），不挂在哪一页里——从首页点开、中途换页都不断。
 */
import { create } from 'zustand';
import type { PeriodSummary, YearRecap } from '@/types';
import { annualWindowYear } from '@/utils/summaryAI';
import { markAnnualEntrySeen } from '@/utils/reportNotice';

export interface AnnualStage {
  /** 每打开一次换一个：同一年放第二遍也要从头来 */
  id: number;
  recap: YearRecap;
  /** live 手上这封（正在写 / 刚写好 / 没写成）；kept 归档里的那封；local 没有信 */
  mode: 'live' | 'kept' | 'local';
  /** kept，或者刚刚存进归档的那一份 */
  summary?: PeriodSummary;
  /** 开场的数字单独存过归档了 */
  recapSaved: boolean;
  /** 一打开就停在末页 */
  atLetter: boolean;
}

interface AnnualShowState {
  stage: AnnualStage | null;
  open: boolean;
  /** 正在算数、下载画面：入口先别让人点第二下 */
  busy: boolean;
  /** 写信的人手上还有别的总结，这一年的信排在后面 */
  queued: boolean;
}
export const useAnnualShow = create<AnnualShowState>(() => ({ stage: null, open: false, busy: false, queued: false }));

type Run = typeof import('./annualRun');
let serial = 0;
async function raise(make: (m: Run) => Promise<Omit<AnnualStage, 'id'> | null>): Promise<boolean> {
  if (useAnnualShow.getState().busy) return false;
  useAnnualShow.setState({ busy: true });
  try {
    // 数字在算的时候，画面也同时下载着
    const [run] = await Promise.all([import('./annualRun'), import('@/components/annual/AnnualShowHost')]);
    const stage = await make(run);
    if (stage) useAnnualShow.setState({ stage: { ...stage, id: ++serial }, open: true });
    return !!stage;
  } catch (e) {
    console.warn('[annual] 没打开', e);
    return false;
  } finally {
    useAnnualShow.setState({ busy: false });
  }
}

/**
 * 放这一年的。归档里已经有信就放那一份；手上有正在写 / 写好没存的就接着那一封；都没有就从头来：
 * 数字当场在本机算，信在后面慢慢写（没配 AI 服务就只有开场）。
 * again：归档里有了，再写一封；没写成的，再写一次。
 */
export function openAnnualShow(year: number, o: { atLetter?: boolean; again?: boolean } = {}): Promise<boolean> {
  if (year === annualWindowYear()) markAnnualEntrySeen(year);
  return raise(m => m.stageForYear(year, o));
}
/** 把归档里的一份再放一遍 */
export const replayAnnual = (s: PeriodSummary): Promise<boolean> => raise(m => m.stageOfSummary(s));
export const closeAnnualShow = (): void => useAnnualShow.setState({ open: false });
