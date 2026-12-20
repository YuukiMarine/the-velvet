/**
 * AccountEditSheet — 新建 / 编辑一个记账账户（第 38 批 k）。
 *
 * 能填的：名字、类型、卡号后四位、别名（一句话记账时这么叫它也认）、信用账户的额度 / 账单日 / 还款日；
 * 新建时可以顺手填现在的余额（记成期初余额，不占对账次数）。
 * 编辑时另有三件事：停用（不再出现在选择里，流水和余额都留着）、合并到别的账户（两张其实是同一张卡）、删除（流水变成未分配）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { fmtMoney, fmtPlain, fmtSigned, moneyFromInput, roundMoney, sanitizeMoneyInput } from '@/utils/ledgerFormat';
import {
  ACCOUNT_KINDS, ACCOUNT_NAME_MAX, accountLabel, guessAccountKind, isDebtKind, kindMeta, normalizeTail, orderedAccounts,
} from '@/utils/ledgerAccounts';
import type { LedgerAccountKind } from '@/types';

export type AccountEditRequest = { kind: 'new' } | { kind: 'edit'; id: string };

const boxCls = 'w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-800 dark:text-white';
const labelCls = 'text-xs text-gray-500 dark:text-gray-400';
const hintCls = 'text-[11px] leading-relaxed text-gray-400 dark:text-gray-500';
const chipOn = 'bg-primary/10 border-primary/40 text-primary';
const chipOff = 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400';
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

const splitAliases = (text: string): string[] =>
  text.split(/[,，、;；\s]+/).map(s => s.trim()).filter(Boolean);

export function AccountEditSheet({ request, onClose, $ }: {
  request: AccountEditRequest | null;
  onClose: () => void;
  $: string;
}) {
  const { ledgerAccounts, ledgerEntries, getAccountBalances, addLedgerAccount, updateLedgerAccount, mergeLedgerAccount, deleteLedgerAccount } =
    useAppStore(useShallow(s => ({
      ledgerAccounts: s.ledgerAccounts, ledgerEntries: s.ledgerEntries, getAccountBalances: s.getAccountBalances,
      addLedgerAccount: s.addLedgerAccount, updateLedgerAccount: s.updateLedgerAccount,
      mergeLedgerAccount: s.mergeLedgerAccount, deleteLedgerAccount: s.deleteLedgerAccount,
    })));

  const [editId, setEditId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<LedgerAccountKind>('debit');
  /** 类型是用户亲手点的：之后改名字不再跟着猜 */
  const kindTouched = useRef(false);
  const [tail, setTail] = useState('');
  const [aliasText, setAliasText] = useState('');
  const [limit, setLimit] = useState('');
  const [billDay, setBillDay] = useState(0);
  const [dueDay, setDueDay] = useState(0);
  const [opening, setOpening] = useState('');
  const [archived, setArchived] = useState(false);
  const [mergeInto, setMergeInto] = useState('');
  const [confirm, setConfirm] = useState<null | 'merge' | 'delete'>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [err, setErr] = useState<string | null>(null);

  // 只在来了新请求时填表；关着的时候留着上一张的内容，让收起动画不闪空
  useEffect(() => {
    if (!request) return;
    const acc = request.kind === 'edit' ? useAppStore.getState().ledgerAccounts.find(a => a.id === request.id) : undefined;
    setEditId(acc?.id ?? null);
    setName(acc?.name ?? '');
    setKind(acc?.kind ?? 'debit');
    kindTouched.current = !!acc;
    setTail(acc?.tail ?? '');
    setAliasText((acc?.aliases ?? []).join('、'));
    setLimit(acc?.creditLimit ? fmtPlain(acc.creditLimit) : '');
    setBillDay(acc?.billDay ?? 0);
    setDueDay(acc?.dueDay ?? 0);
    setOpening('');
    setArchived(!!acc?.archived);
    setMergeInto('');
    setConfirm(null);
    setErr(null);
  }, [request]);

  const account = editId ? ledgerAccounts.find(a => a.id === editId) : undefined;
  const isEdit = !!editId;
  const debt = isDebtKind(kind);
  const balance = useMemo(
    () => (account ? (getAccountBalances().find(b => b.account?.id === account.id)?.balance ?? 0) : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [account, ledgerEntries, ledgerAccounts],
  );
  const flowCount = useMemo(
    () => (account ? ledgerEntries.filter(e => e.channel === account.name || (e.direction === 'transfer' && e.toChannel === account.name)).length : 0),
    [account, ledgerEntries],
  );
  const others = useMemo(() => orderedAccounts(ledgerAccounts).filter(a => a.id !== editId), [ledgerAccounts, editId]);
  const mergeTarget = others.find(a => a.id === mergeInto);

  const onName = (v: string) => {
    setName(v);
    setErr(null);
    // 新建时：名字里写了「信用卡 / 花呗 / 微信…」就把类型顺手选上（用户自己点过类型就不再动）
    if (!isEdit && !kindTouched.current && v.trim()) setKind(guessAccountKind(v));
  };

  const run = async (fn: () => Promise<{ ok: true } | { ok: false; error: string } | { ok: true; moved: number } | { ok: true; account: unknown }>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setErr(null);
    try {
      const r = await fn();
      if (!r.ok) { setErr(r.error); setConfirm(null); return; }
      setConfirm(null);
      onClose();
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : '没存上，再试一次');
      setConfirm(null);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const save = () => run(async () => {
    const fields = {
      name, kind,
      tail: normalizeTail(tail) || undefined,
      aliases: splitAliases(aliasText),
      creditLimit: debt && moneyFromInput(limit) > 0 ? moneyFromInput(limit) : undefined,
      billDay: debt && billDay > 0 ? billDay : undefined,
      dueDay: debt && dueDay > 0 ? dueDay : undefined,
    };
    if (isEdit && editId) return updateLedgerAccount(editId, { ...fields, archived });
    const raw = opening.trim();
    const n = raw && raw !== '-' && Number.isFinite(Number(raw)) ? roundMoney(Number(raw)) : null;
    // 负债账户填的是「现在欠多少」
    return addLedgerAccount({ ...fields, ...(n != null ? { opening: debt ? -Math.abs(n) : n } : {}) });
  });

  const canSave = name.trim() !== '' && !busy;

  return (
    <>
      <SheetModal
        isOpen={!!request}
        onClose={onClose}
        busy={busy}
        title={isEdit ? '编辑账户' : '添加账户'}
        footer={
          <button
            type="button" onClick={() => void save()} disabled={!canSave}
            className="w-full py-3.5 rounded-2xl font-bold text-sm bg-primary text-white disabled:opacity-40 active:scale-[0.98]"
          >
            {busy ? '保存中…' : isEdit ? '保存' : '添加'}
          </button>
        }
      >
        <div className="p5-ledgerform space-y-3" data-testid="account-form">
          <div className="space-y-1.5">
            <div className={labelCls}>名字</div>
            <input
              value={name} onChange={e => onName(e.target.value)} maxLength={ACCOUNT_NAME_MAX} autoFocus={!isEdit}
              placeholder="如：招行储蓄卡" aria-label="账户名字" className={boxCls}
            />
            {isEdit && account && name.trim() !== account.name && flowCount > 0 && (
              <div className={hintCls}>改名会把它名下的 {flowCount} 笔流水一起改过来。</div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className={labelCls}>类型</div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="账户类型">
              {ACCOUNT_KINDS.map(k => (
                <button
                  key={k} type="button" aria-pressed={kind === k}
                  onClick={() => { kindTouched.current = true; setKind(k); }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${kind === k ? chipOn : chipOff}`}
                >
                  {kindMeta(k).icon} {kindMeta(k).label}
                </button>
              ))}
            </div>
            <div className={hintCls}>
              {kindMeta(kind).hint}
              {debt && '。余额是负数很正常，显示成「欠多少」；还款记成「转账」转进来，不算支出。'}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <div className={labelCls}>卡号后四位 <span className="text-gray-400 font-normal">可选</span></div>
              <input
                value={tail} onChange={e => setTail(normalizeTail(e.target.value))} inputMode="numeric" maxLength={4}
                placeholder="1234" aria-label="卡号后四位" className={`${boxCls} tabular-nums`}
              />
            </div>
            <div className="space-y-1.5">
              <div className={labelCls}>别名 <span className="text-gray-400 font-normal">可选</span></div>
              <input
                value={aliasText} onChange={e => setAliasText(e.target.value)} maxLength={60}
                placeholder="工资卡、招行" aria-label="别名" className={boxCls}
              />
            </div>
          </div>
          <div className={hintCls}>一句话记账时说名字、别名、「尾号 1234」或银行名都认得出这个账户。同一家银行有几张卡，就靠后四位和别名分开。</div>

          {debt && (
            <div className="space-y-1.5">
              <div className={labelCls}>额度 / 账单日 / 还款日 <span className="text-gray-400 font-normal">都可选</span></div>
              <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-2 dark:border-gray-700 dark:bg-gray-800">
                <span className="text-sm font-black text-gray-400">额度 {$}</span>
                <input
                  type="text" inputMode="decimal" value={limit} onChange={e => setLimit(sanitizeMoneyInput(e.target.value))}
                  placeholder="20000" aria-label="信用额度"
                  className="min-w-0 flex-1 bg-transparent text-base font-black tabular-nums text-gray-900 outline-none dark:text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                {([['账单日', billDay, setBillDay], ['还款日', dueDay, setDueDay]] as const).map(([lbl, val, set]) => (
                  <label key={lbl} className="flex items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400">
                    {lbl}
                    <select
                      value={val} onChange={e => set(Number(e.target.value))} aria-label={lbl}
                      className="bg-transparent text-sm font-bold text-gray-800 outline-none dark:text-white tabular-nums"
                    >
                      <option value={0}>不填</option>
                      {DAYS.map(d => <option key={d} value={d}>每月 {d} 号</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <div className={hintCls}>填了还款日，欠着钱的时候账户页会提示还有几天；填了额度能看到还能刷多少。</div>
            </div>
          )}

          {!isEdit ? (
            <div className="space-y-1.5">
              <div className={labelCls}>{debt ? '现在欠多少' : '现在的余额'} <span className="text-gray-400 font-normal">可选 · 不占对账次数</span></div>
              <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-2 dark:border-gray-700 dark:bg-gray-800">
                <span className="text-base font-black text-gray-400">{debt ? `欠 ${$}` : $}</span>
                <input
                  type="text" inputMode="decimal" value={opening}
                  onChange={e => setOpening(sanitizeMoneyInput(e.target.value, { allowNegative: !debt }))}
                  placeholder="0" aria-label={debt ? '现在欠多少' : '现在的余额'}
                  className="min-w-0 flex-1 bg-transparent text-lg font-black tabular-nums text-gray-900 outline-none dark:text-white"
                />
              </div>
            </div>
          ) : account && (
            <>
              <div className={hintCls}>
                现在{isDebtKind(account.kind) && balance <= 0 ? `欠 ${$}${fmtMoney(-balance)}` : `余额 ${fmtSigned(balance, $)}`}，名下 {flowCount} 笔流水。余额不对就去「对账」，这里不直接改数。
              </div>

              {/* 停用 */}
              <button
                type="button" aria-pressed={archived} onClick={() => setArchived(v => !v)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-xs font-semibold text-left transition-colors ${
                  archived
                    ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                    : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500'
                }`}
              >
                <span className={`w-4 h-4 rounded flex items-center justify-center text-[10px] flex-shrink-0 ${archived ? 'bg-amber-500 text-white' : 'border border-gray-300 dark:border-gray-600'}`}>
                  {archived ? '✓' : ''}
                </span>
                <span className="min-w-0">停用这个账户 <span className="font-normal opacity-70">不再出现在记账的选择里；流水和余额都留着</span></span>
              </button>

              {/* 合并 / 删除：都不能撤销，各自二次确认 */}
              {others.length > 0 && (
                <div className="space-y-1.5">
                  <div className={labelCls}>其实和另一个账户是同一张卡？</div>
                  <div className="flex items-center gap-2">
                    <select
                      value={mergeInto} onChange={e => setMergeInto(e.target.value)} aria-label="合并到哪个账户"
                      className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs text-gray-700 dark:text-gray-200 outline-none"
                    >
                      <option value="">选一个账户…</option>
                      {others.map(a => <option key={a.id} value={a.id}>{accountLabel(a)}{a.archived ? '（已停用）' : ''}</option>)}
                    </select>
                    <button
                      type="button" disabled={!mergeTarget || busy} onClick={() => setConfirm('merge')}
                      className="flex-shrink-0 px-3 py-2 rounded-xl text-xs font-bold bg-primary/10 text-primary disabled:opacity-40"
                    >
                      合并过去
                    </button>
                  </div>
                </div>
              )}
              <button
                type="button" disabled={busy} onClick={() => setConfirm('delete')}
                className="w-full py-2.5 rounded-xl text-sm font-semibold text-red-500 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors disabled:opacity-40"
              >
                删除这个账户
              </button>
            </>
          )}

          {err && <p className="text-xs text-rose-500" role="alert">{err}</p>}
        </div>
      </SheetModal>

      <ConfirmDialog
        isOpen={confirm === 'merge' && !!account && !!mergeTarget}
        tone="warning"
        title={`把「${account?.name ?? ''}」并进「${mergeTarget?.name ?? ''}」？`}
        description={`「${account?.name ?? ''}」名下的 ${flowCount} 笔流水都会改到「${mergeTarget?.name ?? ''}」，然后「${account?.name ?? ''}」被删除。合并前后的总余额不变（两边的对账记录会换成当时的差额）。这一步不能撤销。`}
        confirmText="合并"
        busy={busy}
        onConfirm={() => { if (account && mergeTarget) void run(() => mergeLedgerAccount(account.id, mergeTarget.id)); }}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        isOpen={confirm === 'delete' && !!account}
        tone="danger"
        title={`删除「${account?.name ?? ''}」？`}
        description={flowCount > 0
          ? `它名下的 ${flowCount} 笔流水会变成「未分配」，总余额不变。只是不想再用它的话，「停用」能把流水和余额都留在它名下。这一步不能撤销。`
          : '它名下没有流水，删掉不影响任何余额。'}
        confirmText="删除"
        busy={busy}
        onConfirm={() => { if (account) void run(() => deleteLedgerAccount(account.id)); }}
        onCancel={() => setConfirm(null)}
      />
    </>
  );
}
