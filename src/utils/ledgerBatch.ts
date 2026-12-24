/**
 * ledgerBatch.ts — 一次记好几笔的那张表里，一行一行的数据（第 38 批 s）。纯函数：缺什么、合计多少、落成什么账。
 */
import type { LedgerAccount, LedgerExpenseType, LedgerEntry } from '@/types';
import { findAccount, isDebtKind } from '@/utils/ledgerAccounts';
import { dayChip } from '@/utils/ledgerCalendar';
import { catMeta, fmtMoney, incomeTypeFromSource, roundMoney } from '@/utils/ledgerFormat';
import { evalExpr, toExpr } from '@/utils/ledgerKeypad';
import type { LedgerParsed } from '@/utils/ledgerParse';

export type BatchKind = 'expense' | 'refund' | 'income' | 'transfer';

export interface BatchRow {
  key: number;
  kind: BatchKind;
  /** 数字键盘上的那串 */
  expr: string;
  type: LedgerExpenseType;
  category: string;
  incomeSource: string;
  /** 支出 / 退款 = 付款（退回）账户；收入 = 到账账户；转账 = 转出账户 */
  channel: string;
  toChannel: string;
  note: string;
  date: string;
}

/** 预选的账户：没说用哪个的，用这个方向上次用的那个 */
export interface BatchDefaults { expense: string; income: string }

const defaultChannel = (kind: BatchKind, d: BatchDefaults): string => (kind === 'transfer' ? '' : kind === 'income' ? d.income : d.expense);

/** 解析出来的一笔 → 一行 */
export function rowFromParsed(key: number, p: LedgerParsed, d: BatchDefaults, sources: readonly string[], today: string): BatchRow {
  const kind: BatchKind = p.direction === 'expense' ? (p.refund ? 'refund' : 'expense') : p.direction;
  const hay = `${p.category ?? ''} ${p.note ?? ''}`;
  return {
    key, kind,
    expr: p.amount ? toExpr(p.amount) : '',
    type: p.type ?? 'other',
    category: p.direction === 'expense' ? (p.category ?? '') : '',
    incomeSource: p.direction === 'income'
      ? (sources.find(s => s && hay.includes(s)) ?? (p.incomeType === 'labor' && sources.includes('工资') ? '工资' : ''))
      : '',
    // 转账两头不猜；其余没说账户的，预选这个方向上次用的那个
    channel: p.channel ?? defaultChannel(kind, d),
    toChannel: p.direction === 'transfer' ? (p.toChannel ?? '') : '',
    note: p.note ?? '',
    date: p.date ?? today,
  };
}

export const blankRow = (key: number, d: BatchDefaults, date: string): BatchRow => ({
  key, kind: 'expense', expr: '', type: 'food', category: '', incomeSource: '', channel: d.expense, toChannel: '', note: '', date,
});
/** 加了一行又什么都没填：收起来时直接拿掉 */
export const isBlankRow = (r: BatchRow): boolean => !r.expr && !r.note.trim();

/** 换方向：账户还是预选值（或空着）时，跟着换成那个方向常用的 */
export function changeKind(r: BatchRow, kind: BatchKind, d: BatchDefaults): BatchRow {
  if (r.kind === kind) return r;
  const untouched = !r.channel || r.channel === d.expense || r.channel === d.income;
  return {
    ...r, kind,
    toChannel: kind === 'transfer' ? r.toChannel : '',
    channel: untouched ? defaultChannel(kind, d) : r.channel,
  };
}

/** 这一行还差什么（接在「还差：」后面）；齐了返回 null @copy */
export function rowMissing(r: BatchRow): string | null {
  if (!(evalExpr(r.expr) > 0)) return '多少钱';
  if (r.kind !== 'transfer') return null;
  if (!r.channel && !r.toChannel) return '从哪个账户转到哪个';
  if (!r.channel) return '从哪个账户转出';
  if (!r.toChannel) return '转进哪个账户';
  return r.channel === r.toChannel ? '两头不能是同一个账户' : null;
}

/** 收成一行时怎么写：标题 / 说明 / 金额（批量表的每一行、助手的账单卡共用） */
export interface RowLine {
  title: string;
  sub: string;
  money: string;
  tone: 'out' | 'in' | 'move';
  /** 图标名（components/ledger/ui/icons） */
  icon: LedgerExpenseType | 'swap' | 'coin' | 'refund';
  /** 图标的底色（.lk-k-*） */
  tint: string;
  /** 算哪一类：餐饮 / 退款 / 收入 / 转账 */
  what: string;
}
// @copy
export function rowLine(r: BatchRow, accounts: readonly LedgerAccount[], today: string): RowLine {
  const day = dayChip(r.date, today);
  const when = day.sub ? `${day.main} ${day.sub}` : day.main;
  const n = evalExpr(r.expr);
  const money = n > 0 ? fmtMoney(n) : '0';
  if (r.kind === 'transfer') {
    const repay = isDebtKind(findAccount(accounts, r.toChannel)?.kind);
    return {
      title: r.note.trim() || (repay ? `还${r.toChannel}` : '转账'), money, tone: 'move', icon: 'swap', tint: 'move', what: repay ? '还款' : '转账',
      sub: `${r.channel || '？'} → ${r.toChannel || '？'} · ${when}`,
    };
  }
  if (r.kind === 'income') {
    const what = incomeTypeFromSource(r.incomeSource) === 'labor' ? '劳动所得' : r.incomeSource || '收入';
    return {
      title: r.note.trim() || r.incomeSource || '收入', money: `+${money}`, tone: 'in', icon: 'coin', tint: 'in', what,
      sub: [what, r.channel || '不指定账户', when].join(' · '),
    };
  }
  const refund = r.kind === 'refund';
  const label = catMeta(r.type).label;
  return {
    title: r.note.trim() || r.category || label, money: `${refund ? '+' : '−'}${money}`, tone: refund ? 'in' : 'out',
    icon: refund ? 'refund' : r.type, tint: refund ? 'in' : r.type, what: refund ? '退款' : label,
    sub: [...(refund ? ['退款'] : []), label, r.channel || '不指定账户', when].join(' · '),
  };
}

/** 底栏的合计：退款冲减支出；没填金额的不算 */
export function batchTotals(rows: readonly BatchRow[]): { expense: number; income: number; transfer: number } {
  const t = { expense: 0, income: 0, transfer: 0 };
  for (const r of rows) {
    const n = Math.max(0, evalExpr(r.expr));
    if (r.kind === 'transfer') t.transfer += n;
    else if (r.kind === 'income') t.income += n;
    else t.expense += r.kind === 'refund' ? -n : n;
  }
  return { expense: roundMoney(t.expense), income: roundMoney(t.income), transfer: roundMoney(t.transfer) };
}

/** 一行 → 要落的账（交给 addLedgerEntry） */
export function rowToEntry(r: BatchRow, source: 'manual' | 'ai'): Omit<LedgerEntry, 'id' | 'createdAt' | 'currency'> {
  const base = { amount: roundMoney(evalExpr(r.expr)), date: r.date, source, note: r.note.trim() || undefined };
  if (r.kind === 'transfer') return { direction: 'transfer', ...base, channel: r.channel, toChannel: r.toChannel };
  if (r.kind === 'income') {
    return {
      direction: 'income', ...base,
      incomeType: incomeTypeFromSource(r.incomeSource), category: r.incomeSource.trim() || undefined, channel: r.channel || undefined,
    };
  }
  return {
    direction: 'expense', ...base,
    type: r.type, category: r.category.trim() || undefined, channel: r.channel || undefined,
    ...(r.kind === 'refund' ? { refund: true } : {}),
  };
}
