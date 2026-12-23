/**
 * LedgerStats — 记账的「统计」。
 *
 * 一期一期看：收支三格 · 预算 · 支出类目 · 环比 · 近 6 期 · 各账户支出 · 收入构成；没有数据的那块不出现。
 * 每块都用流水那种行（ui/parts 的 LkGroup + ui/rows.css），所以样子跟着频道走；条的长短一律是「占这一期的多少」。
 * 口径（见 utils/ledgerMath）：支出已冲减退款 / 报销；转账（含还信用卡）和对账不算收支。
 * 「让伊戈尔结算」的入口在这儿，那张表是 SettleSheet。
 */
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { SettleSheet } from '@/components/ledger/SettleSheet';
import { LkIcon, accountIcon, type LkIconName } from '@/components/ledger/ui/icons';
import { LkBar, LkBtn, LkGroup, LkIc, LkSums } from '@/components/ledger/ui/parts';
import { useAppStore, toLocalDateKey } from '@/store';
import type { LedgerEntry, LedgerExpenseType } from '@/types';
import { Mark } from '@/ui/Mark';
import { UNASSIGNED_LABEL, isDebtKind } from '@/utils/ledgerAccounts';
import { catMeta, CATEGORY_KEYS, INCOME_META, sym, fmtMoney, roundMoney } from '@/utils/ledgerFormat';
import { entriesWithin, expenseOf, isRefund, sumExpense, sumIncome } from '@/utils/ledgerMath';
import { nextPeriod, periodOf, prevPeriod, type LedgerPeriod } from '@/utils/ledgerPeriods';

const mdOf = (k: string) => { const [, m, d] = k.split('-'); return `${Number(m)}/${Number(d)}`; };
const pctOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

/** 一行：图标、名字（跟着百分比）、一根条、右边的数 */
function Share({ icon, tone, name, part, whole, $ }: { icon: LkIconName; tone?: string; name: ReactNode; part: number; whole: number; $: string }) {
  return (
    <div className="lk-li">
      <LkIc name={icon} tone={tone ?? 'other'} />
      <span className="mid">
        <span className="t1">{name}<small className="lk-tn">{pctOf(part, whole)}%</small></span>
        <LkBar value={whole > 0 ? Math.max(0.02, part / whole) : 0} className="thin" />
      </span>
      <b className="am lk-tn">{$}{fmtMoney(part)}</b>
    </div>
  );
}

export function LedgerStats() {
  // budgets 只为订阅：getBudget 读的是它
  const { settings, ledgerEntries, ledgerAccounts, rules, getBudget } = useAppStore(useShallow(s => ({
    settings: s.settings, ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, rules: s.ledgerCycleRules, budgets: s.budgets, getBudget: s.getBudget,
  })));
  const $ = sym(settings.currency);
  const todayKey = toLocalDateKey();
  const current = periodOf(rules, todayKey);
  // 看的是哪一期：记那一期里的一天，切法怎么变都能重新落到对的那一期上
  const [anchor, setAnchor] = useState(todayKey);
  const [settleOpen, setSettleOpen] = useState(false);
  const period = useMemo(() => periodOf(rules, anchor), [rules, anchor]);
  const prevP = useMemo(() => prevPeriod(rules, period), [rules, period]);
  const monthly = period.monthly;

  const s = useMemo(() => {
    const rowsOf = (p: LedgerPeriod) => entriesWithin(ledgerEntries, p.start, p.end);
    const sum = (rows: LedgerEntry[]) => roundMoney(rows.reduce((a, e) => a + e.amount, 0));
    // 净支出：退款 / 报销冲减，退得比花得多按 0
    const net = (rows: LedgerEntry[]) => Math.max(0, roundMoney(rows.reduce((a, e) => a + expenseOf(e), 0)));
    const ofCat = (rows: LedgerEntry[], k: LedgerExpenseType) => rows.filter(e => (e.type ?? 'other') === k);
    const cur = rowsOf(period);
    const prev = rowsOf(prevP);
    const prevExp = prev.filter(e => e.direction === 'expense');
    const curExp = cur.filter(e => e.direction === 'expense');
    const curInc = cur.filter(e => e.direction === 'income');
    const totalExpense = sumExpense(cur);
    const totalIncome = sumIncome(cur);

    const byCat = CATEGORY_KEYS
      .map(k => ({ key: k, amount: net(ofCat(curExp, k)) }))
      .filter(x => x.amount > 0)
      .sort((a, b) => b.amount - a.amount);
    const movers = CATEGORY_KEYS
      .map(k => ({ key: k, delta: roundMoney(net(ofCat(curExp, k)) - net(ofCat(prevExp, k))) }))
      .filter(x => x.delta !== 0)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      .slice(0, 3);

    // 各账户花了多少（没填账户的归「未分配」，别让它们凭空不见）
    const chMap = new Map<string, number>();
    for (const e of curExp) { const k = (e.channel ?? '').trim() || UNASSIGNED_LABEL; chMap.set(k, (chMap.get(k) ?? 0) + expenseOf(e)); }
    const byChannel = [...chMap.entries()].map(([name, amount]) => ({ name, amount: roundMoney(amount) })).filter(c => c.amount > 0).sort((a, b) => b.amount - a.amount);
    // 本期还了多少信用账户（转进负债账户的转账）：不算支出，但值得看一眼
    const debtNames = new Set(ledgerAccounts.filter(a => isDebtKind(a.kind)).map(a => a.name));
    const repaid = sum(cur.filter(e => e.direction === 'transfer' && !!e.toChannel && debtNames.has(e.toChannel)));
    const refunded = sum(curExp.filter(isRefund));
    const incomeLabor = sum(curInc.filter(e => e.incomeType === 'labor'));

    return { totalExpense, totalIncome, prevExpense: sumExpense(prev), byCat, movers, byChannel, repaid, refunded, incomeLabor, incomeOther: roundMoney(totalIncome - incomeLabor) };
  }, [ledgerEntries, ledgerAccounts, period, prevP]);

  // 六根柱子以「现在这一期」收尾，点哪根亮哪根、柱子不动；翻到更早以前才跟着往回挪
  const currentStart = current.start;
  const trend = useMemo(() => {
    const back = (last: LedgerPeriod) => { const six = [last]; while (six.length < 6) six.unshift(prevPeriod(rules, six[0])); return six; };
    const recent = back(periodOf(rules, currentStart));
    return (recent.some(p => p.key === period.key) ? recent : back(period)).map(p => ({ period: p, expense: sumExpense(ledgerEntries, p.start, p.end) }));
  }, [ledgerEntries, period, rules, currentStart]);

  const budgetRow = getBudget(period.key);
  const budget = budgetRow?.monthlyLimit;
  const savingsGoal = budgetRow?.savingsGoal;
  const over = budget != null && s.totalExpense > budget;
  const used = budget ? s.totalExpense / budget : 0;
  const delta = roundMoney(s.totalExpense - s.prevExpense);
  const maxTrend = Math.max(1, ...trend.map(t => t.expense));
  const hasAny = s.totalExpense > 0 || s.totalIncome > 0;
  const iconOf = (name: string): LkIconName => { const a = ledgerAccounts.find(x => x.name === name); return a ? accountIcon(a) : 'other'; };

  return (
    <div className="lk lk-stage space-y-3.5">
      <div className="lk-mbar">
        <button type="button" className="nav lk-s" aria-label="上一期" onClick={() => setAnchor(prevP.start)}><LkIcon name="left" size={19} sw={2.2} /></button>
        <div className="mid"><b className="lk-tn">{period.label}</b>{s.refunded > 0 && <span className="lk-tn">已冲掉退款 / 报销 {$}{fmtMoney(s.refunded)}</span>}</div>
        <button type="button" className="nav lk-s" aria-label="下一期" disabled={period.start >= current.start} onClick={() => setAnchor(nextPeriod(rules, period).start)}><LkIcon name="right" size={19} sw={2.2} /></button>
      </div>

      <LkSums $={$} spent={s.totalExpense} earned={s.totalIncome} />

      {hasAny ? (
        <LkBtn tone="pri" onClick={() => setSettleOpen(true)}><Mark name="orb" size={19} />让伊戈尔结算（周 / 月）</LkBtn>
      ) : (
        <div className="lk-empty"><LkIcon name="scale" size={34} sw={1.5} /><span>{monthly ? '这个月还没有记录。' : '这一期还没有记录。'}</span></div>
      )}

      {budget != null && (
        <LkGroup i={1} name={monthly ? <>本月预算</> : <>本期预算</>} sums={<span>{over ? '超' : '剩'}<i>{$}{fmtMoney(Math.abs(budget - s.totalExpense))}</i></span>}>
          <div className="lk-li">
            <LkIc name="target" tone={over ? 'fun' : 'transport'} className={over ? 'hot' : undefined} />
            <span className="mid"><span className="t1">已花<small className="lk-tn">{pctOf(s.totalExpense, budget)}%</small></span><LkBar value={used} tone={over ? 'bad' : used >= 0.8 ? 'warn' : undefined} className="thin" /></span>
            <span className="lst-two"><b className={`am lk-tn ${over ? 'bad' : ''}`}>{$}{fmtMoney(s.totalExpense)}</b><small className="lk-tn">共 {$}{fmtMoney(budget)}</small></span>
          </div>
          {savingsGoal != null && savingsGoal > 0 && (
            <div className="lk-li">
              <LkIc name="pig" tone="in" /><span className="mid"><span className="t1">省钱挑战</span><span className="t2">这一期想省下的</span></span><b className="am lk-tn">{$}{fmtMoney(savingsGoal)}</b>
            </div>
          )}
        </LkGroup>
      )}

      {s.byCat.length > 0 && (
        <LkGroup i={2} name={<>支出类目</>} note={<>共 {s.byCat.length} 类</>}>
          {s.byCat.map(c => <Share key={c.key} icon={c.key} tone={c.key} name={catMeta(c.key).label} part={c.amount} whole={s.totalExpense} $={$} />)}
        </LkGroup>
      )}

      {(s.totalExpense > 0 || s.prevExpense > 0) && (
        <LkGroup i={3} name={monthly ? <>环比上月</> : <>环比上期</>} sums={<span>{monthly ? '上月' : '上期'}<i>{$}{fmtMoney(s.prevExpense)}</i></span>}>
          <div className="lk-li">
            <LkIc name={delta > 0 ? 'up' : delta < 0 ? 'down' : 'swap'} tone={delta > 0 ? 'fun' : 'in'} className={delta > 0 ? 'hot' : undefined} />
            <span className="mid"><span className="t1">{delta > 0 ? '花得更多了' : delta < 0 ? '花得更少了' : '一样多'}</span></span>
            <span className="lst-two">
              <b className={`am lk-tn ${delta > 0 ? 'bad' : ''}`}>{delta > 0 ? '+' : delta < 0 ? '−' : ''}{$}{fmtMoney(delta)}</b>
              {s.prevExpense > 0 && <small className="lk-tn">{delta > 0 ? '多' : '少'} {Math.abs(pctOf(delta, s.prevExpense))}%</small>}
            </span>
          </div>
          {s.movers.map(m => (
            <div key={m.key} className="lk-li">
              <LkIc name={m.key} tone={m.key} /><span className="mid"><span className="t1">{catMeta(m.key).label}</span></span>
              <b className={`am lk-tn ${m.delta > 0 ? 'bad' : ''}`}>{m.delta > 0 ? '+' : '−'}{$}{fmtMoney(m.delta)}</b>
            </div>
          ))}
        </LkGroup>
      )}

      {trend.some(t => t.expense > 0) && (
        <LkGroup i={4} name={<>近 6 期支出</>} note="点一根看那一期" className="lst-chart">
          <div className="lst-cols" role="group" aria-label="近 6 期支出">
            {trend.map((t, i) => (
              <button
                key={t.period.key} type="button" aria-pressed={t.period.key === period.key} aria-label={`${t.period.label}，支出 ${$}${fmtMoney(t.expense)}`}
                style={{ '--h': t.expense > 0 ? Math.max(0.04, t.expense / maxTrend).toFixed(3) : 0, '--i': i } as CSSProperties}
                onClick={() => setAnchor(t.period.start)}
              >
                <span className="lk-tn">{t.expense > 0 ? fmtMoney(Math.round(t.expense)) : ''}</span><i /><b className="lk-tn">{t.period.monthly ? <>{Number(t.period.key.slice(5))}月</> : mdOf(t.period.start)}</b>
              </button>
            ))}
          </div>
        </LkGroup>
      )}

      {(s.byChannel.length > 0 || s.repaid > 0) && (
        <LkGroup i={5} name={<>各账户支出</>}>
          {s.byChannel.map(c => <Share key={c.name} icon={iconOf(c.name)} tone="acct" name={c.name} part={c.amount} whole={s.totalExpense} $={$} />)}
          {s.repaid > 0 && (
            <div className="lk-li book"><LkIc name="swap" tone="book" className="off" /><span className="mid"><span className="t1">{monthly ? '本月还款' : '本期还款'}<small>不算支出</small></span></span><b className="am move lk-tn">{$}{fmtMoney(s.repaid)}</b></div>
          )}
        </LkGroup>
      )}

      {s.totalIncome > 0 && (
        <LkGroup i={6} name={<>收入构成</>}>
          <Share icon="coin" tone="in" name={INCOME_META.labor.label} part={s.incomeLabor} whole={s.totalIncome} $={$} />
          <Share icon="spark" tone="in" name={INCOME_META.other.label} part={s.incomeOther} whole={s.totalIncome} $={$} />
        </LkGroup>
      )}

      {hasAny && <p className="lk-fine px-1">转账、还款、对账都不算收支。</p>}

      <SettleSheet isOpen={settleOpen} onClose={() => setSettleOpen(false)} />
    </div>
  );
}
