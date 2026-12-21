/**
 * AccountBoard — 记账的「账户」页（第 38 批 k；批 s 换成和流水同一种行）。
 *
 * 以前只有一串「渠道」名字，卡一多就没法管：分不清同一家银行的两张卡、还信用卡只能记成支出、
 * 想看某张卡花了多少得自己在流水里找。现在每个账户一行：
 *   · 顶上是净资产 = 手里的钱 − 欠的钱；
 *   · 按类型分组（储蓄卡 / 网络钱包 / 现金 / 信用账户 / 其它），各带余额；信用账户显示欠多少、额度用了几成、几天后还款；
 *   · 点一个账户看它最近的流水，就地转账 / 还款 / 对账 / 编辑（AccountDetailSheet）；顺序在「调整顺序」里拖；
 *   · 没填账户的老流水归在「未分配」，可以整批归到一个账户。
 * 账户和流水一样只存在这台设备上，不上传，跟着本地备份走。
 */
import { useMemo, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { AccountDetailSheet } from '@/components/ledger/AccountDetailSheet';
import { AccountEditSheet, type AccountEditRequest } from '@/components/ledger/AccountEditSheet';
import { AccountOrderPop } from '@/components/ledger/AccountOrderPop';
import { AccountPop } from '@/components/ledger/ui/AccountPop';
import { LkIcon, accountIcon } from '@/components/ledger/ui/icons';
import { LkBar, LkBtn, LkIc } from '@/components/ledger/ui/parts';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { fmtMoney, fmtSigned, roundMoney } from '@/utils/ledgerFormat';
import {
  ACCOUNT_KINDS, UNASSIGNED_LABEL, accountSubline, accountTone, creditInfo, isDebtKind, kindMeta, summarizeBalances, type AccountBalance,
} from '@/utils/ledgerAccounts';
import type { LedgerEntry } from '@/types';

/** 余额怎么写：负债账户欠着钱写「欠 ¥x」、还多了写「多还 ¥x」，其余带符号 */
const balanceText = (a: Pick<AccountBalance, 'isDebt' | 'balance'>, $: string) =>
  !a.isDebt || a.balance === 0 ? fmtSigned(a.balance, $) : `${a.balance < 0 ? '欠' : '多还'} ${$}${fmtMoney(a.balance)}`;

export function AccountBoard({ $, onTransfer, onAdjust, onOpenEntry, onShowEntries }: {
  $: string;
  /** 开一张转账 / 还款，预填转出或转入账户 */
  onTransfer: (preset: { channel?: string; toChannel?: string }) => void;
  /** 开对账；only = 只对这一个账户 */
  onAdjust: (only?: string) => void;
  /** 点了一笔流水（页面决定是改还是删） */
  onOpenEntry: (entry: LedgerEntry) => void;
  /** 去流水里看某个账户的全部 */
  onShowEntries: (name: string) => void;
}) {
  const { ledgerEntries, ledgerAccounts, getAccountBalances, assignUnassignedEntries } = useAppStore(useShallow(s => ({
    ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, getAccountBalances: s.getAccountBalances, assignUnassignedEntries: s.assignUnassignedEntries,
  })));
  const today = toLocalDateKey();
  const [edit, setEdit] = useState<AccountEditRequest | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignTo, setAssignTo] = useState('');
  const [assignBusy, setAssignBusy] = useState(false);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const balances = useMemo(() => getAccountBalances(), [ledgerEntries, ledgerAccounts]);
  const sum = useMemo(() => summarizeBalances(balances), [balances]);
  const active = balances.filter(b => b.account && !b.account.archived);
  const archivedList = balances.filter(b => b.account?.archived);
  const unassigned = balances.find(b => b.unassigned);
  // 流水里有、账户表里还没登记的名字（正常不会有；有就照样列出来，别让钱凭空消失）
  const stray = balances.filter(b => !b.account && !b.unassigned);
  const unassignedCount = useMemo(
    () => ledgerEntries.filter(e => !(e.channel ?? '').trim() || (e.direction === 'transfer' && !(e.toChannel ?? '').trim())).length,
    [ledgerEntries],
  );
  const groups = ACCOUNT_KINDS.map(k => ({ kind: k, items: active.filter(b => b.account!.kind === k) })).filter(g => g.items.length > 0);
  const canOrder = groups.some(g => g.items.length > 1);

  const doAssign = async () => {
    if (!assignTo || assignBusy) return;
    setAssignBusy(true);
    try {
      await assignUnassignedEntries(assignTo);
      setAssignTo('');
    } finally {
      setAssignBusy(false);
    }
  };

  const row = (b: AccountBalance) => {
    const a = b.account!;
    const credit = isDebtKind(a.kind) ? creditInfo(a, b.balance, today) : null;
    const about = accountSubline(a, b.balance, today, !!a.archived); // 停用的那一列没有按类型分组，要写上是什么
    return (
      <button key={a.id} type="button" className="lk-li" onClick={() => setDetailId(a.id)} data-account-row={a.name}>
        <LkIc name={accountIcon(a)} tone={a.archived ? 'book' : accountTone(a.kind)} />
        <span className="mid">
          <span className="t1">{a.name}</span>
          {about && <span className="t2 lk-tn">{about}</span>}
          {credit?.usedRatio != null && (
            <span className="mt-1.5 flex items-center gap-2 pb-0.5">
              <LkBar className="thin flex-1" value={credit.usedRatio} tone={credit.usedRatio >= 0.9 ? 'bad' : credit.usedRatio >= 0.7 ? 'warn' : undefined} />
              <span className="lk-tn flex-none text-[11.5px] font-semibold" style={{ color: 'var(--lk-sub)' }}>还能用 {$}{fmtMoney(Math.max(0, credit.available ?? 0))}</span>
            </span>
          )}
        </span>
        <b className={`am lk-tn ${b.balance < 0 ? 'bad' : ''}`}>{balanceText(b, $)}</b>
      </button>
    );
  };
  const list = (children: ReactNode) => <div className="lk-list lk-s"><div className="lk-rows">{children}</div></div>;

  return (
    <div className="lk lk-stage space-y-3.5" data-testid="account-board">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }}
        className="lk-card lk-s" style={{ padding: '14px 18px 15px' }}
      >
        <span className="lk-lbl">净资产<span className="ml-2 font-medium" style={{ color: 'var(--lk-mute)' }}>手里的钱 − 欠的钱</span></span>
        <b className="lk-num lk-balance" style={{ color: sum.net < 0 ? 'var(--lk-bad)' : 'var(--lk-ink)' }} data-testid="account-net">{fmtSigned(sum.net, $)}</b>
        <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-[13px]" style={{ color: 'var(--lk-sub)' }}>
          <span>手里的钱 <b className="lk-strong lk-tn">{$}{fmtMoney(sum.assets)}</b></span>
          <span>欠的钱 <b className="lk-strong lk-tn" style={sum.debts > 0 ? { color: 'var(--lk-bad)' } : undefined}>{$}{fmtMoney(sum.debts)}</b></span>
        </div>
      </motion.div>

      <div className="lk-btns three">
        <LkBtn size="sm" icon="plus" onClick={() => setEdit({ kind: 'new' })}>添加账户</LkBtn>
        <LkBtn size="sm" icon="swap" onClick={() => onTransfer({})}>转账 / 还款</LkBtn>
        <LkBtn size="sm" icon="scale" onClick={() => onAdjust()}>对账</LkBtn>
      </div>

      {groups.map((g, gi) => {
        const t = roundMoney(g.items.reduce((s, b) => s + b.balance, 0));
        return (
          <motion.section
            key={g.kind} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.04 + gi * 0.05, type: 'spring', stiffness: 380, damping: 30 }}
          >
            <div className="lk-dayhead"><b>{kindMeta(g.kind).label}</b><span className="lk-tn">{balanceText({ isDebt: isDebtKind(g.kind), balance: t }, $)}</span></div>
            {list(g.items.map(row))}
          </motion.section>
        );
      })}

      {(unassigned || stray.length > 0) && (
        <section>
          <div className="lk-dayhead"><b>没归到账户的</b></div>
          {list(<>
            {unassigned && (
              <div className="lk-li" data-account-row="">
                <LkIc name="other" tone="book" />
                <span className="mid"><span className="t1">{UNASSIGNED_LABEL}</span><span className="t2">{unassignedCount} 笔没填账户的流水</span></span>
                <span className="flex flex-none flex-col items-end gap-1">
                  <b className={`am lk-tn ${unassigned.balance < 0 ? 'bad' : ''}`}>{fmtSigned(unassigned.balance, $)}</b>
                </span>
                <LkBtn size="xs" onClick={() => setAssignOpen(true)}>归到账户</LkBtn>
              </div>
            )}
            {stray.map(b => (
              <div key={b.name} className="lk-li"><LkIc name="other" tone="book" /><span className="mid"><span className="t1">{b.name}</span></span><b className="am lk-tn">{fmtSigned(b.balance, $)}</b></div>
            ))}
          </>)}
        </section>
      )}

      {(archivedList.length > 0 || canOrder) && (
        <div className="flex items-center justify-between px-1">
          {archivedList.length > 0 ? (
            <button type="button" className="lk-link" style={{ color: 'var(--lk-sub)' }} aria-expanded={showArchived} onClick={() => setShowArchived(v => !v)}>
              已停用（{archivedList.length}）<LkIcon name={showArchived ? 'up' : 'down'} size={15} sw={2.2} />
            </button>
          ) : <span />}
          {canOrder && <button type="button" className="lk-link" onClick={() => setOrdering(true)}><LkIcon name="grip" size={16} />调整顺序</button>}
        </div>
      )}
      {showArchived && archivedList.length > 0 && list(archivedList.map(row))}

      <p className="lk-fine px-1">账户和流水一样只存在这台设备上，不会上传；换设备请用设置里的本地备份带走。</p>

      <AccountEditSheet request={edit} onClose={() => setEdit(null)} $={$} />
      <AccountOrderPop open={ordering} onClose={() => setOrdering(false)} />
      <AccountDetailSheet
        detail={detailId ? balances.find(b => b.account?.id === detailId) : undefined}
        $={$}
        onClose={() => setDetailId(null)}
        onEdit={(id, then) => { setDetailId(null); setEdit({ kind: 'edit', id, then }); }}
        onTransfer={preset => { setDetailId(null); onTransfer(preset); }}
        onAdjust={name => { setDetailId(null); onAdjust(name); }}
        onOpenEntry={e => { setDetailId(null); onOpenEntry(e); }}
        onShowEntries={name => { setDetailId(null); onShowEntries(name); }}
      />

      {/* 未分配 → 归到一个账户：选一个，再确认一次（不能撤销） */}
      <AccountPop open={assignOpen} onClose={() => setAssignOpen(false)} title="没填账户的流水归到…" value="" allowNone={false} onPick={setAssignTo} today={today} $={$} />
      <ConfirmDialog
        isOpen={!!assignTo}
        tone="warning"
        title={`${unassignedCount} 笔都归到「${assignTo}」？`}
        description="以前记账没选账户的流水都在「未分配」里。如果它们其实走的是同一个账户，可以一次归过去；总余额不变。这一步不能撤销。"
        confirmText="归过去"
        busy={assignBusy}
        onConfirm={() => void doAssign()}
        onCancel={() => setAssignTo('')}
      />
    </div>
  );
}
