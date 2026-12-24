/**
 * LedgerHero —— 记账首屏：这一期还剩多少（点一下翻到总余额）、预算用了几成、今天还能花多少，和「编辑预算 / 对账 / 今天没花钱」。
 * 「今天没花钱」：今天还没有真收支时才出现，点了算这一天有在记账（期末奖励要数记账的天数）。
 */
import { copyFill } from '@/i18n/source';
import { copyText } from '@/i18n/core';
import { DayBars, Hint, Meter, Split, Wallet, type WalletGauge, type WalletKey, type WalletLine } from '@/components/ledger/wallet/Wallet';
import { useWallet } from '@/components/ledger/wallet/useWallet';

export function LedgerHero({ onBudget, onAdjust }: { onBudget: () => void; onAdjust: () => void }) {
  const w = useWallet(), total = w.view === 'total', ratio = w.lim > 0 ? w.spent / w.lim : 0;
  const say = (label: string, value?: number, hot?: boolean): WalletLine => ({ label, value, hot });
  const line = total ? (w.savings > 0 ? say(copyText('攒下'), w.savings) : say(copyText('收入剩余'), w.fundIncome))
    : !w.hasBudget ? say(copyText('还没设预算'))
      : w.over ? say(copyText(w.monthly ? '本月已超' : '本期已超'), -w.left, true)
        : w.todayLeft < 0 ? say(copyText('今日已超'), -w.todayLeft, true) : say(copyText('今日还可花'), w.todayLeft);
  const gauge: WalletGauge = w.hasBudget
    ? { big: `${Math.min(999, Math.round(ratio * 100))}%`, small: copyText('已花'), ratio, hot: w.over }
    : { big: `${Math.round(w.passed * 100)}%`, small: copyText(w.monthly ? '本月已过' : '本期已过'), ratio: w.passed };
  const keys: WalletKey[] = [
    { icon: 'pen', label: copyText(w.hasBudget ? '编辑预算' : '设置预算'), onTap: onBudget },
    { icon: 'scale', label: copyText('对账'), onTap: onAdjust },
    ...(w.askNoSpend ? [{ icon: 'okc' as const, label: copyText('今天没花钱'), onTap: () => void w.toggleNoSpend(), on: w.noSpendOn }] : []),
  ];
  return (
    <Wallet
      $={w.$} word="Ledger" line={line} gauge={gauge} keys={keys}
      label={total ? <>总余额</> : w.hasBudget ? <>月余额</> : w.monthly ? <>本月已花</> : <>本期已花</>}
      amount={total ? w.total : w.hasBudget ? w.left : w.spent}
      turn={{ label: total ? (w.hasBudget ? <>月余额</> : <>已花</>) : <>总余额</>, aria: copyText(total ? '切换到月余额' : '切换到总余额'), onTap: w.flip }}
    >
      {total ? <Split $={w.$} parts={[{ label: <>收入剩余</>, value: w.fundIncome }, { label: <>结转</>, value: w.fundCarried }]} />
        : w.hasBudget ? <Meter $={w.$} spent={w.spent} lim={w.lim} over={w.over} lead={w.cycle.monthly ? undefined : copyFill('本期 {0}', w.cycle.label)} />
          : <Hint>设了预算，这里会告诉你今天还能花多少。</Hint>}
      <DayBars $={w.$} days={w.days} />
    </Wallet>
  );
}
