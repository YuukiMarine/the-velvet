/**
 * LedgerHero — 记账首屏的主卡（第 38 批 s 从 pages/Ledger 拆出来）：月余额 / 总余额 + 预算进度 + 几个按钮。
 *
 * 各频道的舞台照旧（红 = 爆炸底 + 仪表环，蓝 = 斜白卡 + 近 9 日梯级，黄 = 同心环，自定义 = 甜甜圈卡），这一批改的是：
 *   · 红：金额换成黑底纸字的斜条 + 红硬影，标签 / 预算各有一块底，不再红字压在白星上；
 *   · 金额按长度收字号，五六位数也不会顶出圈；
 *   · 「今天没花钱」：今天还没有真收支时才出现，点了算这一天有在记账（期末奖励要数记账的天数）。
 */
import { useMemo, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { Donut } from '@/components/ledger/Donut';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBtn, LkIc } from '@/components/ledger/ui/parts';
import { showLkToast } from '@/components/ledger/ui/toast';
import { useUiChannel } from '@/ui/useUiChannel';
import { P4Flower } from '@/ui/p4Kit';
import { P3R, slantClip } from '@/components/p3r/kit';
import { P5R, P5Star, roughQuad, roughSlant, starPts } from '@/components/p5r/kit';
import { triggerLightHaptic } from '@/utils/feedback';
import { fitSize, fmtMoney, fmtSigned, roundMoney, sym } from '@/utils/ledgerFormat';
import { activeDays, expenseOf, periodRecap, spendDayOf } from '@/utils/ledgerMath';
import { periodOf, shiftDay } from '@/utils/ledgerPeriods';
import { budgetPulse } from '@/utils/ledgerBudget';

const popIn = {
  initial: { opacity: 0, scale: 0.93, y: 14 },
  animate: { opacity: 1, scale: 1, y: 0 },
  transition: { delay: 0.15, type: 'spring' as const, stiffness: 300, damping: 22 },
};

function useHero() {
  const s = useAppStore(useShallow(st => ({
    settings: st.settings, entries: st.ledgerEntries, budgets: st.budgets, rules: st.ledgerCycleRules, noSpend: st.ledgerNoSpendDays,
    setNoSpendToday: st.setNoSpendToday, getTotalBalance: st.getTotalBalance, getPeriodExpense: st.getPeriodExpense,
    getPeriodIncome: st.getPeriodIncome, getSavings: st.getSavings,
  })));
  const { entries, rules, budgets, noSpend } = s;
  const $ = sym(s.settings.currency);
  const today = toLocalDateKey();
  // 今天落在哪一期（自然月 / 发薪日周期 / 换切法时的过渡期，见 utils/ledgerPeriods）
  const cycle = useMemo(() => periodOf(rules, today), [rules, today]);
  const budget = budgets.find(b => b.period === cycle.key);
  const hasBudget = budget?.monthlyLimit != null;
  const lim = budget?.monthlyLimit ?? 0;
  const spent = s.getPeriodExpense(cycle.key);
  const left = roundMoney(lim - spent);
  // 今日还可花 =（预算 − 今天之前花的 − 已经提前记在后面几天的）÷ 含今天剩下的天数 − 今天花的（见 utils/ledgerBudget）
  const pulse = useMemo(() => budgetPulse(entries, cycle, lim, today), [entries, cycle, lim, today]);
  const todayLeft = hasBudget ? pulse.todayLeft : 0;

  // 总余额的资金构成（两段精确等于总余额）：本期支出先扣「本期收入」，花光再扣「结转」
  const total = s.getTotalBalance();
  const income = s.getPeriodIncome(cycle.key);
  const opening = total - income + spent; // 结转：本期之前带进来的钱（对账校准的差额也在这里）

  const [view, setView] = useState<'month' | 'total'>('month');
  return {
    $, today, cycle, hasBudget, lim, spent, left, total, noSpend, entries,
    /** 不是一个整自然月的，页面上的「本月…」改口叫「本期…」 */
    per: cycle.monthly ? '本月' : '本期',
    over: hasBudget && left < 0,
    ratio: hasBudget && lim > 0 ? left / lim : 1,
    todayLeft, todayOver: todayLeft < 0,
    savings: s.getSavings(),
    fundIncome: Math.max(0, income - spent),
    fundCarried: Math.max(0, opening - Math.max(0, spent - income)),
    fundBase: total + spent, // 进度环满刻度（= 结转 + 本期收入；空缺 = 本期已花）
    view, flip: () => setView(v => (v === 'month' ? 'total' : 'month')),
    /** 圈里的大数字 */
    main: view === 'total' ? fmtSigned(total, $) : hasBudget ? fmtSigned(left, $) : `${$}${fmtMoney(spent)}`,
    /** 今天还没有真收支、又有预算要守：才问「今天没花钱？」 */
    askNoSpend: hasBudget && activeDays(entries, today, today) === 0,
    noSpendOn: noSpend.includes(today),
    toggleNoSpend: async () => {
      const on = !noSpend.includes(today);
      triggerLightHaptic();
      await s.setNoSpendToday(on);
      if (!on) return;
      const r = periodRecap(entries, cycle, budget, [...noSpend, today]);
      showLkToast({
        icon: 'okc',
        text: r.tracked ? '记下了：今天没花钱，也算记过账' : `记下了：今天没花钱，也算记过账（本期 ${r.days} / ${r.terms.minDays} 天）`,
      });
    },
  };
}
type Hero = ReturnType<typeof useHero>;
interface Acts { onBudget: () => void; onAdjust: () => void }

const FLIP_LABEL = { month: '切换到总余额', total: '切换到月余额' } as const;

const NoSpendBtn = ({ h }: { h: Hero }) => !h.askNoSpend ? null : (
  <motion.button
    type="button" className="lk-nospend lk-s" aria-pressed={h.noSpendOn} onClick={() => void h.toggleNoSpend()}
    initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.2, delay: 0.25 }}
  >
    <LkIcon name="okc" size={17} sw={2.2} />今天没花钱
  </motion.button>
);

export function LedgerHero(acts: Acts) {
  const h = useHero();
  const channel = useUiChannel();
  if (channel === 'p5') return <StarHero h={h} {...acts} />;
  if (channel === 'p3') return <SlantHero h={h} {...acts} />;
  return <RingHero h={h} p4={channel === 'p4'} {...acts} />;
}

// ── 红：爆炸底 + 黑环仪表 ─────────────────────────────────────
function StarHero({ h, onBudget, onAdjust }: { h: Hero } & Acts) {
  const { $, per, hasBudget, lim, over, view } = h;
  const R = 2 * Math.PI * 101;
  const line = view === 'total'
    ? `收入剩余 ${$}${fmtMoney(h.fundIncome)} · 结转 ${$}${fmtMoney(h.fundCarried)}`
    : !hasBudget ? `${per}还没设预算`
      : over ? `${per}已超 ${$}${fmtMoney(-h.left)}`
        : `${per}预算剩 ${$}${fmtMoney(h.left)}${h.todayLeft > 0 ? ` · 今日可花 ${$}${fmtMoney(h.todayLeft)}` : h.todayOver ? ` · 今日已超 ${$}${fmtMoney(-h.todayLeft)}` : ''}`;
  const slab = (seed: number, face: string, frame: string): ReactNode => (
    <>
      <span aria-hidden className="absolute inset-0" style={{ transform: 'translate(3px,4px)', background: '#000000', clipPath: roughSlant(seed, 13, 3) }} />
      <span aria-hidden className="absolute inset-0" style={{ background: frame, clipPath: roughSlant(seed, 13, 3) }} />
      <span aria-hidden className="absolute inset-[2.5px]" style={{ background: face, clipPath: roughSlant(seed + 1, 12, 2.5) }} />
    </>
  );
  const btn = 'relative shrink-0 cursor-pointer whitespace-nowrap px-5 py-2 text-[15px] font-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p5-red,#c00008)]';
  return (
    <motion.section {...popIn} className="relative mt-5 pb-1">
      {/* 红爆炸底衬（撑满通栏，尖刺边缘）+ 黑碎片 */}
      <div aria-hidden className="pointer-events-none absolute -inset-x-5 -top-3 bottom-14" style={{ zIndex: -1 }}>
        <span className="absolute inset-0" style={{ background: P5R.red, clipPath: 'polygon(0 12%, 13% 3%, 27% 14%, 44% 0, 58% 12%, 74% 2%, 88% 15%, 100% 6%, 96% 47%, 100% 88%, 84% 79%, 70% 96%, 55% 84%, 40% 100%, 24% 83%, 9% 95%, 3% 52%)' }} />
        <span className="absolute" style={{ left: 0, top: '18%', width: 120, height: 150, background: '#050505', clipPath: 'polygon(0 6%, 62% 0, 100% 44%, 48% 100%, 0 78%)' }} />
        <span className="absolute" style={{ right: 0, bottom: '6%', width: 130, height: 120, background: '#050505', clipPath: 'polygon(24% 0, 100% 14%, 100% 100%, 0 86%)' }} />
      </div>

      {/* 仪表：纸环带 + 黑盘 + 红进度弧；星退到底纹的亮度，字不再压在白星上 */}
      <div className="relative mx-auto w-[262px]">
        <svg viewBox="0 0 240 240" className="w-full" aria-hidden>
          <circle cx="120" cy="120" r="106" fill="#050505" />
          <circle cx="120" cy="120" r="101" fill="none" stroke={P5R.paper} strokeWidth="9" />
          {hasBudget && (
            <motion.circle
              cx="120" cy="120" r="101" fill="none" stroke={over ? 'var(--p5-red-deep, #8e0000)' : P5R.red} strokeWidth="9"
              strokeLinecap="butt" transform="rotate(-90 120 120)"
              initial={{ strokeDasharray: `0 ${R}` }}
              animate={{ strokeDasharray: `${Math.max(0, Math.min(1, lim > 0 ? h.spent / lim : 0)) * R} ${R}` }}
              transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            />
          )}
          <circle cx="120" cy="120" r="92" fill="#050505" />
          <polygon points={starPts(120, 126, 84)} fill="#2a2a2a" />
        </svg>
        <button
          type="button" onClick={h.flip} aria-label={FLIP_LABEL[view]}
          className="absolute inset-0 flex cursor-pointer flex-col items-center justify-center focus-visible:outline-none"
        >
          <span className="relative z-10 px-2 pb-[3px] pt-1 text-[13px] font-black leading-none text-white" style={{ background: P5R.red, transform: 'rotate(-4deg) translateY(4px)' }}>
            {view === 'total' ? '总余额' : hasBudget ? '月余额' : `${per}已花`}
          </span>
          <span
            className="mt-1.5 whitespace-nowrap px-3.5 pb-[7px] pt-1.5 font-black leading-none tabular-nums"
            style={{ background: '#050505', color: P5R.paper, fontSize: fitSize(h.main, 196, 42), transform: 'rotate(-3deg)', boxShadow: `5px 5px 0 ${P5R.red}, 0 0 0 3px ${P5R.paper}` }}
          >
            {h.main}
          </span>
          <span className="mt-3 px-2 py-[3px] text-[12px] font-black leading-none" style={{ background: P5R.paper, color: '#050505' }}>
            {view === 'total' ? `点一下看${per}` : hasBudget ? `预算 ${$}${fmtMoney(lim)}` : '未设预算'}
          </span>
        </button>
        {/* 左黑星 / 右红星（纸描边，稿上的两颗卫星） */}
        <P5Star size={54} fill="#050505" ring2={P5R.paper} rot={-14} className="pointer-events-none absolute -left-9 top-8" />
        <P5Star size={72} fill={P5R.red} ring2={P5R.paper} rot={12} className="pointer-events-none absolute -right-11 bottom-6" />
      </div>

      {!h.cycle.monthly && <div className="relative mt-2 text-center text-[12px] font-black" style={{ color: P5R.white }}>本期 {h.cycle.label}</div>}
      <div className="relative mt-2 text-center text-[13px] font-black tabular-nums" style={{ color: P5R.white, textShadow: '2px 2px 0 #000000' }}>{line}</div>

      <div className="lk relative mt-3 flex flex-wrap items-center justify-center gap-2">
        <motion.button type="button" whileTap={{ x: 2, y: 3 }} onClick={onBudget} className={`${btn} text-white`}>
          {slab(321, '#050505', P5R.paper)}<span className="relative">{hasBudget ? '编辑预算' : '设置预算'}</span>
        </motion.button>
        <motion.button type="button" whileTap={{ x: 2, y: 3 }} onClick={onAdjust} className={btn} style={{ color: '#050505' }}>
          {slab(323, P5R.paper, '#050505')}<span className="relative">对账</span>
        </motion.button>
        <NoSpendBtn h={h} />
      </div>
    </motion.section>
  );
}

// ── 蓝 / 粉：大斜白卡 + 近 9 日梯级 ───────────────────────────
/** 近 9 日的日支出（上旧下今）：卡左侧那排斜条的长短 */
function useLast9(h: Hero) {
  return useMemo(() => {
    const days = Array.from({ length: 9 }, (_, i) => ({ key: shiftDay(h.today, i - 8), spent: 0 }));
    const idx = new Map(days.map((d, i) => [d.key, i]));
    for (const e of h.entries) {
      if (e.direction !== 'expense') continue;
      const i = idx.get(spendDayOf(e, h.entries));
      if (i != null) days[i].spent += expenseOf(e);
    }
    for (const d of days) d.spent = Math.max(0, d.spent); // 退款比花的多的那天按 0 画
    return { days, max: Math.max(1, ...days.map(d => d.spent)), avg: days.reduce((sum, d) => sum + d.spent, 0) / 9 };
  }, [h.entries, h.today]);
}

function SlantHero({ h, onBudget, onAdjust }: { h: Hero } & Acts) {
  const { $, per, hasBudget, lim, over, view } = h;
  const last9 = useLast9(h);
  const btn = 'px-5 py-2.5 text-[14px] font-black whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p3r-blue,#1b57ff)]';
  const btnStyle = { clipPath: slantClip(9), background: P3R.panelGlass, color: P3R.ink };
  const pill = (tone: 'bad' | 'ok', label: string, value: number) => (
    <div className="inline-flex items-baseline gap-1.5 px-4 py-1" style={{ clipPath: slantClip(8), background: tone === 'bad' ? 'rgba(240,65,127,0.1)' : 'rgba(var(--p3r-cyan-rgb,53,209,232),0.16)', color: tone === 'bad' ? P3R.magenta : P3R.blueDeep }}>
      <span className="text-[12.5px] font-bold">{label}</span>
      <span className="text-lg font-black tabular-nums">{$}{fmtMoney(value)}</span>
    </div>
  );
  return (
    <motion.section {...popIn} className="mt-5">
      <div className="relative px-6 py-7" style={{ clipPath: 'polygon(34px 0, 100% 0, calc(100% - 34px) 100%, 0 100%)', background: P3R.panelGlass }}>
        {/* 左侧梯级：近 9 日的日支出图。宽 ∝ 当日支出 / 9 日峰值；没花钱是短灰桩；超 9 日均值 1.5 倍翻洋红；今天恒亮蓝 */}
        <div aria-hidden className="absolute bottom-6 left-7 top-6 flex w-[56px] flex-col justify-between" title="近 9 日支出">
          {last9.days.map((d, i) => {
            const isToday = i === last9.days.length - 1;
            const hot = !isToday && last9.avg > 0 && d.spent > last9.avg * 1.5;
            return (
              <span
                key={d.key} className="h-[9px] transition-[width] duration-500"
                style={{
                  width: d.spent === 0 ? 8 : 12 + (d.spent / last9.max) * 36,
                  marginLeft: (last9.days.length - 1 - i) * 1.6,
                  background: d.spent === 0 ? 'rgba(138,151,173,0.35)' : isToday ? P3R.blue : hot ? P3R.magenta : 'rgba(var(--p3r-cyan-rgb,53,209,232),0.9)',
                  clipPath: 'polygon(5px 0, 100% 0, calc(100% - 5px) 100%, 0 100%)',
                }}
              />
            );
          })}
          <span className="mt-0.5 text-[10px] font-black leading-none" style={{ color: P3R.grey }}>近9日</span>
        </div>
        <button
          type="button" onClick={h.flip} aria-label={FLIP_LABEL[view]}
          className="relative mx-auto block w-full pl-14 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p3r-blue,#1b57ff)]"
        >
          <div className="text-[16px] font-black" style={{ color: P3R.blue }}>{view === 'total' ? '总余额' : hasBudget ? '月余额' : `${per}已花`}</div>
          <div className="mt-1 whitespace-nowrap font-black italic tabular-nums" style={{ color: P3R.blue, fontSize: fitSize(h.main, 232, 56), lineHeight: '56px' }}>{h.main}</div>
          <div aria-hidden className="mx-auto mt-3.5 flex h-[2px] w-[210px] max-w-full items-center" style={{ background: 'rgba(var(--p3r-blue-rgb,27,87,255),0.45)' }}>
            <span className="h-[4px] w-8" style={{ background: P3R.blue }} />
          </div>
          {view === 'month' ? (
            <div className="mt-2.5 text-[14px] font-bold" style={{ color: P3R.grey }}>{hasBudget ? `预算 ${$}${fmtMoney(lim)}` : '未设预算'}</div>
          ) : (
            <div className="mt-2.5 flex flex-wrap justify-center gap-x-4 gap-y-1 text-[12.5px] font-bold" style={{ color: P3R.inkSoft }}>
              <span className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-2.5" style={{ background: '#34d399', clipPath: slantClip(2) }} />收入剩余 <b className="tabular-nums">{$}{fmtMoney(h.fundIncome)}</b></span>
              <span className="flex items-center gap-1.5"><span aria-hidden className="h-2 w-2.5" style={{ background: '#818cf8', clipPath: slantClip(2) }} />结转 <b className="tabular-nums">{$}{fmtMoney(h.fundCarried)}</b></span>
              {h.savings > 0 && <span className="flex items-center gap-1"><LkIcon name="pig" size={15} />攒下 <b className="tabular-nums">{$}{fmtMoney(h.savings)}</b></span>}
            </div>
          )}
        </button>
        {/* 卡右下青三角 */}
        <span aria-hidden className="absolute bottom-0 right-10 h-5 w-9" style={{ background: 'rgba(var(--p3r-cyan-rgb,53,209,232),0.85)', clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }} />
      </div>

      {!h.cycle.monthly && <div className="mt-1.5 text-center text-[12px] font-bold" style={{ color: P3R.grey }}>本期 {h.cycle.label}</div>}

      {/* 预算消耗：斜切横条，已花蓝青渐变 / 超支洋红 */}
      {view === 'month' && hasBudget && (
        <>
          <div className="mt-3.5 px-6">
            <div className="relative h-[11px] w-full overflow-hidden" style={{ background: 'rgba(var(--p3r-wash, 207,234,246), 0.8)', clipPath: slantClip(3) }}>
              <motion.div
                className="absolute inset-y-0 left-0"
                style={{ background: over ? P3R.magenta : `linear-gradient(90deg, ${P3R.blue}, ${P3R.cyan})`, clipPath: slantClip(3) }}
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(3, Math.min(100, lim > 0 ? (h.spent / lim) * 100 : 0))}%` }}
                transition={{ type: 'spring', stiffness: 110, damping: 20, delay: 0.1 }}
              />
            </div>
            <div className="mt-1 flex justify-between text-[11px] font-black tabular-nums" style={{ color: P3R.grey }}>
              <span>已花 {$}{fmtMoney(h.spent)}</span>
              <span>{lim > 0 ? Math.round((h.spent / lim) * 100) : 0}%</span>
            </div>
          </div>
          <div className="mt-2 flex flex-col items-center gap-1">
            {over ? pill('bad', `${per}已超`, -h.left)
              : h.todayOver ? pill('bad', '今日已超', -h.todayLeft)
                : h.todayLeft > 0 ? pill('ok', '今日还可花', h.todayLeft) : null}
            <span className="text-[12.5px] font-semibold tabular-nums" style={{ color: P3R.grey }}>
              {over ? <>预算 {$}{fmtMoney(lim)} · 已花 {$}{fmtMoney(h.spent)}</> : <>{per}预算剩 <b>{$}{fmtMoney(h.left)}</b> / {$}{fmtMoney(lim)}</>}
            </span>
          </div>
        </>
      )}

      <div className="lk mt-3.5 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={onBudget} className={btn} style={btnStyle}>{hasBudget ? '编辑预算' : '设置预算'}</button>
        <button type="button" onClick={onAdjust} className={btn} style={btnStyle}>对账</button>
        <NoSpendBtn h={h} />
      </div>
    </motion.section>
  );
}

// ── 黄 / 自定义：预算环 ───────────────────────────────────────
function RingHero({ h, p4, onBudget, onAdjust }: { h: Hero; p4: boolean } & Acts) {
  const { $, per, hasBudget, lim, over, view } = h;
  const ringColor = !hasBudget ? 'var(--vt-line-hex, #cbd5e1)' : over ? '#ef4444' : h.ratio <= 0.2 ? '#f59e0b' : '#10b981';
  const num = 'mt-0.5 whitespace-nowrap font-black text-gray-900 dark:text-white tabular-nums';
  const pill = (bad: boolean, label: string, value: number) => (
    <div className={`inline-flex items-baseline gap-1.5 px-3.5 py-1 rounded-full ${bad ? 'bg-rose-50 dark:bg-rose-500/15' : 'bg-emerald-50 dark:bg-emerald-900/20'}`}>
      <span className={`text-[12.5px] ${bad ? 'text-rose-500 dark:text-rose-300' : 'text-emerald-700 dark:text-emerald-300'}`}>{label}</span>
      <span className={`text-lg font-black tabular-nums ${bad ? 'text-rose-500 dark:text-rose-300' : 'text-emerald-600 dark:text-emerald-300'}`}>{$}{fmtMoney(value)}</span>
    </div>
  );
  const skewBtn = (bg: string, label: string, onClick: () => void) => (
    <button
      type="button" onClick={onClick} className="flex shrink-0 items-center whitespace-nowrap px-3.5 py-2.5 text-[13px] font-black text-white transition-transform active:scale-95"
      style={{ background: bg, borderRadius: 14, transform: 'skewX(-8deg)', boxShadow: '0 3px 0 rgba(19,19,19,0.22)' }}
    >
      <span className="flex items-center gap-1.5" style={{ transform: 'skewX(8deg)' }}><P4Flower size={14} color="#ffffff" />{label}</span>
    </button>
  );
  return (
    <motion.section
      {...popIn}
      className={p4 ? 'relative mt-4 p-5 pb-1' : 'mt-4 bg-gradient-to-b from-white to-gray-50/60 dark:from-gray-800 dark:to-gray-800/60 rounded-2xl shadow-lg p-5'}
    >
      {/* P4 舞台装饰与进度环必须同心：装饰用 absolute inset-0 居中，圆心由布局保证，环尺寸怎么改都不会错开 */}
      <div className={`relative mx-auto w-56 ${p4 ? 'p4-onlight' : ''}`}>
        {/* zIndex -1：装饰环比 224 的环盒大一圈，不沉到负层就会盖住下方那行字 */}
        {p4 && (
          <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center" style={{ zIndex: -1 }}>
            {/* shrink-0 必带：外层是 flex 居中盒且只有 224px 宽，不锁的话 300px 的 svg 会被压到 224 */}
            <svg width="300" height="300" viewBox="-150 -150 300 300" className="shrink-0">
              <circle r="92" fill="#fff9dd" />
              {/* 两圈同心装饰：橙粗环贴着进度环外缘，再外一圈奶油细环 */}
              <circle r="118" fill="none" stroke="var(--p4-orange, #f9a11b)" strokeWidth="12" />
              <circle r="140" fill="none" stroke="var(--p4-cream, #fff6d0)" strokeWidth="7" />
            </svg>
          </div>
        )}
        <Donut
          variant="hero"
          segments={view === 'month' ? [{ value: Math.max(0, Math.min(1, h.ratio)), color: ringColor }] : [{ value: h.fundIncome, color: '#34d399' }, { value: h.fundCarried, color: '#818cf8' }]}
          total={view === 'month' ? 1 : h.fundBase}
        >
          <button type="button" onClick={h.flip} className="flex flex-col items-center focus:outline-none active:scale-95 transition-transform" aria-label={FLIP_LABEL[view]}>
            <span className="inline-flex items-center gap-1 text-xs text-gray-500 dark:text-gray-400">
              {view === 'total' ? '总余额' : hasBudget ? '月余额' : `${per}已花`} <span className="text-[11px] opacity-70">⇄ {view === 'total' ? '月余额' : '总余额'}</span>
            </span>
            <span className={num} style={{ fontSize: fitSize(h.main, 156, 30), lineHeight: '36px' }}>{h.main}</span>
            {view === 'month'
              ? <span className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{hasBudget ? `预算 ${$}${fmtMoney(lim)}` : '未设预算'}</span>
              : h.savings > 0 && <span className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400"><LkIcon name="pig" size={14} />攒下 {$}{fmtMoney(h.savings)}</span>}
          </button>
        </Donut>
      </div>

      {!h.cycle.monthly && <div className="mb-1.5 -mt-1 text-center text-xs text-gray-500 dark:text-gray-400">本期 {h.cycle.label}</div>}

      {/* 黄：外圈装饰环比环盒往下多 32px。「今日还可花」那块有自己的底，骑在环上没事；光是一行字就得让到环外面去 */}
      {!hasBudget && view === 'month' ? p4 && <div aria-hidden className="h-[26px]" /> : view === 'month' ? (
        <div className="-mt-1 flex flex-col items-center gap-1.5">
          {over ? pill(true, `${per}已超`, -h.left)
            : h.todayOver ? pill(true, '今日已超', -h.todayLeft)
              : h.todayLeft > 0 ? pill(false, '今日还可花', h.todayLeft) : p4 && <div aria-hidden className="h-[32px]" />}
          <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
            {over ? <>预算 {$}{fmtMoney(lim)} · 已花 {$}{fmtMoney(h.spent)}</>
              : <>{per}预算剩 <b>{$}{fmtMoney(h.left)}</b> / {$}{fmtMoney(lim)}</>}
          </span>
        </div>
      ) : (
        <div className={`flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-gray-600 dark:text-gray-400 ${p4 ? 'pt-[38px]' : '-mt-1'}`}>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: '#34d399' }} />收入剩余 <b className="tabular-nums">{$}{fmtMoney(h.fundIncome)}</b></span>
          <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: '#818cf8' }} />结转 <b className="tabular-nums">{$}{fmtMoney(h.fundCarried)}</b></span>
        </div>
      )}

      <div className={`lk relative mt-4 flex flex-wrap items-center justify-center gap-2 ${p4 ? '-mx-4' : ''}`}>
        {p4 ? (
          <>
            {skewBtn('var(--ui-accent)', hasBudget ? '编辑预算' : '设置预算', onBudget)}
            {skewBtn('#f06a13', '对账', onAdjust)}
          </>
        ) : (
          <>
            <LkBtn size="sm" style={{ width: 'auto' }} onClick={onBudget}>{hasBudget ? '编辑预算' : '设置预算'}</LkBtn>
            <LkBtn size="sm" style={{ width: 'auto' }} onClick={onAdjust}>对账</LkBtn>
          </>
        )}
        <NoSpendBtn h={h} />
      </div>
    </motion.section>
  );
}

// ── 开局引导：一笔流水都没有时，先把现在的余额填上（不然第一笔就变负） ──
export function SetupBanner({ onClick }: { onClick: () => void }) {
  const channel = useUiChannel();
  const title = '先设置你当前的余额';
  const body = '告诉我你现在大概有多少钱，记账才准——之后随时可「对账」修正。';
  if (channel === 'p5') {
    return (
      <motion.button
        type="button" onClick={onClick} whileTap={{ x: 2, y: 3 }}
        className="relative mt-4 block w-full cursor-pointer text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p5-red,#c00008)]"
      >
        <span aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: 'translate(4px,5px)', background: '#050505', clipPath: roughQuad(311, 7) }} />
        <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: '#050505', clipPath: roughQuad(312, 6) }} />
        <span aria-hidden className="pointer-events-none absolute inset-[3px]" style={{ background: P5R.paper, clipPath: roughQuad(313, 4) }} />
        <span className="relative flex items-center gap-3 px-4 py-3">
          <P5Star size={30} fill={P5R.red} className="shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-black" style={{ color: P5R.red }}>{title}</span>
            <span className="mt-0.5 block text-[12.5px] font-bold leading-snug" style={{ color: '#050505' }}>{body}</span>
          </span>
          <span aria-hidden className="shrink-0" style={{ color: '#050505' }}><LkIcon name="right" size={20} sw={2.6} /></span>
        </span>
      </motion.button>
    );
  }
  return (
    <div className="lk mt-4">
      <button type="button" className="lk-card lk-s lk-li" onClick={onClick} style={{ paddingTop: 12, paddingBottom: 12 }}>
        <LkIc name="wallet" tone="move" />
        <span className="mid">
          <span className="t1" style={{ color: 'var(--lk-accent)' }}>{title}</span>
          <span className="lk-fine block">{body}</span>
        </span>
        <LkIcon name="right" size={18} sw={2.2} />
      </button>
    </div>
  );
}
