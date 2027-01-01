/**
 * 「记录」页的月历。数据只算一份，四个频道各一种画法（month.css，道具在 calArt.tsx）：
 *   蓝 —— P3R 的 CALENDAR：切掉左上角的大圆盘，巨大的月份从顶上垂下来，两边是上个月、下个月。
 *         满月、新月、上下弦画成月亮，底下一排写着是哪天，点开说那晚有什么事（utils/moonNight.ts）；选中的那天垫一枚粉色尖三角
 *   黄 —— P4R 的合体预报：整只大圆盘，圆角方格，记过的日子右下角开一朵小花，今天是柠檬黄的格子
 *   红 —— P5R 的 CALENDAR：整块斜着的大数字，选中的那天盖一块红纸，盖住的部分翻成黑字
 *   自定义 —— 圆角卡和圆点
 * 蓝和红照原作：连着记了几天，数字底下就连一条线；点子越大，那天拿的点数越多，重要的日子点子变成星。
 * 点一天看那天的，再点一次收起来；左右划换月；点月份挑年月、挑要不要标重要的事和截止日。
 * 平板和桌面照原作横屏的排法：月历在左，光标那天的事写在右边。
 */
import { useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { t, useCopyVersion, dateLang } from '@/i18n/core';
import { toLocalDateKey } from '@/store';
import type { Activity } from '@/types';
import { AltButton, CheckRow, Chips, Field } from '@/ui/dialog/parts';
import { useRoomyLayout } from '@/ui/usePhoneLayout';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { triggerLightHaptic } from '@/utils/feedback';
import { moonName } from '@/utils/moonNight';
import { moonMarkOf } from '@/utils/moonPhase';
import type { MoonMark } from '@/utils/moonPhase';
import { useFlick } from '@/utils/useFlick';
import { BigBloom, Bloom, CutWeek, Fang, Halo, Lune, Nib, Paper } from './calArt';
import { isKeyRecord, pointsOf } from './kinds';
import { MoonNote } from './moonNote';
import './month.css';
import { usePageShown } from '@/ui/pageLive';
export interface DueTask { id: string; title: string; deadline: string; deadlineTime?: string }

interface Day {
  key: string; n: number; count: number; pts: number;
  /** 这天的点数占这个月最高那天的几成 */ share: number; /** 前一天、后一天也记了 */ from: boolean; to: boolean;
  star: boolean; /** 有任务到期；clock = 其中有带时刻的 */ due: number; clock: boolean; today: boolean; ahead: boolean; moon?: MoonMark;
}

const pad = (n: number) => String(n).padStart(2, '0');
const month0 = (d: Date) => ({ y: d.getFullYear(), m: d.getMonth() });
const monthOf = (day: string) => ({ y: Number(day.slice(0, 4)), m: Number(day.slice(5, 7)) - 1 });

/** 记在本机的小开关，没记过就当开着 */
const useMark = (key: string): [boolean, (v: boolean) => void] => {
  const [on, setOn] = useState(() => { try { return localStorage.getItem(key) !== '0'; } catch { return true; } });
  return [on, (v) => { setOn(v); try { localStorage.setItem(key, v ? '1' : '0'); } catch { /* 存不进去就只管这一次 */ } }];
};

/** 标在格子上的两种记号，设置里的说明也用它 */
const StarMark = () => <i aria-hidden className="mc-star" />;
const DueMark = ({ clock = false }: { clock?: boolean }) => (
  <svg className="mc-due" viewBox="0 0 12 12" aria-hidden data-cal-deadline>
    {clock ? <path fillRule="evenodd" d="M6 0a6 6 0 1 1 0 12A6 6 0 0 1 6 0Zm-.9 2.400v4.200l3 1.700.8-1.400-2.100-1.200V2.400Z" /> : <path d="M1.500 0h1.700v12H1.500ZM3.900.800C7 0 8 2 11.500.900L9.600 3.600l1.900 2.700C8 7.400 7 5.400 3.900 6.200Z" />}
  </svg>
);

export const MonthCal = ({ activities, deadlines, selected, onSelect, children }: {
  activities: Activity[]; deadlines: DueTask[]; /** 选中的那天 YYYY-MM-DD */ selected: string | null; onSelect: (day: string | null) => void;
  /** 某一天记下的、到期的（手机上点开才有，宽屏上总在右边） */ children?: (day: string, due: DueTask[]) => ReactNode;
}) => {
  const channel = useUiChannel(), bold = useBoldness(), wide = useRoomyLayout(), lang = dateLang();
  useCopyVersion();
  const now = new Date(), todayKey = toLocalDateKey(now);
  const [view, setView] = useState(() => (selected ? monthOf(selected) : month0(now))), [way, setWay] = useState(0);
  // 离开就翻回这个月（下次来多半是看今天，也可能已经跨月了）
  usePageShown(() => () => { setView(month0(new Date())); setWay(0); });
  // 从桌面组件点进来的那天可能不在正看着的这个月：翻过去（在格子里点选时本来就是这个月，等于没动）
  const [was, setWas] = useState(selected);
  if (selected !== was) { setWas(selected); if (selected) setView(monthOf(selected)); }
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
    // 前后各多看一天，月初月底的那条线才知道要不要接着往外走
    const first = new Date(y, m, 1), from = new Date(y, m, 0), to = new Date(y, m + 1, 2);
    const by = new Map<string, { count: number; pts: number; star: boolean }>();
    for (const a of activities) {
      const d = new Date(a.date);
      if (d < from || d >= to) continue;
      const key = toLocalDateKey(d), x = by.get(key) ?? { count: 0, pts: 0, star: false };
      by.set(key, { count: x.count + 1, pts: x.pts + pointsOf(a), star: x.star || isKeyRecord(a) });
    }
    const mine = [...by].filter(([k]) => k.startsWith(prefix)).map(([, x]) => x), top = Math.max(1, ...mine.map((x) => x.pts)), lead = first.getDay(), last = new Date(y, m + 1, 0).getDate();
    const near = (n: number) => by.has(toLocalDateKey(new Date(y, m, n)));
    const cells: (Day | null)[] = Array.from({ length: Math.ceil((lead + last) / 7) * 7 }, (_, i) => {
      const n = i - lead + 1;
      if (n < 1 || n > last) return null;
      const key = `${prefix}-${pad(n)}`, x = by.get(key), due = dueBy.get(key) ?? [];
      return { key, n, count: x?.count ?? 0, pts: x?.pts ?? 0, share: x ? x.pts / top : 0, from: near(n - 1), to: near(n + 1), star: !!x?.star, due: due.length, clock: due.some((d) => d.deadlineTime), today: key === todayKey, ahead: key > todayKey, moon: moonMarkOf(y, m, n) };
    });
    return { rows: Array.from({ length: cells.length / 7 }, (_, r) => cells.slice(r * 7, r * 7 + 7)), sum: mine.reduce((s, x) => s + x.pts, 0), kept: mine.length };
  }, [activities, dueBy, y, m, prefix, todayKey]);

  const years = useMemo(() => [...new Set([now.getFullYear(), y, ...activities.map((a) => new Date(a.date).getFullYear())])].sort((a, b) => b - a), [activities, y, now.getFullYear()]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (to: { y: number; m: number }) => {
    const step = (to.y - y) * 12 + to.m - m;
    if (!step) return;
    setWay(Math.sign(step)); setView(to); onSelect(null);
  };
  const turn = (step: 1 | -1) => { triggerLightHaptic(); go(month0(new Date(y, m + step, 1))); };

  const flick = useFlick(turn);

  const p3 = channel === 'p3', p4 = channel === 'p4', p5 = channel === 'p5', plain = channel === 'neutral';
  const word = new Date(y, m, 1).toLocaleDateString('en-US', { month: p5 ? 'short' : 'long' });
  const week = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + i).toLocaleDateString(plain ? lang : 'en-US', { weekday: plain ? 'narrow' : 'short' }));
  const say = (d: Day) => [
    new Date(y, m, d.n).toLocaleDateString(lang, { month: 'long', day: 'numeric', weekday: 'long' }), d.today && t('record.today'),
    p3 && d.moon && moonName(d.moon), d.count > 0 && t('record.cal.kept', { n: d.count, pts: d.pts }), showDue && d.due > 0 && t('record.cal.due', { n: d.due }),
  ].filter(Boolean).join('，');
  /** 光标停在哪天：没点开哪天就停在今天（三作打开日历都是这样） */
  const at = selected ?? todayKey;
  const near = (step: number) => String(((m + step + 12) % 12) + 1);
  const open = selected ?? (wide && todayKey.startsWith(prefix) ? todayKey : null), list = open && children?.(open, showDue ? dueBy.get(open) ?? [] : []);
  const moons = p3 ? rows.flat().flatMap((d) => (d?.moon ? [d] : [])) : [], moon = open ? moons.find((d) => d.key === open) : undefined;
  const total = !plain && (wide || !selected) && (
    <p className="mc-sum" key={`${prefix}s`}>{p4 && <b className="mc-lab"><BigBloom /><small aria-hidden>{t('record.cal.total.word')}</small>{t('record.cal.total')}</b>}<span data-fab-shy>{kept ? t('record.cal.sum', { d: kept, pts: sum }) : t('record.cal.none')}</span></p>
  );

  return (
    <section className={`mc mc-${plain ? 'p0' : channel}`} data-still={bold ? undefined : ''} data-wide={wide || undefined} style={{ '--rows': rows.length, '--way': way < 0 ? -1 : 1 } as CSSProperties} aria-label={t('record.cal')}>
      {!plain && (
        <span aria-hidden className="mc-art">
          {p3 ? <><i className="mc-disc"><Halo /></i><b className="mc-huge" key={m} data-two={m > 8 || undefined}>{m + 1}</b><i className="mc-wedge" /><span className="mc-word">{t('record.cal.word')}<small>{y}</small></span></>
            : p4 ? <i className="mc-disc"><b className="mc-huge" key={m} data-two={m > 8 || undefined}>{m + 1}</b></i>
              : <><i className="mc-base" /><Paper /></>}
        </span>
      )}
      <div className="mc-head">
        <button type="button" className="mc-title" data-two={m > 8 || undefined} onClick={() => { setPickYear(y); setPicking(true); }} aria-label={t('record.cal.pick', { y, m: m + 1 })}>
          {plain ? <><small>{word.slice(0, 3).toUpperCase()} {y}</small><b>{t('record.cal.month', { y, m: m + 1 })}</b></> : !p3 && <><small>{y}</small><b>{p5 ? word.toUpperCase() : word}</b></>}
          <i aria-hidden className="mc-open" />
        </button>
        <button type="button" className="mc-go" onClick={() => turn(-1)} aria-label={t('record.cal.prev')}>{p3 ? <><b>{near(-1)}</b><Nib /></> : <i aria-hidden />}</button>
        <button type="button" className="mc-go" data-next onClick={() => turn(1)} aria-label={t('record.cal.next')}>{p3 ? <><Nib /><b>{near(1)}</b></> : <i aria-hidden />}</button>
      </div>
      <div className="mc-body">
        <div className="mc-week" aria-hidden>{week.map((w, i) => <span key={i} data-tone={i === 0 ? 'sun' : i === 6 ? 'sat' : undefined}>{p5 ? <CutWeek at={i} /> : <b>{w}</b>}</span>)}</div>
        <div key={prefix} className="mc-grid" {...flick}>
          {rows.map((row, r) => (
            <div key={r} className="mc-row" style={{ '--r': r } as CSSProperties}>
              {row.map((d, c) => d ? (
                <button
                  key={d.key} type="button" className="mc-day" data-cal-day={d.key} data-today={d.today || undefined} data-ahead={d.ahead || undefined} data-kept={d.count > 0 || undefined} data-at={d.key === at || undefined}
                  data-tone={c === 0 ? 'sun' : c === 6 ? 'sat' : undefined} aria-pressed={selected === d.key} aria-current={d.today ? 'date' : undefined} aria-label={say(d)}
                  style={{ '--p': d.share, '--c': c, '--n': d.n } as CSSProperties}
                  onClick={() => onSelect(selected === d.key ? null : d.key)}
                >
                  {p3 && d.moon && <Lune k={d.moon} />}
                  {p3 && (d.key === at || d.today) && <Fang />}
                  {(p4 || plain) && <i aria-hidden className="mc-fill" />}
                  {(p3 || p5) && d.count > 0 && <i aria-hidden className="mc-run" data-from={d.from || undefined} data-to={d.to || undefined} data-star={(showStars && d.star) || undefined} />}
                  <b className="mc-num" data-lit={(p3 && d.moon === 'full') || undefined} data-half={(p3 && (d.moon === 'first' || d.moon === 'last')) || undefined}>{d.n}</b>
                  {p5 && (d.key === at || d.today) && <i aria-hidden className="mc-slip"><b className="mc-num">{d.n}</b></i>}
                  {(p3 || p4) && d.today && <em aria-hidden className="mc-now">{t('record.cal.now')}</em>}
                  {p4 && d.count > 0 && <Bloom star={showStars && d.star} />}
                  {plain && showStars && d.star && <StarMark />}
                  {showDue && d.due > 0 && <DueMark clock={d.clock} />}
                </button>
              ) : <span key={c} />)}
            </div>
          ))}
        </div>
      </div>
      {p3 && (
        <div className="mc-tide" role="group" aria-label="这个月的月亮">
          {moons.map((d) => <button key={d.key} type="button" aria-pressed={selected === d.key} data-past={(prefix === todayKey.slice(0, 7) && d.key < todayKey) || undefined} onClick={() => onSelect(selected === d.key ? null : d.key)}><Lune k={d.moon!} /><small>{moonName(d.moon!, true)}</small><b>{d.n}</b></button>)}
        </div>
      )}
      {wide ? <div className="mc-side">{moon && <MoonNote k={moon.moon!} y={y} m={m} d={moon.n} />}{list}{total}</div> : <>{total}{moon && <MoonNote k={moon.moon!} y={y} m={m} d={moon.n} />}{list}</>}

      <SheetModal isOpen={picking} onClose={() => setPicking(false)} title={t('record.cal.pick.title')}>
        <div className={`mc-pick mc-${plain ? 'p0' : channel}`}>
          <Field label={t('record.cal.year')} group><Chips items={years.map((v) => ({ value: v, label: String(v) }))} value={pickYear} onPick={setPickYear} label={t('record.cal.year')} /></Field>
          <Field label={t('record.cal.months')} group>
            <Chips cols={4} items={Array.from({ length: 12 }, (_, i) => ({ value: i, label: t('record.month', { m: i + 1 }) }))} value={pickYear === y ? m : -1} onPick={(v) => { go({ y: pickYear, m: v }); setPicking(false); }} label={t('record.cal.months')} />
          </Field>
          {p3 && (
            <Field label="日历上的记号" group>
              <ul className="mc-keys">
                <li><Fang /><span>今天，或者你点开的那天</span></li>
                <li><i className="mc-run" data-from data-to style={{ '--p': 0.7 } as CSSProperties} /><span>记过的日子，连着记就连成一条线；点越大，那天拿的点数越多</span></li>
                <li><Lune k="full" /><span>月相。满月和新月的晚上会有事发生，点那一天看是什么</span></li>
              </ul>
            </Field>
          )}
          <CheckRow checked={showStars} onChange={setShowStars} title={<span className="mc-key"><StarMark />在日历上显示重要事件</span>} />
          <CheckRow checked={showDue} onChange={setShowDue} title={<span className="mc-key"><DueMark />在日历上显示任务截止日</span>} hint={<span className="mc-key"><DueMark clock />约了几点的，画成钟</span>} />
          {prefix !== todayKey.slice(0, 7) && <AltButton className="w-full" onClick={() => { go(month0(new Date())); setPicking(false); }}>回到这个月</AltButton>}
        </div>
      </SheetModal>
    </section>
  );
};
