/**
 * AccountPicker — 选一个记账账户（第 38 批 k）。
 *
 * 以前是一排「渠道」名字平铺：卡一多就找不到，而且只能加不能管。现在：
 *   · 最近用过的排前面，默认只露前几个，其余收在「更多」里；
 *   · 每个账户带类型图标和尾号，同一家银行的两张卡分得开；
 *   · 找不到就地新建（按名字猜类型，细节之后到「账户」页改）。
 * 录入确认卡、转账两头、批量卡、助手的记账卡共用这一个。
 */
import { useMemo, useRef, useState } from 'react';
import { useAppStore } from '@/store';
import { ACCOUNT_NAME_MAX, guessAccountKind, kindMeta, pickerAccounts, findAccount } from '@/utils/ledgerAccounts';
import type { LedgerAccount } from '@/types';

export function AccountPicker({
  value, onChange, exclude, clearable = true, collapsedCount = 5, addable = true, accent = 'primary',
}: {
  /** 选中的账户名；'' = 不填 */
  value: string;
  onChange: (name: string) => void;
  /** 转账时另一头已经选了的账户：这里置灰，不让两头选同一个 */
  exclude?: string;
  /** 再点一下选中的那个 = 不填 */
  clearable?: boolean;
  collapsedCount?: number;
  /** 允许就地新建 */
  addable?: boolean;
  accent?: 'primary' | 'emerald';
}) {
  const accounts = useAppStore(s => s.ledgerAccounts);
  const addLedgerAccount = useAppStore(s => s.addLedgerAccount);
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  // 回车新建还在落库时输入框失焦，会再触发一次 commit：第二次会撞上「已有同名账户」
  const committing = useRef(false);

  const list = useMemo(() => {
    const active = pickerAccounts(accounts);
    // 选中的是个停用了的账户（改旧流水时会遇到）：照样显示出来，不然看不出选的是谁
    const cur = value ? findAccount(accounts, value) : undefined;
    return cur && cur.archived ? [cur, ...active] : active;
  }, [accounts, value]);

  const overflow = list.length > collapsedCount;
  const collapsed = overflow && !expanded;
  // 收起时：前几个 + 选中的那个（它排在后面也要露出来）
  const shown = useMemo(() => {
    if (!collapsed) return list;
    const head = list.slice(0, collapsedCount);
    const cur = value ? list.find(a => a.name === value) : undefined;
    return cur && !head.includes(cur) ? [...head, cur] : head;
  }, [collapsed, list, collapsedCount, value]);

  const sel = accent === 'emerald'
    ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
    : 'bg-primary/10 border-primary/40 text-primary';
  const idle = 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500 dark:text-gray-400';
  const dashed = 'border-dashed border-gray-300 dark:border-gray-600 text-gray-400';

  const commit = async () => {
    if (committing.current) return;
    const name = text.trim();
    if (!name) { setAdding(false); setText(''); setErr(null); return; }
    // 已经有同名的：直接选它，不报错（读最新的账户表，别用渲染时的旧快照）
    const existing = findAccount(useAppStore.getState().ledgerAccounts, name);
    if (existing) { onChange(existing.name); setAdding(false); setText(''); setErr(null); return; }
    committing.current = true;
    try {
      const r = await addLedgerAccount({ name, kind: guessAccountKind(name) });
      if (!r.ok) { setErr(r.error); return; }
      onChange(r.account.name);
      setAdding(false); setText(''); setErr(null);
    } finally {
      committing.current = false;
    }
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="选择账户">
        {shown.map((a: LedgerAccount) => {
          const on = value === a.name;
          const off = !!exclude && exclude === a.name;
          return (
            <button
              key={a.id} type="button" disabled={off}
              aria-pressed={on}
              onClick={() => onChange(clearable && on ? '' : a.name)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors disabled:opacity-40 ${on ? sel : idle}`}
            >
              <span aria-hidden className="mr-1">{kindMeta(a.kind).icon}</span>
              {a.name}
              {a.tail && <span className="ml-1 font-normal opacity-70 tabular-nums">{a.tail}</span>}
              {a.archived && <span className="ml-1 font-normal opacity-70">已停用</span>}
            </button>
          );
        })}
        {overflow && (
          <button type="button" onClick={() => setExpanded(v => !v)} className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${dashed}`}>
            {collapsed ? `更多 ${list.length - shown.length}` : '收起'}
          </button>
        )}
        {addable && (adding ? (
          <input
            autoFocus value={text} maxLength={ACCOUNT_NAME_MAX}
            onChange={e => { setText(e.target.value); setErr(null); }}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void commit(); } if (e.key === 'Escape') { setText(''); setAdding(false); setErr(null); } }}
            onBlur={() => void commit()}
            placeholder="如：招行储蓄卡"
            aria-label="新账户的名字"
            className="px-3 py-1.5 w-36 rounded-full text-xs bg-white dark:bg-gray-800 border border-primary/50 text-gray-800 dark:text-white outline-none"
          />
        ) : (
          <button
            type="button" onClick={() => setAdding(true)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${dashed} hover:text-primary hover:border-primary/40 transition-colors`}
          >
            ＋新账户
          </button>
        ))}
      </div>
      {err && <p className="mt-1 text-xs text-rose-500">{err}</p>}
    </div>
  );
}
