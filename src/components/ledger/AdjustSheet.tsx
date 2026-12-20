/**
 * AdjustSheet — 余额对账 / 开局设余额（第 38 批 k 从 pages/Ledger 拆出来）。
 *
 * 每个账户一行：算出来的余额 + 一个输入框，填了几个就校准几个；一次提交 = 一轮（每月 3 轮）。
 * 对账写的是「锚点」：这一刻这个账户就是这个数——之后再补记更早的账，不会把余额再扣一遍（见 utils/ledgerMath）。
 *
 * 这一版改的：
 *   · 信用卡 / 花呗这类负债账户填「欠多少」（正数）——以前要用户自己打负号；
 *   · 停用的账户不出现；
 *   · 还没有流水的账户填的是期初余额，不占每月 3 轮（以前新加一张卡，要么花掉一轮，要么余额对不上）；
 *   · 可以只对一个账户（从账户详情进来）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { fmtMoney, fmtPlain, fmtSigned, roundMoney, sanitizeMoneyInput } from '@/utils/ledgerFormat';
import { kindMeta, type AccountBalance } from '@/utils/ledgerAccounts';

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
  useEffect(() => { if (isOpen) { setVals({}); setErr(null); } }, [isOpen, only]);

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
  const hasFlow = (a: AccountBalance) => flowNames.has(a.unassigned ? '' : a.name);

  /** 输入框里的字 → 这个账户的目标余额；负债账户填的是「欠多少」 */
  const targetOf = (a: AccountBalance, raw: string): number | null => {
    const t = raw.trim();
    if (t === '' || t === '-' || !Number.isFinite(Number(t))) return null;
    const n = roundMoney(Number(t));
    return a.isDebt ? roundMoney(-Math.abs(n)) : n;
  };
  const changed = list
    .map(a => ({ a, target: targetOf(a, vals[a.name] ?? '') }))
    .filter((x): x is { a: AccountBalance; target: number } => x.target != null && x.target !== x.a.balance);

  const remaining = Math.max(0, 3 - getAdjustCountThisMonth());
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

  const balanceText = (a: AccountBalance) =>
    a.isDebt && a.balance <= 0 ? `欠 ${$}${fmtMoney(-a.balance)}` : fmtSigned(a.balance, $);
  const label = !ledgerLoaded ? '账本还在读取…'
    : busy ? '记录中…'
    : changed.length === 0 ? (initial ? '填一个账户的余额' : '改了哪个账户就填哪个')
    : !free && remaining <= 0 ? '本月对账已用完'
    : initial ? `就这么记（${changed.length} 个账户）`
    : free ? `记下期初余额（${changed.length} 个账户）`
    : `校准 ${changed.length} 个账户`;

  return (
    <SheetModal
      isOpen={isOpen}
      onClose={onClose}
      busy={busy}
      title={initial ? '设置当前余额' : only ? `对账 · ${only}` : '余额对账'}
      footer={
        <button
          type="button" onClick={() => void submit()} disabled={!canSave}
          className="w-full py-3.5 rounded-2xl font-bold text-sm bg-primary text-white disabled:opacity-40 active:scale-[0.98]"
        >
          {label}
        </button>
      }
    >
      {/* p5-ledgerform：红频道里输入件已套在框盒内，别再自画一层黑边（否则数字第一位被 5px 边带盖住） */}
      <div className="p5-ledgerform space-y-3">
        <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
          {initial
            ? '按账户填入你现在的余额（只填一个也行），之后随时可以「对账」修正；这一次不占对账次数。信用卡、花呗这类填现在欠多少。'
            : <>把账户校准到真实余额（打开银行 / 支付宝对一下），改了哪个填哪个。一次提交算一轮，本月还可对账 <b>{remaining}</b> 轮；还没有流水的新账户填的是期初余额，不占轮数。</>}
        </p>
        {!initial && !only && (
          <div className="text-sm text-gray-500 dark:text-gray-400">
            总余额：<span className="font-bold text-gray-800 dark:text-gray-100 tabular-nums">{fmtSigned(getTotalBalance(), $)}</span>
          </div>
        )}
        <div className="space-y-2" data-testid="adjust-accounts">
          {list.map((a, i) => {
            const target = targetOf(a, vals[a.name] ?? '');
            const delta = target != null ? roundMoney(target - a.balance) : 0;
            return (
              <div key={a.name} data-adjust-account={a.unassigned ? '' : a.name} className="rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate font-semibold text-gray-700 dark:text-gray-200">
                    {a.account && <span aria-hidden className="mr-1">{kindMeta(a.account.kind).icon}</span>}
                    {a.name}
                    {a.account?.tail && <span className="ml-1 font-normal text-gray-400 tabular-nums">{a.account.tail}</span>}
                    {a.isDebt && <span className="ml-1.5 px-1.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-300 text-[10px]">负债</span>}
                    {a.unassigned && <span className="ml-1.5 text-[10px] font-normal text-gray-400">没填账户的流水</span>}
                    {!a.unassigned && !hasFlow(a) && <span className="ml-1.5 text-[10px] font-normal text-gray-400">还没有流水</span>}
                  </span>
                  <span className={`flex-shrink-0 tabular-nums ${a.isDebt && a.balance < 0 ? 'text-rose-500' : 'text-gray-500 dark:text-gray-400'}`}>现在 {balanceText(a)}</span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="flex-shrink-0 text-base font-black text-gray-400">{a.isDebt ? `欠 ${$}` : $}</span>
                  <input
                    type="text" inputMode="decimal" autoFocus={(initial || !!only) && i === 0}
                    aria-label={a.isDebt ? `${a.name} 现在欠多少` : `${a.name} 现在的余额`}
                    value={vals[a.name] ?? ''}
                    onChange={e => setVals(v => ({ ...v, [a.name]: sanitizeMoneyInput(e.target.value, { allowNegative: !a.isDebt }) }))}
                    placeholder={a.isDebt ? fmtPlain(Math.max(0, -a.balance)) : fmtPlain(a.balance)}
                    className="flex-1 min-w-0 bg-transparent text-lg font-black text-gray-900 dark:text-white tabular-nums outline-none"
                  />
                  {target != null && delta !== 0 && (
                    <span className="flex-shrink-0 text-[11px] tabular-nums text-gray-400">
                      {delta > 0 ? '+' : '−'}{$}{fmtMoney(delta)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {list.length === 0 && ledgerLoaded && (
            <p className="py-4 text-center text-xs text-gray-400">还没有账户。</p>
          )}
        </div>
        {onManageAccounts && !only && (
          <button
            type="button" onClick={onManageAccounts}
            className="text-xs font-semibold text-gray-400 hover:text-primary transition-colors"
          >
            卡不止这几张？到「账户」页添加 / 改名 ›
          </button>
        )}
        {err && <p className="text-xs text-rose-500" role="alert">{err}</p>}
      </div>
    </SheetModal>
  );
}
