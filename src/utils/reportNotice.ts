/**
 * reportNotice — 成长总结（周报 / 月报）的「可以查看了」提醒口径（v2.7.0.6）。
 *
 * 用户反馈两件事：
 *   ① 推送和助手问候会反复提同一份报告——推送每次前台都 cancel + 重排，「只投一次」
 *      的标记跟着清零；问候每天都提「最新一份未读」。
 *   ② 九月的开屏问候说「五月的总结还没拆」——只看有没有读，不看新旧；云端回拉 / 导入
 *      旧备份会让老总结重新变成未读，而补「已读」的回填只跑过一次。
 * 这里定一个口径：
 *   · 只有**写好 REPORT_FRESH_DAYS 天内、还没看过**的总结才算「新报告」，更早的不再提醒；
 *   · 每份新报告，推送只投一次（排过的时刻一过就算送达，不再重排），问候只提一次；
 *   · 记账放 localStorage：它是提醒节流状态，不是用户数据，不该上云也不该进备份。
 */
import { create } from 'zustand';
import type { PeriodSummary } from '@/types';

export const REPORT_FRESH_DAYS = 7;
const DAY_MS = 86_400_000;
const KEY = 'velvet.reportNotice.v1';

interface Ledger {
  /** summaryId → 推送排到的时刻（epoch ms）；该时刻一过即视为已送达 */
  pushed: Record<string, number>;
  /** summaryId → 问候提过的时刻 */
  greeted: Record<string, number>;
}

const read = (): Ledger => {
  try {
    const raw = localStorage.getItem(KEY);
    const p = raw ? JSON.parse(raw) as Partial<Ledger> : {};
    return { pushed: p.pushed ?? {}, greeted: p.greeted ?? {} };
  } catch {
    return { pushed: {}, greeted: {} };
  }
};

const write = (l: Ledger) => {
  // 只留最近 60 条，免得无限长
  const trim = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).sort((a, b) => b[1] - a[1]).slice(0, 60));
  try { localStorage.setItem(KEY, JSON.stringify({ pushed: trim(l.pushed), greeted: trim(l.greeted) })); } catch { /* 隐私模式：不记账，最多多提一次 */ }
};

/** 最新一份「新报告」：写好 REPORT_FRESH_DAYS 天内、还没看过。没有则 null */
export function freshUnreadSummary(summaries: PeriodSummary[], now = Date.now()): PeriodSummary | null {
  return summaries
    .filter(s => !s.viewedAt && now - new Date(s.createdAt).getTime() <= REPORT_FRESH_DAYS * DAY_MS)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] ?? null;
}

// ── 推送 ──────────────────────────────────────────────────────────────────

/** 这份报告的推送是否已经送达（排过、且排的时刻已过） */
export function reportPushDelivered(id: string, now = Date.now()): boolean {
  const at = read().pushed[id];
  return typeof at === 'number' && at <= now;
}

/** 记下这份报告的推送排到了哪个时刻（重排时会被更新成新的时刻） */
export function markReportPushScheduled(id: string, at: number): void {
  const l = read();
  l.pushed[id] = at;
  write(l);
}

// ── 问候 ──────────────────────────────────────────────────────────────────

export function reportGreeted(id: string): boolean {
  return typeof read().greeted[id] === 'number';
}

export function markReportGreeted(id: string): void {
  const l = read();
  l.greeted[id] = Date.now();
  write(l);
}

/** 问候该不该提这份报告：新报告、且问候还没提过 */
export function reportForGreeting(summaries: PeriodSummary[]): PeriodSummary | null {
  const s = freshUnreadSummary(summaries);
  return s && !reportGreeted(s.id) ? s : null;
}

// ── 年度总结的提醒（第 38 批 c）───────────────────────────────────────────
// 入口开在 12/24～1 月底，主动提醒只在头两周（annualPromptYear）。以前记录页的红点只能靠「归档一份年度总结」消掉：
// 没配 AI 服务的人写不了，红点就亮足两周。现在看过入口（开过总结弹层）就算知道了；助手问候也只提一次。
// 同样是提醒节流状态：放 localStorage，不上云、不进备份。
// 第 38 批 bb：首页那张卡也看这份账——开场放到过最后一页就收起来，信拆开看过就整个撤掉。

const ANNUAL_KEY = 'velvet.annualNotice.v1';
/** 都记年份：seen 知道有这个入口了；greeted 助手提过了；shown 开场放到过最后一页；read 信拆开看过 */
export interface AnnualNotice { seen?: number; greeted?: number; shown?: number; read?: number }

const readAnnual = (): AnnualNotice => {
  try { return JSON.parse(localStorage.getItem(ANNUAL_KEY) || '{}') as AnnualNotice; } catch { return {}; }
};
/** 首页卡订阅这一份：记一笔，卡当场跟着变 */
export const useAnnualNotice = create<AnnualNotice>(() => readAnnual());
const mark = (key: keyof AnnualNotice, year: number): void => {
  if (useAnnualNotice.getState()[key] === year) return;
  useAnnualNotice.setState({ [key]: year });
  try { localStorage.setItem(ANNUAL_KEY, JSON.stringify({ ...readAnnual(), [key]: year })); } catch { /* 隐私模式：最多多亮一次 */ }
};

/** 这一年的年度入口客人看到过了（红点不再亮） */
export const annualEntrySeen = (year: number): boolean => useAnnualNotice.getState().seen === year;
export const markAnnualEntrySeen = (year: number): void => mark('seen', year);
/** 助手问候提过这一年的年度总结了 */
export const annualGreeted = (year: number): boolean => useAnnualNotice.getState().greeted === year;
export const markAnnualGreeted = (year: number): void => mark('greeted', year);
/** 开场放到过最后一页 / 信拆开看过（或者说了不用再提醒） */
export const markAnnualShown = (year: number): void => mark('shown', year);
export const markAnnualRead = (year: number): void => mark('read', year);

// ── 「打开这份总结」的请求通道 ────────────────────────────────────────────
// 助手窗口的「看总结」、通知点击都要把用户带到记录页并直接打开某份总结；
// 总结弹层挂在记录页里，这里放一个小仓当信箱，记录页订阅它。

interface OpenRequest { summaryId?: string; nonce: number }
export const useSummaryOpenRequest = create<{ request: OpenRequest | null }>(() => ({ request: null }));

export function requestOpenSummary(summaryId?: string): void {
  useSummaryOpenRequest.setState({ request: { summaryId, nonce: Date.now() } });
}

export function consumeOpenSummaryRequest(): OpenRequest | null {
  const r = useSummaryOpenRequest.getState().request;
  if (r) useSummaryOpenRequest.setState({ request: null });
  return r;
}
