/**
 * 首页的日期牌：日期、星期、这会儿算哪一段、天上是什么。三个频道照三作右上角那块重画：
 *   蓝 —— 屏幕右上角一块小牌：一笔蓝压着半截 WEEKDAY / WEEKEND，日期、星期、时段，右边一轮月亮，底下数着离满月的天数。影时间里整块变绿
 *   黄 —— 胶囊从屏幕右边伸进来，底下一片四分之一圆托着时段，圆盘里是天气
 *   红 —— 月、日、星期是三块叠着贴的剪字，天气画在后面那张白纸上，时段另贴一条
 * 圆盘（月亮 / 天气那块）整块可以点，月相 ⇄ 天气，记在设置里。天气没配好也照样切过去说「去设置天气」，
 * 不悄悄退回月相——那样看着像点了没反应。
 */
import { useId } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { SeasonStampBadge } from '@/components/dashboard/SeasonStampBadge';
import { Ransom } from '@/components/p5r/Ransom';
import { useSkyBadge } from '@/components/sky/useSkyBadge';
import { WeatherGlyph } from '@/components/sky/WeatherGlyph';
import { copyText, getLocale, t, useCopyVersion, dateLang } from '@/i18n/core';
import { toLocalDateKey } from '@/store';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { daySlotOf, useNow, useShadowTime } from '@/utils/dayTime';
import { daysToFullMoon, moonLitPath, moonPhaseOf } from '@/utils/moonPhase';
import { fitPx, twoLines } from '@/components/cheer/fit';
import './date.css';

const EN_DAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];

interface Face {
  key: string; month: number; day: number;
  /** 三 / Wed */ wk: string; /** 星期三 / Wednesday */ wkLong: string; /** 红频道的剪字永远是英文，后面贴一小块本地字 */ wkEn: string; wkTile: string;
  tone: 'sun' | 'sat' | 'day'; slot: string; dark: boolean; word: string; label: string;
}
interface Sky {
  weather: boolean; toggle: () => void; label: string;
  /** 大字上面那行、大字、下面那行 */ head: string; num: string; name: string; pct: string;
  /** 半月、满月和天气时上面那行是粗体 */ strong: boolean;
  phase: number; icon: Parameters<typeof WeatherGlyph>[0]['icon'];
}

const useFace = (): Face => {
  const now = useNow();
  const dark = useShadowTime();
  useCopyVersion();
  const zh = getLocale() === 'zh-CN', lang = dateLang(), d = now.getDay();
  const say = (weekday: 'narrow' | 'short' | 'long') => now.toLocaleDateString(lang, { weekday });
  const slot = t(dark ? 'home.slot.dark' : `home.slot.${daySlotOf(now.getHours())}`);
  return {
    key: toLocalDateKey(now), month: now.getMonth() + 1, day: now.getDate(),
    wk: say(zh ? 'narrow' : 'short'), wkLong: say('long'), wkEn: EN_DAYS[d], wkTile: zh ? say('narrow') : '',
    tone: d === 0 ? 'sun' : d === 6 ? 'sat' : 'day', slot, dark,
    word: t(dark ? 'home.word.dark' : d === 0 || d === 6 ? 'home.word.rest' : 'home.word.work'),
    label: `${now.toLocaleDateString(lang, { month: 'long', day: 'numeric' })} ${say('long')} ${slot}`,
  };
};

const useSky = (key: string): Sky => {
  const s = useSkyBadge();
  const noon = new Date(`${key}T12:00:00`), m = moonPhaseOf(noon), left = daysToFullMoon(noon), pct = Math.round(m.illum * 100);
  const base = { toggle: s.toggle, phase: m.phase, icon: s.weather?.icon };
  if (s.mode !== 'weather') {
    const half = Math.round(m.phase * 8) % 4 === 2, name = copyText(m.name);
    return {
      ...base, weather: false, name, pct: `${pct}%`, strong: half || !left,
      head: t(!left ? 'home.moon.full' : half ? 'home.moon.half' : 'home.moon.limit'), num: left ? String(left) : '',
      label: t('home.moon', { name, pct, n: left }),
    };
  }
  const bad = !s.ready ? t('home.weather.setup') : s.errorKind === 'config' ? t('home.weather.bad') : s.error ? t('home.weather.fail') : !s.weather ? t('home.weather.busy') : '';
  if (bad || !s.weather) return { ...base, icon: undefined, weather: true, name: bad, pct: '', strong: true, head: '', num: '', label: t('home.weather', { text: bad }) };
  const { temp, text, feelsLike } = s.weather;
  return { ...base, weather: true, strong: true, head: text, num: `${temp}°`, name: feelsLike == null ? '' : t('home.weather.feels', { n: feelsLike }), pct: `${temp}°`, label: t('home.weather', { text: `${text} ${temp}°` }) };
};

/** 圆盘里的东西：月亮或天气。颜色由外面的 CSS 给 */
const Orb = ({ sky, size, two = false }: { sky: Sky; size: number; /** 黄频道：图形沿对角线分两种深浅 */ two?: boolean }) => {
  const art = (cls: string) => (
    <span key={cls} className={cls}>
      {sky.weather
        ? <WeatherGlyph icon={sky.icon} size={size} ink="var(--dt-ink)" accent="var(--dt-hot)" />
        : <svg viewBox="0 0 36 36" width={size} height={size} aria-hidden><circle cx="18" cy="18" r="18" fill="var(--dt-shade)" /><path d={moonLitPath(sky.phase, 18, 18)} fill="var(--dt-moon)" /></svg>}
    </span>
  );
  return <span key={sky.weather ? 'w' : 'm'} className="dt-orb" data-moon={!sky.weather || undefined} style={{ '--sz': size } as CSSProperties} aria-hidden>{art('dt-art')}{two && art('dt-art dt-art2')}</span>;
};

// ── 蓝：右上角那块小牌 ──────────────────────────────────────────────────────

const P3 = ({ f, sky }: { f: Face; sky: Sky }) => (
  <>
    {/* 一笔蓝，后面压着半截 WEEKDAY：和原作一样是一整块贴在屏幕右上角的小牌，不是一条横幅 */}
    <svg aria-hidden className="dt3-bed" viewBox="0 0 190 58" preserveAspectRatio="none">
      <text x="34" y="0" textLength="156" lengthAdjust="spacingAndGlyphs" transform="translate(0 29) scale(1 1.1)">{f.word}</text>
      <path d="M22 25 190 19V48L6 53Z" className="dt3-b1" /><path d="M58 47 190 41V50L40 57Z" className="dt3-b2" />
    </svg>
    <span className="dt3-main">
      <span className="dt3-line"><b className="dt3-date">{f.month}<i>/</i>{f.day}</b><span className="dt3-wk"><i>{f.wk}</i></span></span>
      <span className="dt3-sub"><SeasonStampBadge dateKey={f.key} align="right" pop="below" /><b>{f.slot}</b></span>
    </span>
    <button type="button" className="dt3-sky" onClick={sky.toggle} aria-label={sky.label}>
      <span className="dt3-moon"><Orb sky={sky} size={sky.weather ? 25 : 27} /></span>
      <small>{sky.weather ? `${sky.head || sky.name}${sky.num ? ` ${sky.num}` : ''}` : sky.num ? `${sky.head} ${sky.num}` : sky.head}</small>
    </button>
  </>
);

// ── 黄：胶囊 ────────────────────────────────────────────────────────────────

const P4 = ({ f, sky }: { f: Face; sky: Sky }) => {
  // 大标题就在左边：时段最宽写到 56。「影时间」三个字的缩一点，别的语言长的折两行
  const at = twoLines(f.slot, { width: 56, size: 23, min: 12, two: 17, latin: 0.56 }), rows = at?.rows ?? [f.slot];
  return (
  <>
    <span className="dt4-pill"><b className="dt4-date dt4-o">{f.month}<i>/</i>{f.day}</b><span className="dt4-wk dt4-o">{f.wkTile && <i>（{f.wkTile}）</i>}{f.wkEn.slice(0, 3)}</span></span>
    <span className="dt4-slot"><b className="dt4-o" data-rows={rows.length} style={{ fontSize: `calc(var(--u) * ${at?.px ?? fitPx(f.slot, 62, 12, 0.56)})` }}>{rows.map((r) => <span key={r}>{r}</span>)}</b></span>
    <button type="button" className="dt4-sky" onClick={sky.toggle} aria-label={sky.label}>
      <span className="dt4-disc"><Orb sky={sky} size={sky.weather ? 38 : 30} two /></span>
      <span className="dt4-say"><i aria-hidden /><b className="dt4-o">{sky.weather ? `${sky.head || sky.name}${sky.num ? ` ${sky.num}` : ''}` : `${sky.name} ${sky.pct}`}</b></span>
    </button>
  </>
  );
};

// ── 红：剪字 ────────────────────────────────────────────────────────────────

/** 同一组字印四遍：最外一圈白、一圈黑、星期那圈白（或青 / 红）、字面。这样相邻的描边连成一整块，不会互相咬掉 */
const Cut = ({ f, k }: { f: Face; k: 'edge' | 'back' | 'rim' | 'face' }) => (
  <span className="dt5-cut" data-k={k} aria-hidden>
    <b className="dt5-mo">{f.month}</b><i className="dt5-bar" /><b className="dt5-dy">{f.day}</b>
    <span className="dt5-wk" style={{ '--fs': Math.min(20, 126 / (f.wkEn.length * 0.7 + (f.wkTile ? 1.15 : 0))) } as CSSProperties}><Ransom text={f.wkEn} tiles={0} />{f.wkTile && <b className="dt5-cj">{f.wkTile}</b>}</span>
  </span>
);
const P5 = ({ f, sky }: { f: Face; sky: Sky }) => {
  const say = sky.weather ? `${sky.head || sky.name}${sky.num ? ` ${sky.num}` : ''}` : `${sky.name} ${sky.pct}`;
  return (
  <>
    <button type="button" className="dt5-sky" onClick={sky.toggle} aria-label={sky.label}>
      <span className="dt5-card"><Orb sky={sky} size={34} /></span>
      <span className="dt5-say" style={{ fontSize: `calc(var(--u) * ${fitPx(say, 84, 11.500)})` }}>{say}</span>
    </button>
    <span className="dt5-all"><Cut f={f} k="edge" /><Cut f={f} k="back" /><Cut f={f} k="rim" /><Cut f={f} k="face" /></span>
    <span className="dt5-slot"><b>{f.slot}</b></span>
    <span className="dt5-season"><SeasonStampBadge dateKey={f.key} align="right" pop="above" /></span>
  </>
  );
};

const FORM = { p3: P3, p4: P4, p5: P5 };

export const DateCard = ({ className = '', children }: { className?: string; children?: ReactNode }) => {
  const channel = useUiChannel(), f = useFace(), sky = useSky(f.key), bold = useBoldness(), covered = useAnyOverlayOpen(), id = useId();
  if (channel === 'neutral') return null;
  const Form = FORM[channel];
  return (
    <div className={`dt-root dt-${channel} ${className}`} data-tone={f.tone} data-hour={f.dark ? 'dark' : undefined} data-still={bold ? undefined : ''} data-covered={covered || undefined} role="group" aria-labelledby={id}>
      <time id={id} className="sr-only" dateTime={f.key}>{f.label}</time>
      <Form f={f} sky={sky} />
      {children}
    </div>
  );
};
