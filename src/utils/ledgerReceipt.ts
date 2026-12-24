/**
 * ledgerReceipt.ts — 一张小票：逐项、优惠、实付（第 38 批 s）。纯函数，不碰网络、不碰 store，单测直接跑。
 *
 * 首屏的相机键和助手里发的小票照片都先归成这一种数据，再出同一张卡：
 *   · 先对总数——各项加起来 = 小票上的实付，才打绿勾；对不上就说差多少；
 *   · 优惠按各项的金额摊进去（分到哪一类的支出才是真的），摊完精确到分、加起来正好等于实付；
 *   · 默认逐项记（饭团进餐饮、洗衣液进购物），也能合成一笔。
 */
import type { LedgerAccount, LedgerExpenseType } from '@/types';
import { resolveAccountName } from '@/utils/ledgerAccounts';
import { roundMoney } from '@/utils/ledgerFormat';
import { localTodayKey, normalizeAIResult, saneDate, type LedgerParsed } from '@/utils/ledgerParse';

export interface ReceiptItem {
  name: string;
  /** 票面上的价钱（还没摊优惠） */
  amount: number;
  type: LedgerExpenseType;
}
export interface Receipt {
  /** 商家；认不出是 '' */
  merchant: string;
  /** 'YYYY-MM-DD'；票上没印就不带 */
  date?: string;
  /** 'HH:MM' */
  time?: string;
  /** 付款账户（已经对到账户表上）；对不上就不带 */
  channel?: string;
  items: ReceiptItem[];
  /** 优惠合计（正数）；没有是 0 */
  discount: number;
  /** 实付；票上没读到是 0 */
  paid: number;
  /** 整单算哪一类：没有明细（付款成功页）时用它 */
  type?: LedgerExpenseType;
}

const TYPES: LedgerExpenseType[] = ['food', 'transport', 'shopping', 'fun', 'home', 'study', 'other'];
/** 差一两分钱是各项四舍五入出来的，不算对不上 */
const SLACK = 0.02;
const MAX_ITEMS = 40;

const cents = (n: number) => Math.round(n * 100);
const sum = (xs: readonly number[]) => roundMoney(xs.reduce((s, x) => s + x, 0));

/**
 * 把一组金额按比例缩放到 total：精确到分，零头给余数最大的那几项，加起来正好等于 total。
 * 每一项至少留 1 分（摊成 0 的话那一项就记不下来了）。
 */
export function allocate(amounts: readonly number[], total: number): number[] {
  const src = amounts.map(a => Math.max(0, cents(a)));
  const base = src.reduce((s, x) => s + x, 0);
  const want = cents(total);
  if (!base || want < src.length) return amounts.map(a => roundMoney(a));
  const exact = src.map(x => (x * want) / base);
  const out = exact.map(x => Math.max(1, Math.floor(x)));
  let rest = want - out.reduce((s, x) => s + x, 0);
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; rest > 0; k = (k + 1) % order.length, rest--) out[order[k].i] += 1;
  // 「至少 1 分」多占掉的，从最大的那项里扣回来
  while (rest < 0) { const big = out.indexOf(Math.max(...out)); out[big] -= 1; rest++; }
  return out.map(c => c / 100);
}

export interface SettledReceipt {
  /** 摊完优惠的各项 */
  rows: ReceiptItem[];
  /** 票面各项加起来 */
  listed: number;
  /** 摊进去的优惠（0 = 没有，或者各项已经是优惠后的价） */
  discount: number;
}

/** 票面 → 摊好优惠的各项。对不上实付的不硬凑，原样留着给用户看差多少 */
export function settleReceipt(r: Receipt): SettledReceipt {
  const listed = sum(r.items.map(i => i.amount));
  const spread = (total: number): SettledReceipt => {
    const parts = allocate(r.items.map(i => i.amount), total);
    return { rows: r.items.map((i, k) => ({ ...i, amount: parts[k] })), listed, discount: roundMoney(listed - total) };
  };
  if (r.paid > 0) {
    // 各项加起来就是实付（没有优惠，或者票上印的已经是优惠后的价）；差一两分也按实付找平
    if (Math.abs(listed - r.paid) <= SLACK) return { ...spread(r.paid), discount: 0 };
    if (r.discount > 0 && Math.abs(listed - r.discount - r.paid) <= SLACK) return spread(r.paid);
  } else if (r.discount > 0 && r.discount < listed) {
    return spread(roundMoney(listed - r.discount));
  }
  return { rows: r.items.map(i => ({ ...i })), listed, discount: 0 };
}

export type ReceiptCheck =
  /** 票上没读到实付：按各项加起来算 */
  | { state: 'unknown'; total: number; gap: 0 }
  | { state: 'match'; total: number; gap: 0 }
  /** 各项加起来比实付多 / 少了 gap（正数） */
  | { state: 'over' | 'under'; total: number; gap: number };

/** 现在这几项加起来，和小票实付对不对得上 */
export function checkReceipt(amounts: readonly number[], paid: number): ReceiptCheck {
  const total = sum(amounts);
  if (!(paid > 0)) return { state: 'unknown', total, gap: 0 };
  const gap = roundMoney(total - paid);
  if (gap === 0) return { state: 'match', total, gap: 0 };
  return { state: gap > 0 ? 'over' : 'under', total, gap: Math.abs(gap) };
}

/** 金额占得最多的那一类（合成一笔时记到它名下） */
export function mainType(items: readonly ReceiptItem[]): LedgerExpenseType {
  const by = new Map<LedgerExpenseType, number>();
  for (const i of items) by.set(i.type, (by.get(i.type) ?? 0) + i.amount);
  let best: LedgerExpenseType = 'other';
  let top = -1;
  for (const [t, v] of by) if (v > top) { best = t; top = v; }
  return best;
}

/** 合成一笔时的备注：商家，没有就用「饭团 等 5 项」 @copy */
export function receiptNote(r: Pick<Receipt, 'merchant' | 'items'>): string {
  if (r.merchant) return r.merchant;
  const first = r.items[0]?.name ?? '';
  return r.items.length > 1 ? `${first} 等 ${r.items.length} 项` : first || '小票';
}

/** 逐项记时一笔的备注：带上商家，以后搜「便利店」也搜得到 */
export const itemNote = (name: string, merchant: string): string => {
  const n = name.trim();
  if (!merchant || n.includes(merchant)) return n || merchant;
  return n ? `${n} · ${merchant}` : merchant;
};

/** 整张小票当一笔账 */
export function receiptToEntry(r: Receipt): LedgerParsed {
  const { rows } = settleReceipt(r);
  return {
    direction: 'expense',
    amount: r.paid > 0 ? r.paid : sum(rows.map(i => i.amount)),
    type: rows.length ? mainType(rows) : r.type ?? 'other',
    category: '',
    note: receiptNote(r).slice(0, 20),
    ...(r.date ? { date: r.date } : {}),
    ...(r.channel ? { channel: r.channel } : {}),
  };
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const money = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v.replace(/[^\d.-]/g, '')) : Number(v);
  return Number.isFinite(n) ? roundMoney(n) : 0;
};

/** 模型读出来的一张小票 → 规整。既没有明细也没有实付：返回 null @copy */
export function normalizeReceipt(
  raw: Record<string, unknown>, accounts: readonly LedgerAccount[] = [], todayKey: string = localTodayKey(),
): Receipt | null {
  const items: ReceiptItem[] = [];
  let off = 0;
  for (const x of Array.isArray(raw.items) ? raw.items.slice(0, MAX_ITEMS) : []) {
    if (!x || typeof x !== 'object') continue;
    const o = x as Record<string, unknown>;
    const amount = money(o.amount);
    // 「满减 −4」被当成一项写进来的：是优惠，不是东西
    if (amount < 0) { off = roundMoney(off - amount); continue; }
    if (!(amount > 0)) continue;
    const type = TYPES.includes(o.type as LedgerExpenseType) ? (o.type as LedgerExpenseType) : 'other';
    items.push({ name: text(o.name, 16) || '没写名字的一项', amount, type });
  }
  const paid = Math.max(0, money(raw.paid));
  if (!items.length && !paid) return null;
  const date = saneDate(raw.date, todayKey);
  const time = /^(?:[01]?\d|2[0-3]):[0-5]\d/.exec(text(raw.time, 8))?.[0];
  const channel = resolveAccountName(text(raw.channel, 24), accounts);
  const type = TYPES.includes(raw.type as LedgerExpenseType) ? (raw.type as LedgerExpenseType) : undefined;
  return {
    merchant: text(raw.merchant, 14),
    ...(date ? { date } : {}), ...(time ? { time } : {}), ...(channel ? { channel } : {}),
    items,
    discount: Math.max(Math.abs(money(raw.discount)), off),
    paid,
    ...(type ? { type } : {}),
  };
}

/** 一张图读出来的东西：一张有明细的小票，或者独立的几笔 */
export interface ShotReading {
  receipt?: Receipt;
  entries: LedgerParsed[];
}

/**
 * 模型对一张图的回答（已经从文字里抠出 JSON）→ 小票 / 几笔账。
 * 小票要有两项以上才值得逐项核对；只有实付（付款成功页）或只有一项的，当成普通的一笔。
 */
export function readShot(
  reply: { object?: Record<string, unknown> | null; list?: ReadonlyArray<Record<string, unknown>> },
  accounts: readonly LedgerAccount[] = [], todayKey: string = localTodayKey(),
): ShotReading {
  const o = reply.object;
  const list = Array.isArray(o?.entries) ? (o!.entries as unknown[]).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : reply.list ?? [];
  const entries = list.map(x => normalizeAIResult(x, accounts, todayKey)).filter(e => e.amount > 0);
  if (entries.length) return { entries };
  const receipt = o ? normalizeReceipt(o, accounts, todayKey) : null;
  if (!receipt) return { entries: [] };
  return receipt.items.length >= 2 ? { receipt, entries: [] } : { entries: [receiptToEntry(receipt)] };
}
