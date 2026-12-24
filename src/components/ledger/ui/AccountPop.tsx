/**
 * AccountPop — 「从哪个账户付」（第 38 批 s）：两列小卡，带余额 / 还能用多少，最近用的在前。
 *
 * 换掉了表单里那一整排账户药丸（卡一多就占三四行，而且看不见余额）。
 * 新建：以前输入框一失焦就建，打一半点到别处会冒出一个错的账户，还没地方删。
 * 现在是一张小表，**点「添加并选中」才建**；建完顶上有 5 秒「撤销」；右上「管理」直达账户页。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAppStore } from '@/store';
import { fmtMoney, fmtSigned } from '@/utils/ledgerFormat';
import {
  ACCOUNT_KINDS, ACCOUNT_NAME_MAX, creditInfo, findAccount, guessAccountKind, isDebtKind, kindMeta, normalizeAccountName, pickerAccounts, type AccountBalance,
} from '@/utils/ledgerAccounts';
import type { LedgerAccount, LedgerAccountKind } from '@/types';
import { LkIcon, accountIcon, type LkIconName } from './icons';
import { LkBtn, LkIc, LkField } from './parts';
import { LkPop } from './Pop';
import { showLkToast } from './toast';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

/** 小卡第二行：信用账户说「还能用」（没填额度就说欠多少），其余说余额 */
export function accountMoney(a: LedgerAccount, balance: number, $: string, today: string): string {
  if (!isDebtKind(a.kind)) return fmtSigned(balance, $);
  const c = creditInfo(a, balance, today);
  if (c.available != null) return copyFill('还能用 {0}', fmtSigned(c.available, $));
  return c.owed > 0 ? copyFill('欠 {0}{1}', $, fmtMoney(c.owed)) : copyText('没有欠款');
}

/** 一个账户的小卡：图标、名字、尾号、余额 */
export function AccountCard({ a, balance, $, today, pressed, disabled, note, onClick }: {
  a: LedgerAccount;
  balance: number;
  $: string;
  today: string;
  pressed?: boolean;
  disabled?: boolean;
  /** 代替余额那一行的话 */
  note?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="lk-acct lk-s" data-account={a.name} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
      <LkIc name={accountIcon(a)} sm on={pressed} />
      <span className="min-w-0 flex-1">
        <span className="nm"><span className="lk-cut">{a.name}</span>{a.tail && <small className="lk-tn">{a.tail}</small>}{a.archived && <small>已停用</small>}</span>
        <span className="bl lk-tn lk-cut block">{note ?? accountMoney(a, balance, $, today)}</span>
      </span>
    </button>
  );
}

const KIND_ICON: Record<LedgerAccountKind, LkIconName> = { debit: 'bank', ewallet: 'wallet', cash: 'cash', credit: 'card', other: 'other' };
/** 账户类型 */
export function KindChips({ value, onChange }: { value: LedgerAccountKind; onChange: (k: LedgerAccountKind) => void }) {
  return (
    <div className="lk-chips" role="group" aria-label="账户类型">
      {ACCOUNT_KINDS.map(k => (
        <button key={k} type="button" className="lk-chip lk-s" aria-pressed={value === k} onClick={() => onChange(k)}><LkIcon name={KIND_ICON[k]} size={16} />{kindMeta(k).label}</button>
      ))}
    </div>
  );
}

export function AccountPop({ open, onClose, title, value, onPick, exclude, allowNone = true, onManage, today, $ }: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** 选中的账户名；'' = 没选 */
  value: string;
  onPick: (name: string) => void;
  /** 转账的另一头：不能选同一个 */
  exclude?: string;
  /** 可以「不指定」（支出 / 收入可以，转账两头必须有） */
  allowNone?: boolean;
  onManage?: () => void;
  today: string;
  $: string;
}) {
  const accounts = useAppStore(s => s.ledgerAccounts);
  const getAccountBalances = useAppStore(s => s.getAccountBalances);
  const addLedgerAccount = useAppStore(s => s.addLedgerAccount);
  const entries = useAppStore(s => s.ledgerEntries);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  /** 用户自己点过类型就不再跟着名字猜 */
  const [kind, setKind] = useState<LedgerAccountKind | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const form = useRef<HTMLDivElement>(null);

  useEffect(() => { if (open) { setAdding(false); setName(''); setKind(null); setErr(null); } }, [open]);
  useEffect(() => { if (adding) form.current?.scrollIntoView({ block: 'nearest' }); }, [adding]);

  // 余额要重放全部流水：面板开着才算
  const balances = useMemo(() => {
    const m = new Map<string, number>();
    if (open) for (const b of getAccountBalances() as AccountBalance[]) if (!b.unassigned) m.set(b.name, b.balance);
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, accounts, entries]);

  const list = useMemo(() => {
    const active = pickerAccounts(accounts);
    // 改旧流水时选中的可能是个停用了的账户：照样摆出来，不然看不出选的是谁
    const cur = value ? findAccount(accounts, value) : undefined;
    return cur?.archived ? [cur, ...active] : active;
  }, [accounts, value]);

  const guessed = kind ?? (name.trim() ? guessAccountKind(name) : 'debit');
  const pick = (n: string) => { onPick(n); onClose(); };

  const add = async () => {
    const n = normalizeAccountName(name);
    if (!n || busy) return;
    const same = findAccount(useAppStore.getState().ledgerAccounts, n);
    if (same) {
      if (same.name === exclude) { setErr('这个账户已经在另一头了'); return; }
      pick(same.name); // 已经有同名的：直接选它
      return;
    }
    setBusy(true);
    try {
      const r = await addLedgerAccount({ name: n, kind: guessed });
      if (!r.ok) { setErr(r.error); return; }
      const before = value;
      pick(r.account.name);
      showLkToast({
        text: `已添加「${r.account.name}」`,
        action: {
          label: '撤销',
          run: async () => {
            const st = useAppStore.getState();
            if (st.ledgerEntries.some(e => e.channel === r.account.name || e.toChannel === r.account.name)) {
              showLkToast({ text: `「${r.account.name}」已经记过账了，要删去账户页`, icon: 'info' });
              return;
            }
            const gone = await st.deleteLedgerAccount(r.account.id);
            if (gone.ok) onPick(before === exclude ? '' : before);
            else showLkToast({ text: gone.error, icon: 'alert' });
          },
        },
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <LkPop
      open={open} onClose={onClose} title={title} testId="account-picker"
      side={onManage && <button type="button" className="lk-link" onClick={() => { onClose(); onManage(); }}>管理<LkIcon name="right" size={15} sw={2.2} /></button>}
    >
      <div className="lk-accts" role="group" aria-label={title}>
        {list.map(a => (
          <AccountCard
            key={a.id} a={a} balance={balances.get(a.name) ?? 0} $={$} today={today} pressed={a.name === value}
            disabled={!!exclude && a.name === exclude} note={a.name === exclude ? '已经在另一头' : undefined} onClick={() => pick(a.name)}
          />
        ))}
        {allowNone && (
          <button type="button" className="lk-acct lk-s hollow" aria-pressed={!value} onClick={() => pick('')}>
            <span className="grid w-[34px] place-items-center"><LkIcon name="x" size={17} /></span>
            <span className="nm">不指定</span>
          </button>
        )}
        {!adding && (
          <button type="button" className="lk-acct lk-s hollow" onClick={() => setAdding(true)}>
            <span className="grid w-[34px] place-items-center" style={{ color: 'var(--lk-accent)' }}><LkIcon name="plus" size={19} sw={2.2} /></span>
            <span className="nm">新账户</span>
          </button>
        )}
      </div>

      <AnimatePresence initial={false}>
        {adding && (
          <motion.div
            ref={form} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
            className="lk-card lk-s soft mt-3 space-y-2.5" data-testid="account-quick-add"
          >
            <LkField
              label="新账户" value={name} maxLength={ACCOUNT_NAME_MAX} placeholder="比如：建行储蓄卡" autoFocus enterKeyHint="done"
              onChange={e => { setName(e.target.value); setErr(null); }}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void add(); }
                if (e.key === 'Escape') { e.stopPropagation(); setAdding(false); }
              }}
            />
            <KindChips value={guessed} onChange={setKind} />
            {err && <p className="lk-err" role="alert">{err}</p>}
            <div className="lk-btns">
              <LkBtn size="sm" onClick={() => setAdding(false)}>取消</LkBtn>
              <LkBtn size="sm" tone="pri" main disabled={!name.trim() || busy} onClick={() => void add()}>添加并选中</LkBtn>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </LkPop>
  );
}
