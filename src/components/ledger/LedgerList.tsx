/**
 * LedgerList — 记账页的「流水」（第 38 批 s 从 pages/Ledger 拆出来重画）。
 *
 * 搜索 / 按账户筛 / 导出一排，下面翻月，再下面一天一张卡：
 *   · 每行：彩色小方块 + 两行字 + 右边一列金额（支出墨色、进账绿、转账灰）；
 *   · 初始余额 / 对账这类「簿记行」不算收支，收成一行灰条，点开才展开；
 *   · 刚记下的那笔淡淡亮几秒；往左滑出「改 / 删」，删错了顶上 5 秒内能撤销。
 * 月份那行的支出按「算在哪个月」加（退款算回原来那笔的月份），和预算、统计一个口径。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { LedgerRow } from '@/components/ledger/LedgerRow';
import { AccountCard } from '@/components/ledger/ui/AccountPop';
import { LkIcon } from '@/components/ledger/ui/icons';

import { LkPop } from '@/components/ledger/ui/Pop';
import { showLkToast } from '@/components/ledger/ui/toast';
import { useRowSwipe } from '@/components/ledger/ui/useRowSwipe';
import { P3R } from '@/components/p3r/kit';
import { P5R, roughQuad, starPts } from '@/components/p5r/kit';
import { useUiChannel } from '@/ui/useUiChannel';
import { INCOME_META, catMeta, fmtMoney, roundMoney, shiftMonth, weekdayCN } from '@/utils/ledgerFormat';
import { nearDayName } from '@/utils/ledgerCalendar';
import { entryOrder, expenseOf, incomeOf, replayBalancesCached, sumExpense, sumIncome } from '@/utils/ledgerMath';
import { booksLabel, entryLine, groupByDay, refundedMonth, type DayGroup } from '@/utils/ledgerRow';
import { UNASSIGNED_LABEL, orderedAccounts } from '@/utils/ledgerAccounts';
import { buildLedgerCsv } from '@/utils/readableExport';
import { exportTextFile, isShareCancel } from '@/utils/native';
import type { LedgerEntry } from '@/types';

/** 搜索结果最多列这么多笔（再多就该换个更具体的词了） */
const SEARCH_LIMIT = 200;

/** 搜得到的字：备注、类目、账户、日期、金额，加上「收入 / 转账 / 对账 / 退款」这几个词 */
const haystack = (e: LedgerEntry): string => [
  e.note, e.category, e.channel, e.toChannel, e.date, String(e.amount),
  e.direction === 'expense' ? catMeta(e.type).label : '',
  e.direction === 'income' ? `收入 ${INCOME_META[e.incomeType ?? 'other'].label}` : '',
  e.direction === 'transfer' ? '转账 还款' : '',
  e.direction === 'adjust' ? '对账' : '',
  e.refund ? '退款 报销' : '',
].filter(Boolean).join(' ').toLowerCase();

export function LedgerList({ $, month, onMonth, query, onQuery, account, onAccount, freshSince, onOpen }: {
  $: string;
  /** 看的是哪个月 'YYYY-MM' */
  month: string;
  onMonth: (m: string) => void;
  query: string;
  onQuery: (q: string) => void;
  /** 只看哪个账户：'' = 全部；UNASSIGNED_LABEL = 没填账户的 */
  account: string;
  onAccount: (name: string) => void;
  /** 这一刻之后落的账算「刚记」（毫秒）；null = 没有要亮的 */
  freshSince: number | null;
  /** 点了一笔（页面决定是改还是删） */
  onOpen: (e: LedgerEntry) => void;
}) {
  const { ledgerEntries, ledgerAccounts, deleteLedgerEntry, restoreLedgerEntry } = useAppStore(useShallow(s => ({
    ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, deleteLedgerEntry: s.deleteLedgerEntry, restoreLedgerEntry: s.restoreLedgerEntry,
  })));
  const today = toLocalDateKey();
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState<string | null>(null); // 「导出」之后的一句回话
  const [openBooks, setOpenBooks] = useState<readonly string[]>([]);
  const swipe = useRowSwipe();

  const book = useMemo(() => replayBalancesCached(ledgerEntries, ledgerAccounts.map(a => a.name)), [ledgerEntries, ledgerAccounts]);
  const accounts = useMemo(() => orderedAccounts(ledgerAccounts), [ledgerAccounts]);
  // 日期降序、同日按落账时刻降序
  const sorted = useMemo(() => [...ledgerEntries].sort((a, b) => entryOrder(b, a)), [ledgerEntries]);

  const q = query.trim().toLowerCase();
  const searching = q !== '';
  /** 筛过账户（和搜索词）的整本账；翻月再从里面挑 */
  const hits = useMemo(() => {
    const want = account === UNASSIGNED_LABEL ? '' : account;
    const terms = q ? q.split(/\s+/) : [];
    return sorted.filter(e => {
      if (account && (e.channel ?? '') !== want && !(e.direction === 'transfer' && (e.toChannel ?? '') === want)) return false;
      if (!terms.length) return true;
      const hay = haystack(e);
      return terms.every(t => hay.includes(t));
    });
  }, [sorted, account, q]);
  /** 现在看得到的：搜索时跨月，否则是选中的那个月 */
  const visible = useMemo(() => (searching ? hits.slice(0, SEARCH_LIMIT) : hits.filter(e => e.date.slice(0, 7) === month)), [hits, searching, month]);
  const groups = useMemo(() => groupByDay(visible, ledgerEntries), [visible, ledgerEntries]);
  const sum = useMemo(() => {
    if (!searching) {
      const [from, to] = [`${month}-01`, `${month}-31`];
      return { exp: sumExpense(hits, from, to, ledgerEntries), inc: sumIncome(hits, from, to) };
    }
    let exp = 0; let inc = 0;
    for (const e of visible) { exp += expenseOf(e); inc += incomeOf(e); }
    return { exp: Math.max(0, roundMoney(exp)), inc: roundMoney(inc) };
  }, [searching, month, hits, visible, ledgerEntries]);

  const thisMonth = today.slice(0, 7);
  // 有未来日期的条目时允许翻到那个月（原来「下月」钮一律在当月停住，补记到下个月的账看不到）
  const lastMonth = useMemo(() => ledgerEntries.reduce((m, e) => (e.date.slice(0, 7) > m ? e.date.slice(0, 7) : m), thisMonth), [ledgerEntries, thisMonth]);
  const [y, m] = month.split('-').map(Number);

  // 换了月份 / 筛选：开着的那行合上，导出的回话也过时了
  useEffect(() => { swipe.close(); setNote(null); }, [month, account, q, swipe.close]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * 把现在看到的这些流水导出成 CSV：选中的那个月 / 搜出来的结果，账户筛着就只出那个账户的。
   * 整库、别的范围去「账号与数据 → 导出成表格 / 文档」。文件只落在用户自己选的地方（原生：分享面板；网页：下载）。
   */
  const exportVisible = async () => {
    if (!visible.length) return;
    const file = buildLedgerCsv({ entries: visible, today, range: searching ? { id: 'all' } : { id: 'month', from: `${month}-01`, to: `${month}-31` } });
    try {
      const link = await exportTextFile(file.filename, file.text, { mime: file.mime, title: '靛蓝色房间 · 记账流水' });
      if (link) {
        setNote(`已导出 ${file.count} 笔：${link.filename}`);
        // 下载已经交给浏览器了，过一会儿把这个临时地址收回
        window.setTimeout(() => URL.revokeObjectURL(link.url), 60_000);
      } else {
        setNote(null);
      }
    } catch (e) {
      // 在分享面板上点了取消不算失败
      if (!isShareCancel(e)) setNote(`导出失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // 行是 memo 的：回调的引用不能每次都换，不然翻一下抽屉整列重画
  const latest = useRef({ onOpen, accounts: ledgerAccounts });
  latest.current = { onOpen, accounts: ledgerAccounts };
  const openRow = useCallback((e: LedgerEntry) => { swipe.close(); latest.current.onOpen(e); }, [swipe.close]); // eslint-disable-line react-hooks/exhaustive-deps
  const removeRow = useCallback(async (e: LedgerEntry) => {
    swipe.close();
    // 对账那行删掉会让余额退回去：走页面那张说明清楚的确认框
    if (e.direction === 'adjust') { latest.current.onOpen(e); return; }
    const undo = await deleteLedgerEntry(e.id);
    if (!undo) return;
    const line = entryLine(e, { $, accounts: latest.current.accounts });
    showLkToast({ text: `已删除「${line.title}」${line.amount}`, icon: 'trash', action: { label: '撤销', run: () => restoreLedgerEntry(undo) } });
  }, [$, deleteLedgerEntry, restoreLedgerEntry, swipe.close]); // eslint-disable-line react-hooks/exhaustive-deps

  const isFresh = (e: LedgerEntry) => freshSince != null && new Date(e.createdAt).getTime() >= freshSince;
  const backTo = (e: LedgerEntry) => { const k = refundedMonth(e, ledgerEntries); return k ? `算回 ${Number(k.slice(5))} 月` : undefined; };

  const day = (g: DayGroup, i: number) => {
    const near = nearDayName(g.day, today);
    const showBooks = searching || g.books.length === 1 || openBooks.includes(g.day);
    const [gy, gm, gd] = g.day.split('-').map(Number);
    return (
      <motion.section
        key={g.day} aria-label={`${gm} 月 ${gd} 日`}
        initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.03 + Math.min(i, 7) * 0.045, type: 'spring', stiffness: 380, damping: 30 }}
      >
        <div className="lk-dayhead">
          <b className="lk-tn">{gy === Number(today.slice(0, 4)) ? '' : `${gy} 年 `}{gm} 月 {gd} 日</b>
          <span>{weekdayCN(g.day)}{near ? ` · ${near}` : ''}</span>
          <span className="sums lk-tn">
            {g.spent > 0 && <span>支 {$}{fmtMoney(g.spent)}</span>}
            {g.spent < 0 && <span>退 {$}{fmtMoney(g.spent)}</span>}
            {g.earned > 0 && <span>收 {$}{fmtMoney(g.earned)}</span>}
          </span>
        </div>
        <div className="lk-list lk-s"><div className="lk-rows">
          <AnimatePresence initial={false}>
            {[...g.rows, ...(showBooks ? g.books : [])].map(e => (
              <motion.div
                key={e.id} style={{ overflow: 'hidden' }}
                initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: searching ? 0 : 0.2 }}
              >
                <LedgerRow entry={e} $={$} book={book} fresh={isFresh(e)} tail={backTo(e)} onOpen={openRow} onEdit={openRow} onDelete={removeRow} />
              </motion.div>
            ))}
          </AnimatePresence>
          {!searching && g.books.length > 1 && (
            <button
              type="button" className="lk-li book fold" aria-expanded={showBooks}
              onClick={() => { swipe.close(); setOpenBooks(l => (l.includes(g.day) ? l.filter(d => d !== g.day) : [...l, g.day])); }}
            >
              <span className="lk-ic lk-s sm lk-k-book off"><LkIcon name="scale" size={17} /></span>
              <span className="mid"><span className="t1">{showBooks ? '收起这几条' : booksLabel(g.books)}<small>不算收支</small></span></span>
              <LkIcon name={showBooks ? 'up' : 'down'} size={16} sw={2.2} />
            </button>
          )}
        </div></div>
      </motion.section>
    );
  };

  return (
    <div className="lk lk-stage space-y-3.5" data-testid="ledger-list" {...swipe.bind}>
      {ledgerEntries.length > 0 && (
        <div className="lk-tools">
          <span className="lk-field lk-s sm">
            <LkIcon name="search" size={17} />
            <input data-plain type="search" value={query} onChange={e => onQuery(e.target.value)} placeholder="搜备注 / 类别 / 金额" aria-label="搜索流水" enterKeyHint="search" />
            {query && <button type="button" className="clear" aria-label="清空搜索" onClick={() => onQuery('')}><LkIcon name="x" size={16} /></button>}
          </span>
          <button type="button" className="lk-toolbtn lk-s" aria-haspopup="dialog" aria-label={`按账户筛选：${account || '全部账户'}`} onClick={() => setPicking(true)}>
            <span className="lk-cut">{account === UNASSIGNED_LABEL ? '没填账户的' : account || '全部账户'}</span><LkIcon name="down" size={14} sw={2.2} />
          </button>
          <button type="button" className="lk-toolbtn lk-s sq" disabled={!visible.length} aria-label="把现在看到的流水导出成 CSV" title="导出成 CSV" onClick={() => void exportVisible()}><LkIcon name="export" size={19} /></button>
        </div>
      )}
      {note && <p role="status" className="lk-fine text-center [overflow-wrap:anywhere]" data-testid="ledger-export-note">{note}</p>}

      {searching ? (
        <p className="lk-fine lk-tn text-center" data-testid="search-summary">
          找到 <b className="lk-strong">{visible.length}</b> 笔{visible.length >= SEARCH_LIMIT ? `（只列最近的 ${SEARCH_LIMIT} 笔）` : ''}
          {' · '}支出 <b className="lk-strong">{$}{fmtMoney(sum.exp)}</b>{sum.inc > 0 && <> · 收入 <b className="lk-strong">{$}{fmtMoney(sum.inc)}</b></>}
        </p>
      ) : (
        <div className="lk-mbar lk-s">
          <button type="button" className="nav lk-s" aria-label="上个月" onClick={() => onMonth(shiftMonth(month, -1))}><LkIcon name="left" size={19} sw={2.2} /></button>
          <div className="mid">
            <b className="lk-tn">{y} 年 {m} 月</b>
            <span className="lk-tn" data-testid="month-sum">支出 {$}{fmtMoney(sum.exp)}{sum.inc > 0 ? ` · 收入 ${$}${fmtMoney(sum.inc)}` : ''}</span>
          </div>
          <button type="button" className="nav lk-s" aria-label="下个月" disabled={month >= lastMonth} onClick={() => onMonth(shiftMonth(month, 1))}><LkIcon name="right" size={19} sw={2.2} /></button>
        </div>
      )}

      {groups.length === 0
        ? <EmptyList text={ledgerEntries.length === 0 ? '还没有记录，记一笔开始吧' : searching ? '没有对得上的流水' : account ? '这个月这个账户没有流水' : '这个月还没有记录'} />
        : groups.map(day)}

      <LkPop open={picking} onClose={() => setPicking(false)} title="看哪个账户的" testId="account-filter">
        <div className="lk-accts" role="group" aria-label="看哪个账户的">
          <button type="button" className="lk-acct lk-s hollow" aria-pressed={!account} onClick={() => { onAccount(''); setPicking(false); }}>
            <span className="grid w-[34px] place-items-center"><LkIcon name="wallet" size={18} /></span><span className="nm">全部账户</span>
          </button>
          {accounts.map(a => (
            <AccountCard key={a.id} a={a} balance={book.byAccount.get(a.name) ?? 0} $={$} today={today} pressed={account === a.name} onClick={() => { onAccount(a.name); setPicking(false); }} />
          ))}
          {book.hasUnassigned && (
            <button type="button" className="lk-acct lk-s hollow" aria-pressed={account === UNASSIGNED_LABEL} onClick={() => { onAccount(UNASSIGNED_LABEL); setPicking(false); }}>
              <span className="grid w-[34px] place-items-center"><LkIcon name="x" size={17} /></span><span className="nm">没填账户的</span>
            </button>
          )}
        </div>
      </LkPop>
    </div>
  );
}

/** 空着的时候：蓝 = 三枚错落的青三角，红 = 纸卡上一颗黑星，其余一个线条图标 */
function EmptyList({ text }: { text: string }) {
  const channel = useUiChannel();
  if (channel === 'p3') {
    return (
      <div className="flex flex-col items-center gap-4 py-10">
        <span aria-hidden className="flex flex-col items-start gap-1.5">
          <span className="h-0 w-0 border-y-[13px] border-y-transparent border-l-[20px]" style={{ borderLeftColor: 'rgba(var(--p3r-cyan-rgb,53,209,232),0.75)' }} />
          <span className="ml-5 h-0 w-0 border-y-[10px] border-y-transparent border-l-[16px]" style={{ borderLeftColor: 'rgba(127,216,238,0.75)' }} />
          <span className="ml-1 h-0 w-0 border-y-[7px] border-y-transparent border-l-[11px]" style={{ borderLeftColor: 'rgba(var(--p3r-cyan-rgb,53,209,232),0.45)' }} />
        </span>
        <span className="text-[15px] font-black" style={{ color: P3R.grey }}>{text}</span>
      </div>
    );
  }
  if (channel === 'p5') {
    return (
      <div className="relative px-4 py-9">
        <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: P5R.paper, clipPath: roughQuad(352, 8) }} />
        <div className="relative flex flex-col items-center gap-3">
          <span aria-hidden className="relative block h-14 w-14">
            <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full"><polygon points={starPts(50, 50, 46)} fill="#050505" /></svg>
            {/* 四周红芒（稿上空态星的签名件） */}
            <span className="absolute -left-2 top-1 h-2.5 w-1.5" style={{ background: P5R.red, transform: 'rotate(-28deg)' }} />
            <span className="absolute -right-2 top-2 h-2.5 w-1.5" style={{ background: P5R.red, transform: 'rotate(26deg)' }} />
            <span className="absolute -bottom-1 left-3 h-2 w-1.5" style={{ background: P5R.red, transform: 'rotate(14deg)' }} />
            <span className="absolute -bottom-1 right-3 h-2 w-1.5" style={{ background: P5R.red, transform: 'rotate(-16deg)' }} />
          </span>
          <span className="text-[14.5px] font-black" style={{ color: '#3a3831' }}>{text}</span>
        </div>
      </div>
    );
  }
  return <div className="lk-empty"><LkIcon name="receipt" size={32} sw={1.5} /><span>{text}</span></div>;
}
