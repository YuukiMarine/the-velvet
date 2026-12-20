/**
 * ledgerSettlement.ts — F5 心相财务结算（周 / 月，按生活场景类目）。
 *
 * 不是对账单，是一面镜子：以伊戈尔（Igor）口吻回望这段时间钱主要流向了哪些场景，
 * 其中「学习」这类成长投入有多少；并给出极值（最贵一天 / 一笔、最省一天、日均 vs 预期）。
 * 输出 Markdown 回望 + 可执行建议；复用 aiClient，无 Key / 失败 → 离线模板兜底。
 */
import { Settings, LedgerEntry, LedgerExpenseType } from '@/types';
import { chatComplete, getAIConfig } from '@/utils/aiClient';
import { tryExtractJSON } from '@/utils/aiJson';
import { sym, fmtMoney, CATEGORY_KEYS, catMeta, isGrowthCategory, monthLabel, ledgerCycle, cycleRangeForKey, shiftMonth, roundMoney } from '@/utils/ledgerFormat';
import { adjustDeltaOf, expenseOf, isRefund, isSpend, replayBalances, sumExpense, sumIncome } from '@/utils/ledgerMath';

/** 记账周期口径（第 13 轮）：发薪日周期开着时「月」= 周期，不是自然月 */
export interface CycleOpts { payCycle: boolean; resetDay: number }

export type SettleScope = 'week' | 'month';

export interface SettlementExtremes {
  priciestDay?: { date: string; amount: number };
  cheapestDay?: { date: string; amount: number };
  priciestEntry?: { note: string; amount: number; key: LedgerExpenseType };
  zeroDays: number;
}

export interface SettlementData {
  scope: SettleScope;
  label: string;          // 显示用：月=「2026年6月」/ 周=「6/12 – 6/18」
  rangeStart: string;     // YYYY-MM-DD（含）
  rangeEnd: string;       // YYYY-MM-DD（含）
  days: number;           // 已过天数（日均分母；当前周期只算到今天）
  totalExpense: number;
  totalIncome: number;
  byCat: { key: LedgerExpenseType; label: string; amount: number }[];
  /** 成长类目（学习等）支出合计 */
  growthSpend: number;
  /** 该范围的预算（月=月预算；周=月预算按天折算 ×7） */
  periodBudget?: number;
  underBudget: boolean;
  /** 预期日均 = 月预算 / 当月天数 */
  expectedDailyAvg?: number;
  /** 实际日均 = 总支出 / 已过天数 */
  actualDailyAvg: number;
  /** 对账校准净额（adjust 之和，不含期初余额）：不算收入也不算支出，只作「期间校准过余额」的提示 */
  uncounted: number;
  /** 期间的退款 / 报销合计（已经从支出里冲掉了，这里只是告诉伊戈尔有这回事） */
  refunded: number;
  worthCount: number;
  notWorthCount: number;
  extremes: SettlementExtremes;
  $: string;
}

// ── 日期工具（本地、零依赖；避免 import store 造成循环） ──
const pad = (n: number) => String(n).padStart(2, '0');
const toKey = (dt: Date) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const parseKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const daysInMonth = (period: string) => { const [y, m] = period.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const daySpan = (a: string, b: string) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86400000) + 1;

/** 由 scope + 锚点日期得出范围 [start, end]（含端点）。月=自然月（发薪日周期开着时 = 锚点所在周期）；周=周一~周日。 */
export function settleRange(scope: SettleScope, anchor: string, cycle?: CycleOpts): [string, string] {
  if (scope === 'month') {
    if (cycle?.payCycle) return cycleRangeForKey(true, cycle.resetDay, ledgerCycle(true, cycle.resetDay, anchor).key);
    const period = anchor.slice(0, 7);
    return [`${period}-01`, `${period}-${pad(daysInMonth(period))}`];
  }
  const dt = parseKey(anchor);
  const dow = (dt.getDay() + 6) % 7;          // 周一=0
  const start = new Date(dt); start.setDate(dt.getDate() - dow);
  const end = new Date(start); end.setDate(start.getDate() + 6);
  return [toKey(start), toKey(end)];
}

/** 按 scope 把锚点日期前/后挪一个周期（周 ±7 天 / 月 ±1 月；发薪日周期开着时挪到相邻周期的起始日）。 */
export function shiftSettleAnchor(scope: SettleScope, anchor: string, delta: number, cycle?: CycleOpts): string {
  const [y, m, d] = anchor.split('-').map(Number);
  if (scope === 'month') {
    if (cycle?.payCycle) return cycleRangeForKey(true, cycle.resetDay, shiftMonth(ledgerCycle(true, cycle.resetDay, anchor).key, delta))[0];
    const nd = new Date(y, m - 1 + delta, 1);
    return `${nd.getFullYear()}-${pad(nd.getMonth() + 1)}-01`;
  }
  return toKey(new Date(y, m - 1, d + 7 * delta));
}

function rangeLabel(scope: SettleScope, start: string, end: string, cycle?: CycleOpts): string {
  if (scope === 'month' && !cycle?.payCycle) return monthLabel(start.slice(0, 7));
  const [, sm, sd] = start.split('-');
  const [, em, ed] = end.split('-');
  return `${Number(sm)}/${Number(sd)} – ${Number(em)}/${Number(ed)}`;
}

export function buildSettlementData(
  entries: LedgerEntry[],
  scope: SettleScope,
  anchor: string,
  monthlyBudget: number | undefined,
  currency?: string,
  cycle?: CycleOpts,
): SettlementData {
  const [rangeStart, rangeEnd] = settleRange(scope, anchor, cycle);
  const inRange = entries.filter(e => e.date >= rangeStart && e.date <= rangeEnd);
  // 口径（第 38 批 k，见 utils/ledgerMath）：支出 = 花出去的 − 退款 / 报销；转账（含还信用卡）和对账都不算。
  // 「最贵一笔」「值不值」只看真花出去的（spends），退款不参评。
  const exp = inRange.filter(e => e.direction === 'expense');
  const spends = exp.filter(isSpend);
  // 期初余额不是「校准」：新加一张卡填余额不该被说成「期间对过账」
  const adj = inRange.filter(e => e.direction === 'adjust' && e.adjustKind !== 'initial' && e.note !== '初始余额');

  const totalExpense = sumExpense(inRange);
  const net = (rows: LedgerEntry[]) => Math.max(0, roundMoney(rows.reduce((s, e) => s + expenseOf(e), 0)));
  const sumCat = (k: LedgerExpenseType) => net(exp.filter(e => (e.type ?? 'other') === k));
  const byCat = CATEGORY_KEYS
    .map(k => ({ key: k, label: catMeta(k).label, amount: sumCat(k) }))
    .filter(x => x.amount > 0)
    .sort((a, b) => b.amount - a.amount);

  // 已过天数：当前周期只算到今天，过去周期算满
  const todayKey = toKey(new Date());
  const effEnd = rangeEnd < todayKey ? rangeEnd : todayKey;
  const days = Math.max(1, effEnd < rangeStart ? 0 : daySpan(rangeStart, effEnd));

  // 极值：按天聚合 + 最贵一笔
  const byDayRaw = new Map<string, number>();
  for (const e of exp) byDayRaw.set(e.date, (byDayRaw.get(e.date) ?? 0) + expenseOf(e));
  // 当天退回来的比花的还多 = 这天没花钱，不参评「花得最少的一天」
  const byDay = new Map<string, number>();
  for (const [date, amount] of byDayRaw) { const v = roundMoney(amount); if (v > 0) byDay.set(date, v); }
  let priciestDay: SettlementExtremes['priciestDay'];
  let cheapestDay: SettlementExtremes['cheapestDay'];
  for (const [date, amount] of byDay) {
    if (!priciestDay || amount > priciestDay.amount) priciestDay = { date, amount };
    if (!cheapestDay || amount < cheapestDay.amount) cheapestDay = { date, amount };
  }
  let priciestEntry: SettlementExtremes['priciestEntry'];
  for (const e of spends) {
    if (!priciestEntry || e.amount > priciestEntry.amount) {
      priciestEntry = { note: e.note || catMeta(e.type).label, amount: e.amount, key: e.type ?? 'other' };
    }
  }
  const spentDays = byDay.size;
  const zeroDays = Math.max(0, days - spentDays);

  // 「一个月有几天」：发薪日周期开着时取 rangeEnd 所在周期的长度，否则自然月天数
  const dim = cycle?.payCycle
    ? daySpan(...cycleRangeForKey(true, cycle.resetDay, ledgerCycle(true, cycle.resetDay, rangeEnd).key))
    : daysInMonth(rangeEnd.slice(0, 7));
  const periodBudget = monthlyBudget == null ? undefined : (scope === 'month' ? monthlyBudget : roundMoney((monthlyBudget / dim) * 7));

  return {
    scope,
    label: rangeLabel(scope, rangeStart, rangeEnd, cycle),
    rangeStart,
    rangeEnd,
    days,
    totalExpense,
    totalIncome: sumIncome(inRange),
    byCat,
    growthSpend: net(exp.filter(e => isGrowthCategory(e.type))),
    periodBudget,
    underBudget: periodBudget != null && totalExpense <= roundMoney(periodBudget),
    expectedDailyAvg: monthlyBudget != null ? monthlyBudget / dim : undefined,
    actualDailyAvg: totalExpense / days,
    // 锚点式对账的差额要重放才知道（对完账再补记更早的账，差额会变）
    uncounted: adj.length ? (() => { const book = replayBalances(entries); return roundMoney(adj.reduce((s, e) => s + adjustDeltaOf(e, book), 0)); })() : 0,
    refunded: roundMoney(exp.filter(isRefund).reduce((s, e) => s + e.amount, 0)),
    worthCount: spends.filter(e => e.evalWorth === 'worth').length,
    notWorthCount: spends.filter(e => e.evalWorth === 'notWorth').length,
    extremes: { priciestDay, cheapestDay: spentDays > 1 ? cheapestDay : undefined, priciestEntry, zeroDays },
    $: sym(currency),
  };
}

const SYSTEM_PROMPT = `你是丝绒房间的主人伊戈尔（Igor）。客人会给你他这段时间（一周或一个月）的「心相账目」摘要，
你要以你独有的、低沉、充满隐喻与宿命感的口吻，写一段温柔的回望，并给出几条具体可行的建议。

**严格输出 JSON**（不要代码块、不要前后缀文字）：
{ "reflection": "<2–3 段 Markdown 独白，可适度 **加粗** 关键数字与字眼；不要标题/列表/报表腔；110–200 字>",
  "advice": ["<一条具体、可执行的小建议，≤24 字>", "<第二条>", "<可选第三条>"] }

reflection 关注钱主要流向了哪些生活场景、「学习」这类成长投入多少；未超预算/有盈余则赞许克制，
超支则温柔提醒而非责备；若期间校准过余额（对账），可提一句「坦诚即是清醒」。
advice 要落到实处（针对花得最多的类目 / 最贵一笔 / 日均与预期的差距 / 成长投入），像挚友的提点，不空泛。`;

function dataLines(d: SettlementData): string {
  const x = d.extremes;
  return [
    `周期：${d.label}（${d.scope === 'week' ? '一周' : '一月'}，已过 ${d.days} 天）`,
    `总支出：${d.$}${fmtMoney(d.totalExpense)}；总收入：${d.$}${fmtMoney(d.totalIncome)}`,
    `各类目：${d.byCat.map(c => `${c.label} ${d.$}${fmtMoney(c.amount)}`).join('、') || '无'}`,
    `其中「学习/成长」投入：${d.$}${fmtMoney(d.growthSpend)}`,
    d.periodBudget != null ? `本期预算 ${d.$}${fmtMoney(d.periodBudget)}，${d.underBudget ? '未超支' : '已超支'}` : '未设预算',
    d.expectedDailyAvg != null ? `日均 ${d.$}${fmtMoney(d.actualDailyAvg)}（预期 ${d.$}${fmtMoney(d.expectedDailyAvg)}）` : `日均 ${d.$}${fmtMoney(d.actualDailyAvg)}`,
    x.priciestEntry ? `最贵一笔：${x.priciestEntry.note} ${d.$}${fmtMoney(x.priciestEntry.amount)}` : '',
    x.priciestDay ? `花得最多的一天：${x.priciestDay.date} ${d.$}${fmtMoney(x.priciestDay.amount)}` : '',
    x.zeroDays > 0 ? `有 ${x.zeroDays} 天零支出` : '',
    d.refunded > 0 ? `期间有退款 / 报销 ${d.$}${fmtMoney(d.refunded)}（已经从上面的支出里冲掉）` : '',
    d.uncounted !== 0 ? `期间做过余额校准（对账）：净 ${d.uncounted > 0 ? '+' : '−'}${d.$}${fmtMoney(Math.abs(d.uncounted))}（不算收入也不算支出）` : '',
    (d.worthCount + d.notWorthCount) > 0 ? `消费评估：值得 ${d.worthCount} 次 / 不值 ${d.notWorthCount} 次` : '',
  ].filter(Boolean).join('\n');
}

export interface SettlementResult {
  reflection: string;   // Markdown
  advice: string[];
}

/** 生成结算（回望 + 建议）：有 Key 走 AI、失败或无 Key → 离线模板。 */
export async function generateSettlement(d: SettlementData, settings: Settings, signal?: AbortSignal): Promise<SettlementResult> {
  const cfg = getAIConfig(settings);
  if (!cfg) return offlineSettlement(d);
  try {
    const raw = await chatComplete(cfg, [
      { role: 'system', content: SYSTEM_PROMPT },
      { role: 'user', content: `${dataLines(d)}\n\n请按要求输出 JSON。` },
    ], { temperature: 0.85, maxTokens: 600, signal });
    const parsed = tryExtractJSON(raw) as { reflection?: unknown; advice?: unknown } | null;
    if (parsed) {
      const reflection = typeof parsed.reflection === 'string' ? parsed.reflection.trim() : '';
      const advice = Array.isArray(parsed.advice)
        ? parsed.advice.filter((a): a is string => typeof a === 'string' && a.trim().length > 0).map(a => a.trim()).slice(0, 3)
        : [];
      if (reflection) return { reflection, advice };
    }
    return offlineSettlement(d);
  } catch {
    return offlineSettlement(d);
  }
}

/** 离线兜底：Markdown 回望 + 规则生成的建议。 */
export function offlineSettlement(d: SettlementData): SettlementResult {
  const { $ } = d;
  const top = d.byCat[0];
  const parts: string[] = [];
  parts.push(`**这${d.scope === 'week' ? '一周' : '个月'}，你共支出 ${$}${fmtMoney(d.totalExpense)}。**${top ? `钱走得最多的是「${top.label}」（${$}${fmtMoney(top.amount)}）。` : ''}`);
  if (d.growthSpend > 0) {
    parts.push(`你为「成为更好的自己」投入了 **${$}${fmtMoney(d.growthSpend)}**——这些不会随时间消散，它们沉淀为你的一部分。`);
  }
  if (d.periodBudget != null) {
    parts.push(d.underBudget
      ? `你守住了 ${$}${fmtMoney(d.periodBudget)} 的预算线——这份克制，本身就是一种力量。`
      : `你越过了 ${$}${fmtMoney(d.periodBudget)} 的预算线。无需自责，看见即是开始。`);
  }
  if (d.uncounted !== 0) {
    parts.push(`这段时间你校准过一次余额——让账目与现实对上表，本身就是一种清醒。`);
  }
  parts.push(`愿你与金钱的关系，如与命运的关系一般，渐渐清明。`);

  return { reflection: parts.join('\n\n'), advice: offlineAdvice(d) };
}

/** 离线建议：按极值 / 预期差 / 成长投入给规则化提点。 */
function offlineAdvice(d: SettlementData): string[] {
  const { $ } = d;
  const tips: string[] = [];
  if (d.expectedDailyAvg != null && d.actualDailyAvg > d.expectedDailyAvg * 1.1) {
    tips.push(`日均 ${$}${fmtMoney(d.actualDailyAvg)} 高于预期 ${$}${fmtMoney(d.expectedDailyAvg)}，明天试着压一压`);
  } else if (d.expectedDailyAvg != null && d.actualDailyAvg <= d.expectedDailyAvg) {
    tips.push(`日均仍在预期内，保持这个节奏`);
  }
  if (d.byCat[0]) tips.push(`「${d.byCat[0].label}」占了大头，看看有没有可优化的`);
  if (d.extremes.priciestEntry && d.extremes.priciestEntry.amount >= d.totalExpense * 0.3) {
    tips.push(`最贵一笔「${d.extremes.priciestEntry.note}」占比不低，下次可三思`);
  }
  if (d.growthSpend === 0) tips.push(`这段时间没有「学习」类投入，给成长留一点预算？`);
  return tips.slice(0, 3);
}
