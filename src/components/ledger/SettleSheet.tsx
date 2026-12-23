/**
 * SettleSheet — 心相结算：按月或按周回望一次账（数据头、几个极值、花在哪儿），再听伊戈尔说几句。
 *
 * 打开、换周期都重新生成；「没超预算」「省钱挑战」的奖励只在按月时领，领没领过由 store 管。
 * 伊戈尔的话有 AI 就写，没有就按规则拼（utils/ledgerSettlement）。
 */
import DOMPurify from 'dompurify';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { SheetModal } from '@/components/SheetModal';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBar, LkGroup, LkHint, LkIc, LkSeg, LkSums } from '@/components/ledger/ui/parts';
import { TalkBox, TalkDots } from '@/components/talk/Talk';
import { copyText } from '@/i18n/core';
import { useAppStore, toLocalDateKey } from '@/store';
import { Mark } from '@/ui/Mark';
import { catMeta, sym, fmtMoney } from '@/utils/ledgerFormat';
import { periodOf } from '@/utils/ledgerPeriods';
import { buildSettlementData, generateSettlement, settleRange, shiftSettleAnchor, type SettleScope, type SettlementResult } from '@/utils/ledgerSettlement';
import { renderMarkdown } from '@/utils/markdown';

const day = (key: string) => { const [, m, d] = key.split('-'); return `${Number(m)}/${Number(d)}`; };

export function SettleSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return <SheetModal isOpen={isOpen} onClose={onClose} title="心相结算"><Settle /></SheetModal>;
}

/** 正文单独一层：表一关就卸掉，下次打开从「本月」重来 */
function Settle() {
  const { settings, entries, rules, getBudget, claimBudget, claimChallenge } = useAppStore(useShallow(s => ({
    settings: s.settings, entries: s.ledgerEntries, rules: s.ledgerCycleRules, getBudget: s.getBudget, claimBudget: s.claimLedgerBudgetBonus, claimChallenge: s.claimLedgerChallengeBonus,
  })));
  const $ = sym(settings.currency);
  const [scope, setScope] = useState<SettleScope>('month');
  const [anchor, setAnchor] = useState(() => toLocalDateKey());
  const [said, setSaid] = useState<SettlementResult | null>(null);
  const [bonus, setBonus] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);

  const d = useMemo(() => {
    const [, end] = settleRange(scope, anchor, rules);
    return buildSettlementData(entries, scope, anchor, getBudget(periodOf(rules, end).key)?.monthlyLimit, settings.currency, rules);
  }, [entries, scope, anchor, getBudget, settings.currency, rules]);
  const period = periodOf(rules, anchor);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setSaid(null);
      const [b, c] = scope === 'month' ? [await claimBudget(period.key), await claimChallenge(period.key)] : [false, null];
      if (cancelled) return;
      setBonus(b); setSaved(c);
      const r = await generateSettlement(d, settings);
      if (!cancelled) setSaid(r);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, anchor]);

  const { priciestEntry, priciestDay, cheapestDay } = d.extremes;
  const diff = d.expectedDailyAvg != null ? d.actualDailyAvg - d.expectedDailyAvg : null;

  return (
    <div className="lk space-y-3.5">
      <LkSeg wide label="按月还是按周" items={[{ key: 'month', label: copyText('按月') }, { key: 'week', label: copyText('按周') }]} value={scope} onChange={setScope} />
      <div className="lk-mbar">
        <button type="button" className="nav lk-s" aria-label="往前一期" onClick={() => setAnchor(a => shiftSettleAnchor(scope, a, -1, rules))}><LkIcon name="left" size={19} sw={2.2} /></button>
        <div className="mid"><b className="lk-tn">{d.label}</b></div>
        <button type="button" className="nav lk-s" aria-label="往后一期" disabled={d.rangeEnd >= toLocalDateKey()} onClick={() => setAnchor(a => shiftSettleAnchor(scope, a, 1, rules))}><LkIcon name="right" size={19} sw={2.2} /></button>
      </div>

      {saved != null && <LkHint tone="good" icon="spark"><b>省钱挑战达成！</b>省下 {$}{fmtMoney(saved)}，+10 SP</LkHint>}
      {bonus && <LkHint tone="good"><b>{period.monthly ? '这个月没超预算' : '这一期没超预算'}</b>，+10 SP</LkHint>}

      <LkSums $={$} spent={d.totalExpense} earned={d.totalIncome} />

      {d.totalExpense === 0 && d.totalIncome === 0 ? (
        <div className="lk-empty"><LkIcon name="scale" size={34} sw={1.5} /><span>这段时间还没有记录。</span></div>
      ) : (
        <>
          <div className="lst-cells">
            {priciestEntry && <Cell label="最贵一笔" n={priciestEntry.amount} $={$}>{priciestEntry.note}</Cell>}
            {priciestDay && <Cell label="花最多的一天" n={priciestDay.amount} $={$}>{day(priciestDay.date)}</Cell>}
            {cheapestDay && <Cell label="花最少的一天" n={cheapestDay.amount} $={$}>{day(cheapestDay.date)}</Cell>}
            <Cell label="日均消费" n={d.actualDailyAvg} $={$} bad={!!diff && diff > 0}>
              {diff != null ? <>{diff > 0 ? '超' : '省'} {$}{fmtMoney(diff)}</> : <>共 {d.days} 天</>}
            </Cell>
          </div>

          {d.byCat.length > 0 && (
            <LkGroup name={<>花在哪儿</>}>
              {d.byCat.slice(0, 5).map(c => (
                <div key={c.key} className="lk-li">
                  <LkIc name={c.key} tone={c.key} />
                  <span className="mid"><span className="t1">{catMeta(c.key).label}<small className="lk-tn">{Math.round((c.amount / Math.max(1, d.totalExpense)) * 100)}%</small></span><LkBar value={c.amount / Math.max(1, d.totalExpense)} className="thin" /></span>
                  <b className="am lk-tn">{$}{fmtMoney(c.amount)}</b>
                </div>
              ))}
            </LkGroup>
          )}

          <div className="lst-talk">
            {!said ? (
              <TalkBox side="them" name={copyText('伊戈尔')} last live label={copyText('伊戈尔正凝视着你的账目……')}><div><p>伊戈尔正凝视着你的账目……</p><TalkDots /></div></TalkBox>
            ) : (
              <>
                <TalkBox key="say" side="them" name={copyText('伊戈尔')} last={!said.advice.length} fresh><div className="lst-say" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(renderMarkdown(said.reflection)) }} /></TalkBox>
                {said.advice.length > 0 && (
                  <TalkBox key="tip" side="them" last fresh><ul className="lst-say">{said.advice.map((a, i) => <li key={i}><Mark name="gleam" size={12} />{a}</li>)}</ul></TalkBox>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** 一个极值：小字、数、一句注 */
function Cell({ label, n, $, bad, children }: { label: string; n: number; $: string; bad?: boolean; children: ReactNode }) {
  return (
    <div className="lk-cell lk-s"><span className="lk-lbl">{label}</span><span className="v lk-tn"><b className={bad ? 'bad' : undefined}>{$}{fmtMoney(n)}</b><i className="lk-cut">{children}</i></span></div>
  );
}
