/**
 * LedgerRow — 流水里的一行（第 38 批 k 从 pages/Ledger 拆出来：记账页的流水、账户详情、搜索结果共用）。
 *
 * 五种长相：
 *   · 支出        −¥x      类目图标 · 备注 / 类目
 *   · 退款 / 报销  +¥x（绿） ↩️ · 冲减的是哪个类目
 *   · 收入        +¥x（绿） 💰
 *   · 转账 / 还款  ¥x（灰）  🔁 · 转出 → 转入；在某个账户的详情里按那个账户的进出带正负号
 *   · 对账        ±¥x（灰） ⚖️ · 对到多少
 */
import { useAppStore } from '@/store';
import { catMeta, INCOME_META, fmtMoney } from '@/utils/ledgerFormat';
import { adjustDeltaOf, isAnchor, type BalanceBook } from '@/utils/ledgerMath';
import { UNASSIGNED_LABEL, findAccount, isDebtKind } from '@/utils/ledgerAccounts';
import type { LedgerEntry } from '@/types';

export function LedgerRow({ entry: e, $, onClick, book, perspective, showDate }: {
  entry: LedgerEntry;
  $: string;
  onClick?: () => void;
  /** 重放出来的余额账本：对账那一行的差额从这里取（会随补记变化）；不给就用落账时存的差额 */
  book?: BalanceBook;
  /** 站在哪个账户看（账户详情里）：转账按它的进 / 出带正负号 */
  perspective?: string;
  /** 行里带上日期（搜索结果、账户详情不按日分组时用） */
  showDate?: string;
}) {
  const accounts = useAppStore(s => s.ledgerAccounts);
  const isExpense = e.direction === 'expense';
  const isIncome = e.direction === 'income';
  const isTransfer = e.direction === 'transfer';
  const isAdjust = e.direction === 'adjust';
  const refund = isExpense && !!e.refund;
  const meta = isExpense ? catMeta(e.type) : null;
  const incomeLabel = e.category || INCOME_META[e.incomeType ?? 'other'].label;

  let icon = '⚖️';
  let title = e.note || '记录';
  let sub = '';
  let amountText = '';
  let amountCls = 'text-gray-800 dark:text-gray-100';

  if (isTransfer) {
    const repay = isDebtKind(findAccount(accounts, e.toChannel)?.kind);
    icon = '🔁';
    title = e.note || (repay ? '还款' : '转账');
    sub = `${e.channel || UNASSIGNED_LABEL} → ${e.toChannel || UNASSIGNED_LABEL}`;
    const side = perspective == null ? 0 : (e.toChannel ?? '') === perspective ? 1 : (e.channel ?? '') === perspective ? -1 : 0;
    amountText = `${side > 0 ? '+' : side < 0 ? '−' : ''}${$}${fmtMoney(e.amount)}`;
    amountCls = side > 0 ? 'text-emerald-500' : side < 0 ? 'text-gray-800 dark:text-gray-100' : 'text-gray-400';
  } else if (isAdjust) {
    const delta = book ? adjustDeltaOf(e, book) : e.amount;
    title = e.note || '余额对账';
    sub = [e.channel || UNASSIGNED_LABEL, isAnchor(e) ? `对到 ${e.balanceAfter! < 0 ? '−' : ''}${$}${fmtMoney(e.balanceAfter!)}` : ''].filter(Boolean).join(' · ');
    amountText = `${delta < 0 ? '−' : '+'}${$}${fmtMoney(delta)}`;
    amountCls = 'text-gray-400';
  } else if (isIncome) {
    icon = '💰';
    title = e.note || incomeLabel;
    sub = [incomeLabel, e.channel].filter(Boolean).join(' · ');
    amountText = `+${$}${fmtMoney(e.amount)}`;
    amountCls = 'text-emerald-500';
  } else if (refund) {
    icon = '↩️';
    title = e.note || `${meta?.label ?? ''}退款`;
    sub = ['退款', meta?.label, e.category, e.channel].filter(Boolean).join(' · ');
    amountText = `+${$}${fmtMoney(e.amount)}`;
    amountCls = 'text-emerald-500';
  } else {
    icon = meta?.icon ?? '📦';
    title = e.note || meta?.label || '记录';
    sub = [meta?.label, e.category, e.channel].filter(Boolean).join(' · ');
    amountText = `−${$}${fmtMoney(e.amount)}`;
  }
  if (showDate) sub = [showDate, sub].filter(Boolean).join(' · ');

  const body = (
    <>
      <span className="w-6 text-center text-lg flex-shrink-0" aria-hidden>{icon}</span>
      <div className="flex-1 min-w-0">
        <div className="text-sm font-medium text-gray-800 dark:text-gray-100 truncate">{title}</div>
        {sub && <div className="text-xs text-gray-400 dark:text-gray-500 truncate">{sub}</div>}
      </div>
      <div className={`text-sm font-bold tabular-nums flex-shrink-0 ${amountCls}`}>{amountText}</div>
    </>
  );
  const cls = 'w-full flex items-center gap-3 px-3 py-2.5 text-left first:rounded-t-xl last:rounded-b-xl';
  if (!onClick) return <div className={cls}>{body}</div>;
  return (
    <button type="button" onClick={onClick} data-ledger-row={e.direction} className={`${cls} hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors`}>
      {body}
    </button>
  );
}
