/**
 * BatchSheet — 一句话里读出好几笔时的确认表（第 38 批 k 拆出来，批 s 按样稿 E1 / E2 重做）。
 *
 * 每一笔收成一行摘要（图标 + 说明 + 金额），点哪行、哪行原地展开来改，用的是和「记一笔」同一套零件；
 * 缺东西的行标橙，直接写还差什么。以前三笔就是满屏的下拉框，最后一行还压在按钮底下。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { AccountPop } from '@/components/ledger/ui/AccountPop';
import { AmountBar } from '@/components/ledger/ui/AmountBar';
import { DayPicker } from '@/components/ledger/ui/DayPicker';
import { LkKeypad, useKeypadKeys } from '@/components/ledger/ui/Keypad';
import { LkIcon, accountIcon, categoryIcon } from '@/components/ledger/ui/icons';
import { LkBtn, LkCategories, LkChips, LkIc, LkMeta, LkSeg, cx } from '@/components/ledger/ui/parts';
import { useTyping } from '@/components/ledger/ui/useTyping';
import { catMeta, fmtMoney, DEFAULT_INCOME_SOURCES, incomeTypeFromSource } from '@/utils/ledgerFormat';
import { defaultAccountFor, findAccount, isDebtKind } from '@/utils/ledgerAccounts';
import {
  batchTotals, blankRow, changeKind, isBlankRow, rowFromParsed, rowMissing, rowToEntry, type BatchDefaults, type BatchKind, type BatchRow,
} from '@/utils/ledgerBatch';
import { dayChip } from '@/utils/ledgerCalendar';
import { evalExpr } from '@/utils/ledgerKeypad';
import { springSoft } from '@/utils/motion';
import type { LedgerParsed } from '@/utils/ledgerParse';
import type { LedgerAccount } from '@/types';

export interface BatchRequest {
  rows: LedgerParsed[];
  source: 'manual' | 'ai';
}

const DIRS = [{ key: 'expense', label: '支出' }, { key: 'income', label: '收入' }, { key: 'transfer', label: '转账' }] as const;
let rowSeq = 0;

/** 摘要行上的三样：标题 / 说明 / 金额 */
function summary(r: BatchRow, accounts: readonly LedgerAccount[], today: string) {
  const day = dayChip(r.date, today);
  const when = day.sub ? `${day.main} ${day.sub}` : day.main;
  const n = evalExpr(r.expr);
  const money = n > 0 ? fmtMoney(n) : '0';
  if (r.kind === 'transfer') {
    const repay = isDebtKind(findAccount(accounts, r.toChannel)?.kind);
    return {
      title: r.note.trim() || (repay ? `还${r.toChannel}` : '转账'), money, tone: 'move' as const, icon: 'swap' as const, tint: 'move',
      sub: `${r.channel || '？'} → ${r.toChannel || '？'} · ${when}`,
    };
  }
  if (r.kind === 'income') {
    const labor = incomeTypeFromSource(r.incomeSource) === 'labor';
    return {
      title: r.note.trim() || r.incomeSource || '收入', money: `+${money}`, tone: 'in' as const, icon: 'coin' as const, tint: 'in',
      sub: [labor ? '劳动所得' : r.incomeSource || '收入', r.channel || '不指定账户', when].join(' · '),
    };
  }
  const refund = r.kind === 'refund';
  return {
    title: r.note.trim() || r.category || catMeta(r.type).label, money: `${refund ? '+' : '−'}${money}`, tone: refund ? ('in' as const) : ('out' as const),
    icon: refund ? ('refund' as const) : categoryIcon(r.type), tint: refund ? 'in' : r.type,
    sub: [...(refund ? ['退款'] : []), catMeta(r.type).label, r.channel || '不指定账户', when].join(' · '),
  };
}

export function BatchSheet({ request, onClose, onDone, $ }: {
  request: BatchRequest | null;
  onClose: () => void;
  /** n = 落账了几笔；date = 其中最晚的那一天（页面跳到那个月） */
  onDone: (n: number, date: string) => void;
  $: string;
}) {
  const { settings, ledgerEntries, ledgerAccounts, updateSettings, addLedgerEntry, rewardForLedgerEntry } = useAppStore(useShallow(s => ({
    settings: s.settings, ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, updateSettings: s.updateSettings,
    addLedgerEntry: s.addLedgerEntry, rewardForLedgerEntry: s.rewardForLedgerEntry,
  })));
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [source, setSource] = useState<'manual' | 'ai'>('manual');
  /** 展开着的那一行 */
  const [open, setOpen] = useState<number | null>(null);
  const [pad, setPad] = useState(false);
  const [bad, setBad] = useState(0);
  const [picking, setPicking] = useState<null | 'day' | 'allDays' | 'main' | 'from' | 'to'>(null);
  const defaults = useRef<BatchDefaults>({ expense: '', income: '' });
  // 双击「记下」会整批记两遍：state 给按钮变灰，ref 挡同一 tick 的第二下
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [err, setErr] = useState<string | null>(null);
  const { yielding, stop: stopTyping, bind: typingBind } = useTyping(!!request);

  const incomeSources = settings.ledgerIncomeSources ?? DEFAULT_INCOME_SOURCES;
  const markedDays = useMemo(() => new Set(ledgerEntries.filter(e => e.direction !== 'adjust').map(e => e.date)), [ledgerEntries]);
  const today = toLocalDateKey();

  // 只在来了新请求时填表；关着的时候留着上一批，让收起动画不闪空
  useEffect(() => {
    if (!request) return;
    const st = useAppStore.getState();
    defaults.current = {
      expense: defaultAccountFor(st.ledgerEntries, st.ledgerAccounts, 'expense'),
      income: defaultAccountFor(st.ledgerEntries, st.ledgerAccounts, 'income'),
    };
    const sources = st.settings.ledgerIncomeSources ?? DEFAULT_INCOME_SOURCES;
    setRows(request.rows.map(p => rowFromParsed(++rowSeq, p, defaults.current, sources, toLocalDateKey())));
    setSource(request.source);
    setOpen(null); setPad(false); setPicking(null); setErr(null);
  }, [request]);

  const cur = rows.find(r => r.key === open);
  const update = (patch: Partial<BatchRow>) => setRows(rs => rs.map(r => (r.key === open ? { ...r, ...patch } : r)));
  const setKind = (kind: BatchKind) => setRows(rs => rs.map(r => (r.key === open ? changeKind(r, kind, defaults.current) : r)));
  /** 收起展开的那行；新加的、什么都没填的那行顺手拿掉 */
  const collapse = () => { setRows(rs => (rs.length > 1 ? rs.filter(r => r.key !== open || !isBlankRow(r)) : rs)); setOpen(null); setPad(false); };
  const expand = (key: number) => {
    setRows(rs => (rs.length > 1 ? rs.filter(r => r.key !== open || !isBlankRow(r)) : rs));
    setOpen(key);
    // 缺金额的行：键盘直接升起；缺账户的先让人选账户
    const r = rows.find(x => x.key === key);
    setPad(!!r && !(evalExpr(r.expr) > 0));
  };
  const remove = () => { setRows(rs => (rs.length > 1 ? rs.filter(r => r.key !== open) : rs)); setOpen(null); setPad(false); };
  const addRow = () => {
    const common = rows.length > 0 && rows.every(r => r.date === rows[0].date) ? rows[0].date : today;
    const row = blankRow(++rowSeq, defaults.current, common);
    setRows(rs => [...rs.filter(r => r.key !== open || !isBlankRow(r)), row]);
    setOpen(row.key); setPad(true);
  };

  const missing = rows.filter(r => rowMissing(r));
  const totals = batchTotals(rows);
  const canSave = !saving && rows.length > 0 && missing.length === 0;
  const padUp = pad && !!cur && !yielding;
  const at = rows.findIndex(r => r.key === open);
  const next = rows[at + 1];

  const save = async () => {
    if (!canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setErr(null);
    // 存一行记一行：中途断了，已经落账的行从表里拿掉，再点保存只会存剩下的，不会重复
    const done = new Set<number>();
    try {
      let lastDate = '';
      for (const r of rows) {
        const saved = await addLedgerEntry(rowToEntry(r, source));
        done.add(r.key);
        await rewardForLedgerEntry(saved); // 转账 / 退款是空操作
        if (saved.date > lastDate) lastDate = saved.date;
      }
      onDone(done.size, lastDate || toLocalDateKey());
    } catch {
      setRows(rs => rs.filter(r => !done.has(r.key)));
      setErr(done.size > 0 ? `存上了 ${done.size} 笔，剩下的没存上——再点一次` : '没存上，再试一次');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const setExpr = (expr: string) => update({ expr });
  const shake = () => setBad(n => n + 1);
  useKeypadKeys(!!request && padUp && !picking, { expr: cur?.expr ?? '', onExpr: setExpr, onBad: shake, onGo: collapse });

  // 展开的那行别被键盘挡住
  const openRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open == null) return;
    const t = window.setTimeout(() => openRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 260);
    return () => window.clearTimeout(t);
  }, [open, padUp]);

  const account = findAccount(ledgerAccounts, cur?.channel);
  const from = account;
  const to = findAccount(ledgerAccounts, cur?.toChannel);
  const day = cur ? dayChip(cur.date, today) : { main: '' };

  return (
    <>
      <SheetModal
        isOpen={!!request}
        onClose={onClose}
        busy={saving}
        title={`记 ${rows.length} 笔`}
        tight
        titleSide={<div className="lk"><LkMeta icon="cal" text="都改到…" onClick={() => setPicking('allDays')} /></div>}
        footer={padUp || yielding ? undefined : (
          <div className="lk lk-form space-y-2.5">
            <div className="lk-lbl lk-tn flex flex-wrap gap-x-3">
              {totals.expense !== 0 && <span>支出 <b className="lk-strong">{$}{fmtMoney(totals.expense)}</b></span>}
              {totals.income > 0 && <span>收入 <b className="lk-strong">{$}{fmtMoney(totals.income)}</b></span>}
              {totals.transfer > 0 && <span>转账 <b className="lk-strong">{$}{fmtMoney(totals.transfer)}</b></span>}
            </div>
            {/* 没填完时按钮不是死的：点它直接翻到那一行 */}
            <LkBtn tone="pri" className={cx(!saving && missing.length > 0 && 'todo')} disabled={saving} onClick={() => (missing.length ? expand(missing[0].key) : void save())}>
              {saving ? '保存中…' : missing.length ? `还有 ${missing.length} 行没填完` : `记下 ${rows.length} 笔`}
            </LkBtn>
          </div>
        )}
        dock={
          <AnimatePresence initial={false}>
            {padUp && cur && (
              <motion.div key="pad" initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={springSoft} style={{ overflow: 'hidden' }}>
                <LkKeypad
                  expr={cur.expr} onExpr={setExpr} onBad={shake} goLabel="收起" onGo={collapse}
                  side={{ label: '下一笔', run: () => next && expand(next.key), disabled: !next }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        }
      >
        <div className="lk lk-form space-y-2" data-testid="batch-form" {...typingBind}>
          {rows.map(r => {
            const lack = rowMissing(r);
            if (r.key !== open || !cur) {
              const s = summary(r, ledgerAccounts, today);
              return (
                <button key={r.key} type="button" data-batch-row={r.kind} className={cx('lk-card lk-s lk-li', lack && 'need')} onClick={() => expand(r.key)}>
                  <LkIc name={s.icon} tone={s.tint} />
                  <span className="mid">
                    <span className="t1">{s.title}</span>
                    <span className="t2 lk-tn">{s.sub}</span>
                    {lack && <span className="lk-lack"><LkIcon name="info" size={13} sw={2.2} />还差：{lack}</span>}
                  </span>
                  <span className={cx('am lk-tn', s.tone)}>{s.money}</span>
                </button>
              );
            }
            return (
              <motion.div
                key={r.key} ref={openRef} data-batch-row={cur.kind} className="lk-card lk-s open space-y-2.5"
                initial={{ opacity: 0.4 }} animate={{ opacity: 1 }} transition={{ duration: 0.18 }}
              >
                <div className="flex items-center justify-between gap-2">
                  <LkSeg items={DIRS} value={cur.kind === 'refund' ? 'expense' : cur.kind} onChange={setKind} label="这一笔是" />
                  <button type="button" className="lk-iconbtn" aria-label="删掉这一行" disabled={rows.length <= 1} onClick={remove}><LkIcon name="trash" size={19} /></button>
                </div>
                {(cur.kind === 'expense' || cur.kind === 'refund') && <LkCategories value={cur.type} onChange={type => update({ type, category: '' })} />}
                {cur.kind === 'income' && (
                  <LkChips
                    scroll label="来源" options={incomeSources} value={cur.incomeSource} onChange={incomeSource => update({ incomeSource })}
                    onAdd={v => void updateSettings({ ledgerIncomeSources: [...incomeSources, v] })} addLabel="新来源" addPlaceholder="如：稿费"
                  />
                )}
                {cur.kind === 'transfer' ? (
                  <>
                    <div className="lk-pair">
                      <LkMeta icon={from ? accountIcon(from) : 'wallet'} text={from?.name ?? '选转出账户'} need={!from} aria-label={`转出账户：${from?.name ?? '还没选'}`} onClick={() => setPicking('from')} />
                      <LkIcon name="arrow" size={18} />
                      <LkMeta icon={to ? accountIcon(to) : 'wallet'} text={to?.name ?? '选转入账户'} need={!to} aria-label={`转入账户：${to?.name ?? '还没选'}`} onClick={() => setPicking('to')} />
                    </div>
                    <div className="lk-metas"><LkMeta icon="cal" text={day.main} dim={day.sub} aria-label="日期" onClick={() => setPicking('day')} /></div>
                  </>
                ) : (
                  <div className="lk-metas">
                    <LkMeta icon={account ? accountIcon(account) : 'wallet'} text={account?.name ?? '不指定账户'} dim={account?.tail} aria-label={`账户：${account?.name ?? '不指定'}`} onClick={() => setPicking('main')} />
                    <LkMeta icon="cal" text={day.main} dim={day.sub} aria-label="日期" onClick={() => setPicking('day')} />
                    {cur.kind !== 'income' && <LkMeta icon="refund" text="退款" chevron={false} pressed={cur.kind === 'refund'} onClick={() => setKind(cur.kind === 'refund' ? 'expense' : 'refund')} />}
                  </div>
                )}
                <AmountBar expr={cur.expr} onExpr={setExpr} note={cur.note} onNote={note => update({ note })} $={$} on={padUp} onActivate={() => { stopTyping(); setPad(true); }} bad={bad} />
                {!padUp && !yielding && <LkBtn size="sm" onClick={collapse}>改好了</LkBtn>}
              </motion.div>
            );
          })}
          <button type="button" className="lk-linkrow lk-s ghost" onClick={addRow}><LkIcon name="plus" size={18} sw={2.2} />再加一行</button>
          {err && <p className="lk-err" role="alert">{err}</p>}
        </div>
      </SheetModal>

      <DayPicker
        open={picking === 'day' || picking === 'allDays'} onClose={() => setPicking(null)} today={today} marked={markedDays}
        value={picking === 'allDays' ? (rows.every(r => r.date === rows[0]?.date) ? rows[0]?.date ?? '' : '') : cur?.date ?? today}
        title={picking === 'allDays' ? '全部改到哪一天' : undefined} verb={picking === 'allDays' ? '都改到' : undefined}
        onPick={date => (picking === 'allDays' ? setRows(rs => rs.map(r => ({ ...r, date }))) : update({ date }))}
      />
      <AccountPop
        open={picking === 'main' || picking === 'from' || picking === 'to'} onClose={() => setPicking(null)}
        title={picking === 'from' ? '从哪个账户转出' : picking === 'to' ? '转到哪个账户' : cur?.kind === 'income' ? '收到哪个账户' : cur?.kind === 'refund' ? '退回哪个账户' : '从哪个账户付'}
        value={(picking === 'to' ? cur?.toChannel : cur?.channel) ?? ''}
        exclude={picking === 'from' ? cur?.toChannel || undefined : picking === 'to' ? cur?.channel || undefined : undefined}
        allowNone={picking === 'main'} onPick={name => update(picking === 'to' ? { toChannel: name } : { channel: name })} today={today} $={$}
      />
    </>
  );
}
