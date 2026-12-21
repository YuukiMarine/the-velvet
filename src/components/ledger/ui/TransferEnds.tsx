/**
 * TransferEnds — 转账的两头（第 38 批 s）：从 / 到 两张账户卡并排，直接看到余额和欠款，中间一个对调。
 * 换掉了原来上下两排账户药丸。金额填了、有一头还没选：那张卡变橙，一眼看出还差哪边。
 */
import { useMemo } from 'react';
import { useAppStore } from '@/store';
import { findAccount, isDebtKind } from '@/utils/ledgerAccounts';
import { fmtMoney, fmtSigned } from '@/utils/ledgerFormat';
import type { LedgerAccount } from '@/types';
import { LkIcon, accountIcon } from './icons';
import { LkIc, cx } from './parts';

function End({ side, account, balance, need, $, onClick }: { side: 'from' | 'to'; account?: LedgerAccount; balance: number; need?: boolean; $: string; onClick: () => void }) {
  const label = side === 'from' ? '从' : '到';
  return (
    <button type="button" className={cx('lk-end lk-s', side, !account && (need ? 'need' : 'none'))} onClick={onClick} aria-haspopup="dialog" aria-label={account ? `${label} ${account.name}，点一下换` : `${label}哪个账户，还没选`}>
      <span className="lk-lbl block">{label}</span>
      {account ? (
        <>
          <span className="who"><LkIc name={accountIcon(account)} sm /><span className="nm min-w-0 flex-1 break-words" style={{ display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden' }}>{account.name}</span></span>
          {/* 尾号放不下就掉到看不见的第二行：余额永远完整 */}
          <span className="bl lk-tn">
            <span>{isDebtKind(account.kind) ? (balance < 0 ? `欠 ${$}${fmtMoney(balance)}` : '没有欠款') : `余额 ${fmtSigned(balance, $)}`}</span>
            {account.tail && <span>尾号 {account.tail}</span>}
          </span>
        </>
      ) : (
        <span className="who"><span className="grid h-[34px] w-[34px] place-items-center"><LkIcon name="plus" size={20} sw={2.2} /></span><span className="nm">选账户</span></span>
      )}
    </button>
  );
}

export function TransferEnds({ from, to, need, onPick, onSwap, $ }: {
  from: string;
  to: string;
  /** 只差选账户了：没选的那头变橙 */
  need?: boolean;
  onPick: (side: 'from' | 'to') => void;
  onSwap: () => void;
  $: string;
}) {
  const accounts = useAppStore(s => s.ledgerAccounts);
  const entries = useAppStore(s => s.ledgerEntries);
  const getAccountBalances = useAppStore(s => s.getAccountBalances);
  const balances = useMemo(
    () => new Map(getAccountBalances().map(b => [b.name, b.balance])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accounts, entries],
  );
  const a = findAccount(accounts, from);
  const b = findAccount(accounts, to);
  return (
    <div className="lk-ends">
      <End side="from" account={a} need={need} balance={balances.get(a?.name ?? '') ?? 0} $={$} onClick={() => onPick('from')} />
      <End side="to" account={b} need={need} balance={balances.get(b?.name ?? '') ?? 0} $={$} onClick={() => onPick('to')} />
      <button type="button" className="lk-swap lk-s" aria-label="对调两头" onClick={onSwap}><LkIcon name="swap" size={19} sw={2} /></button>
    </div>
  );
}
