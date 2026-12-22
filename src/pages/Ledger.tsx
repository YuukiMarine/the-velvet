/**
 * Ledger — F5 记账页。
 *
 * 三层模型的 UI：
 *   · 流：一句话 / 拍小票 / 手动 → 可改的确认卡 → 落账；流水按日分组，点一行就能改；可搜索、按账户筛。
 *   · 存：账户（储蓄卡 / 钱包 / 现金 / 信用账户…）各自的余额，合起来是总余额；固定资产另算。
 *   · 纪律：本期预算（自然月或发薪日周期）；余额对账（每月 3 轮）。
 *
 * 这一页只管页头、分段和「现在开着哪张表」。首屏在 LedgerHero / EntryBar，流水在 LedgerList，账户在 AccountBoard，
 * 各张表单（EntrySheet / BatchSheet / ReceiptSheet / AdjustSheet / BudgetSheet）都在 components/ledger/。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useAppStore, toLocalDateKey, type SettledPeriod } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { PageTitle } from '@/components/PageTitle';
import { BackButton } from '@/components/BackButton';
import { LedgerSavedModal } from '@/components/LedgerSavedModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SegmentTabs } from '@/components/SegmentTabs';
import { AccountBoard } from '@/components/ledger/AccountBoard';
import { AdjustSheet } from '@/components/ledger/AdjustSheet';
import { AssetBoard } from '@/components/ledger/AssetBoard';
import { BatchSheet, type BatchRequest } from '@/components/ledger/BatchSheet';
import { BudgetSheet } from '@/components/ledger/BudgetSheet';
import { EntryBar } from '@/components/ledger/EntryBar';
import { EntrySheet, type EntryRequest, type EntryDone, type ParkedEntry } from '@/components/ledger/EntrySheet';
import { LedgerHero, SetupBanner } from '@/components/ledger/LedgerHero';
import { LedgerList } from '@/components/ledger/LedgerList';
import { LedgerStats } from '@/components/ledger/LedgerStats';
import { ReceiptSheet, type ReceiptRequest } from '@/components/ledger/ReceiptSheet';
import type { BudgetMode } from '@/components/ledger/useBudgetForm';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkToastHost } from '@/components/ledger/ui/toast';
import { useUiChannel } from '@/ui/useUiChannel';
import { P3R, P3RPage, GhostWords, P3PageHeader } from '@/components/p3r/kit';
import { P5R, P5Collage, P5SubBar, P5Star, P5Dots, P5Slab, P5RPage } from '@/components/p5r/kit';
import { getAIConfig, getVisionAIConfig } from '@/utils/aiClient';
import { readAsDataUrl, downscaleDataUrl } from '@/utils/imageCrop';
import { parseLedgerBatch, parseLedgerShot, type LedgerAIResult } from '@/utils/ledgerAI';
import { UNASSIGNED_LABEL } from '@/utils/ledgerAccounts';
import { fmtMoney, sym } from '@/utils/ledgerFormat';
import { periodOf } from '@/utils/ledgerPeriods';
import type { LedgerEntry } from '@/types';

/** 刚记下的那笔亮多久（毫秒）：从所有表和庆祝动画都关掉之后开始数 */
const FRESH_MS = 5000;

const riseIn = (i: number) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { delay: 0.03 + i * 0.06, type: 'spring' as const, stiffness: 380, damping: 30 },
});

export const Ledger = () => {
  const channel = useUiChannel();
  const isP4 = channel === 'p4';
  const p3 = channel === 'p3';
  const p5 = channel === 'p5';
  const {
    settings, ledgerEntries, ledgerAccounts, ledgerLoaded, setCurrentPage, deleteLedgerEntry, ensureLedgerAccounts, loadLedger,
    cycleRules, confirmedPeriod, ensureBudgetCarry, settleLedgerPeriods, ledgerJump, setLedgerJump,
  } = useAppStore(useShallow(s => ({
    settings: s.settings, ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, ledgerLoaded: s.ledgerLoaded,
    setCurrentPage: s.setCurrentPage, deleteLedgerEntry: s.deleteLedgerEntry, ensureLedgerAccounts: s.ensureLedgerAccounts, loadLedger: s.loadLedger,
    cycleRules: s.ledgerCycleRules, confirmedPeriod: s.ledgerConfirmedPeriod,
    ensureBudgetCarry: s.ensureBudgetCarry, settleLedgerPeriods: s.settleLedgerPeriods,
    ledgerJump: s.ledgerJump, setLedgerJump: s.setLedgerJump,
  })));
  const $ = sym(settings.currency);
  const todayKey = toLocalDateKey();
  const cycle = useMemo(() => periodOf(cycleRules, todayKey), [cycleRules, todayKey]);
  // 开局引导：无任何流水时先提示设初始余额（避免首笔变负）。三表读完前不判（否则启动早到的人会看到引导一闪）
  const needsSetup = ledgerLoaded && ledgerEntries.length === 0;

  const [mode, setMode] = useState<'ledger' | 'accounts' | 'assets'>('ledger');
  const [view, setView] = useState<'list' | 'stats'>('list');
  // 流水在看什么：哪个月、搜什么、哪个账户的（'' = 全部）
  const [listMonth, setListMonth] = useState(() => todayKey.slice(0, 7));
  const [query, setQuery] = useState('');
  const [accountFilter, setAccountFilter] = useState('');
  // 录入条
  const [nlText, setNlText] = useState('');
  const [nlBusy, setNlBusy] = useState(false);
  const [shotBusy, setShotBusy] = useState(false);
  const [shotHint, setShotHint] = useState<string | null>(null);
  // 记一笔 / 改一笔 / 记退款：每次给 EntrySheet 一个新的请求对象
  const [entryReq, setEntryReq] = useState<EntryRequest | null>(null);
  // 记到一半去管理账户：表先放在这儿，账户页上面留一条「接着记」
  const [parked, setParked] = useState<ParkedEntry | null>(null);
  const [batchReq, setBatchReq] = useState<BatchRequest | null>(null);
  const [receiptReq, setReceiptReq] = useState<ReceiptRequest | null>(null);
  const [budgetMode, setBudgetMode] = useState<BudgetMode>(null);
  const [settled, setSettled] = useState<SettledPeriod[]>([]);
  // 落账庆祝：存摘要文案；非空即弹（复用各频道「今日完成」演出，换标题）
  const [savedNote, setSavedNote] = useState<string | null>(null);
  // 对账：null = 关着；only = 只对这一个账户（从账户详情进来）
  const [adjust, setAdjust] = useState<null | { only?: string }>(null);
  // 对账那一行不能改，只能删（删 = 这次校准作废）
  const [deleteTarget, setDeleteTarget] = useState<LedgerEntry | null>(null);

  // 「刚记」：这一刻之后落的账在流水里亮一会儿。单笔 / 再记 / 批量 / 小票都按「那张表是什么时候打开的」算
  const openedAt = useRef(0);
  const [freshSince, setFreshSince] = useState<number | null>(null);
  const covered = !!(entryReq || batchReq || receiptReq || savedNote);
  const adding = !!(batchReq || receiptReq || (entryReq && entryReq.kind !== 'edit'));
  useEffect(() => { if (adding) openedAt.current = Date.now(); }, [adding]);
  useEffect(() => {
    if (freshSince == null || covered) return;
    const t = window.setTimeout(() => setFreshSince(null), FRESH_MS);
    return () => window.clearTimeout(t);
  }, [freshSince, covered]);

  // 账户表和流水对齐（旧「渠道」搬家 / 补登记）。读账时已经跑过一次；这里兜「读账之后才打开记账开关」的情况。
  // 账本还没读（开机尾巴在它前面的哪一步断了）：这里补读一次，别让这一页整场会话都停在「还在读取」
  useEffect(() => {
    if (ledgerLoaded) void ensureLedgerAccounts().catch(() => { /* 没对齐也不挡记账：余额照样算得出来 */ });
    else void loadLedger().catch(() => { /* 读不出来就保持「还在读取」，不给错的数 */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerLoaded]);

  // 进了新的一期、还没看过规划窗：先把过完的那几期结了（月末奖励在这里发），再弹规划窗带着「上期回顾」。
  // 页面开着跨过午夜进了新一期也一样；沿用上期预算那一步读账时做过一次，这里再补一次给跨午夜的
  const checkedPeriod = useRef('');
  useEffect(() => {
    if (!ledgerLoaded || checkedPeriod.current === cycle.key) return; // 账本还没读完：别按「0 条流水」误判成新用户
    checkedPeriod.current = cycle.key;
    if (settings.ledgerEnabled === false || ledgerEntries.length === 0) return; // 新用户走开局引导
    if (confirmedPeriod === cycle.key) return;
    void (async () => {
      let done: SettledPeriod[] = [];
      try {
        await ensureBudgetCarry();
        done = await settleLedgerPeriods();
      } catch { /* 没结成不挡规划窗；之后在「统计 → 结算」里还能再领 */ }
      setSettled(done);
      setBudgetMode('newCycle');
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ledgerLoaded, cycle.key]);

  // 从别处点进来的（设置里的「预算周期」、助手的预算提醒）：直接打开那一块
  useEffect(() => {
    if (!ledgerJump || !ledgerLoaded) return;
    setLedgerJump(null);
    if (ledgerJump === 'accounts') { setMode('accounts'); return; }
    setMode('ledger');
    if (ledgerJump === 'stats') setView('stats');
    else setBudgetMode(m => m ?? 'edit'); // 新一期的规划窗正开着：就用它
  }, [ledgerJump, ledgerLoaded, setLedgerJump]);

  /** 解析结果 → 确认卡：两笔以上进批量卡，否则进单笔卡（一笔都没读出来 = 手动填，把原话放进备注） */
  const present = (results: LedgerAIResult[], source: 'manual' | 'ai', fallbackNote?: string) => {
    if (results.length >= 2) setBatchReq({ rows: results, source });
    else if (results[0]) setEntryReq({ kind: 'new', parsed: results[0], source });
    else setEntryReq({ kind: 'new', note: fallbackNote });
  };

  /** 录入条的唯一入口：有字走解析，空着直接开手动表单 */
  const handleEntry = async () => {
    const text = nlText.trim();
    if (nlBusy) return;
    setShotHint(null);
    if (!text) { setEntryReq({ kind: 'new' }); return; }
    setNlBusy(true);
    try {
      const source: 'manual' | 'ai' = getAIConfig(settings) ? 'ai' : 'manual';
      // 账户表只在本机用来对名字，不发给模型（见 utils/ledgerAI）
      present(await parseLedgerBatch(text, settings, ledgerAccounts), source, text);
    } finally {
      setNlBusy(false);
    }
  };

  /** 拍照记账：选 / 拍一张 → 降采样 → 三级降级链解析 → 小票卡 / 单笔卡；结果一律先进确认卡，不直接落库 */
  const handleShot = async (file: File) => {
    if (shotBusy) return;
    setShotBusy(true);
    setShotHint(null);
    try {
      const dataUrl = await downscaleDataUrl(await readAsDataUrl(file));
      const { receipt, entries, ocrText } = await parseLedgerShot(dataUrl, settings, ledgerAccounts);
      if (receipt) {
        setReceiptReq({ receipt, image: dataUrl });
      } else if (entries.length) {
        present(entries, 'ai');
      } else if (ocrText) {
        // 认出了字但没读出金额：把原文塞回输入框，用户改两下再点「记一笔」
        setNlText(ocrText.slice(0, 80));
        setShotHint('认出了字，没读出金额。已经填进输入框，改完点「记一笔」');
      } else {
        setEntryReq({ kind: 'new' });
        setShotHint(getVisionAIConfig(settings) ? '这张没读出来，先手动填' : '读图要先在设置里配「视觉」模型，这次先手动填');
      }
    } catch {
      setShotHint('图片读不出来，换一张试试');
    } finally {
      setShotBusy(false);
    }
  };

  /** 点流水里的一行：支出 / 收入 / 转账打开来改；对账只能删 */
  const openEntry = useCallback((e: LedgerEntry) => {
    if (e.direction === 'adjust') setDeleteTarget(e);
    else setEntryReq({ kind: 'edit', entry: e });
  }, []);
  /** 记好了：流水跳到这笔所在的月，亮一会儿（正在搜索 / 只看某个账户时不动它的筛选） */
  const landed = (date: string) => {
    setFreshSince(openedAt.current);
    if (!query.trim()) setListMonth(date.slice(0, 7));
  };
  const onEntryDone = (r: EntryDone) => {
    // 「再记」：表还开着接着填下一笔，不关、不放庆祝
    if (!r.more) setEntryReq(null);
    if (r.kind === 'delete') return;
    if (r.kind === 'create') {
      setNlText('');
      landed(r.date);
      if (!r.more) setSavedNote(r.summary);
    } else if (!query.trim()) {
      setListMonth(r.date.slice(0, 7));
    }
  };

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
            className="relative mt-2 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p5-red,#c00008)]"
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
              data-vt="title"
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
          <GhostWords words={['LEDGER']} className="right-[2px] top-[26px] text-[62px]" />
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
          {needsSetup && <SetupBanner onClick={() => setAdjust({})} />}
          <LedgerHero onBudget={() => setBudgetMode('edit')} onAdjust={() => setAdjust({})} />
          <EntryBar
            text={nlText} onText={setNlText} busy={nlBusy} onGo={() => void handleEntry()}
            onShot={f => void handleShot(f)} shotBusy={shotBusy} hint={shotHint}
          />

          <motion.div {...riseIn(4)} className="mt-4">
            <SegmentTabs
              items={[{ key: 'list', label: '流水' }, { key: 'stats', label: '统计' }]}
              value={view}
              onChange={setView}
              layoutId="ledger-view"
            />
          </motion.div>

          {view === 'list' ? (
            <motion.section {...riseIn(5)} className="mt-4">
              <LedgerList
                $={$} month={listMonth} onMonth={setListMonth} query={query} onQuery={setQuery} account={accountFilter} onAccount={setAccountFilter}
                freshSince={freshSince} onOpen={openEntry}
              />
            </motion.section>
          ) : (
            // 红主题：统计里的灰字直接排在黑舞台上，要翻成纸色才读得出来（纸卡里面的照旧）
            <div className={`mt-4 ${p5 ? 'p5-onink' : ''}`}><LedgerStats /></div>
          )}
        </>
      )}

      {mode === 'accounts' && (
        <div className="mt-4">
          {parked && (
            <div className="lk lk-stage mb-3.5 flex items-center gap-2">
              <button type="button" className="lk-linkrow lk-s" onClick={() => { setEntryReq({ kind: 'resume', parked }); setParked(null); }}>
                <LkIcon name="pen" size={18} /><span className="min-w-0 flex-1 truncate">还有一笔没记完，改完账户接着记</span><LkIcon name="right" size={17} sw={2.2} />
              </button>
              <button type="button" className="lk-iconbtn" aria-label="不记了" onClick={() => setParked(null)}><LkIcon name="x" size={18} /></button>
            </div>
          )}
          <AccountBoard
            $={$}
            onTransfer={preset => setEntryReq({ kind: 'new', direction: 'transfer', ...preset })}
            onAdjust={only => setAdjust({ only })}
            onOpenEntry={openEntry}
            onShowEntries={name => { setAccountFilter(name); setQuery(''); setView('list'); setMode('ledger'); }}
          />
        </div>
      )}

      {mode === 'assets' && <div className="mt-4"><AssetBoard /></div>}

      {/* 落账庆祝：复用各频道「今日完成」演出，标题换「记账完成」 */}
      <LedgerSavedModal isOpen={!!savedNote} onClose={() => setSavedNote(null)} title={savedNote ?? ''} />

      {/* 记一笔 / 改一笔 / 记退款 */}
      <EntrySheet
        request={entryReq}
        $={$}
        onClose={() => setEntryReq(null)}
        onDone={onEntryDone}
        onRefund={e => setEntryReq({ kind: 'refund', of: e })}
        onManageAccounts={p => { setParked(p); setEntryReq(null); setMode('accounts'); }}
      />
      <LkToastHost />

      {/* 多笔批量确认卡 */}
      <BatchSheet
        request={batchReq}
        $={$}
        onClose={() => setBatchReq(null)}
        onDone={(n, date) => {
          setBatchReq(null);
          setNlText('');
          landed(date);
          if (n > 0) setSavedNote(`共 ${n} 笔已入账`);
        }}
      />

      {/* 一张小票：对总数、逐项记或合成一笔 */}
      <ReceiptSheet
        request={receiptReq}
        $={$}
        onClose={() => setReceiptReq(null)}
        onDone={(n, date, total) => {
          setReceiptReq(null);
          landed(date);
          setSavedNote(n > 1 ? `小票 ${n} 笔 · ${$}${fmtMoney(total)}` : `−${$}${fmtMoney(total)} · 小票`);
        }}
      />

      {/* 预算设置 / 新一程规划 */}
      <BudgetSheet mode={budgetMode} $={$} settled={settled} onClose={() => setBudgetMode(null)} />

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
    </motion.div>
    </P5RPage>
    </P3RPage>
  );
};
