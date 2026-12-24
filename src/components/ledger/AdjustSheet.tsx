/**
 * AdjustSheet — 余额对账 / 开局设余额（第 38 批 k 从 pages/Ledger 拆出来，批 s 换成记账零件和自带的数字键盘）。
 *
 * 每个账户一行：账上算出来的余额 + 一个金额框，填了几个就校准几个；一次提交 = 一轮（每月 3 轮）。
 * 对账写的是「锚点」：这一刻这个账户就是这个数——之后再补记更早的账，不会把余额再扣一遍（见 utils/ledgerMath）。
 *   · 信用卡 / 花呗这类负债账户填「欠多少」（正数）；其余账户透支了可以填负数；
 *   · 停用的账户不出现；还没有流水的账户填的是期初余额，不占每月 3 轮；
 *   · 可以只对一个账户（从账户详情进来）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { MoneyField, useMoneyPad } from '@/components/ledger/ui/MoneyField';
import { LkIcon, accountIcon } from '@/components/ledger/ui/icons';
import { LkBtn, LkIc } from '@/components/ledger/ui/parts';
import { fmtMoney, fmtSigned, roundMoney } from '@/utils/ledgerFormat';
import { evalExpr, exprText, toExpr } from '@/utils/ledgerKeypad';
import type { AccountBalance } from '@/utils/ledgerAccounts';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

/** 每月能对几轮 */
const ROUNDS = 3;
const idOf = (a: AccountBalance) => (a.unassigned ? '' : a.name);
const nameOf = (a: AccountBalance) => (a.unassigned ? copyText(a.name) : a.name);

export function AdjustSheet({ isOpen, onClose, $, initial: initialProp = false, only: onlyProp, onManageAccounts }: {
  isOpen: boolean;
  onClose: () => void;
  $: string;
  /** 开局「设置当前余额」：文案不同 */
  initial?: boolean;
  /** 只对这一个账户（账户名） */
  only?: string;
  /** 点「去添加账户」 */
  onManageAccounts?: () => void;
}) {
  const { ledgerEntries, ledgerAccounts, ledgerLoaded, getAccountBalances, getTotalBalance, getAdjustCountThisMonth, adjustAccountBalances } =
    useAppStore(useShallow(s => ({
      ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, ledgerLoaded: s.ledgerLoaded,
      getAccountBalances: s.getAccountBalances, getTotalBalance: s.getTotalBalance,
      getAdjustCountThisMonth: s.getAdjustCountThisMonth, adjustAccountBalances: s.adjustAccountBalances,
    })));

  // 收起动画期间外面的 props 已经变了（only 清空、存完开局余额后 initial 变 false）：记住打开时的样子，别让标题和列表在收起时跳
  const frozen = useRef<{ initial: boolean; only?: string }>({ initial: initialProp, only: onlyProp });
  if (isOpen) frozen.current = { initial: initialProp, only: onlyProp };
  const { initial, only } = frozen.current;

  const [vals, setVals] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const busyRef = useRef(false);

  const liveList = useMemo<AccountBalance[]>(() => {
    if (!isOpen) return [];
    const all = getAccountBalances().filter(a => !a.account?.archived);
    return only ? all.filter(a => !a.unassigned && a.name === only) : all;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, only, ledgerEntries, ledgerAccounts]);
  const lastList = useRef<AccountBalance[]>([]);
  if (isOpen) lastList.current = liveList;
  const list = isOpen ? liveList : lastList.current;

  // 哪些账户名下已经有流水（'' = 未分配）
  const flowNames = useMemo(() => {
    const s = new Set<string>();
    for (const e of ledgerEntries) {
      s.add((e.channel ?? '').trim());
      if (e.direction === 'transfer') s.add((e.toChannel ?? '').trim());
    }
    return s;
  }, [ledgerEntries]);
  const hasFlow = (a: AccountBalance) => flowNames.has(idOf(a));

  /** 填的那串 → 这个账户的目标余额；负债账户填的是「欠多少」 */
  const targetOf = (a: AccountBalance): number | null => {
    const expr = vals[idOf(a)] ?? '';
    if (expr === '' || expr === '-') return null;
    const n = evalExpr(expr);
    return a.isDebt ? roundMoney(-Math.abs(n)) : n;
  };
  const changed = list
    .map(a => ({ a, target: targetOf(a) }))
    .filter((x): x is { a: AccountBalance; target: number } => x.target != null && x.target !== x.a.balance);

  const remaining = Math.max(0, ROUNDS - getAdjustCountThisMonth());
  // 不占轮数：开局（还没有任何流水），或这次填的全是还没有流水的账户（期初余额）
  const free = ledgerEntries.length === 0 || (changed.length > 0 && changed.every(x => !hasFlow(x.a)));
  const canSave = ledgerLoaded && !busy && changed.length > 0 && (free || remaining > 0);

  const submit = async () => {
    if (!canSave || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      const r = await adjustAccountBalances(changed.map(x => ({ account: x.a.unassigned ? null : x.a.name, target: x.target })));
      if (!r.ok) { setErr(r.reason || '对账失败'); return; }
      onClose();
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : '对账失败');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const label = !ledgerLoaded ? copyText('账本还在读取…')
    : busy ? copyText('记录中…')
    : changed.length === 0 ? copyText(initial ? '填一个账户的余额' : only ? '填现在的真实余额' : '哪个不对就填哪个')
    : !free && remaining <= 0 ? copyText('这个月的 3 轮用完了')
    : initial ? copyFill('就这么记 · {0} 个账户', changed.length)
    : free ? (only ? copyText('记下期初余额') : copyFill('记下期初余额 · {0} 个账户', changed.length))
    : only ? copyText('校准') : copyFill('校准 {0} 个账户', changed.length);

  const pad = useMoneyPad(isOpen,
    list.map(a => ({ id: idOf(a), expr: vals[idOf(a)] ?? '', onExpr: (v: string) => { setErr(null); setVals(m => ({ ...m, [idOf(a)]: v })); }, signed: !a.isDebt })),
    only ? { go: { label: canSave ? label : copyText('校准'), run: () => void submit(), disabled: !canSave } } : {});
  useEffect(() => {
    if (!isOpen) return;
    setVals({});
    setErr(null);
    // 开局、或者只对一张卡：键盘直接升起来；一堆账户的先让人看清哪个不对
    const first = lastList.current[0];
    pad.set((initialProp || onlyProp) && first ? idOf(first) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, onlyProp]);

  const moneyOf = (a: AccountBalance) => (a.isDebt && a.balance <= 0 ? copyFill('欠 {0}{1}', $, fmtMoney(-a.balance)) : fmtSigned(a.balance, $));
  /** 填的数和账上差多少，用大白话说 */
  const diffOf = (a: AccountBalance): string | null => {
    const t = targetOf(a);
    if (t == null) return null;
    const d = roundMoney(t - a.balance);
    if (d === 0) return copyText('对得上');
    return `${copyText(a.isDebt ? (d < 0 ? '多欠' : '少欠') : d > 0 ? '多' : '少')} ${$}${fmtMoney(d)}`;
  };
  const field = (a: AccountBalance, size: number) => (
    <MoneyField
      $={a.isDebt ? copyFill('欠 {0}', $) : $} aria={a.isDebt ? `${nameOf(a)} 现在欠多少` : `${nameOf(a)} 现在的余额`} size={size}
      empty={exprText(toExpr(a.isDebt ? Math.max(0, -a.balance) : a.balance, true))} {...pad.bind(idOf(a))}
    />
  );

  return (
    <SheetModal
      isOpen={isOpen}
      onClose={onClose}
      busy={busy}
      title={initial ? '现在有多少钱' : only ? `对账 · ${only}` : '余额对账'}
      tight
      titleSide={initial || only ? undefined : <span className="vs-note">这个月还能对 {remaining} 轮</span>}
      footer={pad.up ? undefined : (
        <div className="lk lk-form"><LkBtn tone="pri" disabled={!canSave} onClick={() => void submit()}>{label}</LkBtn></div>
      )}
      dock={pad.dock}
    >
      <div className="lk lk-form space-y-3">
        {only && list[0] ? (
          <div className="lk-sec" data-testid="adjust-accounts">
            <div data-adjust-account={idOf(list[0])}>{field(list[0], 34)}</div>
            <div className="lk-hd">
              <span className="lk-lbl lk-tn">账上{list[0].isDebt && list[0].balance <= 0 ? '' : '是 '}{moneyOf(list[0])}</span>
              {diffOf(list[0]) && <span className="lk-lbl lk-tn" style={{ color: 'var(--lk-accent)' }}>{targetOf(list[0]) === roundMoney(list[0].balance) ? diffOf(list[0]) : `比账上${diffOf(list[0])}`}</span>}
            </div>
            <p className="lk-fine">{hasFlow(list[0]) ? `对完之后，这个账户就从这个数接着往下算。这个月还能对 ${remaining} 轮。` : '这个账户还没有流水：填的是期初余额，不占每月的对账次数。'}</p>
          </div>
        ) : (
          <>
            <p className="lk-fine">
              {initial
                ? '按账户填你现在的余额，只填一个也行；以后随时能用「对账」改准。信用卡、花呗这类填现在欠多少。'
                : <>打开银行 / 支付宝看一眼，和账上不一样的填上真实的数，没填的不动。账上一共 <b className="lk-strong lk-tn">{fmtSigned(getTotalBalance(), $)}</b>。</>}
            </p>
            <div className="lk-card lk-s lk-items" data-testid="adjust-accounts">
              {list.map(a => {
                const diff = diffOf(a);
                return (
                  <div key={a.name} data-adjust-account={idOf(a)} className="lk-item lk-adj">
                    <LkIc name={a.account ? accountIcon(a.account) : 'other'} tone={a.isDebt ? 'food' : 'move'} sm />
                    <span className="mid">
                      <span className="t1">{nameOf(a)}{a.account?.tail && <small className="lk-tn">{a.account.tail}</small>}</span>
                      <span className="t2 lk-tn">
                        {diff ? <b>{diff}</b> : !a.unassigned && !hasFlow(a) ? '还没有流水' : `账上 ${moneyOf(a)}`}
                      </span>
                    </span>
                    {field(a, 19)}
                  </div>
                );
              })}
              {list.length === 0 && ledgerLoaded && <p className="lk-fine py-4 text-center">还没有账户。</p>}
            </div>
            {!initial && list.some(a => !a.unassigned && !hasFlow(a)) && <p className="lk-fine">还没有流水的账户，填的是期初余额，不占对账次数。</p>}
            {onManageAccounts && (
              <button type="button" className="lk-link" onClick={onManageAccounts}>卡不止这几张？去账户页添加<LkIcon name="right" size={15} sw={2.2} /></button>
            )}
          </>
        )}
        {err && <p className="lk-err" role="alert">{err}</p>}
      </div>
    </SheetModal>
  );
}
