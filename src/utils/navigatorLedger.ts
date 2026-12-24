/**
 * navigatorLedger.ts — 助手「记一笔」这张卡的纯逻辑（第 38 批 k）。
 *
 * 以前助手记账和记账页是两套口径：恒记今天、收入丢账户、收入类型缺省「劳动所得」（白拿 10 SP）、
 * 渠道是自由文本——说成「微信支付」就多出一个账户；「还信用卡 3000」只能记成支出（和刷卡那时重复算）。现在：
 *   · 模型给的原始对象过 ledgerParse.normalizeAIResult——和记账页「一句话记账」同一个规整：
 *     账户只在本机对到账户表上，对不上就留空（未分配），绝不新建；退款 / 报销冲减支出；转给别人的钱按支出；
 *   · 草稿带日期、转账（含还款）、退款；
 *   · 给模型看的那几行（卡片实录、回执）不带账户名——账户、余额这些只留本机。
 * 不碰 store，单测直接跑。
 */
import type { LedgerAccount, LedgerEntry, LedgerExpenseType, LedgerIncomeType } from '@/types';
import { CATEGORY_META, INCOME_META } from '@/utils/ledgerFormat';
import { accountLabel, defaultAccountFor, findAccount, isDebtKind, resolveAccountName } from '@/utils/ledgerAccounts';
import { dayWord } from '@/utils/ledgerCalendar';
import { entriesWithin, expenseOf, isSpend, spendDayOf } from '@/utils/ledgerMath';
import { normalizeAIResult } from '@/utils/ledgerParse';
import { entryLine, type EntryLine } from '@/utils/ledgerRow';
import { dayLabelCN, relativeDayCN, shiftKey } from '@/utils/navigatorClock';

export interface LedgerDraft {
  kind: 'ledger';
  /** transfer = 钱在自己的账户之间挪（转账 / 提现 / 还信用卡）：不算收入也不算支出 */
  direction: 'expense' | 'income' | 'transfer';
  amount: number;
  note: string;
  type: LedgerExpenseType;
  incomeType: LedgerIncomeType;
  /** 账户名（账户表里有的；'' = 不指定）。支出 = 付款 / 收入 = 到账 / 转账 = 转出 */
  channel: string;
  /** 转账的转入账户（账户表里有的） */
  toChannel?: string;
  /** 记在哪天（YYYY-MM-DD）；不带 = 今天 */
  date?: string;
  /** 退款 / 报销：冲减支出（direction 仍是 expense），钱回到 channel */
  refund?: boolean;
  /** 支出的细分（夜宵）/ 收入的来源（工资）：在表单里选的才有（第 38 批 t） */
  category?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const cleanNote = (raw: unknown): string => String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 30);

/**
 * 模型偶尔把金额写成「¥23.5」「23.5元」「1,280」这类字符串：数字照用；
 * 字符串去掉千分位、全角句点当小数点，取里面第一个数。取不出 / 不是正数给 0。
 */
export function looseAmount(raw: unknown): number {
  const n = typeof raw === 'number'
    ? raw
    : Number((/\d+(?:\.\d+)?/.exec(String(raw ?? '').replace(/(\d)[,，](?=\d{3}\b)/g, '$1').replace(/[。．]/g, '.')) ?? [''])[0] || NaN);
  const amount = Math.round(Math.abs(n) * 100) / 100;
  return Number.isFinite(amount) && amount > 0 ? amount : 0;
}

/**
 * 分诊 / 工具调用给的原始动作 → 草稿。金额取不出返回 undefined（这张卡不开）。
 * 账户：说了、对得上 → 用它；说了、对不上 → 留空（不替他猜）；没说 → 预选这个方向上次用的那个（和记账页一样）。
 */
export function ledgerDraftFromAction(
  a: Record<string, unknown>,
  accounts: readonly LedgerAccount[],
  entries: readonly LedgerEntry[],
  todayKey: string,
): LedgerDraft | undefined {
  const amount = looseAmount(a.amount);
  if (!(amount > 0)) return undefined;
  const p = normalizeAIResult({ ...a, amount }, accounts, todayKey);
  const note = cleanNote(a.note);
  const when = p.date && p.date !== todayKey ? { date: p.date } : {};
  if (p.direction === 'transfer') {
    return {
      kind: 'ledger', direction: 'transfer', amount, note, type: 'other', incomeType: 'other',
      channel: p.channel ?? '', toChannel: p.toChannel ?? '', ...when,
    };
  }
  const said = typeof a.channel === 'string' && a.channel.trim().length > 0;
  const channel = p.channel ?? (said ? '' : defaultAccountFor(entries, accounts, p.direction));
  if (p.direction === 'income') {
    return { kind: 'ledger', direction: 'income', amount, note, type: 'other', incomeType: p.incomeType === 'labor' ? 'labor' : 'other', channel, ...when };
  }
  return {
    kind: 'ledger', direction: 'expense', amount, note, type: p.type ?? 'other', incomeType: 'other', channel,
    ...(p.refund ? { refund: true } : {}), ...when,
  };
}

/** 这笔转账是不是还款（钱进的是信用卡一类的负债账户） */
export function isRepayDraft(d: LedgerDraft, accounts: readonly LedgerAccount[]): boolean {
  return d.direction === 'transfer' && isDebtKind(findAccount(accounts, d.toChannel)?.kind);
}

/** 这张草稿还差什么才能落账；null = 可以了 @copy */
export function ledgerDraftProblem(d: LedgerDraft): string | null {
  if (!(d.amount > 0)) return '还没有金额';
  if (d.direction === 'transfer') {
    if (!d.channel || !d.toChannel) return '转账要选好转出和转入的账户';
    if (d.channel.toLowerCase() === d.toChannel.toLowerCase()) return '转出和转入不能是同一个账户';
  }
  return null;
}

const dateOf = (d: LedgerDraft, todayKey: string): string => (d.date && DATE_RE.test(d.date) ? d.date : todayKey);

// @copy
function headLine(d: LedgerDraft, repay: boolean): string {
  if (d.direction === 'transfer') return `${repay ? '还款' : '转账'} ¥${d.amount}`;
  if (d.direction === 'income') return `收入 ¥${d.amount}（${INCOME_META[d.incomeType]?.label ?? INCOME_META.other.label}）`;
  const cat = CATEGORY_META[d.type] ?? CATEGORY_META.other;
  return d.refund ? `退款 ¥${d.amount}（${cat.label} · 冲减支出）` : `支出 ¥${d.amount}（${cat.label}）`;
}

// @copy
const dateLine = (d: LedgerDraft, todayKey: string): string[] => {
  const date = dateOf(d, todayKey);
  return date === todayKey ? [] : [`日期：${relativeDayCN(date, todayKey)} · ${dayLabelCN(date, todayKey)}`];
};

const nameOf = (accounts: readonly LedgerAccount[], name?: string): string => {
  const a = findAccount(accounts, name);
  return a ? accountLabel(a) : (name ?? '').trim();
};

/**
 * 确认卡上的几行（只在本机显示）：金额与类目、备注、日期（不是今天才写）、账户；还差东西时最后提一句。
 * @copy
 */
export function ledgerPreviewLines(d: LedgerDraft, accounts: readonly LedgerAccount[], todayKey: string): string[] {
  const repay = isRepayDraft(d, accounts);
  const lines = [headLine(d, repay), ...(d.note ? [`备注：${d.note}`] : []), ...dateLine(d, todayKey)];
  if (d.direction === 'transfer') {
    lines.push(`${nameOf(accounts, d.channel) || '转出账户没选'} → ${nameOf(accounts, d.toChannel) || '转入账户没选'}`);
    lines.push(repay ? '还款不算支出——刷卡那时已经算过了' : '钱在自己的账户之间挪，不算收入也不算支出');
  } else if (d.channel) {
    lines.push(`${d.direction === 'income' ? '到账' : d.refund ? '退回' : '账户'}：${nameOf(accounts, d.channel)}`);
  }
  const problem = ledgerDraftProblem(d);
  if (problem && d.amount > 0) lines.push(`${problem}——点「补全」填上`);
  return lines;
}

/**
 * 确认卡 / 「已记」那一行怎么写：和流水列表同一个写法（记下去长什么样，卡上就长什么样）。只在本机显示，带账户名。
 * saved = 已经记下了：账户照当时写的念，后来改名 / 删掉也不变；没指定的就不提了
 * @copy
 */
export function ledgerCardLine(
  d: LedgerDraft, accounts: readonly LedgerAccount[], todayKey: string, $: string, saved = false,
): EntryLine & { day: string } {
  const has = (name?: string) => (saved ? (name ?? '').trim() : resolveAccountName(name ?? '', accounts));
  const transfer = d.direction === 'transfer';
  const date = dateOf(d, todayKey);
  const line = entryLine({
    id: '', currency: '', createdAt: new Date(0), source: 'manual', direction: d.direction, amount: d.amount, date, type: d.type, incomeType: d.incomeType,
    note: d.note.trim() || undefined, category: d.category || undefined, refund: d.refund || undefined,
    channel: has(d.channel) || (transfer ? '？' : saved ? undefined : '不指定账户'), toChannel: transfer ? has(d.toChannel) || '？' : undefined,
  }, { $, accounts });
  return { ...line, amount: line.amount.replace(/^[+−]?/, (sign) => sign + $), day: dayWord(date, todayKey) };
}

/**
 * 给模型看的摘要（卡片实录用）：**不带账户名**。记账的财务数据只留本机，账户表（名字、尾号、余额）不出设备；
 * 账户表在这里只用来分辨「转账」还是「还款」。
 */
export function ledgerDigestLines(d: LedgerDraft, accounts: readonly LedgerAccount[], todayKey: string): string[] {
  return [headLine(d, isRepayDraft(d, accounts)), ...(d.note ? [`备注：${d.note}`] : []), ...dateLine(d, todayKey)];
}

/** 给表演阶段的一行（「这一轮开了哪些卡」） */
export function ledgerDraftLine(d: LedgerDraft, todayKey: string): string {
  const what = d.direction === 'transfer' ? '转账（自己的账户之间挪钱）' : d.direction === 'income' ? '收入' : d.refund ? '退款（冲减支出）' : '支出';
  const date = dateOf(d, todayKey);
  return `- ${what} ¥${d.amount}${d.note ? `（${d.note}）` : ''}${date === todayKey ? '' : `，记在${relativeDayCN(date, todayKey)}`}`;
}

export type LedgerEntryInput = Omit<LedgerEntry, 'id' | 'createdAt' | 'currency'>;

/**
 * 草稿 → 落账用的那一笔。账户名在这里再对一遍（草稿躺了一阵，账户可能改名 / 删了；老版本留下的草稿里是自由文本）：
 * 对不上就不带，绝不借落账顺手新建一个账户。还不能落账（转账没选全）就抛出，调用方把这句话说给用户。
 * @copy
 */
export function ledgerEntryInput(d: LedgerDraft, accounts: readonly LedgerAccount[], todayKey: string): LedgerEntryInput {
  const channel = resolveAccountName(d.channel, accounts);
  const toChannel = d.direction === 'transfer' ? resolveAccountName(d.toChannel ?? '', accounts) : '';
  const problem = ledgerDraftProblem({ ...d, channel, toChannel });
  if (problem) throw new Error(`${problem}，点卡片上的「补全」填一下`);
  const base = {
    amount: Math.round(Math.abs(d.amount) * 100) / 100,
    date: dateOf(d, todayKey),
    source: 'manual' as const,
    ...(d.note.trim() ? { note: d.note.trim() } : {}),
    ...(channel ? { channel } : {}),
  };
  if (d.direction === 'transfer') return { ...base, direction: 'transfer', toChannel };
  const category = d.category?.trim() ? { category: d.category.trim() } : {};
  if (d.direction === 'income') return { ...base, direction: 'income', incomeType: d.incomeType === 'labor' ? 'labor' : 'other', ...category };
  return { ...base, direction: 'expense', type: d.type, ...category, ...(d.refund ? { refund: true } : {}) };
}

/** 落账后的回执（会进卡片实录给模型看，所以也不带账户名） @copy */
export function ledgerReceipt(d: LedgerDraft, accounts: readonly LedgerAccount[], todayKey: string): string {
  const note = d.note.trim() ? `（${d.note.trim()}）` : '';
  const date = dateOf(d, todayKey);
  const when = date === todayKey ? '' : `，记在${relativeDayCN(date, todayKey)}`;
  if (d.direction === 'transfer') {
    return isRepayDraft(d, accounts)
      ? `已记账：还款 ¥${d.amount}${note}${when}。还款不算支出。`
      : `已记账：转账 ¥${d.amount}${note}${when}。不算收入也不算支出。`;
  }
  if (d.direction === 'income') return `已记账：收入 ¥${d.amount}${note}${when}。`;
  return d.refund ? `已记账：退款 ¥${d.amount}${note}${when}，已从支出里冲减。` : `已记账：支出 ¥${d.amount}${note}${when}。`;
}

// ── 查账（助手被问到「花了多少」时在本机算好、作为事实交给它）──────────────────

/** 本期预算的情况（查询范围含今天、且设了预算时才带） */
export interface LedgerBudgetFact {
  /** 这一期的叫法：「12 月」/「12/10 – 1/9」 */
  label: string;
  limit: number;
  spent: number;
  /** 这一期还剩几天（含今天） */
  daysLeft: number;
}

const money = (n: number): string => `¥${Math.round(n * 100) / 100}`;

/**
 * 一段日子的账本汇总。口径和记账页一致（ledgerMath）：退款 / 报销冲减支出、转账不算收入也不算支出、对账不算流水。
 * **不带账户名和余额**——那些只留本机；这里只有金额、类目、备注、日期。
 */
export function ledgerSummaryLines(
  entries: readonly LedgerEntry[], from: string, to: string, label: string, budget?: LedgerBudgetFact,
): string[] {
  const rows = entriesWithin(entries, from, to).filter((e) => e.direction !== 'adjust'); // 关联了原来那笔的退款，算在原来那笔那天
  const budgetLine = budget
    ? `本期预算（${budget.label}）${money(budget.limit)}：已花 ${money(budget.spent)}，${budget.spent > budget.limit ? `超了 ${money(budget.spent - budget.limit)}` : `还剩 ${money(budget.limit - budget.spent)}`}，这一期还有 ${budget.daysLeft} 天`
    : '';
  if (!rows.length) return [`【${label}没有记账】`, ...(budgetLine ? [budgetLine] : [])];

  const byType = new Map<string, number>();
  let expense = 0;
  let refunded = 0;
  for (const e of rows) {
    if (e.direction !== 'expense') continue;
    const k = e.type ? (CATEGORY_META[e.type]?.label ?? String(e.type)) : '未分类';
    byType.set(k, (byType.get(k) ?? 0) + expenseOf(e));
    expense += expenseOf(e);
    if (e.refund) refunded += e.amount;
  }
  const types = [...byType.entries()].filter(([, v]) => v > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([k, v]) => `${k} ¥${Math.round(v)}`).join('、');

  const byIncome = new Map<string, number>();
  let income = 0;
  for (const e of rows) {
    if (e.direction !== 'income') continue;
    const k = e.incomeType ? (INCOME_META[e.incomeType]?.label ?? String(e.incomeType)) : INCOME_META.other.label;
    byIncome.set(k, (byIncome.get(k) ?? 0) + e.amount);
    income += e.amount;
  }

  const transfers = rows.filter((e) => e.direction === 'transfer');
  const moved = transfers.reduce((n, e) => n + e.amount, 0);
  const top = rows.filter(isSpend).sort((a, b) => b.amount - a.amount).slice(0, 5)
    .map((e) => `${e.date} ¥${e.amount}${e.note ? `（${e.note.slice(0, 16)}）` : ''}`);

  return [
    `【${label}的账（${rows.length - transfers.length} 笔）】`,
    `支出 ${money(Math.max(0, expense))}${types ? `：${types}` : ''}`,
    refunded > 0 ? `其中退款 / 报销冲减了 ${money(refunded)}（已经从上面的支出里减掉）` : '',
    income > 0 ? `收入 ${money(income)}${byIncome.size ? `：${[...byIncome.entries()].map(([k, v]) => `${k} ¥${Math.round(v)}`).join('、')}` : ''}` : '',
    transfers.length ? `另有转账 / 还款 ${transfers.length} 笔共 ${money(moved)}（自己的账户之间挪钱，不算收入也不算支出）` : '',
    top.length ? `最大的几笔：${top.join('；')}` : '',
    budgetLine,
  ].filter(Boolean);
}

/**
 * 本周到今天的支出，和之前几周的周均比（助手「这周花得比平时多」那句话用）。
 * 以前恒除以 4：刚记了一周账的人，上周 400、这周 350 也会被说「比平时多」（均值被摊成 100）。
 * 现在只拿**记账开始之后的完整周**来平均，不够两周就不比（avgPrev = 0）。退款冲减、转账不算。
 */
export function weekSpendOf(entries: readonly LedgerEntry[], todayKey: string): { thisWeek: number; avgPrev: number; weeks: number; weekStart: string } {
  const [y, m, d] = todayKey.split('-').map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7; // 周一 = 0
  const weekStart = shiftKey(todayKey, -dow);
  let first = '';
  for (const e of entries) if (e.direction !== 'adjust' && (!first || e.date < first)) first = e.date;
  // 往前最多四周；一周要整周都在「开始记账之后」才算数
  let weeks = 0;
  for (let k = 1; k <= 4; k++) if (first && shiftKey(weekStart, -7 * k) >= first) weeks = k; else break;
  const prevStart = shiftKey(weekStart, -7 * weeks);
  let thisWeek = 0;
  let prev = 0;
  for (const e of entries) {
    if (e.direction !== 'expense') continue;
    const day = spendDayOf(e, entries);
    if (day >= weekStart && day <= todayKey) thisWeek += expenseOf(e);
    else if (weeks > 0 && day >= prevStart && day < weekStart) prev += expenseOf(e);
  }
  return {
    thisWeek: Math.max(0, thisWeek),
    avgPrev: weeks >= 2 ? Math.max(0, prev) / weeks : 0,
    weeks,
    weekStart,
  };
}
