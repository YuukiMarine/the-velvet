/**
 * 记账首屏那块钱牌要的数：这一期还剩多少、总余额、今天还能花多少、近 9 天每天花了多少。
 */
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { showLkToast } from '@/components/ledger/ui/toast';
import { useAppStore, toLocalDateKey } from '@/store';
import { triggerLightHaptic } from '@/utils/feedback';
import { budgetPulse } from '@/utils/ledgerBudget';
import { roundMoney, sym } from '@/utils/ledgerFormat';
import { activeDays, expenseOf, periodRecap, spendDayOf } from '@/utils/ledgerMath';
import { dayDiff, periodOf, shiftDay } from '@/utils/ledgerPeriods';

export interface DaySpend { key: string; spent: number; kind: 'today' | 'none' | 'hot' | 'plain'; /** 占 9 天里最高那天的几成 */ share: number }

export function useWallet() {
  const s = useAppStore(useShallow((st) => ({
    settings: st.settings, entries: st.ledgerEntries, budgets: st.budgets, rules: st.ledgerCycleRules, noSpend: st.ledgerNoSpendDays,
    setNoSpendToday: st.setNoSpendToday, getTotalBalance: st.getTotalBalance, getPeriodExpense: st.getPeriodExpense,
    getPeriodIncome: st.getPeriodIncome, getSavings: st.getSavings,
  })));
  const { entries, rules, budgets, noSpend } = s, $ = sym(s.settings.currency), today = toLocalDateKey();
  // 今天落在哪一期（自然月 / 发薪日周期 / 换切法时的过渡期，见 utils/ledgerPeriods）
  const cycle = useMemo(() => periodOf(rules, today), [rules, today]);
  const budget = budgets.find((b) => b.period === cycle.key), hasBudget = budget?.monthlyLimit != null, lim = budget?.monthlyLimit ?? 0;
  const spent = s.getPeriodExpense(cycle.key), left = roundMoney(lim - spent);
  // 今日还可花 =（预算 − 今天之前花的 − 已经提前记在后面几天的）÷ 含今天剩下的天数 − 今天花的（见 utils/ledgerBudget）
  const pulse = useMemo(() => budgetPulse(entries, cycle, lim, today), [entries, cycle, lim, today]);
  // 总余额的资金构成（两段精确等于总余额）：本期支出先扣「本期收入」，花光再扣「结转」
  const total = s.getTotalBalance(), income = s.getPeriodIncome(cycle.key), opening = total - income + spent; // 结转：本期之前带进来的钱（对账校准的差额也在这里）
  const [view, setView] = useState<'month' | 'total'>('month');

  /** 近 9 日的日支出（上旧下今）：今天恒亮；没花钱是短桩；超出 9 日均值一半的翻红 */
  const days = useMemo<DaySpend[]>(() => {
    const list = Array.from({ length: 9 }, (_, i) => ({ key: shiftDay(today, i - 8), spent: 0 })), at = new Map(list.map((d, i) => [d.key, i]));
    for (const e of entries) {
      if (e.direction !== 'expense') continue;
      const i = at.get(spendDayOf(e, entries));
      if (i != null) list[i].spent += expenseOf(e);
    }
    for (const d of list) d.spent = Math.max(0, d.spent); // 退款比花的多的那天按 0 画
    const max = Math.max(1, ...list.map((d) => d.spent)), avg = list.reduce((sum, d) => sum + d.spent, 0) / 9;
    return list.map((d) => ({ ...d, share: d.spent / max, kind: d.key === today ? 'today' : d.spent === 0 ? 'none' : avg > 0 && d.spent > avg * 1.5 ? 'hot' : 'plain' }));
  }, [entries, today]);

  return {
    $, cycle, hasBudget, lim, spent, left, total, days,
    /** 不是一个整自然月的，页面上的「本月…」改口叫「本期…」 */
    monthly: !!cycle.monthly,
    over: hasBudget && left < 0,
    /** 这一期过去了几成（没设预算时拿它当刻度） */
    passed: Math.min(1, (dayDiff(cycle.start, today) + 1) / (dayDiff(cycle.start, cycle.end) + 1)),
    todayLeft: hasBudget ? pulse.todayLeft : 0,
    savings: s.getSavings(),
    fundIncome: Math.max(0, income - spent),
    fundCarried: Math.max(0, opening - Math.max(0, spent - income)),
    view, flip: () => setView((v) => (v === 'month' ? 'total' : 'month')),
    /** 今天还没有真收支、又有预算要守：才问「今天没花钱？」 */
    askNoSpend: hasBudget && activeDays(entries, today, today) === 0,
    noSpendOn: noSpend.includes(today),
    toggleNoSpend: async () => {
      const on = !noSpend.includes(today);
      triggerLightHaptic();
      await s.setNoSpendToday(on);
      if (!on) return;
      const r = periodRecap(entries, cycle, budget, [...noSpend, today]);
      // @copy
      showLkToast({ icon: 'okc', text: r.tracked ? '记下了：今天没花钱，也算记过账' : `记下了：今天没花钱，也算记过账（本期 ${r.days} / ${r.terms.minDays} 天）` });
    },
  };
}
