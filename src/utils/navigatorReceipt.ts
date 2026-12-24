/**
 * navigatorReceipt.ts — 聊天里发的小票 / 账单照片 → 一张批量记账卡（第 38 批 t，样稿 D3）。纯逻辑，不碰 store。
 *
 * 一张小票 = 一张卡（不占「一轮最多三张」），默认逐项记、也能合成一笔；和记账页的相机键读的是同一份数据（ledgerReceipt）。
 *   · 先对总数：各项加起来 = 实付才能一键全记；对不上就标橙，请他逐条看；
 *   · 账单截图（互不相干的几笔）走 ledgerBatch：每行就是记账页「一次记好几笔」里的一行；
 *   · 照片只用来识别：草稿里只记「是哪条消息的图」，图本身不进草稿、不进账本；
 *   · 给模型看的几行不带账户名。
 */
import type { LedgerAccount, LedgerEntry } from '@/types';
import { defaultAccountFor, findAccount, resolveAccountName } from '@/utils/ledgerAccounts';
import { batchTotals, rowFromParsed, rowMissing, rowToEntry, type BatchDefaults, type BatchRow } from '@/utils/ledgerBatch';
import { catMeta, fmtMoney, roundMoney } from '@/utils/ledgerFormat';
import { checkReceipt, itemNote, mainType, receiptNote, settleReceipt, type Receipt, type ReceiptCheck, type ReceiptItem } from '@/utils/ledgerReceipt';
import { expenseOf, incomeOf } from '@/utils/ledgerMath';
import type { LedgerParsed } from '@/utils/ledgerParse';
import { ledgerDraftFromAction, type LedgerDraft, type LedgerEntryInput } from '@/utils/navigatorLedger';

/** 一张小票 */
export interface ReceiptDraft {
  kind: 'receipt';
  receipt: Receipt;
  how: 'each' | 'one';
  /** 照片在哪条聊天消息上（「逐条看」时当缩略图；图本身不存进草稿） */
  shotId?: string;
}
/** 账单截图里互不相干的几笔 */
export interface LedgerBatchDraft {
  kind: 'ledgerBatch';
  rows: LedgerParsed[];
  shotId?: string;
}

interface Book { entries: readonly LedgerEntry[]; accounts: readonly LedgerAccount[] }

/** 票上没印付款方式：预选上次记支出用的那个账户，写死在草稿里——卡上看到的就是记下去的 */
export function receiptDraft(r: Receipt, book: Book, shotId?: string): ReceiptDraft {
  const channel = r.channel ?? defaultAccountFor(book.entries, book.accounts, 'expense');
  return { kind: 'receipt', receipt: { ...r, ...(channel ? { channel } : {}) }, how: 'each', ...(shotId ? { shotId } : {}) };
}

export function ledgerBatchDraft(rows: readonly LedgerParsed[], book: Book, shotId?: string): LedgerBatchDraft {
  const by = { expense: defaultAccountFor(book.entries, book.accounts, 'expense'), income: defaultAccountFor(book.entries, book.accounts, 'income') };
  return {
    kind: 'ledgerBatch',
    rows: rows.map(r => {
      const channel = r.channel ?? (r.direction === 'transfer' ? '' : by[r.direction]);
      return channel ? { ...r, channel } : { ...r };
    }),
    ...(shotId ? { shotId } : {}),
  };
}

/** 一张照片读出来的卡：一张小票 / 账单里的几笔 / 就一笔 */
export type ShotCard = ReceiptDraft | LedgerBatchDraft | LedgerDraft;
/** 读出来的东西 → 一张卡；没读出账来为 null */
export function shotCard(
  read: { receipt?: Receipt; entries: readonly LedgerParsed[] }, book: Book, todayKey: string, shotId?: string,
): ShotCard | null {
  if (read.receipt) return receiptDraft(read.receipt, book, shotId);
  if (read.entries.length > 1) return ledgerBatchDraft(read.entries, book, shotId);
  return read.entries.length ? ledgerDraftFromAction({ ...read.entries[0] }, book.accounts, book.entries, todayKey) ?? null : null;
}

/**
 * 卡是昨天开的、今天才点头：没写日期的那几笔算昨天的（他说「午饭 28」那天），不是点头这天。
 * day = 开卡那天；就是今天的话原样返回
 */
export function pinDay<D extends { kind: string }>(d: D, day: string, todayKey: string): D {
  if (day === todayKey) return d;
  const x = d as unknown as ShotCard;
  if (x.kind === 'ledger') return x.date ? d : { ...d, date: day };
  if (x.kind === 'receipt') return x.receipt.date ? d : { ...d, receipt: { ...x.receipt, date: day } };
  if (x.kind === 'ledgerBatch') return { ...d, rows: x.rows.map(r => (r.date ? r : { ...r, date: day })) };
  return d;
}

// ── 小票 ─────────────────────────────────────────────────────

/** 要记下的几项（优惠已经摊进去）；合成一笔时只有一项 */
export function receiptItems(d: ReceiptDraft): ReceiptItem[] {
  const { rows } = settleReceipt(d.receipt);
  if (d.how !== 'one') return rows;
  const total = d.receipt.paid > 0 ? d.receipt.paid : roundMoney(rows.reduce((s, i) => s + i.amount, 0));
  return [{ name: receiptNote(d.receipt), amount: total, type: mainType(rows) }];
}
export const receiptCheck = (d: ReceiptDraft): ReceiptCheck => checkReceipt(receiptItems(d).map(i => i.amount), d.receipt.paid);
/** 对得上（或者票上没读到实付、没得对）才能一键记下 */
export const receiptReady = (d: ReceiptDraft): boolean => {
  const { state } = receiptCheck(d);
  return receiptItems(d).length > 0 && (state === 'match' || state === 'unknown');
};

export function receiptInputs(d: ReceiptDraft, accounts: readonly LedgerAccount[], todayKey: string): LedgerEntryInput[] {
  const channel = resolveAccountName(d.receipt.channel ?? '', accounts);
  return receiptItems(d).map(i => ({
    direction: 'expense', amount: i.amount, type: i.type, date: d.receipt.date ?? todayKey, source: 'ai' as const,
    note: d.how === 'one' ? i.name : itemNote(i.name, d.receipt.merchant),
    ...(channel ? { channel } : {}),
  }));
}

// ── 几笔账 ───────────────────────────────────────────────────

const NO_DEFAULT: BatchDefaults = { expense: '', income: '' };

/** 账户再对一遍（草稿躺了一阵，账户可能改名 / 删了）：对不上就不带 */
export function batchRows(d: LedgerBatchDraft, accounts: readonly LedgerAccount[], sources: readonly string[], todayKey: string): BatchRow[] {
  return d.rows.map((p, i) => {
    const row = rowFromParsed(i, p, NO_DEFAULT, sources, todayKey);
    return { ...row, channel: findAccount(accounts, row.channel)?.name ?? '', toChannel: findAccount(accounts, row.toChannel)?.name ?? '' };
  });
}
export const batchReady = (rows: readonly BatchRow[]): boolean => rows.length > 0 && rows.every(r => !rowMissing(r));
export const batchInputs = (rows: readonly BatchRow[]): LedgerEntryInput[] => rows.map(r => rowToEntry(r, 'ai'));

// @copy
const totalText = (t: { expense: number; income: number; transfer: number }, $: string): string => [
  t.expense !== 0 && `支出 ${$}${fmtMoney(t.expense)}`,
  t.income > 0 && `收入 ${$}${fmtMoney(t.income)}`,
  t.transfer > 0 && `转账 ${$}${fmtMoney(t.transfer)}`,
].filter(Boolean).join('、');
/** 「支出 ¥86.5、收入 ¥200」 */
export const batchTotalText = (rows: readonly BatchRow[], $ = '¥'): string => totalText(batchTotals(rows), $);
/** 同一句，按真正存下来的那几笔算（在表单里改过才存的） */
export const savedTotalText = (list: readonly LedgerEntry[], $ = '¥'): string => totalText({
  expense: roundMoney(list.reduce((s, e) => s + expenseOf(e), 0)),
  income: roundMoney(list.reduce((s, e) => s + incomeOf(e), 0)),
  transfer: roundMoney(list.reduce((s, e) => s + (e.direction === 'transfer' ? e.amount : 0), 0)),
}, $);

/** 落账后的回执（会进卡片实录，不带账户名） @copy */
export const bulkReceipt = (n: number, total: string): string => `已记下 ${n} 笔${total ? `：${total}` : ''}。`;

// ── 给模型看的几行 ────────────────────────────────────────────

const LIST_MAX = 12;
// @copy
const itemLine = (items: ReadonlyArray<{ name: string; amount: number }>): string =>
  `${items.slice(0, LIST_MAX).map(i => `${i.name} ¥${i.amount}`).join('、')}${items.length > LIST_MAX ? `…共 ${items.length} 项` : ''}`;
// @copy
const gapText = (c: ReceiptCheck): string =>
  (c.state === 'match' ? '，和实付对得上' : c.state === 'unknown' ? '，没读到实付' : `，比实付${c.state === 'over' ? '多' : '少'} ¥${c.gap}`);

// @copy
export function receiptDigest(d: ReceiptDraft): string[] {
  const c = receiptCheck(d);
  const n = d.receipt.items.length;
  return [
    `${d.receipt.merchant || '一张小票'}，${n} 项，合计 ¥${c.total}${d.how === 'one' ? '（合成一笔）' : gapText(c)}`,
    itemLine(d.receipt.items),
  ];
}
// @copy
const rowName = (r: LedgerParsed): string =>
  r.note || (r.direction === 'transfer' ? '转账' : r.direction === 'income' ? '收入' : r.refund ? '退款' : catMeta(r.type).label);
// @copy
export function batchDigest(d: LedgerBatchDraft): string[] {
  return [`${d.rows.length} 笔`, itemLine(d.rows.map(r => ({ name: rowName(r), amount: r.amount })))];
}

/** 给表演阶段的一行（「这一轮开了哪些卡」） */
export function receiptDraftLine(d: ReceiptDraft): string {
  const c = receiptCheck(d);
  const ask = receiptReady(d) ? '一张卡，点一下全部记上' : '对不上，请他点「先看看」核对一下';
  return `- 小票批量记账卡（读他发的照片读出来的）：${receiptDigest(d).join('；')}（${ask}${c.state === 'unknown' ? '；票上没读到实付，提醒他核对总数' : ''}）`;
}
export const batchDraftLine = (d: LedgerBatchDraft): string =>
  `- 批量记账卡（读他发的账单截图读出来的）：${batchDigest(d).join('；')}（一张卡，点一下全部记上）`;

// ── 哪张照片值得按小票再读一遍 ───────────────────────────────────

/** 图里（视觉模型的转述）写着这些：是消费凭证。光有价格不算——商品页、菜单上也有价格 */
const BILL_RE = /小票|收据|账单|发票|结账单|实付|应付|付款(?:成功|方式|金额)|支付(?:成功|方式|金额)|已支付|交易(?:成功|明细|记录|金额)|消费(?:明细|记录|金额)|订单(?:金额|详情|总价)|转账(?:成功|金额)|退款(?:成功|金额)|还款(?:成功|金额)/;
/** 「总计 5.2 公里」也有合计：得连着钱才算 */
const SUM_RE = /合计|总计|小计/;
const MONEY_RE = /[¥￥]\s*\d|\d+(?:\.\d{1,2})?\s*元|\d+\.\d{2}(?!\d)/;
/** 他自己说了是来记账的 */
const SAID_RE = /记(?:一下|下|上|个)?账|记(?:一)?笔|入账|小票|收据|账单|花销|开销/;

/** 光凭他这句话就知道是来记账的（和转述一起发出去，不用等） */
export const saysBill = (text: string): boolean => SAID_RE.test(text);
/** 读完转述再看：图里是不是一张消费凭证 */
export const looksLikeBill = (desc: string, said = ''): boolean =>
  (BILL_RE.test(desc) && /\d/.test(desc)) || ((SUM_RE.test(desc) || SAID_RE.test(said)) && MONEY_RE.test(desc));

/** 小票卡已经盖住的金额：分诊照着图片转述再开的同一笔账要丢掉 */
export function coveredAmounts(d: ShotCard): number[] {
  if (d.kind === 'ledger') return [d.amount];
  if (d.kind === 'ledgerBatch') return d.rows.map(r => roundMoney(r.amount));
  const { rows, listed } = settleReceipt(d.receipt);
  return [...d.receipt.items.map(i => i.amount), ...rows.map(i => i.amount), listed, d.receipt.paid].map(roundMoney).filter(n => n > 0);
}
