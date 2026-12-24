/**
 * BudgetSheet — 本期预算 / 新一程规划（第 38 批 k 从 pages/Ledger 拆出来，批 s 按样稿 E4 重做）。
 *
 * 周期只在这里一处定；改了会怎样、奖励怎么判，都直接写在面板里（规则见 useBudgetForm / utils/ledgerBudget）。
 * 新的一程打开时上面带一张「上期小结」：花了多少、守没守住、奖励有没有发、没发是因为什么。
 */
import { useEffect, useRef, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DayStrip } from '@/components/ledger/ui/MonthDay';
import { MoneyField, useMoneyPad } from '@/components/ledger/ui/MoneyField';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBar, LkBtn, LkHint, LkSeg } from '@/components/ledger/ui/parts';
import { useBudgetForm, type BudgetMode } from '@/components/ledger/useBudgetForm';
import { useAppStore, type SettledPeriod } from '@/store';
import { fmtMoney } from '@/utils/ledgerFormat';
import { evalExpr, toExpr } from '@/utils/ledgerKeypad';
import { cycleDayLabel, periodByKey } from '@/utils/ledgerPeriods';
import { copyText } from '@/i18n/core';

const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
const sp = (s: Pick<SettledPeriod, 'budgetBonus' | 'challengeBonus'>) => (s.budgetBonus ? 10 : 0) + (s.challengeBonus ? 10 : 0);

/** 上期小结：只在新一程的规划窗里出现 */
function Recap({ settled, $ }: { settled: SettledPeriod[]; $: string }) {
  const last = settled[settled.length - 1];
  const older = settled.slice(0, -1);
  const r = last.recap;
  const over = r.left != null && r.left < 0;
  return (
    <div className="lk-card lk-s space-y-2" data-testid="budget-recap">
      <div className="lk-hd"><span className="lk-strong text-[14px]">上期小结 · {last.period.label}</span>{last.period.monthly && <span className="lk-fine lk-tn">{md(last.period.start)} – {md(last.period.end)}</span>}</div>
      <div className="lk-tn flex items-baseline gap-2">
        <span className="lk-num text-[26px]">{$}{fmtMoney(r.expense)}</span>
        {r.budget != null && <span className="lk-lbl">/ 预算 {$}{fmtMoney(r.budget)}</span>}
      </div>
      {r.budget != null && r.budget > 0 && <LkBar value={r.expense / r.budget} tone={over ? 'bad' : undefined} />}
      <div className="lk-fine lk-tn">
        {[r.left != null && (over ? `超了 ${$}${fmtMoney(-r.left)}` : `剩下 ${$}${fmtMoney(r.left)}`), r.income > 0 && `收入 ${$}${fmtMoney(r.income)}`, `记账 ${r.days} 天`].filter(Boolean).join(' · ')}
      </div>
      {!r.tracked ? (
        <LkHint tone="warn">上期只有 {r.days} 天记过账，要满 {r.terms.minDays} 天才计入「攒下」和期末奖励——没记全的结余不算数。</LkHint>
      ) : (
        <>
          {r.budget != null && <LkHint tone={r.kept ? 'good' : 'bad'}>{r.kept ? `守住了预算${last.budgetBonus ? '，+10 SP' : ''}` : r.baseline != null && r.baseline !== r.budget ? `超了期初定下的 ${$}${fmtMoney(r.baseline)}` : '超了预算'}</LkHint>}
          {r.savingsGoal != null && <LkHint tone={r.goalMet ? 'good' : 'info'} icon="target">{r.goalMet ? `省钱挑战达成${last.challengeBonus ? '，+10 SP' : ''}` : `省钱挑战还差 ${$}${fmtMoney(r.savingsGoal - Math.max(0, r.left ?? 0))}`}</LkHint>}
        </>
      )}
      {older.length > 0 && (
        <div className="lk-fine lk-tn">
          更早的 {older.length} 期也结了：{older.map(o => `${o.period.label} ${$}${fmtMoney(o.recap.expense)}`).join('、')}
          {older.some(o => sp(o) > 0) && `，补发 ${older.reduce((n, o) => n + sp(o), 0)} SP`}
        </div>
      )}
    </div>
  );
}

export function BudgetSheet({ mode, onClose, $, settled = [] }: {
  mode: BudgetMode;
  onClose: () => void;
  $: string;
  /** 新的一程：刚结掉的那几期（早的在前） */
  settled?: SettledPeriod[];
}) {
  const f = useBudgetForm(mode, onClose, $);
  const rules = useAppStore(s => s.ledgerCycleRules);
  const isOpen = mode !== null;
  // 关闭动画期间 mode 已经是 null：记住上一次的形态，免得标题 / 文案在收起时跳一下
  const lastNew = useRef(false);
  if (isOpen) lastNew.current = mode === 'newCycle';
  const showNew = isOpen ? mode === 'newCycle' : lastNew.current;

  const [challenge, setChallenge] = useState(false);
  /** 「按发薪日」那一段开着没有（发薪日是 1 号 = 自然月，光看 f.day 分不出来） */
  const [pay, setPay] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const days = f.terms.days;
  const [daily, setDaily] = useState('');
  /** 刚从「每天」那一格换算过来的整期数：别再倒着写回去，正在打字的那格不动 */
  const fromDaily = useRef<string | null>(null);
  useEffect(() => {
    if (fromDaily.current === f.limit) { fromDaily.current = null; return; }
    setDaily(toExpr(evalExpr(f.limit) / days));
  }, [f.limit, days]);
  const onDaily = (v: string) => {
    setDaily(v);
    const next = toExpr(evalExpr(v) * days);
    if (next !== f.limit) fromDaily.current = next;
    f.setLimit(next);
  };

  const saveLabel = copyText(f.busy ? '保存中…' : showNew ? '就这么定' : '保存');
  const pad = useMoneyPad(isOpen, [
    { id: 'limit', expr: f.limit, onExpr: f.setLimit },
    { id: 'daily', expr: daily, onExpr: onDaily },
    ...(challenge && !f.goalFixed ? [{ id: 'goal', expr: f.goal, onExpr: f.setGoal }] : []),
  ], { go: { label: saveLabel, run: () => void f.save(), disabled: !f.canSave || f.busy }, paused: confirmDel });

  useEffect(() => {
    if (!isOpen) return;
    setChallenge(f.row?.savingsGoal != null); // 没立过就收着
    setPay(f.day > 1);
    setConfirmDel(false);
    // 还没定过预算：键盘直接升起来；新的一程先让人看上期小结
    pad.set(mode === 'edit' && f.row?.monthlyLimit == null ? 'limit' : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const cur = f.row;
  const carried = cur?.monthlyLimit != null && cur.carriedFrom ? periodByKey(rules, cur.carriedFrom)?.label ?? '上一期' : null;
  const goalTooBig = challenge && f.goalAmount > 0 && f.amount > 0 && f.goalAmount >= f.amount;

  return (
    <>
      <SheetModal
        isOpen={isOpen}
        onClose={f.dismiss}
        busy={f.busy}
        title={showNew ? '新的一程' : '本期预算'}
        tight
        titleSide={<span className="vs-note">{md(f.period.start)} – {md(f.period.end)}</span>}
        footer={pad.up ? undefined : (
          <div className="lk lk-form"><LkBtn tone="pri" disabled={!f.canSave || f.busy} onClick={() => void f.save()}>{saveLabel}</LkBtn></div>
        )}
        dock={pad.dock}
      >
        <div className="lk lk-form space-y-4" data-testid="budget-form">
          {showNew && settled.length > 0 && <Recap settled={settled} $={$} />}

          <div className="lk-sec">
            <div className="lk-duo">
              <MoneyField label="这一期花多少" aria="本期预算" $={$} {...pad.bind('limit')} empty="3,000" />
              <MoneyField label="折合每天" aria="日均" $={$} {...pad.bind('daily')} empty="100" />
            </div>
            <div className="lk-fine lk-tn">
              改一个，另一个按 {days} 天自动算。
              {f.terms.late && `你 ${md(f.terms.start)} 才开始记，这一期就按 ${days} 天算。`}
              {carried && <span className="block">沿用了「{carried}」的预算{cur?.fullLimit != null && `，按天数折成 ${$}${fmtMoney(cur.monthlyLimit ?? 0)}`}，可以直接改。</span>}
            </div>
            {f.lockedAt != null && <LkHint tone="warn">过了头 3 天：现在改只影响显示，奖励照旧按 {$}{fmtMoney(f.lockedAt)} 判。</LkHint>}
          </div>

          {challenge ? (
            <div className="lk-sec">
              <div className="lk-hd"><span className="lk-lbl">省钱挑战 · 想省下</span><span className="lk-fine">{f.goalFixed ? '这一期不能再改了' : `还能改 ${f.goalLeft} 次`}</span></div>
              {f.goalFixed
                ? <div className="lk-field lk-s lk-money good" style={{ cursor: 'default' }}><span className="lk-num lk-tn text-[22px]" style={{ color: 'var(--lk-good)' }}>{$}{fmtMoney(f.goalAmount)}</span></div>
                : <MoneyField aria="省钱挑战目标" $={$} {...pad.bind('goal')} size={22} tone="good" empty="500" />}
              {goalTooBig && <LkHint tone="warn">想省下的不比预算少，这样是达不到的。</LkHint>}
            </div>
          ) : (
            <button type="button" className="lk-linkrow lk-s ghost" onClick={() => { setChallenge(true); pad.set('goal'); }}><LkIcon name="target" size={18} />立个省钱挑战</button>
          )}

          <div className="lk-sec">
            <span className="lk-lbl">一期怎么算</span>
            <LkSeg
              wide label="一期怎么算" value={pay ? 'pay' : 'month'}
              items={[{ key: 'month', label: '自然月' }, { key: 'pay', label: '按发薪日' }]}
              onChange={k => { setPay(k === 'pay'); f.setDay(k === 'pay' ? (f.day > 1 ? f.day : 15) : 1); }}
            />
            {pay && <DayStrip label="发薪日" value={f.day} onChange={f.setDay} />}
            {f.changeNote ? <LkHint data-testid="cycle-note">{f.changeNote}</LkHint>
              : f.pending ? <LkHint data-testid="cycle-note">已经定好：{md(f.pending.from)} 起改成{cycleDayLabel(f.pending.day)}。</LkHint>
                : pay && f.day === 1 ? <div className="lk-fine">1 号起算，和自然月是一回事。</div> : null}
          </div>

          <div className="lk-sec">
            <div className="lk-hd"><span className="lk-lbl">{f.period.monthly ? '月底没超' : '期末没超'} · 奖励</span><span className="lk-fine lk-tn">{f.doneDays >= f.terms.minDays ? `记了 ${f.doneDays} 天，够了` : `记了 ${f.doneDays} / ${f.terms.minDays} 天`}</span></div>
            <LkBar value={f.doneDays / f.terms.minDays} />
            <div className="lk-fine lk-tn">
              没超预算 +10 SP{challenge && f.goalAmount > 0 && !goalTooBig ? `，省到 ${$}${fmtMoney(f.goalAmount)} 再 +10 SP` : ''}。要有 {f.terms.minDays} 天真的记过收支（转账、对账不算；没花钱可以点「今天没花钱」）。下一期第一次打开记账时自动结。
            </div>
          </div>

          {f.canRemove && (
            <button type="button" className="lk-link dng" disabled={f.busy} onClick={() => setConfirmDel(true)}><LkIcon name="trash" size={17} />删掉这一期的预算</button>
          )}
        </div>
      </SheetModal>

      <ConfirmDialog
        isOpen={confirmDel}
        tone="danger"
        title="删掉这一期的预算？"
        description="之后的几期也不会再自动沿用，想用的时候重新定一个就行。已经记下的账不受影响，只是这一期没有「守住预算」的奖励了。"
        confirmText="删掉"
        busy={f.busy}
        onConfirm={() => { setConfirmDel(false); void f.remove(); }}
        onCancel={() => setConfirmDel(false)}
      />
    </>
  );
}
