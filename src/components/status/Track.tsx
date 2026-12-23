/**
 * 统计页下半截：一条累计曲线，底下五行按天的小柱，横轴是同一根。点或者横着划选一天，曲线和五行一起报那天的数；再点一次放开。
 * 五行共用一把尺，所以谁多谁少能直接比；曲线画的是上面正看着的那一位。
 */
import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { PaneHead, PaneTabs } from '@/components/todo/PaneHead';
import { t, useCopyVersion } from '@/i18n/core';
import { toLocalDateKey } from '@/store';
import type { Activity, AttributeId } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { ATTRIBUTE_IDS } from '@/utils/attributeLevelTitles';
import { useBoldness } from '@/utils/boldness';
import { buildTrack, pick, type Range, type Who } from './track';
import type { Member } from './useStatus';
import './status.css';

const vars = (o: Record<string, string | number>) => o as CSSProperties;
const plus = (n: number) => (n > 0 ? `+${n}` : String(n));

export const Track = ({ activities, members, who, onPick }: { activities: Activity[]; members: Member[]; who: Who; onPick: (id: Who) => void }) => {
  useCopyVersion();
  const channel = useUiChannel(), bold = useBoldness(), [range, setRange] = useState<Range>('30'), [day, setDay] = useState<number | null>(null), plot = useRef<HTMLDivElement>(null), from = useRef<{ x: number; was: number | null; moved: boolean } | null>(null);
  const track = useMemo(() => buildTrack(activities, range), [activities, range]), { bins, base, unit } = track, n = bins.length;
  const days = useMemo(() => new Set(activities.map((a) => toLocalDateKey(new Date(a.date)))).size, [activities]);
  const { line, lo, hi } = useMemo(() => {
    let sum = pick(base, who); const line = [sum, ...bins.map((b) => (sum += pick(b.add, who)))];
    return { line, lo: Math.min(...line), hi: Math.max(...line) };
  }, [bins, base, who]);
  const top = useMemo(() => Math.max(1, ...bins.flatMap((b) => ATTRIBUTE_IDS.map((id) => Math.abs(b.add[id])))), [bins]);
  const at = day === null ? null : Math.min(day, n - 1), names = t(`stat.range.${range}`), sums = ATTRIBUTE_IDS.map((id) => (at === null ? bins.reduce((s, b) => s + b.add[id], 0) : bins[at].add[id]));
  const all = who === 'all' ? sums.reduce((a, b) => a + b, 0) : sums[ATTRIBUTE_IDS.indexOf(who)];

  const slot = (e: PointerEvent) => { const box = plot.current!.getBoundingClientRect(); return Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n))); };
  const drag = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => { from.current = { x: e.clientX, was: at, moved: false }; if (e.pointerType === 'mouse') setDay(slot(e)); },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const a = from.current; if (!a) return;
      if (!a.moved && Math.abs(e.clientX - a.x) > 6) { a.moved = true; e.currentTarget.setPointerCapture?.(e.pointerId); }
      if (a.moved) setDay(slot(e));
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => { const a = from.current; from.current = null; if (a && !a.moved) { const i = slot(e); setDay(i === a.was ? null : i); } },
    onPointerCancel: () => { from.current = null; },
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const way = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    if (way) { e.preventDefault(); setDay(Math.min(n - 1, Math.max(0, (at ?? (way > 0 ? -1 : n)) + way))); } else if (e.key === 'Escape' && at !== null) { e.stopPropagation(); setDay(null); }
  };

  // 每一格的数画在格子正中间，和底下的柱子对齐；两头各平着接出去半格
  const y = (v: number) => (hi === lo ? 60 : 92 - ((v - lo) / (hi - lo)) * 84), pts = [...line.map((v, i) => `${Math.max(0, i - 0.5)} ${y(v).toFixed(2)}`), `${n} ${y(line[n]).toFixed(2)}`];
  const each = t(`stat.track.${unit}`), few = days < 2, wide = Math.max(3, ...[line[0], line[n], line[(at ?? n - 1) + 1]].map((v) => String(v).length), ...sums.map((v) => plus(v).length));
  const head = at === null ? t('stat.track.sum', { range: names, n: all }) : ATTRIBUTE_IDS.some((id) => bins[at].add[id]) ? `${bins[at].label} ${plus(all)}` : t('stat.track.none', { day: bins[at].label });
  return (
    <section className={`zt zt-p${channel === 'neutral' ? '0' : channel[1]} zt-track`} data-still={!bold || undefined}>
      <PaneHead title={t('stat.track.name')} side={<PaneTabs items={(['7', '30', 'all'] as Range[]).map((id) => ({ id, label: t(`stat.range.${id}`) }))} value={range} onPick={(id) => { setRange(id); setDay(null); }} label={t('stat.track.name')} />} />
      <div className="zt-tr">
        <p className="zt-tr-head"><span>{members.find((m) => m.id === who)?.name}</span><b aria-live="polite">{track.any ? head : t('stat.track.empty', { range: names })}</b></p>
        <div className="zt-tr-grid" style={vars({ '--n': n, '--c': wide })}>
          <div className="zt-tr-hit" ref={plot} tabIndex={0} role="slider" aria-label={each} aria-valuemin={1} aria-valuemax={n} aria-valuenow={(at ?? n - 1) + 1} aria-valuetext={at === null ? head : `${bins[at].label} ${ATTRIBUTE_IDS.map((_, i) => `${members[i + 1].name} ${plus(sums[i])}`).join(' ')}`} onKeyDown={onKeyDown} {...drag}>
            {at !== null && <i aria-hidden className="zt-tr-at" style={vars({ '--x': (at + 0.5) / n })} />}
          </div>
          <div className="zt-tr-curve" data-few={few || undefined}>
            {few ? <p>{t('stat.track.few')}</p> : (
              <>
                <svg key={`${range}${who}`} aria-hidden viewBox={`0 0 ${n} 100`} preserveAspectRatio="none"><path className="zt-tr-area" d={`M0 100L${pts.join('L')}L${n} 100Z`} /><path className="zt-tr-line" d={`M${pts.join('L')}`} /></svg>
                <i aria-hidden className="zt-tr-dot" style={vars({ '--x': at === null ? 1 : (at + 0.5) / n, '--y': y(line[(at ?? n - 1) + 1]) })} />
              </>
            )}
          </div>
          {!few && <b className="zt-tr-was" style={vars({ '--y': y(line[0]) })}>{line[0]}</b>}
          {!few && <b className="zt-tr-now" style={vars({ '--y': y(line[(at ?? n - 1) + 1]) })}>{line[(at ?? n - 1) + 1]}</b>}
          {ATTRIBUTE_IDS.map((id: AttributeId, i) => (
            <div key={id} className="zt-tr-row" data-on={who === id || undefined}>
              <button type="button" aria-pressed={who === id} aria-label={`${members[i + 1].name} ${names} ${plus(sums[i])}`} onClick={() => onPick(who === id ? 'all' : id)}><P5AttrGlyph id={id} size={15} color="currentColor" /><span>{members[i + 1].name}</span></button>
              <span aria-hidden className="zt-tr-bars" key={range}>{bins.map((b, k) => <i key={b.key} data-at={k === at || undefined} data-low={b.add[id] < 0 || undefined} style={vars({ '--h': Math.abs(b.add[id]) / top, '--i': k })} data-none={!b.add[id] || undefined} />)}</span>
              <b data-none={!sums[i] || undefined}>{plus(sums[i])}</b>
            </div>
          ))}
          <p className="zt-tr-axis" aria-hidden><span>{bins[0].label.split(' – ')[0]}</span><span>{each}</span><span>{bins[n - 1].label.split(' – ').pop()}</span></p>
        </div>
      </div>
    </section>
  );
};
