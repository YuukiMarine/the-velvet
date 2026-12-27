/**
 * 日期动画（黄）—— P4 每过一天放的那张画面。
 * 动法照 P4 / P4G（玩家录像的定格）：黑底上一排日子和天气，一条竖着的黄带子钉在今天那一列，月份大字压在带子底下被两边裁掉；
 *   零点一到，整排往左走一格，走进带子的那天亮起来。
 * 画法照 P4R 已经公布的那张日历（4Gamer 登过的「合体预报」）：斜体粗数字、圆角格子、格子角上一朵小花、TODAY 黄签、
 *   衬线的月份名，选中那格背后转一块圆角方片；右上角的日期牌也是 P4R 的。P4R 自己的整屏切换画面没找到公开的图，找到以后照着改。
 * 黑底右下是这个频道的老电视，正在播天气：零点一到换一次台。然后带子撑满整屏，App 的名字落在黄底上。
 * 日期、星期、月相全是真的今天；开了天气的人，今天那格是今天的天气，别的日子放当天的月相。
 */
import { useMemo, useState, type ReactNode } from 'react';
import { moonLitPath, moonPhaseOf } from '@/utils/moonPhase';
import { skyToday, type Sky } from '@/utils/lastSky';
import { Telly } from '@/components/hero/Telly';
import { flowerPath } from '@/ui/p4Kit';
import { daysAround, MONTH, PACE, WEEK, type DayRow } from './day';
import { snow, STAR4 } from './SplashP4';
import { bigRows, latinLine, nudge, Sheet, Splash, T, type SplashProps } from './kit';
import './splash-p4.css';
import './splash-day4.css';

const MS = 3200, FLIP = 600, OPEN = 1360, NAME = 1450;
/** 一列多宽、今天那列的中线在哪、带子多宽 */
const COL = 74, AT = -66, BAND = 86;
const FLOWER = flowerPath(8, 10), PETAL = flowerPath(6, 10);
/** 收尾那条天空：夜里压成夜空加几颗星，阴雨压灰 */
const NIGHT: [string, number] = ['#0b1350', 0.9], HAZE: Partial<Record<Sky, [string, number]>> = { cloud: ['#8ea3b8', 0.5], rain: ['#4d5d73', 0.78], thunder: ['#38435c', 0.84], fog: ['#a9b2b8', 0.7], snow: ['#b7d3ea', 0.55] };
const STARS = [[-168, -262, 0.1], [-122, -204, 0.06], [-84, -290, 0.05], [-36, -232, 0.09], [22, -286, 0.06], [66, -226, 0.05], [112, -282, 0.1], [166, -238, 0.07], [-340, -240, 0.1], [-470, -190, 0.07], [330, -310, 0.1], [450, -370, 0.07]];
/** 天空底下的彩条 */
const RAIN = ['#ff9a1f', '#ff5a5f', '#19c6f0'];
/** 屏幕这么宽，左右各要排几天才铺得满 */
const span = () => { const u = Math.min(window.innerWidth / 390, window.innerHeight / 844) || 1, half = window.innerWidth / u / 2; return [-Math.ceil((half + AT) / COL) - 1, Math.ceil((half - AT) / COL) + 2] as const; };
/** 月份：两位数拆开，一高一低，两边各裁掉一点 */
const digits = (m: number) => { const s = String(m); return s.length > 1 ? <><i className="l">{s[0]}</i><i className="r">{s[1]}</i></> : <i>{s}</i>; };

const RAYS = Array.from({ length: 12 }, (_, i) => `rotate(${i * 30} 24 24)`);
/** 天气图标，48×48。hue 关掉就是一片灰白 */
const Weather = ({ kind, hue }: { kind: Sky | 'sun' | 'moon'; hue?: boolean }): ReactNode => {
  const sun = hue ? '#ff9a1f' : '#d9d6cf', cloud = '#f2efe8', blue = hue ? '#3b9df5' : '#d9d6cf';
  const Cloud = ({ y = 0 }) => <path d={`M12 ${35 + y}a7 7 0 0 1-1-13.900 9 9 0 0 1 16.500-4.600 8 8 0 0 1 10.500 7 6 6 0 0 1-1 11.500Z`} fill={cloud} />;
  if (kind === 'clear' || kind === 'sun') return <><g fill={sun}>{RAYS.map((t) => <path key={t} transform={t} d="M22 3H26L25 11H23Z" />)}</g><circle cx="24" cy="24" r="10.500" fill={sun} /></>;
  if (kind === 'moon') return <path d="M29 6a18 18 0 1 0 13 26A15 15 0 0 1 29 6Z" fill={hue ? '#ffe14a' : '#d9d6cf'} />;
  if (kind === 'rain') return <><path d="M24 7C13 7 6 15 5 25 9 21 13 21 16 25 19 21 21 21 24 25 27 21 29 21 32 25 35 21 39 21 43 25 42 15 35 7 24 7Z" fill={blue} /><path d="M24 22V38a4 4 0 0 1-8 0" fill="none" stroke={cloud} strokeWidth="3" strokeLinecap="round" /></>;
  if (kind === 'thunder') return <><Cloud y={-4} /><path d="M25 26 17 37H23L20 46 32 33H25L29 26Z" fill={hue ? '#ffe14a' : '#d9d6cf'} /></>;
  if (kind === 'snow') return <><circle cx="24" cy="32" r="10.500" fill={cloud} /><circle cx="24" cy="16" r="7.500" fill={cloud} /><path d="M17 11H31L29 4H19Z" fill={blue} /><path d="M21 16H22M26 16H27M24 28V29M24 34V35" stroke="#1a1712" strokeWidth="2" strokeLinecap="round" /></>;
  return <><Cloud />{kind === 'fog' && <path d="M8 40H40M13 45H35" stroke={cloud} strokeWidth="2.500" strokeLinecap="round" />}</>;
};
const Phase = ({ of, hue }: { of: number; hue?: boolean }) => <><circle cx="24" cy="24" r="13.500" fill={hue ? '#4b4636' : '#4a4843'} /><path d={moonLitPath(of, 13.5, 24)} fill={hue ? '#ffe14a' : '#d9d6cf'} /></>;

export const SplashDay4 = (p: SplashProps) => {
  const { rows, week, year, month, old, now, today, dark } = useMemo(() => {
    const n = new Date(), h = n.getHours(), dark = h < 6 || h >= 18, sky = skyToday(n), [from, to] = span(), list = daysAround(n, from, to);
    return { rows: list, week: daysAround(n, -n.getDay(), 6 - n.getDay()), year: n.getFullYear(), month: n.getMonth(), old: list[-from - 1].date.getMonth(), today: list[-from], now: (!sky || sky === 'clear' ? (dark ? 'moon' : 'sun') : sky) as Sky | 'sun' | 'moon', dark };
  }, []);
  const names = bigRows(318, [98, 98]), latin = latinLine(186, 30, 0.02), [grain] = useState(snow);
  const tint = dark ? NIGHT : now === 'sun' ? undefined : HAZE[now as Sky];
  /** 一排日子。lit = 带子里亮着的那一份：两份一起走，带子就像一块滤色片 */
  const line = (lit: boolean) => (
    <div className="spl-a d4-slide" style={T(FLIP, 320)}>
      {(lit ? rows.filter((r) => Math.abs(r.j) < 3) : rows).map((r: DayRow) => (
        <div key={r.j} className="d4-day" data-w={r.w} style={{ left: `calc(var(--u) * ${r.j * COL - COL / 2})` }}>
          <div className={lit ? undefined : 'spl-a d4-in'} style={lit ? undefined : T(60 + Math.max(0, r.j + 3) * 20, 200)}>
            <small>{WEEK[r.w]}</small><b>{r.n}</b>
            <span className="d4-cell">{lit && r.j === 0 && <em className="spl-a d4-cur" style={T(FLIP + 260, 460)} />}<svg aria-hidden viewBox="0 0 48 48">{r.j === 0 ? <Weather kind={now} hue={lit} /> : <Phase of={moonPhaseOf(r.date).phase} hue={lit} />}</svg>{lit && r.j === 0 ? <i className="spl-a d4-bud now" style={T(FLIP + 340, 460)}><svg aria-hidden viewBox="-10 -10 20 20"><path d={PETAL} /><circle r="2.600" /></svg></i> : <i><svg aria-hidden viewBox="-10 -10 20 20"><path d={FLOWER} /></svg></i>}</span>
          </div>
        </div>
      ))}
    </div>
  );
  const roll = month === old ? <span>{digits(month + 1)}</span> : <><span className="spl-a d4-up" style={T(FLIP, 220)}>{digits(old + 1)}</span><span className="spl-a d4-down" style={T(FLIP + 90, 260)}>{digits(month + 1)}</span></>;
  return (
    <Splash name="day4" ms={MS} {...p} s={p.s * PACE}>
      <div className="spl-full d4-dark" />
      <div data-show="" className="spl-full spl-a d4-hum" style={T(0, 260)} />
      {/* 背后的月份 */}
      <div className="d4-month"><span className="spl-a d4-mist" style={T(80, 300)}><em>{year}</em><strong>{MONTH[month]}</strong></span></div>
      <div className="d4-line">{line(false)}</div>
      {/* 老电视在播天气：雪花 → 零点换台 → 今天 */}
      <div data-show="" className="spl-a d4-set" style={T(90, 320)}>
        <i className="d4-halo" />
        <Telly specs={false} className="s4-tv" lit={<path fill="#0b0d06" d="M20 20H306V280H20Z" />} />
        <div className="s4-tube d4-tube">
          <i className="s4-snow" style={{ backgroundImage: grain }} />
          <div className="spl-full spl-a spl-on d4-cast" data-sky={now} style={T(FLIP + 40)}><svg aria-hidden viewBox="0 0 48 48"><Weather kind={now} hue /></svg><b>{month + 1}/{today.n}<small>{WEEK[today.w]}</small></b></div>
          <i className="spl-a d4-zap" style={T(FLIP, 200)} /><i className="s4-scan" />
        </div>
      </div>
      {/* 黄带子 */}
      <div className="spl-a d4-band" style={T(150, 260, { '--l': AT - BAND / 2, '--w': BAND })}>
        <div className="spl-full spl-a d4-open" style={T(OPEN, 300)} />
        <div data-show="" className="d4-inband spl-a spl-off" style={T(OPEN + 60)}>
          <div className="d4-line in">{line(true)}</div>
          <div className="d4-num">{roll}</div>
          <u>{year}</u>
        </div>
      </div>
      {/* 今天落定：贴上 TODAY */}
      <div data-show="" className="spl-full spl-a spl-off" style={T(OPEN + 40)}><span className="d4-tagbox"><span className="spl-a d4-tag" style={T(FLIP + 300, 180)}>TODAY</span></span></div>
      {/* 名字 */}
      <div className="spl-full spl-a spl-on" style={T(OPEN + 90)}>
        <Sheet>
          <g className="spl-a d4-disc" style={T(OPEN + 90, 380)}><circle cx="-70" cy="250" r="330" fill="#ffe94d" /></g>
          <g className="spl-a d4-sash" style={T(OPEN + 100, 340)}><clipPath id="d4-sky"><path d="M-900-196L900-486V-296L-900-6Z" /></clipPath><path d="M-900-206L900-496V-486L-900-196Z" fill="#fff" /><path d="M-900-6L900-296V-284L-900 6Z" fill="#fff" />{RAIN.map((c, i) => <path key={c} d={`M-900 ${6 + i * 7}L900 ${-284 + i * 7}V${-277 + i * 7}L-900 ${13 + i * 7}Z`} fill={c} />)}<image href={`${import.meta.env.BASE_URL}assets/terminal/p4-cloud-sky-1200.webp`} x="-900" y="-560" width="1800" height="660" preserveAspectRatio="xMidYMid slice" clipPath="url(#d4-sky)" />
            {tint && <path d="M-900-196L900-486V-296L-900-6Z" fill={tint[0]} fillOpacity={tint[1]} />}
            {dark && STARS.map(([x, y, k]) => <path key={x} d={STAR4} transform={`translate(${x} ${y}) scale(${k})`} fill="#ffe97a" />)}</g>
          <g className="d4-far"><g transform="translate(150 222)"><g className="spl-a d4-bud" style={T(NAME + 200, 460)}><path d={PETAL} transform="scale(5.400)" fill="#ff9a1f" /><circle r="15" fill="#fff" /></g></g>
          <g transform="translate(-164 176)"><g className="spl-a d4-bud" style={T(NAME + 280, 460)}><path d={PETAL} transform="scale(2.800)" fill="#fff" /><circle r="8" fill="#ff9a1f" /></g></g></g>
        </Sheet>
        {/* 这一周，今天那格贴着 TODAY */}
        <div className="d4-week">{week.map((r, i) => <span key={r.j} data-w={r.w} data-now={r.j === 0 || undefined} className="spl-a d4-chip" style={T(NAME + 120 + i * 36, 220)}><small>{WEEK[r.w][0] + WEEK[r.w].slice(1).toLowerCase()}</small><b>{r.n}</b></span>)}</div>
        <div className="spl-a s4-logo d4-logo" style={T(NAME, 220)}>
          {names.map((r, i) => <b key={r.text} data-t={r.text} style={{ fontSize: `calc(var(--u) * ${r.px})`, marginLeft: i ? `calc(var(--u) * ${nudge(r, 318, 70)})` : 0 }}>{r.text}</b>)}
          <span className="s4-foot"><i aria-hidden className="s4-bars" /><em data-t={latin.text} style={latin.style}>{latin.text}</em></span>
        </div>
        {/* 右上角的日期牌 */}
        <div className="spl-a d4-plate" style={T(NAME + 90, 240)}><b>{month + 1}<i>/</i>{today.n}</b><small>{WEEK[today.w]}</small><span><svg aria-hidden viewBox="0 0 48 48"><Weather kind={now} hue /></svg></span></div>
      </div>
      <Sheet><path className="spl-a s4-close" style={T(MS - 250, 240)} d={STAR4} /></Sheet>
    </Splash>
  );
};
