/**
 * 「记录」页的月历。数据只算一份，四个频道各一种画法（month.css）：
 *   蓝 —— 深蓝斜板，底下垫着巨大的月份。每天是一格水，记得越多水位越高，格子底边挂着当天的月亮
 *   黄 —— 一周一条奶黄的节目带，从左边圆头伸到屏幕外。记过的日子升起一枚橙色圆盘，点数越多越大
 *   红 —— 贴在城市上空的剪字日期。记过的日子是带白边的贴纸，没记的只有灰字；今天那一格插着匕首
 *   自定义 —— 圆角卡和圆点
 * 点一天看那天的，再点一次收起来；左右划换月；点月份挑年月、挑要不要标重要的事和截止日。
 */
import { useMemo, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent, ReactNode } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { getLocale, t, useCopyVersion } from '@/i18n/core';
import { toLocalDateKey } from '@/store';
import type { Activity } from '@/types';
import { AltButton, CheckRow, Chips, Field } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { triggerLightHaptic } from '@/utils/feedback';
import { moonLitPath, moonPhaseOf } from '@/utils/moonPhase';
import { City, CutText, Dagger } from './city';
import { isKeyRecord, pointsOf } from './kinds';
import './month.css';

export interface DueTask { id: string; title: string; deadline: string; deadlineTime?: string }

interface Day {
  key: string; n: number; dow: number; count: number; pts: number;
  /** 这天的点数占这个月最高那天的几成 */ share: number;
  key2: boolean; /** 有任务到期；clock = 其中有带时刻的 */ due: number; clock: boolean; today: boolean; ahead: boolean;
}

const pad = (n: number) => String(n).padStart(2, '0');
const month0 = (d: Date) => ({ y: d.getFullYear(), m: d.getMonth() });

/** 记在本机的小开关，没记过就当开着 */
const useMark = (key: string): [boolean, (v: boolean) => void] => {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(key) !== '0'; } catch { return true; } });
  return [on, (v) => { setOn(v); try { localStorage.setItem(key, v ? '1' : '0'); } catch { /* 存不进去就只管这一次 */ } }];
};

const Moon = ({ day }: { day: string }) => (
  <svg className="mc-moon" viewBox="0 0 12 12" aria-hidden><circle cx="6" cy="6" r="6" fill="var(--mc-shade)" /><path d={moonLitPath(moonPhaseOf(new Date(`${day}T12:00:00`)).phase, 6, 6)} fill="var(--mc-moon)" /></svg>
);

/** 标在格子上的两种记号，设置里的说明也用它 */
const StarMark = () => <i aria-hidden className="mc-star" />;
const DueMark = ({ clock = false }: { clock?: boolean }) => (
  <svg className="mc-due" viewBox="0 0 12 12" aria-hidden data-cal-deadline>
    {clock ? <path fillRule="evenodd" d="M6 0a6 6 0 1 1 0 12A6 6 0 0 1 6 0Zm-.9 2.400v4.200l3 1.700.8-1.400-2.100-1.200V2.400Z" /> : <path d="M1.500 0h1.700v12H1.500ZM3.900.800C7 0 8 2 11.500.900L9.600 3.600l1.900 2.700C8 7.400 7 5.400 3.900 6.200Z" />}
  </svg>
);

export const MonthCal = ({ activities, deadlines, selected, onSelect, children }: {
  activities: Activity[]; deadlines: DueTask[]; /** 选中的那天 YYYY-MM-DD */ selected: string | null; onSelect: (day: string | null) => void;
  /** 选中一天以后底下那块 */ children?: (due: DueTask[]) => ReactNode;
}) => {
  const channel = useUiChannel(), bold = useBoldness(), zh = getLocale() === 'zh-CN', lang = zh ? 'zh-CN' : 'en-US';
  useCopyVersion();
  const now = new Date(), todayKey = toLocalDateKey(now);
  const [view, setView] = useState(() => month0(now)), [way, setWay] = useState(0);
  const [picking, setPicking] = useState(false), [pickYear, setPickYear] = useState(view.y);
  const [showStars, setShowStars] = useMark('cal-show-important'), [showDue, setShowDue] = useMark('cal-show-deadlines');
  const { y, m } = view, prefix = `${y}-${pad(m + 1)}`;

  const dueBy = useMemo(() => {
    const map = new Map<string, DueTask[]>();
    for (const x of deadlines) map.set(x.deadline, [...(map.get(x.deadline) ?? []), x]);
    for (const list of map.values()) list.sort((a, b) => (a.deadlineTime ?? '99:99').localeCompare(b.deadlineTime ?? '99:99'));
    return map;
  }, [deadlines]);

  const { rows, sum, kept } = useMemo(() => {
    const by = new Map<string, { count: number; pts: number; star: boolean }>();
    for (const a of activities) {
      const d = new Date(a.date);
      if (d.getFullYear() !== y || d.getMonth() !== m) continue;
      const key = toLocalDateKey(d), x = by.get(key) ?? { count: 0, pts: 0, star: false };
      by.set(key, { count: x.count + 1, pts: x.pts + pointsOf(a), star: x.star || isKeyRecord(a) });
    }
    const top = Math.max(1, ...[...by.values()].map((x) => x.pts)), lead = new Date(y, m, 1).getDay(), last = new Date(y, m + 1, 0).getDate();
    const cells: (Day | null)[] = Array.from({ length: Math.ceil((lead + last) / 7) * 7 }, (_, i) => {
      const n = i - lead + 1;
      if (n < 1 || n > last) return null;
      const key = `${prefix}-${pad(n)}`, x = by.get(key), due = dueBy.get(key) ?? [];
      return { key, n, dow: i % 7, count: x?.count ?? 0, pts: x?.pts ?? 0, share: x ? x.pts / top : 0, key2: !!x?.star, due: due.length, clock: due.some((d) => d.deadlineTime), today: key === todayKey, ahead: key > todayKey };
    });
    return { rows: Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7)), sum: [...by.values()].reduce((s, x) => s + x.pts, 0), kept: by.size };
  }, [activities, dueBy, y, m, prefix, todayKey]);

  const years = useMemo(() => [...new Set([now.getFullYear(), y, ...activities.map((a) => new Date(a.date).getFullYear())])].sort((a, b) => b - a), [activities, y, now.getFullYear()]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (to: { y: number; m: number }) => {
    const step = (to.y - y) * 12 + to.m - m;
    if (!step) return;
    setWay(Math.sign(step)); setView(to); onSelect(null);
  };
  const turn = (step: 1 | -1) => { triggerLightHaptic(); go(month0(new Date(y, m + step, 1))); };

  // 左右划换月：只看抬手时划了多远。划完那一下不算点了哪天
  const from = useRef<{ x: number; y: number } | null>(null), swiped = useRef(false);
  const down = (e: PointerEvent) => { swiped.current = false; from.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; };
  const up = (e: PointerEvent) => {
    const a = from.current; from.current = null;
    if (!a) return;
    const dx = e.clientX - a.x, dy = e.clientY - a.y;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6) { swiped.current = true; turn(dx < 0 ? 1 : -1); }
  };

  const word = new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long' }).toUpperCase();
  const week = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i).toLocaleDateString(lang, { weekday: 'narrow' }));
  const say = (d: Day) => [
    new Date(y, m, d.n).toLocaleDateString(lang, { month: 'long', day: 'numeric', weekday: 'long' }), d.today && t('record.today'),
    d.count > 0 && t('record.cal.kept', { n: d.count, pts: d.pts }), showDue && d.due > 0 && t('record.cal.due', { n: d.due }),
  ].filter(Boolean).join('，');

  const title = channel === 'p3' ? (
    <><svg className="mc-ghost" viewBox="0 0 220 60" aria-hidden><text x="0" y="0" textLength="212" lengthAdjust="spacingAndGlyphs" transform="translate(4 56)">{word}</text></svg><b>{y}<i>/</i>{m + 1}</b></>
  ) : channel === 'p4' ? (
    <><CutText className="mc-big" text={String(m + 1)} size={46} w={m > 8 ? 58 : 34} h={46} /><span><small>{y}</small><i>{word}</i></span></>
  ) : channel === 'p5' ? (
    <CutText className="mc-big" text={`${y} ${m + 1}`} size={38} w={m > 8 ? 150 : 130} h={52} />
  ) : (
    <><small>{word.slice(0, 3)} {y}</small><b>{t('record.cal.month', { y, m: m + 1 })}</b></>
  );

  return (
    <section className={`mc mc-${channel === 'neutral' ? 'p0' : channel}`} data-still={bold ? undefined : ''} aria-label={t('record.cal')}>
      {channel === 'p3' && <span aria-hidden className="mc-panel"><b>{m + 1}</b></span>}
      {channel === 'p5' && <City />}
      <div className="mc-head">
        <button type="button" className="mc-title" onClick={() => { setPickYear(y); setPicking(true); }} aria-label={t('record.cal.pick', { y, m: m + 1 })}>{title}<i aria-hidden className="mc-open" /></button>
        <button type="button" className="mc-go" onClick={() => turn(-1)} aria-label={t('record.cal.prev')}><i aria-hidden /></button>
        <button type="button" className="mc-go" data-next onClick={() => turn(1)} aria-label={t('record.cal.next')}><i aria-hidden /></button>
      </div>
      <div className="mc-week" aria-hidden>{week.map((w, i) => <span key={i} data-tone={i === 0 ? 'sun' : i === 6 ? 'sat' : undefined}>{channel === 'p5' ? <CutText text={w} size={13} w={26} h={20} mid /> : <b>{w}</b>}</span>)}</div>
      <div key={prefix} className="mc-grid" data-way={way || undefined} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { from.current = null; }}>
        {rows.map((row, r) => (
          <div key={r} className="mc-row" style={{ '--r': r } as CSSProperties}>
            {row.map((d, c) => d ? (
              <button
                key={d.key} type="button" className="mc-day" data-cal-day={d.key} data-today={d.today || undefined} data-ahead={d.ahead || undefined} data-kept={d.count > 0 || undefined} data-told={(selected === d.key && d.pts > 0) || undefined}
                data-tone={c === 0 ? 'sun' : c === 6 ? 'sat' : undefined} aria-pressed={selected === d.key} aria-current={d.today ? 'date' : undefined} aria-label={say(d)}
                style={{ '--p': d.share, '--c': c, '--n': d.n } as CSSProperties}
                onClick={() => { if (swiped.current) { swiped.current = false; return; } onSelect(selected === d.key ? null : d.key); }}
              >
                <span aria-hidden className="mc-fill" />
                {channel === 'p5' ? <CutText className="mc-num" text={String(d.n)} size={25} w={40} h={34} mid /> : <b className="mc-num">{d.n}</b>}
                {channel === 'p3' && !(selected === d.key && d.pts > 0) && <Moon day={d.key} />}
                {selected === d.key && d.pts > 0 && <small className="mc-pts">+{d.pts}</small>}
                {showStars && d.key2 && <StarMark />}
                {showDue && d.due > 0 && <DueMark clock={d.clock} />}
                {channel === 'p5' && d.today && <Dagger />}
              </button>
            ) : <span key={c} />)}
          </div>
        ))}
      </div>
      {channel !== 'neutral' && kept > 0 && !selected && <p className="mc-sum" key={`${prefix}s`}><span>{t('record.cal.sum', { d: kept, pts: sum })}</span></p>}
      {selected && children?.(showDue ? dueBy.get(selected) ?? [] : [])}

      <SheetModal isOpen={picking} onClose={() => setPicking(false)} title={t('record.cal.pick.title')}>
        <div className={`mc-pick mc-${channel === 'neutral' ? 'p0' : channel}`}>
          <Field label={t('record.cal.year')} group><Chips items={years.map((v) => ({ value: v, label: String(v) }))} value={pickYear} onPick={setPickYear} label={t('record.cal.year')} /></Field>
          <Field label={t('record.cal.months')} group>
            <Chips cols={4} items={Array.from({ length: 12 }, (_, i) => ({ value: i, label: t('record.month', { m: i + 1 }) }))} value={pickYear === y ? m : -1} onPick={(v) => { go({ y: pickYear, m: v }); setPicking(false); }} label={t('record.cal.months')} />
          </Field>
          <CheckRow checked={showStars} onChange={setShowStars} title={<span className="mc-key"><StarMark />标出重要的日子</span>} hint="打了星的、升级、解锁成就和技能" />
          <CheckRow checked={showDue} onChange={setShowDue} title={<span className="mc-key"><DueMark />标出任务截止日</span>} hint={<span className="mc-key"><DueMark clock />约了几点的，画成钟</span>} />
          {prefix !== todayKey.slice(0, 7) && <AltButton className="w-full" onClick={() => { go(month0(new Date())); setPicking(false); }}>回到这个月</AltButton>}
        </div>
      </SheetModal>
    </section>
  );
};
