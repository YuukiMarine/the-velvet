/**
 * useBudgetForm — 「本期预算 / 新的一程」面板的状态与保存（第 38 批 r）。样子在 BudgetSheet，这里只管数。
 *
 * 几条规矩：
 *   · 周期改动照 utils/ledgerPeriods 的规则走：用过预算的从下一期起生效，没用过的马上换；面板里先把结果写给用户看；
 *   · 半路开始记账的第一期，「折合每天」按真的在记的那几天算；
 *   · 省钱挑战第一次立不算改，之后每期改 2 次（在 store.setBudget 里数）；
 *   · 新的一程：保存、或者直接关掉，都算「这一期看过了」，不再弹。
 */
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey, SAVINGS_GOAL_EDITS } from '@/store';
import { evalExpr, toExpr } from '@/utils/ledgerKeypad';
import { activeDays, ledgerFirstDay } from '@/utils/ledgerMath';
import { changeCycle, cycleInForce, periodOf, periodTerms } from '@/utils/ledgerPeriods';
import { budgetLocked, cycleChangeNote, rewardLimitOf } from '@/utils/ledgerBudget';

/** null = 关着；edit = 改本期预算；newCycle = 进入新一期的规划窗 */
export type BudgetMode = null | 'edit' | 'newCycle';

export function useBudgetForm(mode: BudgetMode, onClose: () => void, $: string) {
  const { rules, budgets, entries, noSpend } = useAppStore(useShallow(s => ({
    rules: s.ledgerCycleRules, budgets: s.budgets, entries: s.ledgerEntries, noSpend: s.ledgerNoSpendDays,
  })));
  const isOpen = mode !== null;

  const today = toLocalDateKey();
  const period = periodOf(rules, today);
  const row = budgets.find(b => b.period === period.key);
  const inForce = cycleInForce(rules, today);
  /** 面板里选中的那个切法：已经定了、还没生效的改动优先 */
  const plannedDay = inForce.pending?.day ?? inForce.day;

  /** 数字键盘上的那串（可以是 3000+500） */
  const [limit, setLimit] = useState('');
  const [goal, setGoal] = useState('');
  const [day, setDay] = useState(plannedDay);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setLimit(toExpr(row?.monthlyLimit ?? 0));
    setGoal(toExpr(row?.savingsGoal ?? 0));
    setDay(plannedDay);
    // 只在打开的那一刻取一次：填到一半不能被别处的更新冲掉
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const used = budgets.some(b => b.monthlyLimit != null || b.baseline != null);
  const change = day !== plannedDay ? changeCycle(rules, day, today, used) : null;
  // 马上生效的话，上面填的预算管的就是新切法里的这一期
  const shown = change?.effect === 'now' ? periodOf(change.rules, today) : period;
  const terms = periodTerms(shown, ledgerFirstDay(entries));
  const amount = Math.max(0, evalExpr(limit));
  const goalAmount = Math.max(0, evalExpr(goal));
  const goalEdits = row?.savingsGoalEdits ?? 0;
  const baseline = rewardLimitOf(row);
  const locked = mode !== 'newCycle' && budgetLocked(row, today);

  /** 不保存就关掉 */
  const dismiss = () => {
    if (mode === 'newCycle') void useAppStore.getState().confirmLedgerPeriod().catch(() => { /* 下次再弹一回而已 */ });
    onClose();
  };

  const run = async (job: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try { await job(); onClose(); } finally { busyRef.current = false; setBusy(false); }
  };

  const canSave = amount > 0 || !!change;
  const save = () => run(async () => {
    const st = useAppStore.getState();
    if (change) await st.setLedgerCycle(day);
    if (amount > 0) {
      await st.setBudget(st.getLedgerPeriod().key, { limit: amount, goal: goalAmount > 0 ? goalAmount : null, asGoal: mode === 'newCycle' });
    }
    await st.confirmLedgerPeriod();
  });

  const remove = () => run(async () => {
    const st = useAppStore.getState();
    await st.removeBudget(st.getLedgerPeriod().key);
    await st.confirmLedgerPeriod();
  });

  return {
    period: shown, terms, row, busy,
    limit, setLimit, amount,
    goal, setGoal, goalAmount,
    /** 省钱挑战还能改几次；第一次立不算 */
    goalLeft: row?.savingsGoal == null && goalEdits === 0 ? SAVINGS_GOAL_EDITS : Math.max(0, SAVINGS_GOAL_EDITS - goalEdits),
    goalFixed: goalEdits >= SAVINGS_GOAL_EDITS,
    day, setDay,
    /** 改周期会怎样（没改 = null） */
    changeNote: change ? cycleChangeNote(change, period, day, amount || row?.monthlyLimit, $) : null,
    /** 已经定了、还没生效的改动 */
    pending: inForce.pending,
    /** 这一期已经记了几天 */
    doneDays: activeDays(entries, shown.start, shown.end, noSpend),
    /** 奖励按哪个数判：已经锁住、又和现在填的不一样时才有 */
    lockedAt: locked && baseline != null && amount > 0 && amount !== baseline ? baseline : null,
    canSave, save, dismiss, remove,
    canRemove: mode === 'edit' && row?.monthlyLimit != null,
  };
}
