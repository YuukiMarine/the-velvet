/** 写过的信（第 38 批 dd）：整行能点；要删先点「整理」，每封再点两下才真删 */
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { LkIcon } from '@/components/ledger/ui/icons';
import { cx } from '@/components/ledger/ui/parts';
import type { PeriodSummary } from '@/types';
import { LOCAL_RECAP_ID, followUpsOf, isLocalRecap, summaryKindOf } from '@/utils/summaryAI';
import { rangeLong } from '@/utils/summaryPeriods';
import { signed } from './letter';
import { WriterMark } from './writers';

const AnnualKept = lazy(() => import('@/components/annual/SummaryAnnual').then(m => ({ default: m.YearKeptCard })));

const KIND = { week: '周', month: '月', year: '年' } as const;
const rangeOf = (s: PeriodSummary) => ({ period: summaryKindOf(s), startDate: s.startDate, endDate: s.endDate });
const md = (d: Date | string): string => { const x = new Date(d); return `${x.getMonth() + 1}/${x.getDate()}`; };

/** 上头已经写了是哪一年的，这一行就不再写年份 */
const nameOf = (s: PeriodSummary, inYear?: boolean): string => (inYear && summaryKindOf(s) !== 'year' ? rangeLong(rangeOf(s)).replace(/^\d{4} 年 /, '') : rangeLong(rangeOf(s)));

export function LetterRow({ s, fresh, twin, inYear, onClick }: { s: PeriodSummary; fresh?: boolean; /** 同一期写过好几封：带上是哪天写的 */ twin?: boolean; inYear?: boolean; onClick?: () => void }) {
  const kind = summaryKindOf(s), asked = followUpsOf(s).length;
  const sub = [`${s.activityCount} 条`, signed(s.totalPoints), twin && `${md(s.createdAt)} 写的`, asked > 0 && `问过 ${asked} 句`].filter(Boolean).join(' · ');
  const body = (
    <>
      <span className="em"><WriterMark id={s.promptPresetId} name={s.promptPresetName} /></span>
      <span className="tx"><b>{nameOf(s, inYear)}</b><i>{fresh && !s.viewedAt && s.autoWritten ? `自动写好的 · ${sub}` : sub}</i></span>
      {!s.viewedAt ? <span className="sm-tag lk-s">没看过</span> : <span className="k">{KIND[kind]}</span>}
    </>
  );
  return onClick
    ? <button type="button" className={cx('sm-row lk-card lk-s lk-press', !s.viewedAt && 'fresh')} onClick={onClick} data-testid="summary-row">{body}<LkIcon name="right" size={17} sw={2.4} className="go" /></button>
    : <span className="sm-row">{body}</span>;
}

/** 整理的时候：每行右边一个删，点一下变成「删掉」，再点才删 */
function TidyRow({ s, twin, inYear, armed, onArm, onDelete }: { s: PeriodSummary; twin?: boolean; inYear?: boolean; armed: boolean; onArm: () => void; onDelete: () => void }) {
  return (
    <div className="sm-tidy lk-card lk-s">
      {s.promptPresetId === LOCAL_RECAP_ID
        ? <span className="sm-row"><span className="em"><LkIcon name="cal" size={21} /></span><span className="tx"><b>{rangeLong(rangeOf(s))}</b><i>只存了数字，没有信</i></span></span>
        : <LetterRow s={s} twin={twin} inYear={inYear} />}
      <button type="button" className={cx('del lk-s', armed && 'on')} onClick={armed ? onDelete : onArm} aria-label={armed ? `确定删掉 ${rangeLong(rangeOf(s))}` : `删 ${rangeLong(rangeOf(s))}`} data-testid="summary-del">{armed ? '删掉' : <LkIcon name="trash" size={20} />}</button>
    </div>
  );
}

export function ListView({ summaries, tidy, onOpen, onDelete }: { summaries: PeriodSummary[]; tidy: boolean; onOpen: (s: PeriodSummary) => void; onDelete: (id: string) => void }) {
  const [armed, setArmed] = useState<string | null>(null);
  useEffect(() => { setArmed(null); }, [tidy]);
  useEffect(() => { if (!armed) return; const t = window.setTimeout(() => setArmed(null), 4000); return () => window.clearTimeout(t); }, [armed]);
  /** 按结束的那一年分段；只有一年就不写年份 */
  const years = useMemo(() => {
    const m = new Map<string, PeriodSummary[]>();
    for (const s of summaries) { const y = s.endDate.slice(0, 4); m.set(y, [...(m.get(y) ?? []), s]); }
    return [...m];
  }, [summaries]);
  const twins = useMemo(() => {
    const n = new Map<string, number>(), key = (s: PeriodSummary) => `${summaryKindOf(s)}:${s.startDate}`;
    for (const s of summaries) n.set(key(s), (n.get(key(s)) ?? 0) + 1);
    return (s: PeriodSummary) => (n.get(key(s)) ?? 0) > 1;
  }, [summaries]);
  if (!summaries.length) return <div className="lk lk-form sm-empty"><LkIcon name="note" size={34} sw={1.5} /><b>还没有写过</b><i>请人写的信存下来，都收在这儿</i></div>;
  return (
    <div className="lk lk-form sm-list">
      {years.map(([y, list]) => (
        <section key={y} aria-label={`${y} 年`}>
          {years.length > 1 && <p role="heading" aria-level={3} className="lk-lbl sm-yr">{y} 年</p>}
          {list.map((s, i) => (
            <div key={s.id} className="it" style={{ animationDelay: `${Math.min(i, 8) * 28}ms` }}>
              {tidy ? <TidyRow s={s} twin={twins(s)} inYear={years.length > 1} armed={armed === s.id} onArm={() => setArmed(s.id)} onDelete={() => { setArmed(null); onDelete(s.id); }} />
                : summaryKindOf(s) === 'year' ? <Suspense fallback={<div style={{ height: 104 }} />}><AnnualKept summary={s} onRead={() => onOpen(s)} /></Suspense>
                  : <LetterRow s={s} twin={twins(s)} inYear={years.length > 1} onClick={() => onOpen(s)} />}
              {!tidy && isLocalRecap(s) && <p className="lk-fine">只存了数字，没有信</p>}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
