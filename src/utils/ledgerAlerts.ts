/**
 * ledgerAlerts.ts — 预算提醒：该不该说、说哪一件、怎么说（第 38 批 t，样稿 D1 / D4）。纯函数，不碰 store、不碰时钟。
 *
 * 四件事，一次只说最要紧的那件：超了 > 花到 80% > 照这个速度期末会超 > 今天花得特别多（默认关）。
 *   · 一天最多一条；同一件事一期只说一次（记在本机的 ledgerMeta 里）；
 *   · 说过「超了」，这一期就不再说 80% 和速度；说 80% 时顺带提了速度，速度那条也算说过；
 *   · 没设预算就没有提醒；这一期的数全在本机算好，AI 只负责把它说成一句话——话里出现没给过的数字就不用它的，换成模板。
 */
import type { LedgerAlertPrefs, Settings } from '@/types';
import type { BudgetPulse } from '@/utils/ledgerBudget';
import { shiftDay, type LedgerPeriod } from '@/utils/ledgerPeriods';
import { copyTable } from '@/i18n/core';

export type AlertKind = 'over' | 'at80' | 'pace' | 'day';

/** 样稿 D4 的默认：80% / 超了 / 速度三样开，单日关；只在对话里说 */
export const DEFAULT_ALERT_PREFS: LedgerAlertPrefs = { on: true, at80: true, over: true, pace: true, day: false, push: false };
/**
 * 现在这几个开关是什么。没自己设过总开关的跟着「让助手了解你的记录」走：那边关着的人要的是纯净的角色陪伴，
 * 不该突然蹦出来说钱；自己打开了就照说。
 */
export const alertPrefsOf = (
  s: Pick<Settings, 'ledgerAlert' | 'ledgerEnabled' | 'navigatorRecordsLevel' | 'navigatorBriefing'>,
): LedgerAlertPrefs => {
  const blind = s.navigatorRecordsLevel ? s.navigatorRecordsLevel === 'off' : s.navigatorBriefing === false;
  const p = { ...DEFAULT_ALERT_PREFS, on: !blind, ...(s.ledgerAlert ?? {}) };
  return s.ledgerEnabled === false ? { ...p, on: false } : p;
};

/** 设置里「什么时候说」那几项（新旧两处设置页共用） @copy */
export const ALERT_WHEN: readonly { key: AlertKind; label: string }[] = [
  { key: 'at80', label: '花到 80%' }, { key: 'over', label: '超了预算' }, { key: 'pace', label: '照这速度会超' }, { key: 'day', label: '单日超日均 2 倍' },
];
export const ALERT_LIMITS = copyTable('一天最多说一次；同一件事一期只提一次；安静时段不发通知');

export interface AlertState { lastDay?: string; raised: string[] }
export const alertKey = (periodKey: string, kind: AlertKind): string => `${periodKey}:${kind}`;

/** 聊天里那张卡 / 那句话用的数（说的那一刻的快照，之后账本再变也不改它） */
export interface BudgetAlertDraft {
  kind: 'budgetAlert';
  why: AlertKind;
  period: string;
  /** 自然月整月：叫「本月」「月底」，其余叫「这期」「期末」 */
  monthly: boolean;
  /** 从哪天算起：月中才开始记账的第一期，是开始记的那天（天数、「过了多少」都从这天数） */
  start: string;
  end: string;
  limit: number;
  spent: number;
  today: number;
  /** 整期折合每天多少 */
  perDay: number;
  daysLeft: number;
  dayNo: number;
  days: number;
  /** 照现在的速度，期末一共会花多少 */
  projected?: number;
}

/** 照速度算会超这么多才值得说（差几块钱的不算） */
const PACE_OVER = 1.05;
/** 一期过了这么多天、至少四分之一，才谈速度 */
const PACE_MIN_DAY = 7;
const PACE_MIN_SHARE = 0.25;
/** 剩不到这么多天就不说速度了：来不及改 */
const PACE_MIN_LEFT = 4;
/** 最后两天花到八成是正好，不用说 */
const AT80_MIN_LEFT = 3;

export const willExceed = (d: Pick<BudgetAlertDraft, 'projected' | 'limit'>): boolean => (d.projected ?? 0) > d.limit * PACE_OVER;

const draftOf = (why: AlertKind, period: LedgerPeriod, p: BudgetPulse): BudgetAlertDraft => ({
  kind: 'budgetAlert', why, period: period.key, monthly: period.monthly, start: shiftDay(period.end, 1 - p.days), end: period.end,
  limit: p.limit, spent: p.spent, today: p.today, perDay: p.perDay, daysLeft: p.daysLeft, dayNo: p.dayNo, days: p.days,
  ...(p.projected != null ? { projected: p.projected } : {}),
});

/** 现在该说哪一件；null = 没什么要说的 */
export function dueAlert(i: {
  prefs: LedgerAlertPrefs; state: AlertState; period: LedgerPeriod; pulse: BudgetPulse; today: string;
}): BudgetAlertDraft | null {
  const { prefs, state, period, pulse: p, today } = i;
  if (!prefs.on || !(p.limit > 0) || state.lastDay === today) return null;
  const fresh = (k: AlertKind) => prefs[k] && !state.raised.includes(alertKey(period.key, k));
  if (p.spent > p.limit) return fresh('over') ? draftOf('over', period, p) : null; // 超了之后别的都不用说了
  if (fresh('at80') && p.spent >= p.limit * 0.8 && p.daysLeft >= AT80_MIN_LEFT) return draftOf('at80', period, p);
  if (
    fresh('pace') && p.dayNo >= PACE_MIN_DAY && p.dayNo / p.days >= PACE_MIN_SHARE && p.daysLeft >= PACE_MIN_LEFT
    && willExceed({ projected: p.projected, limit: p.limit })
  ) return draftOf('pace', period, p);
  if (fresh('day') && p.today >= p.perDay * 2) return draftOf('day', period, p);
  return null;
}

/** 从通知点进来：通知上说的那件事现在还成不成立（隔了几小时，账可能又动过）。数用现在的 */
export function alertStillTrue(why: AlertKind, period: LedgerPeriod, p: BudgetPulse): BudgetAlertDraft | null {
  if (!(p.limit > 0)) return null;
  if (p.spent > p.limit) return draftOf('over', period, p);
  if (p.spent >= p.limit * 0.8 && why !== 'day') return draftOf('at80', period, p);
  if (why === 'pace' && willExceed({ projected: p.projected, limit: p.limit })) return draftOf('pace', period, p);
  return why === 'day' && p.today >= p.perDay * 2 ? draftOf('day', period, p) : null;
}

/** 说过了：记下今天说过、这一期哪几件不用再说。只留最近几期的，免得越攒越长 */
export function markRaised(state: AlertState, d: Pick<BudgetAlertDraft, 'why' | 'period' | 'projected' | 'limit'>, today: string): AlertState {
  const kinds: AlertKind[] = d.why === 'over' ? ['over', 'at80', 'pace'] : d.why === 'at80' && willExceed(d) ? ['at80', 'pace'] : [d.why];
  const raised = [...new Set([...state.raised, ...kinds.map(k => alertKey(d.period, k))])];
  return { lastDay: today, raised: raised.slice(-24) };
}

// ── 怎么说 ───────────────────────────────────────────────────

/** 话里的钱只说到元：¥2,388 比 ¥2,388.40 好听也好念 */
const yuan = (n: number): string => Math.round(Math.abs(n)).toLocaleString('en-US');
/** 说给人听的几个数（同一份给模板、给 AI、给校对） */
export function alertNumbers(d: BudgetAlertDraft) {
  const left = Math.max(0, d.limit - d.spent);
  return {
    limit: yuan(d.limit), spent: yuan(d.spent), left: yuan(left), over: yuan(Math.max(0, d.spent - d.limit)),
    pct: String(Math.floor((d.spent / d.limit) * 100)),
    beyond: willExceed(d) ? yuan((d.projected ?? 0) - d.limit) : '',
    leftPerDay: yuan(left / Math.max(1, d.daysLeft)), perDay: yuan(d.perDay), today: yuan(d.today),
    times: String(Math.round((d.today / Math.max(1, d.perDay)) * 10) / 10),
    daysLeft: String(d.daysLeft),
  };
}
// @copy
export const periodWord = (d: Pick<BudgetAlertDraft, 'monthly'>): string => (d.monthly ? '这个月' : '这一期');
// @copy
export const endWord = (d: Pick<BudgetAlertDraft, 'monthly'>): string => (d.monthly ? '月底' : '期末');

/** 交给 AI 的事实：只有这几个数，没有账户、没有余额、没有流水 */
export function alertFacts(d: BudgetAlertDraft): string[] {
  const n = alertNumbers(d);
  const why: Record<AlertKind, string> = {
    over: `${periodWord(d)}的预算已经超了 ¥${n.over}`,
    at80: `${periodWord(d)}的预算花到 ${n.pct}% 了`,
    pace: `照现在的速度，${endWord(d)}会超出预算`,
    day: `今天花的是平时一天的 ${n.times} 倍`,
  };
  return [
    `要说的事：${why[d.why]}`,
    `预算 ¥${n.limit}，已花 ¥${n.spent}${d.why === 'over' ? '' : `，还剩 ¥${n.left}`}；${d.monthly ? '这个月' : '这一期'}还剩 ${n.daysLeft} 天（含今天）`,
    n.beyond && d.why !== 'over' ? `照现在的速度，${endWord(d)}大概会超 ¥${n.beyond}` : '',
    d.today > 0 ? `今天花了 ¥${n.today}（平均一天 ¥${n.perDay}）` : '',
  ].filter(Boolean);
}

/** 话里的数字是不是都给过它（防它自己编一个数出来） */
export function alertTextOk(text: string, d: BudgetAlertDraft): boolean {
  const n = alertNumbers(d);
  const allowed = new Set([...Object.values(n), '80'].filter(Boolean).map(x => Number(x.replace(/,/g, ''))));
  const used = (text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1').match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  return used.every(x => allowed.has(x));
}

interface AlertVoice {
  at80: (n: Numbers, w: Words) => string[];
  over: (n: Numbers, w: Words) => string[];
  pace: (n: Numbers, w: Words) => string[];
  day: (n: Numbers, w: Words) => string[];
}
type Numbers = ReturnType<typeof alertNumbers>;
interface Words { p: string; end: string }

/** 没 Key、AI 没接上、或者它把数字说错了时用。口吻和问候 / 推送的模板对齐；自定义人格走中性 @copy */
const VOICES: Record<string, AlertVoice> = {
  'builtin-cat': {
    at80: (n, w) => [`${w.p}的预算花到 ${n.pct}% 了。还剩 ${n.daysLeft} 天、¥${n.left}。`, n.beyond ? `照这样花下去，${w.end}大概会超 ¥${n.beyond}——要不要看看钱花在哪了？` : `后面一天 ¥${n.leftPerDay} 左右，够用。`],
    over: (n, w) => [`${w.p}的预算花完了，还多出去 ¥${n.over}。`, `离${w.end}还有 ${n.daysLeft} 天。吾辈不说教，先看看钱都去哪了？`],
    pace: (n, w) => [`照这几天的速度，${w.end}大概会超 ¥${n.beyond}。`, `现在收一收还来得及——一天 ¥${n.leftPerDay} 左右就稳了。`],
    day: (n) => [`今天花了 ¥${n.today}，是平时一天的 ${n.times} 倍。……吾辈只是顺口一说。`],
  },
  'builtin-toaster': {
    at80: (n, w) => [`报告：${w.p}的预算已使用 ${n.pct}%。剩余 ${n.daysLeft} 天，可用 ¥${n.left}。`, n.beyond ? `按当前速度推算，${w.end}将超出约 ¥${n.beyond}。阁下是否需要查看支出明细。` : `按每日 ¥${n.leftPerDay} 使用，可以维持到${w.end}。`],
    over: (n, w) => [`报告：${w.p}的预算已超出 ¥${n.over}，距${w.end}还有 ${n.daysLeft} 天。`, `建议阁下先查看支出去向。本机体可以协助。`],
    pace: (n, w) => [`报告：按当前速度推算，${w.end}将超出预算约 ¥${n.beyond}。`, `现在调整尚有余量，每日 ¥${n.leftPerDay} 以内即可。`],
    day: (n) => [`报告：今日支出 ¥${n.today}，约为日均的 ${n.times} 倍。本机体仅作提示。`],
  },
  'builtin-bear': {
    at80: (n, w) => [`${w.p}的预算花到 ${n.pct}% 了熊！还剩 ${n.daysLeft} 天、¥${n.left}熊。`, n.beyond ? `照这样花，${w.end}可能会超 ¥${n.beyond}熊……要不要跟帅熊一起看看花在哪了？` : `后面一天 ¥${n.leftPerDay} 左右就够用熊！`],
    over: (n, w) => [`${w.p}的预算花超啦熊，多了 ¥${n.over}！`, `没关系熊，离${w.end}还有 ${n.daysLeft} 天，先看看都花在哪了吧熊。`],
    pace: (n, w) => [`照这个速度，${w.end}可能会超 ¥${n.beyond}熊！`, `现在省一点还来得及，一天 ¥${n.leftPerDay} 左右就稳了熊！`],
    day: (n) => [`今天花了 ¥${n.today}熊，是平常一天的 ${n.times} 倍熊！帅熊就是提一句熊。`],
  },
};
// @copy
const NEUTRAL: AlertVoice = {
  at80: (n, w) => [`${w.p}的预算花到 ${n.pct}% 了，还剩 ${n.daysLeft} 天、¥${n.left}。`, n.beyond ? `照这样下去，${w.end}大概会超 ¥${n.beyond}，要不要看看钱花在哪了？` : `后面一天 ¥${n.leftPerDay} 左右，够用。`],
  over: (n, w) => [`${w.p}的预算超了 ¥${n.over}，离${w.end}还有 ${n.daysLeft} 天。`, `不急，先看看钱都花在哪了？`],
  pace: (n, w) => [`照现在的速度，${w.end}大概会超 ¥${n.beyond}。`, `现在收一收还来得及，一天 ¥${n.leftPerDay} 左右就稳了。`],
  day: (n) => [`今天花了 ¥${n.today}，是平时一天的 ${n.times} 倍。提一句，心里有数就好。`],
};

export const alertTemplate = (d: BudgetAlertDraft, presetId?: string): string[] =>
  ((presetId && VOICES[presetId]) || NEUTRAL)[d.why](alertNumbers(d), { p: periodWord(d), end: endWord(d) });

/** 系统通知上的那一句（只有「也发通知」开着才发；样稿 D4） @copy */
export function alertPushText(d: BudgetAlertDraft): string {
  const n = alertNumbers(d);
  const p = periodWord(d);
  const end = endWord(d);
  if (d.why === 'over') return `${p}的预算超了 ¥${n.over}，离${end}还有 ${n.daysLeft} 天。`;
  if (d.why === 'day') return `今天花了 ¥${n.today}，是平时一天的 ${n.times} 倍。`;
  if (d.why === 'pace') return `照这个速度，${end}会超预算 ¥${n.beyond}。还剩 ${n.daysLeft} 天、¥${n.left}。`;
  return `${p}的预算花到 ${n.pct}% 了，还剩 ${n.daysLeft} 天、¥${n.left}。${n.beyond ? `照这个速度${end}会超 ¥${n.beyond}。` : ''}`;
}

/** 卡片实录里给模型看的两行 @copy */
export function alertDigest(d: BudgetAlertDraft): string[] {
  const n = alertNumbers(d);
  return [
    `预算 ¥${n.limit}：已花 ¥${n.spent}，${d.spent > d.limit ? `超了 ¥${n.over}` : `还剩 ¥${n.left}`}，还有 ${n.daysLeft} 天`,
    n.beyond && d.why !== 'over' ? `照当时的速度${endWord(d)}会超 ¥${n.beyond}` : '',
  ].filter(Boolean);
}
