/**
 * AccountBoard — 记账的「账户」页（第 38 批 k）。
 *
 * 以前只有一串「渠道」名字，卡一多就没法管：分不清同一家银行的两张卡、还信用卡只能记成支出、
 * 想看某张卡花了多少得自己在流水里找。现在每个账户一行：
 *   · 顶上是净资产 = 手里的钱 − 欠的钱；
 *   · 按类型分组（储蓄卡 / 网络钱包 / 现金 / 信用账户 / 其它），各带余额；信用账户显示欠多少、额度用了几成、几天后还款；
 *   · 点一个账户看它最近的流水，就地转账 / 还款 / 对账 / 编辑；
 *   · 没填账户的老流水归在「未分配」，可以整批归到一个账户。
 * 账户和流水一样只存在这台设备上，不上传，跟着本地备份走。
 */
import { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { AccountEditSheet, type AccountEditRequest } from '@/components/ledger/AccountEditSheet';
import { AccountPicker } from '@/components/ledger/AccountPicker';
import { LedgerRow } from '@/components/ledger/LedgerRow';
import { fmtMoney, fmtSigned, ledgerDateLabel, roundMoney } from '@/utils/ledgerFormat';
import { entryOrder, replayBalancesCached } from '@/utils/ledgerMath';
import {
  ACCOUNT_KINDS, accountSubline, creditInfo, isDebtKind, kindMeta, summarizeBalances, type AccountBalance,
} from '@/utils/ledgerAccounts';
import type { LedgerAccount, LedgerEntry } from '@/types';

const RECENT_LIMIT = 30;

/** 余额怎么写：负债账户欠着钱写「欠 ¥x」，其余带符号 */
const balanceText = (a: AccountBalance, $: string) =>
  a.isDebt && a.balance <= 0 ? `欠 ${$}${fmtMoney(-a.balance)}` : fmtSigned(a.balance, $);
const balanceCls = (a: AccountBalance) => (a.balance < 0 ? 'text-rose-500' : 'text-gray-800 dark:text-gray-100');

export function AccountBoard({ $, onTransfer, onAdjust, onOpenEntry }: {
  $: string;
  /** 开一张转账 / 还款，预填转出或转入账户 */
  onTransfer: (preset: { channel?: string; toChannel?: string }) => void;
  /** 开对账；only = 只对这一个账户 */
  onAdjust: (only?: string) => void;
  /** 点了一笔流水（页面决定是改还是删） */
  onOpenEntry: (entry: LedgerEntry) => void;
}) {
  const { ledgerEntries, ledgerAccounts, getAccountBalances, assignUnassignedEntries, reorderLedgerAccounts } = useAppStore(useShallow(s => ({
    ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, getAccountBalances: s.getAccountBalances,
    assignUnassignedEntries: s.assignUnassignedEntries, reorderLedgerAccounts: s.reorderLedgerAccounts,
  })));
  const todayKey = toLocalDateKey();

  const [edit, setEdit] = useState<AccountEditRequest | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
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
  const groups = ACCOUNT_KINDS
    .map(k => ({ kind: k, items: active.filter(b => b.account!.kind === k) }))
    .filter(g => g.items.length > 0);

  const detail = detailId ? balances.find(b => b.account?.id === detailId) : undefined;

  const doAssign = async () => {
    if (!assignTo || assignBusy) return;
    setAssignBusy(true);
    try {
      await assignUnassignedEntries(assignTo);
      setAssignOpen(false);
      setAssignTo('');
    } finally {
      setAssignBusy(false);
    }
  };

  /** 在同类型里上移 / 下移一位（账户页按类型分组，所以只跟同组的邻居换） */
  const move = async (acc: LedgerAccount, dir: -1 | 1) => {
    const ordered = [...ledgerAccounts].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
    const peers = ordered.filter(a => a.kind === acc.kind && !!a.archived === !!acc.archived);
    const i = peers.findIndex(a => a.id === acc.id);
    const other = peers[i + dir];
    if (i < 0 || !other) return;
    const ids = ordered.map(a => a.id);
    const x = ids.indexOf(acc.id);
    const y = ids.indexOf(other.id);
    [ids[x], ids[y]] = [ids[y], ids[x]];
    await reorderLedgerAccounts(ids);
  };

  const row = (b: AccountBalance) => {
    const a = b.account!;
    const credit = isDebtKind(a.kind) ? creditInfo(a, b.balance, todayKey) : null;
    return (
      <button
        key={a.id} type="button" onClick={() => setDetailId(a.id)} data-account-row={a.name}
        className="w-full px-3 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors first:rounded-t-xl last:rounded-b-xl"
      >
        <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-gray-800 dark:text-gray-100 truncate">{a.name}</div>
            <div className="text-xs text-gray-400 dark:text-gray-500 truncate">{accountSubline(a, b.balance, todayKey)}</div>
          </div>
          <span className={`text-sm font-bold tabular-nums flex-shrink-0 ${balanceCls(b)}`}>{balanceText(b, $)}</span>
        </div>
        {credit?.usedRatio != null && (
          <div className="mt-2 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-700/50">
              <div
                className={`h-full rounded-full ${credit.usedRatio >= 0.8 ? 'bg-rose-400' : credit.usedRatio >= 0.5 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                style={{ width: `${Math.max(credit.owed > 0 ? 3 : 0, credit.usedRatio * 100)}%` }}
              />
            </div>
            <span className="flex-shrink-0 text-[10px] tabular-nums text-gray-400">还能用 {$}{fmtMoney(Math.max(0, credit.available ?? 0))}</span>
          </div>
        )}
      </button>
    );
  };

  const outlineBtn = 'flex-1 py-2.5 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:border-primary/50 hover:text-primary transition-colors';

  return (
    <div className="space-y-3" data-testid="account-board">
      {/* 净资产 */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 24 }}
        className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm p-4"
      >
        <div className="text-xs text-gray-400">净资产 <span className="text-gray-400">手里的钱 − 欠的钱</span></div>
        <div className={`mt-0.5 text-3xl font-black tabular-nums ${sum.net < 0 ? 'text-rose-500' : 'text-gray-900 dark:text-white'}`} data-testid="account-net">{fmtSigned(sum.net, $)}</div>
        <div className="mt-2 flex gap-4 text-xs text-gray-500 dark:text-gray-400">
          <span>手里的钱 <b className="tabular-nums text-gray-800 dark:text-gray-100">{$}{fmtMoney(sum.assets)}</b></span>
          <span>欠的钱 <b className={`tabular-nums ${sum.debts > 0 ? 'text-rose-500' : 'text-gray-800 dark:text-gray-100'}`}>{$}{fmtMoney(sum.debts)}</b></span>
        </div>
      </motion.div>

      <div className="flex gap-2">
        <button type="button" onClick={() => setEdit({ kind: 'new' })} className={outlineBtn}>＋ 添加账户</button>
        <button type="button" onClick={() => onTransfer({})} className={outlineBtn}>🔁 转账 / 还款</button>
        <button type="button" onClick={() => onAdjust()} className={outlineBtn}>⚖️ 对账</button>
      </div>

      {groups.map((g, gi) => (
        <motion.div
          key={g.kind}
          initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.04 + gi * 0.05, type: 'spring', stiffness: 380, damping: 30 }}
        >
          <div className="flex items-center gap-1.5 px-1 mb-1.5 text-xs font-semibold text-gray-400 dark:text-gray-500">
            <span>{kindMeta(g.kind).icon} {kindMeta(g.kind).label}</span>
            <span className="ml-auto tabular-nums">
              {(() => {
                const t = roundMoney(g.items.reduce((s, b) => s + b.balance, 0));
                return isDebtKind(g.kind) && t <= 0 ? `欠 ${$}${fmtMoney(-t)}` : fmtSigned(t, $);
              })()}
            </span>
          </div>
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm divide-y divide-gray-50 dark:divide-gray-700/40">
            {g.items.map(row)}
          </div>
        </motion.div>
      ))}

      {(unassigned || stray.length > 0) && (
        <div>
          <div className="px-1 mb-1.5 text-xs font-semibold text-gray-400 dark:text-gray-500">没归到账户的</div>
          <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm divide-y divide-gray-50 dark:divide-gray-700/40">
            {unassigned && (
              <div className="flex items-center gap-3 px-3 py-3" data-account-row="">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-800 dark:text-gray-100">未分配</div>
                  <div className="text-xs text-gray-400 dark:text-gray-500 truncate">{unassignedCount} 笔没填账户的流水</div>
                </div>
                <span className={`text-sm font-bold tabular-nums flex-shrink-0 ${unassigned.balance < 0 ? 'text-rose-500' : 'text-gray-800 dark:text-gray-100'}`}>{fmtSigned(unassigned.balance, $)}</span>
                <button
                  type="button" onClick={() => { setAssignTo(''); setAssignOpen(true); }}
                  className="flex-shrink-0 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-primary/10 text-primary"
                >
                  归到账户
                </button>
              </div>
            )}
            {stray.map(b => (
              <div key={b.name} className="flex items-center gap-3 px-3 py-3">
                <div className="flex-1 min-w-0 text-sm font-medium text-gray-800 dark:text-gray-100 truncate">{b.name}</div>
                <span className="text-sm font-bold tabular-nums flex-shrink-0 text-gray-800 dark:text-gray-100">{fmtSigned(b.balance, $)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {archivedList.length > 0 && (
        <div>
          <button
            type="button" onClick={() => setShowArchived(v => !v)} aria-expanded={showArchived}
            className="px-1 text-xs font-semibold text-gray-400 hover:text-primary transition-colors"
          >
            已停用（{archivedList.length}）{showArchived ? ' ▴' : ' ▾'}
          </button>
          {showArchived && (
            <div className="mt-1.5 bg-white dark:bg-gray-800 rounded-xl shadow-sm divide-y divide-gray-50 dark:divide-gray-700/40 opacity-80">
              {archivedList.map(row)}
            </div>
          )}
        </div>
      )}

      <p className="px-1 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
        账户和流水一样只存在这台设备上，不会上传；换设备请用设置里的本地备份带走。
      </p>

      <AccountEditSheet request={edit} onClose={() => setEdit(null)} $={$} />

      <AccountDetailSheet
        detail={detail}
        $={$}
        todayKey={todayKey}
        onClose={() => setDetailId(null)}
        onEdit={id => { setDetailId(null); setEdit({ kind: 'edit', id }); }}
        onTransfer={preset => { setDetailId(null); onTransfer(preset); }}
        onAdjust={name => { setDetailId(null); onAdjust(name); }}
        onOpenEntry={e => { setDetailId(null); onOpenEntry(e); }}
        onMove={move}
      />

      {/* 未分配 → 归到一个账户 */}
      <SheetModal
        isOpen={assignOpen}
        onClose={() => setAssignOpen(false)}
        busy={assignBusy}
        title="把没填账户的流水归到…"
        footer={
          <button
            type="button" onClick={() => void doAssign()} disabled={!assignTo || assignBusy}
            className="w-full py-3.5 rounded-2xl font-bold text-sm bg-primary text-white disabled:opacity-40 active:scale-[0.98]"
          >
            {assignBusy ? '处理中…' : assignTo ? `${unassignedCount} 笔都归到「${assignTo}」` : '选一个账户'}
          </button>
        }
      >
        <div className="p5-ledgerform space-y-3">
          <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
            以前记账没选账户的流水都在「未分配」里。如果它们其实都走的同一个账户，可以一次归过去；总余额不变。这一步不能撤销。
          </p>
          <AccountPicker value={assignTo} onChange={setAssignTo} collapsedCount={12} />
        </div>
      </SheetModal>
    </div>
  );
}

// ── 账户详情 ──────────────────────────────────────────────

function AccountDetailSheet({ detail: liveDetail, $, todayKey, onClose, onEdit, onTransfer, onAdjust, onOpenEntry, onMove }: {
  detail?: AccountBalance;
  $: string;
  todayKey: string;
  onClose: () => void;
  onEdit: (id: string) => void;
  onTransfer: (preset: { channel?: string; toChannel?: string }) => void;
  onAdjust: (name: string) => void;
  onOpenEntry: (entry: LedgerEntry) => void;
  onMove: (acc: LedgerAccount, dir: -1 | 1) => Promise<void>;
}) {
  const { ledgerEntries, ledgerAccounts } = useAppStore(useShallow(s => ({ ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts })));
  // 收起动画期间外面已经把选中的账户清掉了：留着最后一次的内容，别让抽屉在收起时闪空
  const lastDetail = useRef<AccountBalance | undefined>(liveDetail);
  if (liveDetail) lastDetail.current = liveDetail;
  const detail = liveDetail ?? lastDetail.current;
  const a = detail?.account;
  const name = a?.name ?? '';
  const book = useMemo(() => replayBalancesCached(ledgerEntries, ledgerAccounts.map(x => x.name)), [ledgerEntries, ledgerAccounts]);

  const mine = useMemo(() => {
    if (!name) return [] as LedgerEntry[];
    return ledgerEntries
      .filter(e => (e.channel ?? '') === name || (e.direction === 'transfer' && (e.toChannel ?? '') === name))
      .sort((x, y) => entryOrder(y, x));
  }, [ledgerEntries, name]);

  // 本月这个账户进了多少、出了多少（对账的校准不算）
  const month = useMemo(() => {
    const p = todayKey.slice(0, 7);
    let inflow = 0;
    let outflow = 0;
    for (const e of mine) {
      if (e.date.slice(0, 7) !== p) continue;
      if (e.direction === 'income') inflow += e.amount;
      else if (e.direction === 'expense') { if (e.refund) inflow += e.amount; else outflow += e.amount; }
      else if (e.direction === 'transfer') { if ((e.toChannel ?? '') === name) inflow += e.amount; else outflow += e.amount; }
    }
    return { inflow: roundMoney(inflow), outflow: roundMoney(outflow) };
  }, [mine, name, todayKey]);

  const debt = !!detail?.isDebt;
  const credit = a && debt ? creditInfo(a, detail!.balance, todayKey) : null;
  const actionCls = 'flex-1 py-2 rounded-xl border border-gray-200 dark:border-gray-600 text-xs font-bold bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 active:scale-[0.97] transition-transform';

  return (
    <SheetModal isOpen={!!liveDetail} onClose={onClose} title={a ? `${a.name}${a.tail ? ` ·${a.tail}` : ''}` : '账户'}>
      {detail && a && (
        <div className="p5-ledgerform space-y-3" data-testid="account-detail">
          <div className="flex items-center gap-3">
            <span className="text-4xl" aria-hidden>{kindMeta(a.kind).icon}</span>
            <div className="flex-1 min-w-0">
              <div className={`text-2xl font-black tabular-nums ${detail.balance < 0 ? 'text-rose-500' : 'text-gray-900 dark:text-white'}`}>{balanceText(detail, $)}</div>
              <div className="text-xs text-gray-400 truncate">
                {kindMeta(a.kind).label}{a.archived ? ' · 已停用' : ''}
                {a.aliases?.length ? ` · 也叫 ${a.aliases.join('、')}` : ''}
              </div>
            </div>
          </div>

          {credit && (credit.usedRatio != null || credit.dueIn != null || credit.billIn != null) && (
            <div className="rounded-xl bg-gray-50 dark:bg-gray-800/60 px-3 py-2.5 space-y-1.5 text-xs text-gray-500 dark:text-gray-400">
              {credit.usedRatio != null && (
                <>
                  <div className="flex justify-between tabular-nums">
                    <span>额度 {$}{fmtMoney(a.creditLimit ?? 0)} · 用了 {Math.round(credit.usedRatio * 100)}%</span>
                    <span>还能用 <b className="text-gray-800 dark:text-gray-100">{$}{fmtMoney(Math.max(0, credit.available ?? 0))}</b></span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                    <div
                      className={`h-full rounded-full ${credit.usedRatio >= 0.8 ? 'bg-rose-400' : credit.usedRatio >= 0.5 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                      style={{ width: `${credit.usedRatio * 100}%` }}
                    />
                  </div>
                </>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-0.5">
                {a.billDay != null && <span>账单日 每月 {a.billDay} 号{credit.billIn != null ? `（${credit.billIn === 0 ? '今天' : `${credit.billIn} 天后`}）` : ''}</span>}
                {a.dueDay != null && (
                  <span className={credit.owed > 0 && credit.dueIn != null && credit.dueIn <= 3 ? 'font-bold text-rose-500' : ''}>
                    还款日 每月 {a.dueDay} 号{credit.dueIn != null ? `（${credit.dueIn === 0 ? '今天' : `${credit.dueIn} 天后`}）` : ''}
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="flex gap-2">
            {debt
              ? <button type="button" onClick={() => onTransfer({ toChannel: a.name })} className={actionCls}>还款</button>
              : <button type="button" onClick={() => onTransfer({ channel: a.name })} className={actionCls}>转出</button>}
            {!debt && <button type="button" onClick={() => onTransfer({ toChannel: a.name })} className={actionCls}>转入</button>}
            <button type="button" onClick={() => onAdjust(a.name)} className={actionCls}>对账</button>
            <button type="button" onClick={() => onEdit(a.id)} className={actionCls}>编辑</button>
          </div>

          <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
            <span className="tabular-nums">
              本月 进 <b className="text-emerald-500">{$}{fmtMoney(month.inflow)}</b> · 出 <b className="text-gray-800 dark:text-gray-100">{$}{fmtMoney(month.outflow)}</b>
            </span>
            <span className="flex gap-1">
              <button type="button" onClick={() => void onMove(a, -1)} aria-label="在列表里上移" className="h-7 w-7 rounded-lg border border-gray-200 bg-gray-100 text-gray-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300">↑</button>
              <button type="button" onClick={() => void onMove(a, 1)} aria-label="在列表里下移" className="h-7 w-7 rounded-lg border border-gray-200 bg-gray-100 text-gray-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300">↓</button>
            </span>
          </div>

          {mine.length === 0 ? (
            <div className="py-6 text-center text-sm text-gray-400">这个账户还没有流水。</div>
          ) : (
            <div>
              <div className="mb-1 px-1 text-xs font-semibold text-gray-400 dark:text-gray-500">
                最近的流水{mine.length > RECENT_LIMIT ? `（共 ${mine.length} 笔，显示最近 ${RECENT_LIMIT} 笔）` : ''}
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm divide-y divide-gray-50 dark:divide-gray-700/40">
                {mine.slice(0, RECENT_LIMIT).map(e => (
                  <LedgerRow key={e.id} entry={e} $={$} book={book} perspective={a.name} showDate={ledgerDateLabel(e.date)} onClick={() => onOpenEntry(e)} />
                ))}
              </div>
              {mine.length > RECENT_LIMIT && (
                <div className="mt-1.5 px-1 text-[11px] text-gray-400">更早的到「记账 → 流水」里按账户筛。</div>
              )}
            </div>
          )}
        </div>
      )}
    </SheetModal>
  );
}
