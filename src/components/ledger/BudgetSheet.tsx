/**
 * BudgetSheet — 本期预算 / 新一程规划（第 38 批 k 从 pages/Ledger 拆出来）。
 *
 * 这一版改的：
 *   · 周期在这里一处定：「自然月」或「按发薪日」。以前这里只有一个「每月重置日」数字框，
 *     而它要等设置里另一个「发薪日周期」开关打开才生效——填了 15，周期照旧按自然月走；
 *   · 新一程打开时带「上期回顾」：上期预算 / 花了多少 / 月末奖励有没有发、没发是因为什么；
 *   · 奖励的规则写在明面上（以前只写「次月结算 +10 SP」，实际要自己去统计页点结算才发）。
 */
import { useEffect, useRef, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { fmtMoney, fmtPlain, sanitizeMoneyInput } from '@/utils/ledgerFormat';
import { cycleDayLabel, periodByKey } from '@/utils/ledgerPeriods';
import { useAppStore, type SettledPeriod } from '@/store';
import { useBudgetForm, type BudgetMode } from '@/components/ledger/useBudgetForm';

/**
 * 月预算 ⇄ 日均 联动输入：改一个、另一个按本期天数自动算（日均更醒目）。
 * 第 13 轮 2.4：日均不取整（原来 effect 把 "33.3" 回写成 "33"，小数点永远打不出来）；
 * 从日均改过去的那次月预算回流不再重写日均框（正在打字的那个框不动）。
 */
function BudgetDualInput({ $, days, monthly, setMonthly }: { $: string; days: number; monthly: string; setMonthly: (v: string) => void }) {
  const dailyOf = (m: string) => { const n = Number(m); return n > 0 ? fmtPlain(n / days) : ''; };
  const [daily, setDaily] = useState(() => dailyOf(monthly));
  const fromDaily = useRef<string | null>(null);
  useEffect(() => {
    if (fromDaily.current === monthly) { fromDaily.current = null; return; }
    setDaily(dailyOf(monthly));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthly, days]);
  return (
    <div className="grid grid-cols-2 gap-2">
      <label className="rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 px-3 py-2.5 cursor-text">
        <span className="block text-[11px] text-gray-400 mb-0.5">本期预算</span>
        <span className="flex items-baseline gap-1">
          <span className="text-sm font-bold text-gray-400">{$}</span>
          <input
            type="text" inputMode="decimal" value={monthly} placeholder="3000" aria-label="本期预算"
            onChange={e => setMonthly(sanitizeMoneyInput(e.target.value))}
            className="w-full min-w-0 bg-transparent text-lg font-black text-gray-900 dark:text-white tabular-nums outline-none"
          />
        </span>
      </label>
      <label className="rounded-xl bg-primary/5 border border-primary/30 px-3 py-2.5 cursor-text">
        <span className="block text-[11px] text-primary/70 mb-0.5">日均</span>
        <span className="flex items-baseline gap-1">
          <span className="text-sm font-bold text-primary/60">{$}</span>
          <input
            type="text" inputMode="decimal" value={daily} placeholder="100" aria-label="日均"
            onChange={e => {
              const v = sanitizeMoneyInput(e.target.value);
              setDaily(v);
              const d = Number(v);
              const next = d > 0 ? fmtPlain(d * days) : '';
              fromDaily.current = next;
              setMonthly(next);
            }}
            className="w-full min-w-0 bg-transparent text-lg font-black text-primary tabular-nums outline-none"
          />
        </span>
      </label>
    </div>
  );
}

const chipOn = 'bg-primary/10 border-primary/40 text-primary';
const chipOff = 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400';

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
  const [challengeOpen, setChallengeOpen] = useState(false);
  useEffect(() => {
    if (isOpen) setChallengeOpen(f.row?.savingsGoal != null); // 默认收起，设过才展开
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const last = settled[settled.length - 1];
  const recap = last ? { ...last.recap, label: last.period.label, budgetBonus: last.budgetBonus, challengeBonus: last.challengeBonus } : null;
  const older = settled.slice(0, -1);
  const payCycle = f.day > 1;
  const { limit: monthly, setLimit: setMonthly, goal: savings, setGoal: setSavings, busy } = f;
  const cur = f.row;
  const carriedLabel = cur?.carriedFrom ? periodByKey(rules, cur.carriedFrom)?.label : undefined;

  return (
    <SheetModal
      isOpen={isOpen}
      onClose={f.dismiss}
      busy={busy}
      title={showNew ? '新的一程 · 立个目标' : '本期预算'}
      footer={
        <button
          type="button" onClick={() => void f.save()} disabled={!f.canSave || busy}
          className="w-full py-3.5 rounded-2xl font-bold text-sm bg-primary text-white disabled:opacity-40 active:scale-[0.98]"
        >
          {busy ? '保存中…' : showNew ? '就这么定' : '保存'}
        </button>
      }
    >
      <div className="p5-ledgerform space-y-4" data-testid="budget-form">
        {/* 上期回顾：只在新一程的规划窗里出现 */}
        {showNew && recap && (
          <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-3 py-2.5 space-y-1.5" data-testid="budget-recap">
            <div className="text-xs font-bold text-gray-700 dark:text-gray-200">上期回顾 · {recap.label}</div>
            <div className="text-xs text-gray-500 dark:text-gray-400 tabular-nums">
              花了 <b className="text-gray-800 dark:text-gray-100">{$}{fmtMoney(recap.expense)}</b>
              {recap.budget != null && <> / 预算 {$}{fmtMoney(recap.budget)}</>}
              {recap.left != null && (
                recap.left >= 0
                  ? <> · 结余 <b className="text-emerald-500">{$}{fmtMoney(recap.left)}</b></>
                  : <> · 超支 <b className="text-rose-500">{$}{fmtMoney(-recap.left)}</b></>
              )}
              {recap.income > 0 && <> · 收入 {$}{fmtMoney(recap.income)}</>}
            </div>
            {!recap.tracked ? (
              <div className="text-[11px] leading-relaxed text-amber-600 dark:text-amber-400">
                上期只有 {recap.days} 天记过账（要满 {recap.terms.minDays} 天才计入「攒下」和期末奖励）——没记全的结余不算数。
              </div>
            ) : (
              <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                {recap.budget != null && (
                  <span className={`px-2 py-0.5 rounded-full ${recap.kept ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-300'}`}>
                    {recap.kept ? `守住了预算${recap.budgetBonus ? ' · +10 SP' : ''}` : '超了预算'}
                  </span>
                )}
                {recap.savingsGoal != null && (
                  <span className={`px-2 py-0.5 rounded-full ${recap.goalMet ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-300' : 'bg-gray-200 dark:bg-gray-700 text-gray-500 dark:text-gray-300'}`}>
                    {recap.goalMet ? `省钱挑战达成${recap.challengeBonus ? ' · +10 SP' : ''}` : `省钱挑战差 ${$}${fmtMoney(recap.savingsGoal - Math.max(0, recap.left ?? 0))}`}
                  </span>
                )}
              </div>
            )}
            {older.length > 0 && (
              <div className="text-[11px] text-gray-500 dark:text-gray-400 leading-relaxed">
                更早的 {older.length} 期也结了：{older.map(o => `${o.period.label} ${$}${fmtMoney(o.recap.expense)}`).join('、')}
                {older.some(o => o.budgetBonus || o.challengeBonus) && `，补发 ${older.reduce((n, o) => n + (o.budgetBonus ? 10 : 0) + (o.challengeBonus ? 10 : 0), 0)} SP`}
              </div>
            )}
          </div>
        )}

        <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">
          {showNew
            ? '新的一程开始了——给自己定个花费节奏，和一个想攒下的小目标。'
            : '设一个这一期的花费上限——它是你的纪律线，不影响总余额。'}
          {cur?.monthlyLimit != null && cur.carriedFrom && (
            <span className="block mt-1 text-[11px] text-primary/80">
              花费目标沿用了{carriedLabel ? `「${carriedLabel}」那期` : '上一期'}的{cur.fullLimit != null ? `，按天数折成 ` : ' '}{$}{fmtMoney(cur.monthlyLimit)}，可以直接改。
            </span>
          )}
        </p>

        {/* 预算 ⇄ 日均 */}
        <div className="space-y-1.5">
          <div className="text-xs text-gray-500 dark:text-gray-400">花费目标 <span className="text-gray-400 font-normal">改一个，另一个按 {f.terms.days} 天自动算</span></div>
          <BudgetDualInput $={$} days={f.terms.days} monthly={monthly} setMonthly={setMonthly} />
          {f.terms.late && <div className="text-[11px] text-gray-400 dark:text-gray-500">你是 {f.terms.start.slice(5).replace('-', '/')} 开始记的，这一期按 {f.terms.days} 天算。</div>}
          <div className="text-[11px] text-gray-400 dark:text-gray-500">这一期结束时没超 → +10 SP（要有 {f.terms.minDays} 天真的记过收支，现在 {f.doneDays} 天；下一期第一次打开记账时自动结算）。</div>
          {f.lockedAt != null && <div className="text-[11px] text-amber-600 dark:text-amber-400">这一期已经过了头 3 天：现在改只影响显示，奖励照旧按 {$}{fmtMoney(f.lockedAt)} 判。</div>}
        </div>

        {/* 省钱挑战（默认收起） */}
        {challengeOpen ? (
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between">
              <div className="text-xs text-gray-500 dark:text-gray-400">🏆 省钱挑战 · 这一期想省下</div>
              <span className="text-[10px] text-gray-400">{f.goalFixed ? '本期修改次数已用完' : `还能改 ${f.goalLeft} 次`}</span>
            </div>
            <div className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border ${f.goalFixed ? 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 opacity-70' : 'bg-emerald-50 dark:bg-emerald-900/15 border-emerald-200 dark:border-emerald-800/40'}`}>
              <span className="text-lg font-black text-emerald-500/70">{$}</span>
              <input
                type="text" inputMode="decimal" value={savings} placeholder="500" disabled={f.goalFixed} aria-label="省钱挑战目标"
                onChange={e => setSavings(sanitizeMoneyInput(e.target.value))}
                className="flex-1 min-w-0 bg-transparent text-xl font-black text-emerald-600 dark:text-emerald-300 tabular-nums outline-none disabled:cursor-not-allowed"
              />
            </div>
            <div className="text-[11px] text-gray-400 dark:text-gray-500">期末「预算 − 实际花费」达到这个数 → 再 +10 SP，同样在下一期自动结算。</div>
          </div>
        ) : (
          <button
            type="button" onClick={() => setChallengeOpen(true)}
            className="text-xs font-semibold text-gray-400 hover:text-emerald-500 transition-colors"
          >
            ＋ 立个省钱挑战（可选）
          </button>
        )}

        {/* 预算周期：自然月 / 按发薪日，一处定 */}
        <div className="space-y-1.5">
          <div className="text-xs text-gray-500 dark:text-gray-400">预算周期 <span className="text-gray-400 font-normal">这一期是 {f.period.label}</span></div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="预算周期">
            <button type="button" aria-pressed={!payCycle} onClick={() => f.setDay(1)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${!payCycle ? chipOn : chipOff}`}>
              自然月
            </button>
            <button type="button" aria-pressed={payCycle} onClick={() => { if (!payCycle) f.setDay(15); }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${payCycle ? chipOn : chipOff}`}>
              按发薪日
            </button>
            {payCycle && (
              <label className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                每月
                <select
                  value={f.day} aria-label="发薪日"
                  onChange={e => f.setDay(Number(e.target.value))}
                  className="px-2 py-1.5 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-xs font-bold text-gray-800 dark:text-white tabular-nums outline-none"
                >
                  {Array.from({ length: 30 }, (_, i) => i + 2).map(d => <option key={d} value={d}>{d}</option>)}
                </select>
                号起算
              </label>
            )}
          </div>
          {f.changeNote
            ? <div className="text-[11px] leading-relaxed text-amber-600 dark:text-amber-400">{f.changeNote}</div>
            : f.pending && <div className="text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">已经定好：下一期（{f.pending.from.slice(5).replace('-', '/')}）起改成{cycleDayLabel(f.pending.day)}。</div>}
        </div>
        {f.canRemove && (
          <button type="button" onClick={() => void f.remove()} disabled={busy} className="w-full py-2 text-xs font-bold text-rose-500">删掉这一期的预算</button>
        )}
      </div>
    </SheetModal>
  );
}
