/**
 * BatchSheet — 一句话 / 一张小票里读出多笔时的批量确认卡（第 38 批 k 从 pages/Ledger 拆出来）。
 *
 * 每行自己带：方向（支出 / 退款 / 收入 / 转账）、金额、类目或来源、账户、日期、备注；可增删行，一次保存。
 * 以前整张卡共用一个日期、行里只有「渠道」下拉——「昨天早餐 15，今天午饭 30」会被记到同一天，
 * 「工资到账 8000，还信用卡 3000」里的还款只能当支出记。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { DateQuickPicker } from '@/components/ledger/pickers';
import { catMeta, CATEGORY_KEYS, sanitizeMoneyInput, moneyFromInput, fmtPlain, DEFAULT_INCOME_SOURCES, incomeTypeFromSource } from '@/utils/ledgerFormat';
import { accountLabel, defaultAccountFor, pickerAccounts } from '@/utils/ledgerAccounts';
import type { LedgerParsed } from '@/utils/ledgerParse';
import type { LedgerEntry, LedgerExpenseType } from '@/types';

export interface BatchRequest {
  rows: LedgerParsed[];
  source: 'manual' | 'ai';
}

type RowKind = 'expense' | 'refund' | 'income' | 'transfer';
const KIND_LABEL: Record<RowKind, string> = { expense: '支出', refund: '退款', income: '收入', transfer: '转账' };
const KINDS: RowKind[] = ['expense', 'income', 'transfer', 'refund'];

interface Row {
  key: number;
  kind: RowKind;
  amount: string;
  type: LedgerExpenseType;
  category: string;
  incomeSource: string;
  /** 支出 / 退款 = 付款（退回）账户；收入 = 到账账户；转账 = 转出账户 */
  channel: string;
  toChannel: string;
  note: string;
  date: string;
}

let rowSeq = 0;

const rowOk = (r: Row): boolean =>
  r.kind !== 'transfer' || (!!r.channel && !!r.toChannel && r.channel !== r.toChannel);

const selectCls = 'flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs text-gray-700 dark:text-gray-200 outline-none';

export function BatchSheet({ request, onClose, onDone, $ }: {
  request: BatchRequest | null;
  onClose: () => void;
  /** n = 落账了几笔；date = 其中最晚的那一天（页面跳到那个月） */
  onDone: (n: number, date: string) => void;
  $: string;
}) {
  const { settings, ledgerAccounts, addLedgerEntry, rewardForLedgerEntry } = useAppStore(useShallow(s => ({
    settings: s.settings, ledgerAccounts: s.ledgerAccounts, addLedgerEntry: s.addLedgerEntry, rewardForLedgerEntry: s.rewardForLedgerEntry,
  })));
  const [rows, setRows] = useState<Row[]>([]);
  const [source, setSource] = useState<'manual' | 'ai'>('manual');
  const defaults = useRef<{ expense: string; income: string }>({ expense: '', income: '' });
  // 双击「全部保存」会整批记两遍：state 给按钮变灰，ref 挡同一 tick 的第二下
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [err, setErr] = useState<string | null>(null);

  const incomeSources = settings.ledgerIncomeSources ?? DEFAULT_INCOME_SOURCES;
  const accounts = useMemo(() => pickerAccounts(ledgerAccounts), [ledgerAccounts]);

  const blankRow = (): Row => ({
    key: ++rowSeq, kind: 'expense', amount: '', type: 'food', category: '', incomeSource: '',
    channel: defaults.current.expense, toChannel: '', note: '', date: toLocalDateKey(),
  });

  // 只在来了新请求时填表；关着的时候留着上一批，让收起动画不闪空
  useEffect(() => {
    if (!request) return;
    const st = useAppStore.getState();
    defaults.current = {
      expense: defaultAccountFor(st.ledgerEntries, st.ledgerAccounts, 'expense'),
      income: defaultAccountFor(st.ledgerEntries, st.ledgerAccounts, 'income'),
    };
    const today = toLocalDateKey();
    const sources = st.settings.ledgerIncomeSources ?? DEFAULT_INCOME_SOURCES;
    setRows(request.rows.map((p): Row => {
      const kind: RowKind = p.direction === 'expense' ? (p.refund ? 'refund' : 'expense') : p.direction;
      const hay = `${p.category ?? ''} ${p.note ?? ''}`;
      return {
        key: ++rowSeq,
        kind,
        amount: p.amount ? fmtPlain(p.amount) : '',
        type: p.type ?? 'other',
        category: p.direction === 'expense' ? (p.category ?? '') : '',
        incomeSource: p.direction === 'income'
          ? (sources.find(s => s && hay.includes(s)) ?? (p.incomeType === 'labor' && sources.includes('工资') ? '工资' : ''))
          : '',
        // 转账两头不猜；其余没说账户的，预选这个方向上次用的那个
        channel: p.channel ?? (kind === 'transfer' ? '' : kind === 'income' ? defaults.current.income : defaults.current.expense),
        toChannel: p.direction === 'transfer' ? (p.toChannel ?? '') : '',
        note: p.note ?? '',
        date: p.date ?? today,
      };
    }));
    setSource(request.source);
    setErr(null);
  }, [request]);

  const update = (key: number, patch: Partial<Row>) => setRows(rs => rs.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const changeKind = (r: Row, kind: RowKind) => {
    const patch: Partial<Row> = { kind };
    if (kind !== 'transfer') patch.toChannel = '';
    // 账户还是预选值（或空着）时，跟着方向换成那个方向常用的
    const wasDefault = !r.channel || r.channel === defaults.current.expense || r.channel === defaults.current.income;
    if (wasDefault) patch.channel = kind === 'transfer' ? '' : kind === 'income' ? defaults.current.income : defaults.current.expense;
    update(r.key, patch);
  };

  const ready = rows.filter(r => moneyFromInput(r.amount) > 0);
  const bad = ready.filter(r => !rowOk(r));
  const canSave = !saving && ready.length > 0 && bad.length === 0;
  const commonDate = rows.length > 0 && rows.every(r => r.date === rows[0].date) ? rows[0].date : '';

  const accountOptions = (current: string, placeholder: string, exclude?: string) => (
    <>
      <option value="">{placeholder}</option>
      {accounts.filter(a => !exclude || a.name !== exclude).map(a => <option key={a.id} value={a.name}>{accountLabel(a)}</option>)}
      {current && !accounts.some(a => a.name === current) && <option value={current}>{current}</option>}
    </>
  );

  const save = async () => {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setErr(null);
    // 存一行记一行：中途断了，已经落账的行从表里拿掉，再点保存只会存剩下的，不会重复
    const done = new Set<number>();
    try {
      let n = 0;
      let lastDate = '';
      for (const r of ready) {
        const amount = moneyFromInput(r.amount);
        const base = { amount, date: r.date, source, note: r.note.trim() || undefined };
        let saved: LedgerEntry;
        if (r.kind === 'transfer') {
          saved = await addLedgerEntry({ direction: 'transfer', ...base, channel: r.channel, toChannel: r.toChannel });
        } else if (r.kind === 'income') {
          saved = await addLedgerEntry({
            direction: 'income', ...base,
            incomeType: incomeTypeFromSource(r.incomeSource), category: r.incomeSource.trim() || undefined, channel: r.channel || undefined,
          });
        } else {
          saved = await addLedgerEntry({
            direction: 'expense', ...base,
            type: r.type, category: r.category.trim() || undefined, channel: r.channel || undefined,
            ...(r.kind === 'refund' ? { refund: true } : {}),
          });
        }
        done.add(r.key);
        await rewardForLedgerEntry(saved); // 转账 / 退款是空操作
        n++;
        if (saved.date > lastDate) lastDate = saved.date;
      }
      onDone(n, lastDate || toLocalDateKey());
    } catch {
      setRows(rs => rs.filter(r => !done.has(r.key)));
      setErr(done.size > 0 ? `存上了 ${done.size} 笔，剩下的没存上——再点一次保存` : '没存上，再试一次');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <SheetModal
      isOpen={!!request}
      onClose={onClose}
      busy={saving}
      title={`确认 ${rows.length} 笔`}
      footer={
        <button
          type="button" onClick={() => void save()} disabled={!canSave}
          className="w-full py-3.5 rounded-2xl font-bold text-sm bg-primary text-white disabled:opacity-40 active:scale-[0.98]"
        >
          {saving ? '保存中…' : bad.length > 0 ? '有转账还没选好两头的账户' : `全部保存（${ready.length}）`}
        </button>
      }
    >
      <div className="p5-ledgerform space-y-3" data-testid="batch-form">
        <div className="text-xs text-gray-500 dark:text-gray-400">读出了多笔：逐行核对、增删，一次保存。没填金额的行不会记。</div>
        <div className="space-y-2">
          {rows.map(row => {
            const invalid = moneyFromInput(row.amount) > 0 && !rowOk(row);
            return (
              <div
                key={row.key} data-batch-row={row.kind}
                className={`rounded-xl bg-gray-50 dark:bg-gray-800 border p-2.5 space-y-2 ${invalid ? 'border-rose-300 dark:border-rose-700' : 'border-gray-200 dark:border-gray-700'}`}
              >
                {/* 行 1：方向 + 金额 + 删除 */}
                <div className="flex items-center gap-2">
                  <select
                    value={row.kind} aria-label="这一笔是"
                    onChange={e => changeKind(row, e.target.value as RowKind)}
                    className={`w-[4.75rem] flex-shrink-0 px-2 py-1.5 rounded-lg border text-xs font-bold outline-none ${
                      row.kind === 'income' || row.kind === 'refund'
                        ? 'bg-emerald-100 dark:bg-emerald-900/30 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-300'
                        : 'bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300'
                    }`}
                  >
                    {KINDS.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
                  </select>
                  <div className="flex items-center gap-1 flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700">
                    <span className="text-gray-400 text-sm">{$}</span>
                    <input
                      type="text" inputMode="decimal" value={row.amount} placeholder="0" aria-label="金额"
                      onChange={e => update(row.key, { amount: sanitizeMoneyInput(e.target.value) })}
                      className="w-full min-w-0 bg-transparent text-base font-bold tabular-nums text-gray-900 dark:text-white outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => setRows(rs => (rs.length > 1 ? rs.filter(r => r.key !== row.key) : rs))}
                    disabled={rows.length <= 1}
                    className="w-7 h-7 flex-shrink-0 flex items-center justify-center rounded-lg text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/20 disabled:opacity-30 transition-colors"
                    aria-label="删除此行"
                  >
                    ✕
                  </button>
                </div>
                {/* 行 2：支出 / 退款 = 类目 + 账户；收入 = 来源 + 到账账户；转账 = 转出 → 转入 */}
                <div className="flex items-center gap-2">
                  {row.kind === 'transfer' ? (
                    <>
                      <select value={row.channel} aria-label="转出账户" onChange={e => update(row.key, { channel: e.target.value })} className={selectCls}>
                        {accountOptions(row.channel, '从…', row.toChannel)}
                      </select>
                      <span aria-hidden className="flex-shrink-0 text-xs text-gray-400">→</span>
                      <select value={row.toChannel} aria-label="转入账户" onChange={e => update(row.key, { toChannel: e.target.value })} className={selectCls}>
                        {accountOptions(row.toChannel, '到…', row.channel)}
                      </select>
                    </>
                  ) : row.kind === 'income' ? (
                    <>
                      <select value={row.incomeSource} aria-label="来源" onChange={e => update(row.key, { incomeSource: e.target.value })} className={selectCls}>
                        <option value="">来源…</option>
                        {[...new Set([...incomeSources, row.incomeSource].filter(Boolean))].map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                      <select value={row.channel} aria-label="到账账户" onChange={e => update(row.key, { channel: e.target.value })} className={selectCls}>
                        {accountOptions(row.channel, '到账账户…')}
                      </select>
                    </>
                  ) : (
                    <>
                      <select value={row.type} aria-label="类目" onChange={e => update(row.key, { type: e.target.value as LedgerExpenseType })} className={selectCls}>
                        {CATEGORY_KEYS.map(t => <option key={t} value={t}>{catMeta(t).icon} {catMeta(t).label}</option>)}
                      </select>
                      <select value={row.channel} aria-label={row.kind === 'refund' ? '退回账户' : '付款账户'} onChange={e => update(row.key, { channel: e.target.value })} className={selectCls}>
                        {accountOptions(row.channel, row.kind === 'refund' ? '退回到…' : '账户…')}
                      </select>
                    </>
                  )}
                </div>
                {/* 行 3：备注 + 这一笔的日期 */}
                <div className="flex items-center gap-2">
                  <input
                    value={row.note} placeholder="备注" aria-label="备注" maxLength={60}
                    onChange={e => update(row.key, { note: e.target.value })}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs text-gray-800 dark:text-white placeholder-gray-400 outline-none"
                  />
                  <input
                    type="date" value={row.date} aria-label="日期"
                    onChange={e => update(row.key, { date: e.target.value || toLocalDateKey() })}
                    className="flex-shrink-0 w-[8.25rem] px-2 py-1.5 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 text-xs text-gray-700 dark:text-gray-200 tabular-nums outline-none"
                  />
                </div>
              </div>
            );
          })}
        </div>
        {/* 加一行 */}
        <button
          type="button"
          onClick={() => setRows(rs => [...rs, { ...blankRow(), date: commonDate || toLocalDateKey() }])}
          className="w-full py-2 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 text-xs font-semibold text-gray-400 hover:text-primary hover:border-primary/40 transition-colors"
        >
          ＋ 添加一行
        </button>
        {/* 一键把所有行改到同一天 */}
        <div className="space-y-1.5 pt-1">
          <div className="text-xs text-gray-500 dark:text-gray-400">日期 <span className="text-gray-400 font-normal">点这里把全部行改到同一天；各行也能单独改</span></div>
          <DateQuickPicker value={commonDate} onChange={d => setRows(rs => rs.map(r => ({ ...r, date: d })))} />
        </div>
        {err && <p className="text-xs text-rose-500" role="alert">{err}</p>}
      </div>
    </SheetModal>
  );
}
