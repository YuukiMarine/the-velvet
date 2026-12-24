/**
 * AccountEditSheet — 新建 / 编辑一个记账账户（第 38 批 k；批 s 换成记账零件）。
 *
 * 能填的：名字、类型、卡号后四位、别名（一句话记账时这么叫它也认）、信用账户的额度 / 账单日 / 还款日；
 * 新建时可以顺手填现在的余额（记成期初余额，不占对账次数）。
 * 编辑时另有三件事：停用（不再出现在选择里，流水和余额都留着）、合并到别的账户（两张其实是同一张卡）、删除（流水变成未分配）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AccountCard, KindChips } from '@/components/ledger/ui/AccountPop';
import { MoneyField, useMoneyPad } from '@/components/ledger/ui/MoneyField';
import { MonthDayPop } from '@/components/ledger/ui/MonthDay';
import { LkPop } from '@/components/ledger/ui/Pop';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBtn, LkField, LkPick, LkSwitchRow } from '@/components/ledger/ui/parts';
import { useTyping } from '@/components/ledger/ui/useTyping';
import { fmtMoney, fmtSigned } from '@/utils/ledgerFormat';
import { evalExpr, toExpr } from '@/utils/ledgerKeypad';
import { ACCOUNT_NAME_MAX, guessAccountKind, isDebtKind, kindMeta, normalizeTail, orderedAccounts } from '@/utils/ledgerAccounts';
import type { LedgerAccountKind } from '@/types';
import { copyFill } from '@/i18n/source';

export type AccountEditRequest = { kind: 'new' } | { kind: 'edit'; id: string; /** 打开后直接到这一步（账户详情「…」里点的） */ then?: 'merge' | 'delete' };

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
  const [picking, setPicking] = useState<null | 'bill' | 'due' | 'merge'>(null);
  const [confirm, setConfirm] = useState<null | 'merge' | 'delete'>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [err, setErr] = useState<string | null>(null);

  const isEdit = !!editId;
  const debt = isDebtKind(kind);
  const { yielding, stop: stopTyping, bind: typingBind } = useTyping(!!request);
  const pad = useMoneyPad(!!request, [
    ...(debt ? [{ id: 'limit', expr: limit, onExpr: setLimit }] : []),
    ...(!isEdit ? [{ id: 'opening', expr: opening, onExpr: setOpening, signed: !debt }] : []),
  ], { yielding, onOpen: stopTyping, paused: !!picking || !!confirm });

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
    setLimit(toExpr(acc?.creditLimit ?? 0));
    setBillDay(acc?.billDay ?? 0);
    setDueDay(acc?.dueDay ?? 0);
    setOpening('');
    setArchived(!!acc?.archived);
    setMergeInto('');
    const then = acc && request.kind === 'edit' ? request.then : undefined;
    setPicking(then === 'merge' ? 'merge' : null);
    setConfirm(then === 'delete' ? 'delete' : null);
    setErr(null);
    pad.set(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const account = editId ? ledgerAccounts.find(a => a.id === editId) : undefined;
  const balances = useMemo(
    () => new Map((request ? getAccountBalances() : []).map(b => [b.account?.id ?? '', b.balance])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [request, ledgerEntries, ledgerAccounts],
  );
  const balance = balances.get(editId ?? '-') ?? 0;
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
    const credit = evalExpr(limit);
    const fields = {
      name, kind,
      tail: normalizeTail(tail) || undefined,
      aliases: splitAliases(aliasText),
      creditLimit: debt && credit > 0 ? credit : undefined,
      billDay: debt && billDay > 0 ? billDay : undefined,
      dueDay: debt && dueDay > 0 ? dueDay : undefined,
    };
    if (isEdit && editId) return updateLedgerAccount(editId, { ...fields, archived });
    const n = opening === '' || opening === '-' ? null : evalExpr(opening);
    // 负债账户填的是「现在欠多少」
    return addLedgerAccount({ ...fields, ...(n != null ? { opening: debt ? -Math.abs(n) : n } : {}) });
  });

  const canSave = name.trim() !== '' && !busy;
  const noun = (n: number) => (n > 0 ? copyFill('每月 {0} 号', n) : '');

  return (
    <>
      <SheetModal
        isOpen={!!request}
        onClose={onClose}
        busy={busy}
        title={isEdit ? '编辑账户' : '添加账户'}
        tight
        footer={pad.up || yielding ? undefined : (
          <div className="lk lk-form"><LkBtn tone="pri" disabled={!canSave} onClick={() => void save()}>{busy ? '保存中…' : isEdit ? '保存' : name.trim() ? `添加「${name.trim()}」` : '先起个名字'}</LkBtn></div>
        )}
        dock={pad.dock}
      >
        <div className="lk lk-form space-y-3.5" data-testid="account-form" {...typingBind}>
          <LkField
            label="名字" aria-label="账户名字" value={name} maxLength={ACCOUNT_NAME_MAX} autoFocus={!isEdit} placeholder="比如：招行储蓄卡" enterKeyHint="done"
            onChange={e => onName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
            hint={isEdit && account && name.trim() !== account.name && flowCount > 0 ? `改名会把它名下的 ${flowCount} 笔流水一起改过来。` : undefined}
          />

          <div className="lk-fld">
            <span className="lk-lbl">类型</span>
            <KindChips value={kind} onChange={k => { kindTouched.current = true; setKind(k); }} />
            <span className="lk-fine">{debt ? '花的是欠的钱：余额显示成「欠多少」，还款记成转账，不算支出。' : kindMeta(kind).hint}</span>
          </div>

          <div className="lk-duo">
            <LkField
              label="卡号后四位" aria-label="卡号后四位" value={tail} inputMode="numeric" maxLength={4} placeholder="可以不填" className="num" enterKeyHint="done"
              onChange={e => setTail(normalizeTail(e.target.value))}
            />
            <LkField label="也叫" aria-label="别名" value={aliasText} maxLength={60} placeholder="工资卡、招行" enterKeyHint="done" onChange={e => setAliasText(e.target.value)} />
          </div>
          <p className="lk-fine">一句话记账时，说名字、别名、「尾号 1234」都认得出它；同一家银行有几张卡就靠这两样分开。</p>

          {debt && (
            <>
              <div className="lk-fld">
                <span className="lk-lbl">额度</span>
                <MoneyField $={$} aria="信用额度" size={22} empty="可以不填" {...pad.bind('limit')} />
              </div>
              <div className="lk-duo">
                <div className="lk-fld"><span className="lk-lbl">账单日</span><LkPick aria-label={`账单日：${noun(billDay) || '没填'}`} text={noun(billDay)} empty="可以不填" onClick={() => { pad.set(null); setPicking('bill'); }} /></div>
                <div className="lk-fld"><span className="lk-lbl">还款日</span><LkPick aria-label={`还款日：${noun(dueDay) || '没填'}`} text={noun(dueDay)} empty="可以不填" onClick={() => { pad.set(null); setPicking('due'); }} /></div>
              </div>
            </>
          )}

          {!isEdit ? (
            <div className="lk-fld">
              <span className="lk-lbl">{debt ? '现在欠多少' : '现在的余额'}</span>
              <MoneyField $={debt ? copyFill('欠 {0}', $) : $} aria={debt ? '现在欠多少' : '现在的余额'} size={22} {...pad.bind('opening')} />
              <span className="lk-fine">可以先不填，以后用「对账」补；填了不占每月的对账次数。</span>
            </div>
          ) : account && (
            <>
              <LkSwitchRow checked={archived} onChange={setArchived} label="停用这个账户" sub="不再出现在记账的选择里；流水和余额都留着" />
              {others.length > 0 && (
                <button type="button" className="lk-linkrow lk-s" onClick={() => { pad.set(null); setPicking('merge'); }}>
                  <LkIcon name="merge" size={18} /><span className="min-w-0 flex-1">和另一个账户其实是同一张卡</span><LkIcon name="right" size={16} sw={2.2} />
                </button>
              )}
              <p className="lk-fine lk-tn">
                现在{isDebtKind(account.kind) && balance <= 0 ? `欠 ${$}${fmtMoney(-balance)}` : `余额 ${fmtSigned(balance, $)}`}，名下 {flowCount} 笔流水。余额不对去「对账」改。
              </p>
              <button type="button" className="lk-link dng" disabled={busy} onClick={() => setConfirm('delete')}><LkIcon name="trash" size={17} />删除这个账户</button>
            </>
          )}

          {err && <p className="lk-err" role="alert">{err}</p>}
        </div>
      </SheetModal>

      <MonthDayPop
        open={picking === 'bill' || picking === 'due'} onClose={() => setPicking(null)} title={picking === 'due' ? '每月几号还款' : '每月几号出账单'}
        value={picking === 'due' ? dueDay : billDay} onPick={d => (picking === 'due' ? setDueDay(d) : setBillDay(d))}
      />
      <LkPop open={picking === 'merge'} onClose={() => setPicking(null)} title={`「${account?.name ?? ''}」并进哪个`} testId="merge-picker">
        <div className="lk-accts">
          {others.map(a => (
            <AccountCard key={a.id} a={a} balance={balances.get(a.id) ?? 0} $={$} today={toLocalDateKey()} onClick={() => { setMergeInto(a.id); setPicking(null); setConfirm('merge'); }} />
          ))}
        </div>
      </LkPop>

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
