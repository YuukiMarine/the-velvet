/**
 * Ledger — F5 记账页。
 *
 * 三层模型的 UI：
 *   · 流：一句话 / 拍小票 / 手动 → 可改的确认卡 → 落账；流水按日分组，点一行就能改；可搜索、按账户筛。
 *   · 存：账户（储蓄卡 / 钱包 / 现金 / 信用账户…）各自的余额，合起来是总余额；固定资产另算。
 *   · 纪律：本期预算（自然月或发薪日周期）；余额对账（每月 3 轮）。
 *
 * 第 38 批 k：页面只留各频道的外壳（页头 / 主卡 / 录入条 / 流水列表），表单和子页都拆到 components/ledger/：
 * EntrySheet（记一笔 / 改一笔）、BatchSheet（多笔）、AccountBoard（账户页）、AdjustSheet（对账）、BudgetSheet（预算）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useAppStore, toLocalDateKey } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { PageTitle } from '@/components/PageTitle';
import { BackButton } from '@/components/BackButton';
import { LedgerSavedModal } from '@/components/LedgerSavedModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { getAIConfig, getVisionAIConfig } from '@/utils/aiClient';
import { parseLedgerBatch, parseLedgerShot, type LedgerAIResult } from '@/utils/ledgerAI';
import { readAsDataUrl, downscaleDataUrl } from '@/utils/imageCrop';
import { SegmentTabs } from '@/components/SegmentTabs';
import { LedgerStats } from '@/components/ledger/LedgerStats';
import { AssetBoard } from '@/components/ledger/AssetBoard';
import { AccountBoard } from '@/components/ledger/AccountBoard';
import { EntrySheet, type EntryRequest, type EntryDone } from '@/components/ledger/EntrySheet';
import { BatchSheet, type BatchRequest } from '@/components/ledger/BatchSheet';
import { AdjustSheet } from '@/components/ledger/AdjustSheet';
import { BudgetSheet, type BudgetRecap } from '@/components/ledger/BudgetSheet';
import { LedgerRow } from '@/components/ledger/LedgerRow';
import { Donut } from '@/components/ledger/Donut';
import { useUiChannel } from '@/ui/useUiChannel';
import { P3R, P3RPage, GhostWords, P3PageHeader, slantClip } from '@/components/p3r/kit';
import { P5R, P5_FONT, roughQuad, roughSlant, starPts, P5Collage, P5SubBar, P5Star, P5Dots, P5Slab, P5RPage } from '@/components/p5r/kit';
import { catMeta, INCOME_META, sym, fmtMoney, fmtSigned, roundMoney, shiftMonth, weekdayCN, monthLabel, ledgerDateLabel, ledgerCycle, cycleRangeForKey } from '@/utils/ledgerFormat';
import { entryOrder, expenseOf, incomeOf, periodRecap, replayBalancesCached } from '@/utils/ledgerMath';
import { UNASSIGNED_LABEL, accountLabel, orderedAccounts } from '@/utils/ledgerAccounts';
import { buildLedgerCsv } from '@/utils/readableExport';
import { exportTextFile, isShareCancel } from '@/utils/native';
import type { LedgerEntry } from '@/types';
import { P4Flower } from '@/ui/p4Kit';

/** 搜索结果最多列这么多笔（再多就该换个更具体的词了） */
const SEARCH_LIMIT = 200;

// ── 入场动效（明显有设计感：错落 + 弹性上浮 / 主卡缩放） ──
const riseIn = (i: number) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: 0.03 + i * 0.06, type: 'spring' as const, stiffness: 380, damping: 30 },
});
const popIn = (i: number) => ({
  initial: { opacity: 0, scale: 0.93, y: 14 },
  animate: { opacity: 1, scale: 1, y: 0 },
  transition: { delay: 0.03 + i * 0.06, type: 'spring' as const, stiffness: 300, damping: 22 },
});

// ── 页面 ──────────────────────────────────────────────────

export const Ledger = () => {
  const isP4 = useUiChannel() === 'p4';
  const {
    settings, ledgerEntries, ledgerAccounts, ledgerLoaded, setCurrentPage, deleteLedgerEntry, ensureLedgerAccounts, loadLedger,
    getTotalBalance, getPeriodExpense, getPeriodIncome, getBudget, getSavings, claimLedgerBudgetBonus, claimLedgerChallengeBonus,
  } = useAppStore(useShallow(s => ({
    settings: s.settings, ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, ledgerLoaded: s.ledgerLoaded,
    setCurrentPage: s.setCurrentPage, deleteLedgerEntry: s.deleteLedgerEntry, ensureLedgerAccounts: s.ensureLedgerAccounts, loadLedger: s.loadLedger,
    getTotalBalance: s.getTotalBalance, getPeriodExpense: s.getPeriodExpense, getPeriodIncome: s.getPeriodIncome, getBudget: s.getBudget,
    getSavings: s.getSavings, claimLedgerBudgetBonus: s.claimLedgerBudgetBonus, claimLedgerChallengeBonus: s.claimLedgerChallengeBonus,
  })));

  const currency = settings.currency ?? 'CNY';
  const $ = sym(currency);

  const total = getTotalBalance();
  // 当前周期：日历月（默认），或开启「发薪日周期」后按 ledgerResetDay 切分（M4）
  const todayKey = toLocalDateKey();
  const cycle = useMemo(
    () => ledgerCycle(settings.ledgerPayCycleEnabled === true, settings.ledgerResetDay ?? 1, todayKey),
    [settings.ledgerPayCycleEnabled, settings.ledgerResetDay, todayKey],
  );
  // 发薪日周期下一期不是一个自然月：页面上的「本月…」跟着改口叫「本期…」
  const per = cycle.payCycle ? '本期' : '本月';
  const monthExpense = getPeriodExpense(cycle.key);
  const savings = getSavings();
  const budget = getBudget(cycle.key);
  const hasBudget = budget?.monthlyLimit != null;
  const lim = budget?.monthlyLimit ?? 0;
  const budgetLeft = roundMoney(lim - monthExpense);
  const over = hasBudget && budgetLeft < 0;
  const remainingRatio = hasBudget && lim > 0 ? budgetLeft / lim : 1;
  const ringColor = !hasBudget ? '#cbd5e1' : over ? '#ef4444' : remainingRatio <= 0.2 ? '#f59e0b' : '#10b981';
  const cdt = (k: string) => { const [yy, mm, dd] = k.split('-').map(Number); return new Date(yy, mm - 1, dd); };
  const daysLeft = Math.max(1, Math.round((cdt(cycle.end).getTime() - cdt(todayKey < cycle.end ? todayKey : cycle.end).getTime()) / 86400000) + 1);
  // 今日还可花（第 13 轮 2.5）=（预算 − 今天之前已花）/ 剩余天数（含今天）− 今天已花，可为负（今日已超）。
  // 原来是 (预算 − 本期已花) / 剩余天数：今天花 80 只减 80/剩余天数，显示的其实是「剩下每天的平均额度」。
  // 未来日期的条目不算「已花」；「本月预算剩」（budgetLeft）照旧含全部本期条目。
  // 第 38 批 k：金额走 expenseOf——退款冲减（今天退回来的钱今天又能花），转账 / 对账不算花。
  const { spentBeforeToday, spentToday } = useMemo(() => {
    let before = 0, today = 0;
    for (const e of ledgerEntries) {
      if (e.direction !== 'expense' || e.date < cycle.start || e.date > cycle.end) continue;
      if (e.date < todayKey) before += expenseOf(e);
      else if (e.date === todayKey) today += expenseOf(e);
    }
    return { spentBeforeToday: roundMoney(Math.max(0, before)), spentToday: roundMoney(today) };
  }, [ledgerEntries, cycle.start, cycle.end, todayKey]);
  const todayAllowanceBase = roundMoney(lim - spentBeforeToday);
  const todayLeft = hasBudget && todayAllowanceBase > 0 ? roundMoney(todayAllowanceBase / daysLeft - spentToday) : 0;
  const todayOver = hasBudget && todayAllowanceBase > 0 && todayLeft < 0;
  // 开局引导：无任何流水时先提示设初始余额（避免首笔变负）。三表读完前不判（否则启动早到的人会看到引导一闪）
  const needsSetup = ledgerLoaded && ledgerEntries.length === 0;

  // 月余额（默认显示）= 本周期预算 − 本周期已花（流动资金，下期重算）
  const monthBalance = budgetLeft;
  // 总余额资金构成（两段精确等于总余额）：本期支出先扣「本期收入」，花光再扣「结转」
  const monthIncome = getPeriodIncome(cycle.key);
  const opening = total - monthIncome + monthExpense;     // 结转：本期之前带进来的钱（对账校准的差额也在这里）
  const fundIncome = Math.max(0, monthIncome - monthExpense);                  // 收入剩余（先扣）
  const fundCarried = Math.max(0, opening - Math.max(0, monthExpense - monthIncome)); // 结转（后扣）
  const fundBase = total + monthExpense;                 // 进度环满刻度（= 结转 + 本期收入；空缺 = 本期已花）

  const [balanceView, setBalanceView] = useState<'month' | 'total'>('month');
  // P3R（蓝频道）：p3-ledger-reference-v2 形态
  const p3 = useUiChannel() === 'p3';
  const [nlText, setNlText] = useState('');
  const [nlBusy, setNlBusy] = useState(false);
  // 拍照记账（FS3.2）：隐藏 file input 承接相机/相册，结果一律进确认卡
  const shotInputRef = useRef<HTMLInputElement>(null);
  const [shotBusy, setShotBusy] = useState(false);
  const [shotHint, setShotHint] = useState<string | null>(null);
  // 记一笔 / 改一笔 / 记退款：每次给 EntrySheet 一个新的请求对象
  const [entryReq, setEntryReq] = useState<EntryRequest | null>(null);
  const [batchReq, setBatchReq] = useState<BatchRequest | null>(null);
  const [budgetMode, setBudgetMode] = useState<null | 'edit' | 'newCycle'>(null);
  const [recap, setRecap] = useState<BudgetRecap | null>(null);
  // 落账庆祝：存摘要文案；非空即弹（复用各频道「今日完成」演出，换标题）
  const [savedNote, setSavedNote] = useState<string | null>(null);
  // 对账：null = 关着；only = 只对这一个账户（从账户详情进来）
  const [adjust, setAdjust] = useState<null | { only?: string }>(null);
  // 对账那一行不能改，只能删（删 = 这次校准作废）
  const [deleteTarget, setDeleteTarget] = useState<LedgerEntry | null>(null);
  const [mode, setMode] = useState<'ledger' | 'accounts' | 'assets'>('ledger');
  const [view, setView] = useState<'list' | 'stats'>('list');
  const [listMonth, setListMonth] = useState(() => toLocalDateKey().slice(0, 7)); // 流水筛选月份
  const [query, setQuery] = useState('');                 // 流水搜索
  const [exportNote, setExportNote] = useState<string | null>(null); // 「导出」之后的一句回话
  const [accountFilter, setAccountFilter] = useState(''); // '' = 全部；UNASSIGNED_LABEL = 没填账户的

  // 账户表和流水对齐（旧「渠道」搬家 / 补登记）。读账时已经跑过一次；这里兜「读账之后才打开记账开关」的情况。
  // 账本还没读（开机尾巴在它前面的哪一步断了）：这里补读一次，别让这一页整场会话都停在「还在读取」
  useEffect(() => {
    if (ledgerLoaded) void ensureLedgerAccounts().catch(() => { /* 没对齐也不挡记账：余额照样算得出来 */ });
    else void loadLedger().catch(() => { /* 读不出来就保持「还在读取」，不给错的数 */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerLoaded]);

  // 余额账本：对账那一行显示的差额从这里取（对完账再补记更早的账，差额会跟着变）
  const book = useMemo(() => replayBalancesCached(ledgerEntries, ledgerAccounts.map(a => a.name)), [ledgerEntries, ledgerAccounts]);
  const filterAccounts = useMemo(() => orderedAccounts(ledgerAccounts), [ledgerAccounts]);

  // 流水：日期降序、同日按落账时刻降序
  const sortedEntries = useMemo(() => [...ledgerEntries].sort((a, b) => entryOrder(b, a)), [ledgerEntries]);

  const q = query.trim().toLowerCase();
  const searching = q !== '';
  // 当前看到的流水：搜索时跨月（最多 SEARCH_LIMIT 笔），否则是选中的那个月；都可以再按账户筛
  const visible = useMemo(() => {
    const want = accountFilter === UNASSIGNED_LABEL ? '' : accountFilter;
    const terms = q ? q.split(/\s+/) : [];
    const hit = (e: LedgerEntry) => {
      if (accountFilter && (e.channel ?? '') !== want && !(e.direction === 'transfer' && (e.toChannel ?? '') === want)) return false;
      if (!terms.length) return true;
      const hay = [
        e.note, e.category, e.channel, e.toChannel, e.date, String(e.amount),
        e.direction === 'expense' ? catMeta(e.type).label : '',
        e.direction === 'income' ? `收入 ${INCOME_META[e.incomeType ?? 'other'].label}` : '',
        e.direction === 'transfer' ? '转账 还款' : '',
        e.direction === 'adjust' ? '对账' : '',
        e.refund ? '退款 报销' : '',
      ].filter(Boolean).join(' ').toLowerCase();
      return terms.every(t => hay.includes(t));
    };
    const base = sortedEntries.filter(hit);
    return searching ? base.slice(0, SEARCH_LIMIT) : base.filter(e => e.date.slice(0, 7) === listMonth);
  }, [sortedEntries, accountFilter, q, searching, listMonth]);

  // 按日分组 + 小结（支出已冲减退款；转账 / 对账不算）
  const monthGrouped = useMemo(() => {
    const map = new Map<string, LedgerEntry[]>();
    for (const e of visible) {
      const arr = map.get(e.date) ?? [];
      arr.push(e);
      map.set(e.date, arr);
    }
    return [...map.entries()];
  }, [visible]);
  const monthSum = useMemo(() => {
    let exp = 0, inc = 0;
    for (const e of visible) { exp += expenseOf(e); inc += incomeOf(e); }
    return { exp: Math.max(0, roundMoney(exp)), inc: roundMoney(inc) };
  }, [visible]);
  const curMonth = toLocalDateKey().slice(0, 7);
  // 第 13 轮 P1 #6：有未来日期的条目时允许翻到那个月（原来「下月」钮一律在当月停住，补记到下个月的账看不到）
  const maxListMonth = useMemo(() => ledgerEntries.reduce((m, e) => (e.date.slice(0, 7) > m ? e.date.slice(0, 7) : m), curMonth), [ledgerEntries, curMonth]);
  /** 列表空着时写什么（一条流水都没有时各频道有自己的开场白，这里不管） */
  const emptyText = searching ? '没有对得上的流水' : accountFilter ? '这个月这个账户没有流水' : '这个月还没有记录';

  /**
   * 把现在看到的这些流水导出成 CSV（第 38 批 o）：选中的那个月 / 搜出来的结果，账户筛着就只出那个账户的。
   * 整库、别的范围去「账号与数据 → 导出成表格 / 文档」。文件只落在用户自己选的地方（原生：分享面板；网页：下载）。
   */
  const exportVisible = async () => {
    if (!visible.length) return;
    const file = buildLedgerCsv({
      entries: visible, today: toLocalDateKey(),
      range: searching ? { id: 'all' } : { id: 'month', from: `${listMonth}-01`, to: `${listMonth}-31` },
    });
    try {
      const link = await exportTextFile(file.filename, file.text, { mime: file.mime, title: '靛蓝色房间 · 记账流水' });
      if (link) {
        setExportNote(`已导出 ${file.count} 笔：${link.filename}`);
        // 下载已经交给浏览器了，过一会儿把这个临时地址收回
        window.setTimeout(() => URL.revokeObjectURL(link.url), 60_000);
      } else {
        setExportNote(null);
      }
    } catch (e) {
      // 在分享面板上点了取消不算失败
      if (!isShareCancel(e)) setExportNote(`导出失败：${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // 近 9 日支出（p3 预算卡左侧梯级从纯装饰改为迷你日耗图）：宽 ∝ 当日支出
  const last9 = useMemo(() => {
    const days: { key: string; spent: number }[] = [];
    for (let i = 8; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      days.push({ key: toLocalDateKey(d), spent: 0 });
    }
    const idx = new Map(days.map((d, i) => [d.key, i]));
    for (const e of ledgerEntries) {
      if (e.direction !== 'expense') continue;
      const i = idx.get(e.date);
      if (i != null) days[i].spent += expenseOf(e);
    }
    for (const d of days) d.spent = Math.max(0, d.spent); // 退款比花的多的那天按 0 画
    const max = Math.max(1, ...days.map(d => d.spent));
    const avg = days.reduce((s2, d) => s2 + d.spent, 0) / 9;
    return { days, max, avg };
    // todayKey 进依赖：跨午夜后窗口要往前挪一天（第 13 轮 P1 #10）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerEntries, todayKey]);

  // 当前预算周期 id = cycle.key（日历月或发薪日周期）；进入新周期且未确认时弹「规划窗」。
  // 第 38 批 k：弹之前先把上一期的月末奖励结了，结果带进规划窗的「上期回顾」——
  // 以前要自己去「统计 → 让伊戈尔结算」翻到上个月才发，预算窗里却写着「次月结算 +10 SP」。
  const cycleChecked = useRef(false);
  useEffect(() => {
    if (!ledgerLoaded || cycleChecked.current) return; // 三表还没读完：别按「0 条流水」误判成新用户（记账数据在首屏之后才读）
    cycleChecked.current = true;
    if (settings.ledgerEnabled === false || ledgerEntries.length === 0) return; // 新用户走开局引导
    if (settings.ledgerCycleConfirmed === cycle.key) return;
    void (async () => {
      const payCycle = settings.ledgerPayCycleEnabled === true && (settings.ledgerResetDay ?? 1) > 1;
      const prevKey = shiftMonth(cycle.key, -1);
      const [ps, pe] = cycleRangeForKey(payCycle, settings.ledgerResetDay ?? 1, prevKey);
      const base = periodRecap(ledgerEntries, ps, pe, getBudget(prevKey));
      let next: BudgetRecap | null = null;
      if (base.days > 0 || base.budget != null) {
        try {
          await claimLedgerBudgetBonus(prevKey);
          await claimLedgerChallengeBonus(prevKey);
        } catch { /* 奖励没发成不挡规划窗；之后在「统计 → 结算」里还能再领 */ }
        const s2 = useAppStore.getState().settings;
        const md = (k: string) => { const [, m, d] = k.split('-'); return `${Number(m)}/${Number(d)}`; };
        next = {
          ...base,
          label: payCycle ? `${md(ps)} – ${md(pe)}` : monthLabel(prevKey),
          budgetBonus: (s2.ledgerBudgetBonusMonths ?? []).includes(prevKey),
          challengeBonus: (s2.ledgerChallengeWonMonths ?? []).includes(prevKey),
        };
      }
      setRecap(next);
      setBudgetMode('newCycle');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerLoaded]);

  /** 解析结果 → 确认卡：两笔以上进批量卡，否则进单笔卡（一笔都没读出来 = 手动填，把原话放进备注） */
  const present = (results: LedgerAIResult[], source: 'manual' | 'ai', fallbackNote?: string) => {
    if (results.length >= 2) setBatchReq({ rows: results, source });
    else if (results[0]) setEntryReq({ kind: 'new', parsed: results[0], source });
    else setEntryReq({ kind: 'new', note: fallbackNote });
  };

  const handleNL = async () => {
    const text = nlText.trim();
    if (!text || nlBusy) return;
    setNlBusy(true);
    try {
      const source: 'manual' | 'ai' = getAIConfig(settings) ? 'ai' : 'manual';
      // 账户表只在本机用来对名字，不发给模型（见 utils/ledgerAI）
      present(await parseLedgerBatch(text, settings, ledgerAccounts), source, text);
    } finally {
      setNlBusy(false);
    }
  };

  /** 合并后的唯一入口：有字走解析，空着直接开手动表单 */
  const handleEntry = () => {
    if (nlBusy) return;
    if (nlText.trim()) void handleNL();
    else setEntryReq({ kind: 'new' });
  };

  /**
   * 拍照记账（FS3.2）：选/拍一张 → 降采样 → 三级降级链解析 → 走与文字录入相同的确认流。
   * 红线照旧：GUI 是主体，这只是又一个入口；结果一律进确认卡，不直接落库。
   */
  const handleShot = async (file: File) => {
    if (shotBusy) return;
    setShotBusy(true);
    setShotHint(null);
    try {
      const raw = await readAsDataUrl(file);
      const dataUrl = await downscaleDataUrl(raw);
      const { results, via, ocrText } = await parseLedgerShot(dataUrl, settings, ledgerAccounts);
      if (results.length >= 2) {
        present(results, 'ai');
        setShotHint(via === 'vision' ? '看图读出多笔，核对一下' : '本机识字读出多笔，核对一下');
      } else if (results.length === 1) {
        present(results, 'ai');
        setShotHint(via === 'vision' ? '看图读的，核对一下金额' : '本机识字读的，核对一下金额');
      } else if (ocrText) {
        // 认出了字但没读出金额：把原文塞回输入框，用户改两下再点「记一笔」
        setNlText(ocrText.slice(0, 80));
        setShotHint('认出了字但没读出金额——已填进输入框，改完点「记一笔」');
      } else {
        setEntryReq({ kind: 'new' });
        setShotHint(
          getVisionAIConfig(settings)
            ? '这张没读出来，手动填吧'
            : '还没配「视觉」模型，本机也没有离线识字（需原生 App）——先手动填',
        );
      }
    } catch {
      setShotHint('图片读取失败，换一张试试');
    } finally {
      setShotBusy(false);
    }
  };

  /** 点流水里的一行：支出 / 收入 / 转账打开来改；对账只能删 */
  const openEntry = (e: LedgerEntry) => {
    if (e.direction === 'adjust') setDeleteTarget(e);
    else setEntryReq({ kind: 'edit', entry: e });
  };
  const onEntryDone = (r: EntryDone) => {
    setEntryReq(null);
    if (r.kind === 'create') { setNlText(''); setSavedNote(r.summary); }
    // 跳到这笔所在的月，确保看得见（搜索中 / 不在记账页签时不动）
    if (r.kind !== 'delete' && !searching) setListMonth(r.date.slice(0, 7));
  };

  const p5 = useUiChannel() === 'p5';
  /** 红主题：流水 / 统计 / 账户 / 资产这几块直接排在黑舞台上，灰字和虚线描边要翻成纸色才读得出来（纸卡里面的照旧） */
  const stageCls = p5 ? 'p5-onink p5-ledgerstage' : '';

  return (
    <P3RPage active={p3}>
    <P5RPage active={p5}>
    <motion.div
      initial={false} exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className={`ledger-page relative max-w-2xl mx-auto pb-8 ${isP4 ? 'p4-reskin' : ''} ${p5 ? 'p5-reskin' : ''}`}
    >
      {p5 && (
        <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-6 h-[200px]" style={{ zIndex: -1 }}>
          <P5Slab color={P5R.red} seed={261} rot={9} style={{ right: -60, top: -24, width: 240, height: 150 }} />
          <P5Star size={26} fill={P5R.red} rot={-10} className="absolute" style={{ right: 30, top: 120 }} />
          <P5Dots className="absolute" style={{ left: 0, top: 60, width: 70, height: 90 }} color="#4a4741" />
        </div>
      )}
      {/* 页头：P4 = 衬线特大 + LEDGER SHOW 橙眉标（p4-ledger-reference-v2）；
          p3 = 大黑斜体 + 左上双青片装饰（p3-ledger 设计稿） */}
      {p5 ? (
        <motion.div {...riseIn(0)} className="flex items-start gap-2 pt-1">
          <button
            type="button"
            onClick={() => setCurrentPage('menu')}
            aria-label="返回"
            className="relative mt-2 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c00008]"
            style={{ background: P5R.paper, border: '2.5px solid #050505', boxShadow: '3px 3px 0 #000000', clipPath: 'polygon(2px 1px, calc(100% - 1px) 3px, calc(100% - 3px) calc(100% - 1px), 1px calc(100% - 3px))' }}
          >
            <span aria-hidden className="h-0 w-0 border-y-[7px] border-y-transparent border-r-[11px]" style={{ borderRightColor: '#050505' }} />
          </button>
          <div className="min-w-0">
            <P5Collage
              size={30}
              tiles={[
                { ch: '心', bg: P5R.paper, fg: P5R.red, scale: 1.06, rot: -4, dy: 0 },
                { ch: '相', bg: '#9b9791', fg: P5R.ink, rot: 3, dy: 6 },
                { ch: '记', bg: P5R.red, fg: P5R.ink, rot: -2, dy: 2 },
                { ch: '账', bg: P5R.paper, fg: P5R.ink, rot: 2.5, dy: 8 },
              ]}
            />
            <div className="mt-2 pl-9">
              <P5SubBar segs={[{ t: 'LEDGER' }]} star={false} rot={-1.2} className="!px-2.5 !py-0.5" />
            </div>
          </div>
        </motion.div>
      ) : isP4 ? (
        <motion.div {...riseIn(0)} className="flex items-start gap-2">
          <BackButton onClick={() => setCurrentPage('menu')} className="mt-3 -ml-1" />
          <div>
            <h1
              className="text-[42px] font-black leading-[1.05] tracking-tight text-[#131313]"
              style={{ fontFamily: 'var(--p4-display-font, serif)' }}
            >
              心相记账
            </h1>
            <div className="mt-0.5 text-xs font-black tracking-[0.22em] text-[var(--p4-orange,#f9a11b)]">LEDGER SHOW</div>
          </div>
        </motion.div>
      ) : p3 ? (
        <motion.div {...riseIn(0)} className="relative">
          <span aria-hidden className="absolute left-[2px] top-[34px] flex gap-1">
            <span className="h-[11px] w-[15px]" style={{ background: P3R.blue, clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />
            <span className="h-[11px] w-[12px]" style={{ background: '#9adcee', clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />
          </span>
          <P3PageHeader ticks title="记账" onBack={() => setCurrentPage('menu')} className="pt-2" />
        </motion.div>
      ) : (
      <motion.div {...riseIn(0)} className="flex items-start justify-between gap-3">
        <BackButton onClick={() => setCurrentPage('menu')} className="mt-1 -ml-1" />
        <div className="flex-1">
          <PageTitle title="记账" en="Ledger" enOffset={{ right: -20 }} />
        </div>
      </motion.div>
      )}

      {/* 顶层：记账 / 账户 / 资产（平级） */}
      <motion.div {...riseIn(1)} className="mt-4">
        <SegmentTabs
          items={[{ key: 'ledger', label: '记账' }, { key: 'accounts', label: '账户' }, { key: 'assets', label: '资产' }]}
          value={mode}
          onChange={setMode}
          layoutId="ledger-mode"
        />
      </motion.div>

      {mode === 'ledger' && (
        <>
      {/* 开局引导：无流水时先设初始余额（避免首笔变负）
          p3（设计稿）：浅青斜条 + ⚠ + 蓝粗标题 + 右缘青三角 */}
      {needsSetup && (
        p5 ? (
          /* p5-ledger 稿：纸卡 + 红星 + 红标题 + 右缘 › */
          <motion.button
            onClick={() => setAdjust({})}
            whileTap={{ x: 2, y: 3 }}
            className="relative mt-4 block w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c00008]"
          >
            <span aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: 'translate(4px,5px)', background: '#050505', clipPath: roughQuad(311, 7) }} />
            <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: '#050505', clipPath: roughQuad(312, 6) }} />
            <span aria-hidden className="pointer-events-none absolute inset-[3px]" style={{ background: P5R.paper, clipPath: roughQuad(313, 4) }} />
            <span className="relative flex items-center gap-3 px-4 py-3">
              <P5Star size={30} fill={P5R.red} className="shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-black" style={{ color: P5R.red, fontFamily: P5_FONT }}>先设置你当前的余额</span>
                <span className="mt-0.5 block text-[12px] font-bold leading-snug" style={{ color: '#050505' }}>告诉我你现在大概有多少钱，记账才准——之后随时可「对账」修正。</span>
              </span>
              <span aria-hidden className="shrink-0 text-xl font-black" style={{ color: '#050505' }}>›</span>
            </span>
          </motion.button>
        ) : isP4 ? (
          /* p4：奶油话泡（左下小尾巴），橙色标题黑正文 */
          <button
            onClick={() => setAdjust({})}
            className="relative mt-4 w-full px-5 py-3.5 text-left active:scale-[0.99] transition"
            style={{ background: 'var(--ui-paper)', borderRadius: 22 }}
          >
            <div className="text-sm font-black text-[var(--p4-orange,#f9a11b)]">👋 先设置你当前的余额</div>
            <div className="mt-0.5 text-xs font-semibold text-[#131313]/80">告诉我你现在大概有多少钱，记账才准——之后随时可「对账」修正。</div>
            <span
              aria-hidden
              className="absolute -bottom-2 left-10 h-5 w-5"
              style={{ background: 'var(--ui-paper)', clipPath: 'polygon(0 0, 100% 0, 30% 100%)' }}
            />
          </button>
        ) : p3 ? (
          <button
            onClick={() => setAdjust({})}
            className="relative mt-4 w-full px-4 py-3 text-left transition active:scale-[0.99]"
            style={{ clipPath: slantClip(12), background: P3R.cyanPale }}
          >
            <div className="flex items-center gap-2 text-[14px] font-black" style={{ color: P3R.blue }}>
              <span aria-hidden>⚠️</span> 先设置你当前的余额
            </div>
            <div className="mt-0.5 pl-6 text-[12px] font-semibold" style={{ color: P3R.ink }}>告诉我你现在大概有多少钱，记账才准——之后随时可「对账」修正。</div>
            <span aria-hidden className="absolute right-2 top-1/2 h-4 w-5 -translate-y-1/2" style={{ background: 'rgba(53,209,232,0.9)', clipPath: 'polygon(0 100%, 100% 0, 100% 100%)' }} />
          </button>
        ) : (
        <button
          onClick={() => setAdjust({})}
          className="mt-4 w-full rounded-2xl border-2 border-dashed border-primary/40 bg-primary/5 px-4 py-3 text-left active:scale-[0.99] transition"
        >
          <div className="text-sm font-bold text-primary">👋 先设置你当前的余额</div>
          <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">告诉我你现在大概有多少钱，记账才准——之后随时可「对账」修正。</div>
        </button>
        )
      )}

      {/* 总余额 + 预算环（环显示本月预算「剩余」，花钱往下消耗）。
          P4：卡壳退役 —— 向日葵舞台（橙花瓣环 + 放射短线）直压黄底；
          p3：白大斜卡 + 左侧青斜纹梯级 + 超大蓝斜体金额 + 分割线（点数字切换月/总视图）。 */}
      {p5 ? (
        /* ── p5-ledger-reference-v2 1:1：红爆炸底 + 黑环纸星仪表 ── */
        <motion.section {...popIn(2)} className="relative mt-5 pb-1">
          {/* 红爆炸底衢（撑满通栏，尖刺边缘）+ 黑碎片 */}
          <div aria-hidden className="pointer-events-none absolute -inset-x-5 -top-3 bottom-14" style={{ zIndex: -1 }}>
            <span className="absolute inset-0" style={{ background: P5R.red, clipPath: 'polygon(0 12%, 13% 3%, 27% 14%, 44% 0, 58% 12%, 74% 2%, 88% 15%, 100% 6%, 96% 47%, 100% 88%, 84% 79%, 70% 96%, 55% 84%, 40% 100%, 24% 83%, 9% 95%, 3% 52%)' }} />
            <span className="absolute" style={{ left: 0, top: '18%', width: 120, height: 150, background: '#050505', clipPath: 'polygon(0 6%, 62% 0, 100% 44%, 48% 100%, 0 78%)' }} />
            <span className="absolute" style={{ right: 0, bottom: '6%', width: 130, height: 120, background: '#050505', clipPath: 'polygon(24% 0, 100% 14%, 100% 100%, 0 86%)' }} />
          </div>

          {/* 仪表：纸环带 + 黑盘 + 红进度弧 + 纸星 */}
          <div className="relative mx-auto w-[262px]">
            <svg viewBox="0 0 240 240" className="w-full" aria-hidden>
              <circle cx="120" cy="120" r="106" fill="#050505" />
              <circle cx="120" cy="120" r="101" fill="none" stroke={P5R.paper} strokeWidth="9" />
              {hasBudget && (
                <motion.circle
                  cx="120" cy="120" r="101" fill="none" stroke={over ? '#8e0000' : P5R.red} strokeWidth="9"
                  strokeLinecap="butt" transform="rotate(-90 120 120)"
                  initial={{ strokeDasharray: `0 ${2 * Math.PI * 101}` }}
                  animate={{ strokeDasharray: `${Math.max(0, Math.min(1, lim > 0 ? monthExpense / lim : 0)) * 2 * Math.PI * 101} ${2 * Math.PI * 101}` }}
                  transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                />
              )}
              <circle cx="120" cy="120" r="92" fill="#050505" />
              <polygon points={starPts(120, 126, 84)} fill={P5R.paper} />
            </svg>
            {/* 星心数值（点击切月/总余额） */}
            <button
              type="button"
              onClick={() => setBalanceView(v => (v === 'month' ? 'total' : 'month'))}
              aria-label={balanceView === 'month' ? '切换到总余额' : '切换到月余额'}
              className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center pt-3 focus-visible:outline-none"
            >
              <span className="text-[13px] font-black leading-none" style={{ color: '#050505', fontFamily: P5_FONT }}>
                {balanceView === 'month' ? (hasBudget ? '月余额' : `${per}已花`) : '总余额'}
              </span>
              <span className="mt-1 text-[40px] font-black leading-none tabular-nums" style={{ color: P5R.redHot, fontFamily: P5_FONT }}>
                {balanceView === 'month'
                  ? (hasBudget ? fmtSigned(monthBalance, $) : `${$}${fmtMoney(monthExpense)}`)
                  : fmtSigned(total, $)}
              </span>
              <span className="mt-1 text-[12px] font-black leading-none" style={{ color: '#050505' }}>
                {balanceView === 'month' ? (hasBudget ? `预算 ${$}${fmtMoney(lim)}` : '未设预算') : `∇ 点击看${per}`}
              </span>
            </button>
            {/* 左黑星 / 右红星（纸描边，稿上的两颗卫星） */}
            <P5Star size={54} fill="#050505" ring2={P5R.paper} rot={-14} className="pointer-events-none absolute -left-9 top-8" />
            <P5Star size={72} fill={P5R.red} ring2={P5R.paper} rot={12} className="pointer-events-none absolute -right-11 bottom-6" />
          </div>

          {cycle.payCycle && (
            <div className="relative mt-2 text-center text-[11px] font-black" style={{ color: P5R.white }}>本周期 {cycle.label}</div>
          )}
          <div className="relative mt-2 text-center text-[13px] font-black" style={{ color: P5R.white, textShadow: '2px 2px 0 #000000' }}>
            {balanceView === 'total'
              ? `收入剩余 ${$}${fmtMoney(fundIncome)} · 结转 ${$}${fmtMoney(fundCarried)}`
              : hasBudget
                ? (over ? `${per}已超 ${$}${fmtMoney(-budgetLeft)}` : `${per}预算剩 ${$}${fmtMoney(budgetLeft)}${todayLeft > 0 ? ` · 今日可花 ${$}${fmtMoney(todayLeft)}` : todayOver ? ` · 今日已超 ${$}${fmtMoney(-todayLeft)}` : ''}`)
                : `${per}还没设预算`}
          </div>

          {/* 设置预算（黑）/ 对账（纸）双斜钮 */}
          <div className="relative mt-3 flex justify-center gap-2">
            <motion.button
              type="button"
              whileTap={{ x: 2, y: 3 }}
              onClick={() => setBudgetMode('edit')}
              className="relative cursor-pointer px-6 py-2 text-[15px] font-black text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c00008]"
              style={{ fontFamily: P5_FONT }}
            >
              <span aria-hidden className="absolute inset-0" style={{ transform: 'translate(3px,4px)', background: '#000000', clipPath: roughSlant(321, 13, 3) }} />
              <span aria-hidden className="absolute inset-0" style={{ background: P5R.paper, clipPath: roughSlant(321, 13, 3) }} />
              <span aria-hidden className="absolute inset-[2.5px]" style={{ background: '#050505', clipPath: roughSlant(322, 12, 2.5) }} />
              <span className="relative">{hasBudget ? '编辑预算' : '设置预算'}</span>
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ x: 2, y: 3 }}
              onClick={() => setAdjust({})}
              className="relative cursor-pointer px-6 py-2 text-[15px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c00008]"
              style={{ color: '#050505', fontFamily: P5_FONT }}
            >
              <span aria-hidden className="absolute inset-0" style={{ transform: 'translate(3px,4px)', background: '#000000', clipPath: roughSlant(323, 13, 3) }} />
              <span aria-hidden className="absolute inset-0" style={{ background: '#050505', clipPath: roughSlant(323, 13, 3) }} />
              <span aria-hidden className="absolute inset-[2.5px]" style={{ background: P5R.paper, clipPath: roughSlant(324, 12, 2.5) }} />
              <span className="relative">对账</span>
            </motion.button>
          </div>
        </motion.section>
      ) : p3 ? (
        <motion.section {...popIn(2)} className="mt-5">
          <div className="relative px-6 py-7" style={{ clipPath: 'polygon(34px 0, 100% 0, calc(100% - 34px) 100%, 0 100%)', background: P3R.panelGlass, boxShadow: '0 18px 40px rgba(38,96,140,0.10)' }}>
            {/* 左侧梯级：不再是纯装饰——近 9 日的日支出图（上旧下今）。
                宽 ∝ 当日支出 / 9 日峰值；没花钱是短灰桩；超 9 日均值 1.5 倍翻洋红；
                今天恒亮蓝。形制照旧（斜切条 + 逐级缩进），只是每一条都长在数据上。 */}
            <div aria-hidden className="absolute bottom-6 left-7 top-6 flex w-[56px] flex-col justify-between" title="近 9 日支出">
              {last9.days.map((d, i) => {
                const today = i === last9.days.length - 1;
                const w = d.spent === 0 ? 8 : 12 + (d.spent / last9.max) * 36;
                const over = !today && last9.avg > 0 && d.spent > last9.avg * 1.5;
                return (
                  <span
                    key={d.key}
                    className="h-[9px] transition-[width] duration-500"
                    style={{
                      width: w,
                      marginLeft: (last9.days.length - 1 - i) * 1.6,
                      background: d.spent === 0
                        ? 'rgba(138,151,173,0.35)'
                        : today ? P3R.blue : over ? P3R.magenta : 'rgba(53,209,232,0.9)',
                      clipPath: 'polygon(5px 0, 100% 0, calc(100% - 5px) 100%, 0 100%)',
                    }}
                  />
                );
              })}
              <span className="mt-0.5 text-[9px] font-black leading-none" style={{ color: P3R.grey }}>近9日</span>
            </div>
            <button
              type="button"
              onClick={() => setBalanceView(v => (v === 'month' ? 'total' : 'month'))}
              aria-label={balanceView === 'month' ? '切换到总余额' : '切换到月余额'}
              className="relative mx-auto block w-full pl-14 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b57ff]"
            >
              {balanceView === 'month' ? (
                <>
                  <div className="text-[16px] font-black" style={{ color: P3R.blue }}>{hasBudget ? '月余额' : `${per}已花`}</div>
                  <div className="mt-1 text-[56px] font-black italic leading-none tabular-nums" style={{ color: P3R.blue }}>
                    {hasBudget ? fmtSigned(monthBalance, $) : `${$}${fmtMoney(monthExpense)}`}
                  </div>
                  <div aria-hidden className="mx-auto mt-3.5 flex h-[2px] w-[210px] items-center" style={{ background: 'rgba(27,87,255,0.45)' }}>
                    <span className="h-[4px] w-8" style={{ background: P3R.blue }} />
                  </div>
                  <div className="mt-2.5 text-[14px] font-bold" style={{ color: P3R.grey }}>
                    {hasBudget ? `预算 ${$}${fmtMoney(lim)}` : '未设预算'}
                  </div>
                </>
              ) : (
                <>
                  <div className="text-[16px] font-black" style={{ color: P3R.blue }}>总余额</div>
                  <div className="mt-1 text-[56px] font-black italic leading-none tabular-nums" style={{ color: P3R.blue }}>{fmtSigned(total, $)}</div>
                  <div aria-hidden className="mx-auto mt-3.5 flex h-[2px] w-[210px] items-center" style={{ background: 'rgba(27,87,255,0.45)' }}>
                    <span className="h-[4px] w-8" style={{ background: P3R.blue }} />
                  </div>
                  <div className="mt-2.5 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12px] font-bold" style={{ color: P3R.inkSoft }}>
                    <span className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-2.5" style={{ background: '#34d399', clipPath: slantClip(2) }} />收入剩余 <b className="tabular-nums">{$}{fmtMoney(fundIncome)}</b></span>
                    <span className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-2.5" style={{ background: '#818cf8', clipPath: slantClip(2) }} />结转 <b className="tabular-nums">{$}{fmtMoney(fundCarried)}</b></span>
                    {savings > 0 && <span>🐷 攒下 {$}{fmtMoney(savings)}</span>}
                  </div>
                </>
              )}
            </button>
            {/* 卡右下青三角 */}
            <span aria-hidden className="absolute bottom-0 right-10 h-5 w-9" style={{ background: 'rgba(53,209,232,0.85)', clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }} />
          </div>

          {cycle.payCycle && (
            <div className="mt-1.5 text-center text-[11px] font-bold" style={{ color: P3R.grey }}>本周期 {cycle.label}</div>
          )}

          {/* 预算消耗进度条（p3 补：斜切横条，已花蓝青渐变 / 超支洋红；width 弹入动画） */}
          {balanceView === 'month' && hasBudget && (
            <div className="mt-3.5 px-6">
              <div className="relative h-[11px] w-full overflow-hidden" style={{ background: 'rgba(var(--p3r-wash, 207,234,246), 0.8)', clipPath: slantClip(3) }}>
                <motion.div
                  className="absolute inset-y-0 left-0"
                  style={{ background: over ? P3R.magenta : `linear-gradient(90deg, ${P3R.blue}, ${P3R.cyan})`, clipPath: slantClip(3) }}
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.max(3, Math.min(100, lim > 0 ? (monthExpense / lim) * 100 : 0))}%` }}
                  transition={{ type: 'spring', stiffness: 110, damping: 20, delay: 0.1 }}
                />
              </div>
              <div className="mt-1 flex justify-between text-[10px] font-black" style={{ color: P3R.grey }}>
                <span>已花 {$}{fmtMoney(monthExpense)}</span>
                <span>{lim > 0 ? Math.round((monthExpense / lim) * 100) : 0}%</span>
              </div>
            </div>
          )}

          {/* 预算态提示行（超支洋红 / 今日还可花青） */}
          {balanceView === 'month' && hasBudget && (
            over ? (
              <div className="mt-2.5 flex flex-col items-center gap-1">
                <div className="inline-flex items-baseline gap-1.5 px-4 py-1" style={{ clipPath: slantClip(8), background: 'rgba(240,65,127,0.1)' }}>
                  <span className="text-[12px] font-bold" style={{ color: P3R.magenta }}>{per}已超</span>
                  <span className="text-lg font-black tabular-nums" style={{ color: P3R.magenta }}>{$}{fmtMoney(-budgetLeft)}</span>
                </div>
                <span className="text-[12px] font-semibold" style={{ color: P3R.grey }}>预算 {$}{fmtMoney(lim)} · 已花 {$}{fmtMoney(monthExpense)}</span>
              </div>
            ) : (
              <div className="mt-2.5 flex flex-col items-center gap-1">
                {(todayLeft > 0 || todayOver) && (
                  <div className="inline-flex items-baseline gap-1.5 px-4 py-1" style={{ clipPath: slantClip(8), background: todayOver ? 'rgba(240,65,127,0.1)' : 'rgba(53,209,232,0.16)' }}>
                    <span className="text-[12px] font-bold" style={{ color: todayOver ? P3R.magenta : P3R.blueDeep }}>{todayOver ? '今日已超' : '今日还可花'}</span>
                    <span className="text-lg font-black tabular-nums" style={{ color: todayOver ? P3R.magenta : P3R.blueDeep }}>{$}{fmtMoney(Math.abs(todayLeft))}</span>
                  </div>
                )}
                <span className="text-[12px] font-semibold" style={{ color: P3R.grey }}>{per}预算剩 <b className="tabular-nums">{$}{fmtMoney(budgetLeft)}</b> / {$}{fmtMoney(lim)}</span>
              </div>
            )
          )}

          {/* 设置预算 / 对账（白斜块钮） */}
          <div className="mt-3.5 flex justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setBudgetMode('edit')}
              className="px-5 py-2 text-[14px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b57ff]"
              style={{ clipPath: slantClip(9), background: P3R.panelGlass, color: P3R.ink, boxShadow: '0 6px 14px rgba(38,96,140,0.08)' }}
            >
              {hasBudget ? '编辑预算' : '设置预算'}
            </button>
            <button
              type="button"
              onClick={() => setAdjust({})}
              className="px-5 py-2 text-[14px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b57ff]"
              style={{ clipPath: slantClip(9), background: P3R.panelGlass, color: P3R.ink, boxShadow: '0 6px 14px rgba(38,96,140,0.08)' }}
            >
              对账
            </button>
          </div>
        </motion.section>
      ) : (
      <motion.section
        {...popIn(2)}
        className={
          isP4
            ? 'relative mt-4 p-5'
            : 'mt-4 bg-gradient-to-b from-white to-gray-50/60 dark:from-gray-800 dark:to-gray-800/60 rounded-2xl shadow-lg ring-1 ring-gray-100/80 dark:ring-gray-700/40 p-5'
        }
      >
        {/* P4 舞台装饰与进度环必须**同心**：以前装饰是 `top-[118px]` 硬写死，而 hero 环的
            真圆心是 p-5(20) + 224/2 = 132px，整整偏 14px（用户上报"进度环和底部装饰圆圈
            错位"）。这里改成把环包进一个 relative 盒子、装饰用 absolute inset-0 居中，
            圆心由布局保证，环尺寸怎么改都不会再错开。
            花瓣按用户口径退役，换成两圈同心圆装饰（外圈粗、再外一圈细）。 */}
        <div className={`relative mx-auto w-56 ${isP4 ? 'p4-onlight' : ''}`}>
          {/* zIndex -1：装饰环比 224 的环盒大一圈，不沉到负层就会盖住下方
              「本月还没设预算」那行字（绝对定位元素默认画在无定位内容之上） */}
          {isP4 && (
            <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center" style={{ zIndex: -1 }}>
              {/* shrink-0 必带：外层是 flex 居中盒且只有 224px 宽，不锁的话 300px 的
                  svg 会被 flex 压到 224，两圈装饰跟着缩进去贴上进度环 */}
              <svg width="300" height="300" viewBox="-150 -150 300 300" className="shrink-0">
                <circle r="92" fill="#fff9dd" />
                {/* 两圈同心装饰：橙粗环贴着进度环外缘，再外一圈奶油细环——
                    浅橙描边在黄底上几乎看不见，所以外圈用奶油而不是淡橙 */}
                <circle r="118" fill="none" stroke="var(--p4-orange, #f9a11b)" strokeWidth="12" />
                <circle r="140" fill="none" stroke="#fff6d0" strokeWidth="7" />
              </svg>
            </div>
          )}
          {balanceView === 'month' ? (
            <Donut variant="hero" segments={[{ value: Math.max(0, Math.min(1, remainingRatio)), color: ringColor }]} total={1}>
              <button onClick={() => setBalanceView('total')} className="flex flex-col items-center focus:outline-none active:scale-95 transition-transform" aria-label="切换到总余额">
                <span className="inline-flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500">{hasBudget ? '月余额' : `${per}已花`} <span className="text-[10px] opacity-70">⇄ 总余额</span></span>
                <span className="text-3xl font-black text-gray-900 dark:text-white tabular-nums mt-0.5">{hasBudget ? fmtSigned(monthBalance, $) : `${$}${fmtMoney(monthExpense)}`}</span>
                <span className="text-xs text-gray-400 dark:text-gray-500 mt-0.5">{hasBudget ? `预算 ${$}${fmtMoney(lim)}` : '未设预算'}</span>
              </button>
            </Donut>
          ) : (
            <Donut variant="hero" segments={[{ value: fundIncome, color: '#34d399' }, { value: fundCarried, color: '#818cf8' }]} total={fundBase}>
              <button onClick={() => setBalanceView('month')} className="flex flex-col items-center focus:outline-none active:scale-95 transition-transform" aria-label="切换到月余额">
                <span className="inline-flex items-center gap-1 text-xs text-gray-400 dark:text-gray-500">总余额 <span className="text-[10px] opacity-70">⇄ 月余额</span></span>
                <span className="text-3xl font-black text-gray-900 dark:text-white tabular-nums mt-0.5">{fmtSigned(total, $)}</span>
                {savings > 0 && <span className="text-xs font-semibold text-indigo-500 dark:text-indigo-400 mt-0.5">🐷 攒下 {$}{fmtMoney(savings)}</span>}
              </button>
            </Donut>
          )}
        </div>

        {cycle.payCycle && (
          <div className="text-center text-[11px] text-gray-400 dark:text-gray-500 -mt-1 mb-1.5">本周期 {cycle.label}</div>
        )}

        {balanceView === 'month' ? (
          hasBudget ? (
            over ? (
              <div className="-mt-1 flex flex-col items-center gap-1.5">
                <div className="inline-flex items-baseline gap-1.5 px-3.5 py-1 rounded-full bg-rose-50 dark:bg-rose-500/15 border border-rose-100 dark:border-rose-400/30">
                  <span className="text-xs text-rose-500/80 dark:text-rose-300/90">{per}已超</span>
                  <span className="text-lg font-black tabular-nums text-rose-500 dark:text-rose-300">{$}{fmtMoney(-budgetLeft)}</span>
                </div>
                <span className="text-xs text-gray-400 dark:text-gray-500">预算 {$}{fmtMoney(lim)} · 已花 {$}{fmtMoney(monthExpense)}</span>
              </div>
            ) : (
              <div className="-mt-1 flex flex-col items-center gap-1.5">
                {(todayLeft > 0 || todayOver) && (
                  <div className={`inline-flex items-baseline gap-1.5 px-3.5 py-1 rounded-full border ${todayOver ? 'bg-rose-50 dark:bg-rose-500/15 border-rose-100 dark:border-rose-400/30' : 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-100 dark:border-emerald-800/40'}`}>
                    <span className={`text-xs ${todayOver ? 'text-rose-500/80 dark:text-rose-300/90' : 'text-emerald-600/80 dark:text-emerald-300/80'}`}>{todayOver ? '今日已超' : '今日还可花'}</span>
                    <span className={`text-lg font-black tabular-nums ${todayOver ? 'text-rose-500 dark:text-rose-300' : 'text-emerald-600 dark:text-emerald-300'}`}>{$}{fmtMoney(Math.abs(todayLeft))}</span>
                  </div>
                )}
                <span className="text-xs text-gray-400 dark:text-gray-500">{per}预算剩 <b className="tabular-nums text-gray-500 dark:text-gray-400">{$}{fmtMoney(budgetLeft)}</b> / {$}{fmtMoney(lim)}</span>
              </div>
            )
          ) : (
            <div className="text-center text-xs text-gray-400 -mt-1">{per}还没设预算</div>
          )
        ) : (
          <div className="flex justify-center flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500 dark:text-gray-400 -mt-1">
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: '#34d399' }} />收入剩余 <b className="tabular-nums">{$}{fmtMoney(fundIncome)}</b></span>
            <span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: '#818cf8' }} />结转 <b className="tabular-nums">{$}{fmtMoney(fundCarried)}</b></span>
          </div>
        )}

        <div className="relative flex gap-2.5 justify-center mt-4">
          {isP4 ? (
            /* p4：设置预算=蓝斜板白花 / 对账=橙斜板白花 */
            <>
              <button
                onClick={() => setBudgetMode('edit')}
                className="flex items-center gap-1.5 px-4 py-2 text-[13px] font-black text-white transition-transform active:scale-95"
                style={{ background: 'var(--ui-accent)', borderRadius: 14, transform: 'skewX(-8deg)', boxShadow: '0 3px 0 rgba(19,19,19,0.22)' }}
              >
                <span className="flex items-center gap-1.5" style={{ transform: 'skewX(8deg)' }}>
                  <P4Flower size={14} color="#ffffff" />
                  {hasBudget ? '编辑预算' : '设置预算'}
                </span>
              </button>
              <button
                onClick={() => setAdjust({})}
                className="flex items-center gap-1.5 px-4 py-2 text-[13px] font-black text-white transition-transform active:scale-95"
                style={{ background: '#f06a13', borderRadius: 14, transform: 'skewX(-8deg)', boxShadow: '0 3px 0 rgba(19,19,19,0.22)' }}
              >
                <span className="flex items-center gap-1.5" style={{ transform: 'skewX(8deg)' }}>
                  <P4Flower size={14} color="#ffffff" />
                  对账
                </span>
              </button>
            </>
          ) : (
            <>
          <button
            onClick={() => setBudgetMode('edit')}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
          >
            {hasBudget ? '编辑预算' : '设置预算'}
          </button>
          <button
            onClick={() => setAdjust({})}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
          >
            对账
          </button>
            </>
          )}
        </div>
      </motion.section>
      )}

      {/* 录入条（p3：白斜输入条 + 蓝斜块「记一笔」+洋红角 + 白斜块「手动」，GUI 主体地位照旧） */}
      {p5 ? (
        /* p5-ledger 稿：纸斜输入条 + 红斜块「记一笔」+ 纸斜块「手动」 */
        <motion.section {...riseIn(3)} className="mt-5 flex items-stretch gap-0">
          <div className="relative min-w-0 flex-1">
            <span aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: 'translate(3px,4px)', background: '#000000', clipPath: roughSlant(331, 16, 3) }} />
            <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: '#050505', clipPath: roughSlant(331, 16, 3) }} />
            <span aria-hidden className="pointer-events-none absolute inset-[2.5px]" style={{ background: P5R.paper, clipPath: roughSlant(332, 15, 2.5) }} />
            <input
              value={nlText}
              onChange={e => setNlText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleEntry(); }}
              placeholder="一句话记多笔；空着点 = 手动填"
              className="relative h-full w-full bg-transparent py-3.5 pl-6 pr-8 text-[14px] font-bold focus:outline-none"
              style={{ color: '#050505', border: 'none', boxShadow: 'none', borderRadius: 0 }}
            />
          </div>
          <motion.button
            whileTap={{ x: 2, y: 3 }}
            onClick={handleEntry}
            disabled={nlBusy}
            className="relative -ml-3 shrink-0 cursor-pointer px-5 py-3.5 text-[15px] font-black text-white disabled:opacity-40"
            style={{ fontFamily: P5_FONT, zIndex: 2 }}
          >
            <span aria-hidden className="absolute inset-0" style={{ transform: 'translate(3px,4px)', background: '#000000', clipPath: roughSlant(333, 10, 2.5) }} />
            <span aria-hidden className="absolute inset-0" style={{ background: P5R.paper, clipPath: roughSlant(333, 10, 2.5) }} />
            <span aria-hidden className="absolute inset-[2.5px]" style={{ background: P5R.red, clipPath: roughSlant(334, 9, 2) }} />
            <span className="relative">{nlBusy ? '…' : '记一笔'}</span>
          </motion.button>
        </motion.section>
      ) : p3 ? (
        <motion.section {...riseIn(3)} className="mt-5 flex items-stretch gap-0">
          <div className="min-w-0 flex-1" style={{ clipPath: slantClip(12), background: P3R.panel, boxShadow: '0 8px 18px rgba(38,96,140,0.07)' }}>
            <input
              value={nlText}
              onChange={e => setNlText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleEntry(); }}
              placeholder="一句话记多笔；空着点 = 手动填"
              className="h-full w-full bg-transparent px-5 py-3.5 text-[14px] font-semibold focus:outline-none"
              style={{ color: P3R.ink }}
            />
          </div>
          <button
            onClick={handleEntry}
            disabled={nlBusy}
            className="relative -ml-2 shrink-0 px-5 py-3.5 text-[15px] font-black text-white transition-transform active:scale-[0.96] disabled:opacity-40"
            style={{ clipPath: slantClip(12), background: P3R.blue }}
          >
            {nlBusy ? '…' : '记一笔'}
            <span aria-hidden className="absolute bottom-0 right-3 h-[6px] w-[14px]" style={{ background: P3R.magenta, clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />
          </button>
        </motion.section>
      ) : (
      <motion.section {...riseIn(3)} className="mt-4 flex gap-2">
        <input
          value={nlText}
          onChange={e => setNlText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') handleEntry(); }}
          placeholder="一句话记多笔；空着点 = 手动填"
          className="flex-1 min-w-0 px-4 py-3 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:border-primary transition-colors"
        />
        <button
          onClick={handleEntry}
          disabled={nlBusy}
          className={
            isP4
              ? 'relative flex h-[72px] w-[72px] -my-2 shrink-0 items-center justify-center text-sm font-black text-white disabled:opacity-40 active:scale-[0.96] transition-transform'
              : 'px-4 py-3 rounded-xl text-sm font-bold bg-primary text-white disabled:opacity-40 active:scale-[0.96] transition-transform'
          }
        >
          {isP4 && (
            /* p4：蓝色五瓣花形按钮（p4-ledger-reference-v2「记一笔」） */
            <P4Flower size={76} color="var(--ui-accent)" className="absolute inset-0 -left-0.5 -top-0.5" style={{ filter: 'drop-shadow(0 2px 0 rgba(19,19,19,0.25))' }} />
          )}
          <span className="relative">{nlBusy ? '…' : '记一笔'}</span>
        </button>
      </motion.section>
      )}

      {/* 拍照记账（FS3.2）：录入条的副入口——主体仍是上面的 GUI 输入条。
          不写 capture：带 capture 的 file input 在 iOS/多数安卓上会**直开后置相机**、
          没有相册入口（用户上报「拍小票不能打开相册选」）；去掉后系统弹
          「拍照 / 相册」选择器，两条路都通。 */}
      <motion.section {...riseIn(3)} className={`mt-2 flex items-center gap-2 ${stageCls}`}>
        <input
          ref={shotInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = ''; // 允许连拍同一张
            if (f) void handleShot(f);
          }}
        />
        <button
          type="button"
          onClick={() => { if (!shotBusy) shotInputRef.current?.click(); }}
          disabled={shotBusy}
          className="shrink-0 rounded-full border border-dashed border-gray-300 px-3 py-1.5 text-xs font-bold text-gray-500 transition-colors hover:border-primary hover:text-primary disabled:opacity-50 dark:border-gray-600 dark:text-gray-400"
        >
          {shotBusy ? '读图中…' : '📷 拍小票'}
        </button>
        {shotHint && (
          <span className="min-w-0 flex-1 truncate text-[11px] text-gray-400 dark:text-gray-500">{shotHint}</span>
        )}
      </motion.section>

      {/* 流水 / 统计 切换 */}
      <motion.div {...riseIn(4)} className="mt-4">
        <SegmentTabs
          items={[{ key: 'list', label: '流水' }, { key: 'stats', label: '统计' }]}
          value={view}
          onChange={setView}
          layoutId="ledger-view"
        />
      </motion.div>

      {/* 流水 */}
      {view === 'list' && (
      <motion.section {...riseIn(5)} className={`mt-5 space-y-4 ${stageCls}`}>
        {/* 搜索 + 按账户筛（卡多了以后「这张卡这个月花了什么」是最常问的一句） */}
        {ledgerEntries.length > 0 && (
          <div className="flex items-center gap-2">
            <input
              type="search" value={query} onChange={e => setQuery(e.target.value)}
              placeholder="搜备注 / 类目 / 金额" aria-label="搜索流水" enterKeyHint="search"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs text-gray-800 dark:text-white placeholder-gray-400 focus:outline-none focus:border-primary transition-colors"
            />
            <select
              value={accountFilter} onChange={e => setAccountFilter(e.target.value)} aria-label="按账户筛选"
              className="max-w-[42%] px-2 py-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs text-gray-600 dark:text-gray-300 focus:outline-none"
            >
              <option value="">全部账户</option>
              {filterAccounts.map(a => <option key={a.id} value={a.name}>{accountLabel(a)}{a.archived ? '（已停用）' : ''}</option>)}
              {book.hasUnassigned && <option value={UNASSIGNED_LABEL}>没填账户的</option>}
            </select>
            <button
              type="button" onClick={() => void exportVisible()} disabled={!visible.length}
              aria-label="把现在看到的流水导出成 CSV" title="导出成 CSV"
              className="shrink-0 px-2.5 py-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-bold disabled:opacity-40 focus:outline-none focus-visible:border-primary transition-colors"
            >
              {/* 字色挂在里面这一层：红主题的黑舞台会把「舞台上的灰字」翻成纸色，只有落在白底件里面的才翻回墨色 */}
              <span className="text-gray-600 dark:text-gray-300">导出</span>
            </button>
          </div>
        )}
        {exportNote && <p role="status" className="-mt-2 text-center text-[11px] text-gray-500 dark:text-gray-400 [overflow-wrap:anywhere]" data-testid="ledger-export-note">{exportNote}</p>}

        {/* 月份导航 + 当月收支小结（p3：蓝实心三角 + 黑粗月份 + 青下划线，p3-ledger 设计稿）；搜索时跨月，换成结果小结 */}
        {searching ? (
          <div className="text-center text-xs font-semibold text-gray-500 dark:text-gray-400" data-testid="search-summary">
            找到 <b className="tabular-nums">{visible.length}</b> 笔{visible.length >= SEARCH_LIMIT ? `（只列最近的 ${SEARCH_LIMIT} 笔）` : ''}
            {' · '}支出 <b className="tabular-nums">{$}{fmtMoney(monthSum.exp)}</b>
            {monthSum.inc > 0 && <> · 收入 <b className="tabular-nums text-emerald-500">{$}{fmtMoney(monthSum.inc)}</b></>}
          </div>
        ) : p3 ? (
          <div className="flex items-center justify-between gap-2">
            <button
              onClick={() => setListMonth(shiftMonth(listMonth, -1))}
              className="flex h-10 w-10 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b57ff]"
              aria-label="上个月"
            >
              <span aria-hidden className="h-0 w-0 border-y-[9px] border-y-transparent border-r-[13px]" style={{ borderRightColor: P3R.blue }} />
            </button>
            <div className="text-center">
              <div className="inline-block text-[19px] font-black tabular-nums" style={{ color: P3R.ink }}>
                {monthLabel(listMonth)}
                <span aria-hidden className="mx-auto mt-0.5 block h-[3px] w-full" style={{ background: 'rgba(53,209,232,0.7)', transform: 'skewX(-24deg)' }} />
              </div>
              <div className="mt-1 text-[12px] font-bold" style={{ color: P3R.grey }}>
                支出 <b className="tabular-nums" style={{ color: P3R.blue }}>{$}{fmtMoney(monthSum.exp)}</b>
                {monthSum.inc > 0 && <> · 收入 <b className="tabular-nums text-emerald-500">{$}{fmtMoney(monthSum.inc)}</b></>}
              </div>
            </div>
            <button
              onClick={() => setListMonth(shiftMonth(listMonth, 1))}
              disabled={listMonth >= maxListMonth}
              className="flex h-10 w-10 items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1b57ff]"
              aria-label="下个月"
            >
              <span aria-hidden className="h-0 w-0 border-y-[9px] border-y-transparent border-l-[13px]" style={{ borderLeftColor: P3R.blue }} />
            </button>
          </div>
        ) : p5 ? (
          /* p5-ledger 稿：纸卡内的月份导航（黑底舊台上不能裸排黑字） */
          <div className="relative px-3 py-3">
            <span aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: 'translate(4px,5px)', background: '#000000', clipPath: roughQuad(341, 8) }} />
            <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: '#050505', clipPath: roughQuad(342, 7) }} />
            <span aria-hidden className="pointer-events-none absolute inset-[3px]" style={{ background: P5R.paper, clipPath: roughQuad(343, 5) }} />
            <div className="relative flex items-center justify-between gap-2">
              <button
                onClick={() => setListMonth(shiftMonth(listMonth, -1))}
                aria-label="上个月"
                className="flex h-9 w-9 cursor-pointer items-center justify-center text-[16px] font-black text-white"
                style={{ background: '#050505', clipPath: 'polygon(3px 1px, calc(100% - 1px) 3px, calc(100% - 3px) calc(100% - 1px), 1px calc(100% - 3px))' }}
              >←</button>
              <div className="text-center">
                <div className="text-[19px] font-black tabular-nums" style={{ color: '#050505', fontFamily: P5_FONT }}>{monthLabel(listMonth)}</div>
                <div className="text-[12px] font-bold" style={{ color: '#3a3831' }}>
                  支出 <b className="tabular-nums" style={{ color: P5R.redHot }}>{$}{fmtMoney(monthSum.exp)}</b>
                  {monthSum.inc > 0 && <> · 收入 <b className="tabular-nums" style={{ color: '#050505' }}>{$}{fmtMoney(monthSum.inc)}</b></>}
                </div>
              </div>
              <button
                onClick={() => setListMonth(shiftMonth(listMonth, 1))}
                disabled={listMonth >= maxListMonth}
                aria-label="下个月"
                className="flex h-9 w-9 cursor-pointer items-center justify-center text-[16px] font-black text-white disabled:cursor-not-allowed"
                style={{ background: listMonth >= curMonth ? '#9b9791' : '#050505', clipPath: 'polygon(3px 1px, calc(100% - 1px) 3px, calc(100% - 3px) calc(100% - 1px), 1px calc(100% - 3px))' }}
              >→</button>
            </div>
          </div>
        ) : (
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => setListMonth(shiftMonth(listMonth, -1))}
            className="w-9 h-9 flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
            aria-label="上个月"
          >
            ←
          </button>
          <div className="text-center">
            <div className="text-sm font-bold text-gray-800 dark:text-gray-100 tabular-nums">{monthLabel(listMonth)}</div>
            <div className="text-xs text-gray-400 dark:text-gray-500">
              支出 <b className="tabular-nums text-gray-500 dark:text-gray-400">{$}{fmtMoney(monthSum.exp)}</b>
              {monthSum.inc > 0 && <> · 收入 <b className="tabular-nums text-emerald-500">{$}{fmtMoney(monthSum.inc)}</b></>}
            </div>
          </div>
          <button
            onClick={() => setListMonth(shiftMonth(listMonth, 1))}
            disabled={listMonth >= maxListMonth}
            className="w-9 h-9 flex items-center justify-center rounded-lg text-gray-500 dark:text-gray-300 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
            aria-label="下个月"
          >
            →
          </button>
        </div>
        )}

        {monthGrouped.length === 0 && (
          p3 ? (
            <div className="flex flex-col items-center gap-4 py-10">
              <span aria-hidden className="flex flex-col items-start gap-1.5">
                <span className="h-0 w-0 border-y-[13px] border-y-transparent border-l-[20px]" style={{ borderLeftColor: 'rgba(53,209,232,0.75)' }} />
                <span className="ml-5 h-0 w-0 border-y-[10px] border-y-transparent border-l-[16px]" style={{ borderLeftColor: 'rgba(127,216,238,0.75)' }} />
                <span className="ml-1 h-0 w-0 border-y-[7px] border-y-transparent border-l-[11px]" style={{ borderLeftColor: 'rgba(53,209,232,0.45)' }} />
              </span>
              <div className="text-[15px] font-black" style={{ color: P3R.grey }}>
                {ledgerEntries.length === 0 ? '暂无可追踪的信号' : `${emptyText}。`}
              </div>
            </div>
          ) : p5 ? (
            <div className="relative px-4 py-9">
              <span aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: 'translate(4px,5px)', background: '#000000', clipPath: roughQuad(351, 9) }} />
              <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: '#050505', clipPath: roughQuad(352, 8) }} />
              <span aria-hidden className="pointer-events-none absolute inset-[3px]" style={{ background: P5R.paper, clipPath: roughQuad(353, 5) }} />
              <div className="relative flex flex-col items-center gap-3">
                <span aria-hidden className="relative block h-14 w-14">
                  <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
                    <polygon points={starPts(50, 50, 46)} fill="#050505" stroke={P5R.paper} strokeWidth="5" strokeLinejoin="miter" />
                  </svg>
                  {/* 四周红芒（稿上空态星的签名件） */}
                  <span className="absolute -left-2 top-1 h-2.5 w-1.5" style={{ background: P5R.red, transform: 'rotate(-28deg)' }} />
                  <span className="absolute -right-2 top-2 h-2.5 w-1.5" style={{ background: P5R.red, transform: 'rotate(26deg)' }} />
                  <span className="absolute -bottom-1 left-3 h-2 w-1.5" style={{ background: P5R.red, transform: 'rotate(14deg)' }} />
                  <span className="absolute -bottom-1 right-3 h-2 w-1.5" style={{ background: P5R.red, transform: 'rotate(-16deg)' }} />
                </span>
                <span className="text-[14.5px] font-black" style={{ color: '#3a3831' }}>
                  {ledgerEntries.length === 0 ? '还没有记录，记一笔开始吧' : emptyText}
                </span>
              </div>
            </div>
          ) : (
          <div className="text-center text-sm text-gray-400 py-10">
            {ledgerEntries.length === 0 ? '还没有记录，记一笔开始吧。' : `${emptyText}。`}
          </div>
          )
        )}
        {monthGrouped.map(([date, entries], gi) => (
          <motion.div
            key={date}
            initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.04 + gi * 0.05, type: 'spring', stiffness: 380, damping: 30 }}
          >
            <div className="flex items-baseline gap-1.5 mb-1 px-1">
              <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">{ledgerDateLabel(date)}</span>
              <span className="text-xs text-gray-400 dark:text-gray-500">{weekdayCN(date)}</span>
            </div>
            <div
              className={p3 ? 'divide-y divide-[#eef5fa] dark:divide-[#24395f]' : 'bg-white dark:bg-gray-800 rounded-xl shadow-sm divide-y divide-gray-50 dark:divide-gray-700/40'}
              style={p3 ? { clipPath: slantClip(12), background: P3R.panel, boxShadow: '0 10px 24px rgba(38,96,140,0.08)' } : undefined}
            >
              {entries.map(e => <LedgerRow key={e.id} entry={e} $={$} book={book} onClick={() => openEntry(e)} />)}
            </div>
          </motion.div>
        ))}
      </motion.section>
      )}

      {view === 'stats' && <div className={`mt-4 ${stageCls}`}><LedgerStats /></div>}
        </>
      )}

      {mode === 'accounts' && (
        <div className={`mt-4 ${stageCls}`}>
          <AccountBoard
            $={$}
            onTransfer={preset => setEntryReq({ kind: 'new', direction: 'transfer', ...preset })}
            onAdjust={only => setAdjust({ only })}
            onOpenEntry={openEntry}
          />
        </div>
      )}

      {mode === 'assets' && <div className={`mt-4 ${stageCls}`}><AssetBoard /></div>}

      {/* 落账庆祝：复用各频道「今日完成」演出，标题换「记账完成」 */}
      <LedgerSavedModal isOpen={!!savedNote} onClose={() => setSavedNote(null)} title={savedNote ?? ''} />

      {/* 记一笔 / 改一笔 / 记退款 */}
      <EntrySheet
        request={entryReq}
        $={$}
        onClose={() => setEntryReq(null)}
        onDone={onEntryDone}
        onRefund={e => setEntryReq({ kind: 'refund', of: e })}
      />

      {/* 多笔批量确认卡 */}
      <BatchSheet
        request={batchReq}
        $={$}
        onClose={() => setBatchReq(null)}
        onDone={(n, date) => {
          setBatchReq(null);
          setNlText('');
          if (!searching) setListMonth(date.slice(0, 7)); // 跳到这批账所在的月
          if (n > 0) setSavedNote(`共 ${n} 笔已入账`);
        }}
      />

      {/* 预算设置 / 新一程规划 */}
      <BudgetSheet mode={budgetMode} $={$} recap={recap} onClose={() => setBudgetMode(null)} />

      {/* 余额对账 / 开局设余额 */}
      <AdjustSheet
        isOpen={!!adjust}
        only={adjust?.only}
        initial={needsSetup}
        $={$}
        onClose={() => setAdjust(null)}
        onManageAccounts={() => { setAdjust(null); setMode('accounts'); }}
      />

      {/* 对账那一行：不能改，只能删 */}
      <ConfirmDialog
        isOpen={!!deleteTarget}
        tone="danger"
        title="删除这条对账？"
        description={deleteTarget
          ? `${deleteTarget.channel || UNASSIGNED_LABEL} · ${deleteTarget.note || '余额对账'}。删掉之后这次校准作废，这个账户的余额回到按流水算出来的数。`
          : undefined}
        confirmText="删除"
        onConfirm={async () => { if (deleteTarget) await deleteLedgerEntry(deleteTarget.id); setDeleteTarget(null); }}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* P3R：LEDGER 巨幽灵字（页底，设计稿） */}
      {p3 && (
        <div aria-hidden className="relative h-16">
          <GhostWords words={['LEDGER']} className="left-[6px] top-[-6px] text-[74px]" style={{ color: 'rgba(53,209,232,0.30)' }} />
        </div>
      )}
    </motion.div>
    </P5RPage>
    </P3RPage>
  );
};
