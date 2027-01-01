/**
 * 首页的日期牌：日期、星期、这会儿算哪一段、天上是什么。三个频道照三作右上角那块重画：
 *   蓝 —— 一片海浪从右边漫过来，WEEKDAY / WEEKEND 泡在水里；日期、星期、时段浮在上面，右边一轮月亮，底下数着离满月的天数。
 *         和名字排在一行，只占屏幕右上角。影时间里整块变绿
 *   黄 —— 胶囊从屏幕右边伸进来，底下一片四分之一圆托着时段，圆盘里是天气
 *   红 —— 月、日、星期是三块叠着贴的剪字，天气画在后面那张白纸上，时段另贴一条
 * 圆盘（月亮 / 天气那块）整块可以点，月相 ⇄ 天气，记在设置里。天气没配好也照样切过去说「去设置天气」，
 * 不悄悄退回月相——那样看着像点了没反应。
 */
import { useEffect, useId, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { SeasonStampBadge } from '@/components/dashboard/SeasonStampBadge';
import { Ransom } from '@/components/p5r/Ransom';
import { useSkyBadge } from '@/components/sky/useSkyBadge';
import { WeatherGlyph } from '@/components/sky/WeatherGlyph';
import { copyText, getLocale, t, useCopyVersion, dateLang } from '@/i18n/core';
import { toLocalDateKey } from '@/store';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { usePageLive } from '@/ui/pageLive';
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

// ── 蓝：海浪 ────────────────────────────────────────────────────────────────

/** 稿子多大（390 宽的手机上 1 = 1px） */
const SEA_W = 222, SEA_H = 70;
type Sine = [amp: number, k: number, ph: number];
interface Wave { ink: string; alpha: number; /** 走一个来回几秒，负的往回走 */ sec: number; /** 水位和起伏 */ top: [y: number, sines: Sine[]]; foot: [y: number, sines: Sine[]] }
/** 四张浪，从后往前。字夹在第二张和第三张中间，泡在第三张里的那半截再亮一遍 */
const BACK: Wave = { ink: '--dt-w0', alpha: 0.5, sec: -23, top: [18, [[4.4, 1, 0.9], [1.8, 2, 2]]], foot: [52, [[2.2, 1, 2]]] };
const FOOT: Wave = { ink: '--dt-w3', alpha: 0.42, sec: -19, top: [38, [[1.5, 1, 0]]], foot: [65, [[3.2, 1, 3.6], [1.7, 2, 1]]] };
const MID: Wave = { ink: '--dt-w1', alpha: 0.84, sec: 17, top: [25, [[4.4, 1, 3.4], [1.5, 3, 1]]], foot: [57, [[2.2, 1, 4]]] };
const LOW: Wave = { ink: '--dt-w2', alpha: 1, sec: 13, top: [44, [[2.8, 2, 1.2], [1.6, 1, 4]]], foot: [59, [[2.2, 1, 1], [1.5, 2, 3]]] };
const lap = (ctx: CanvasRenderingContext2D, w: Wave, t: number) => {
  const at = t / w.sec, y = ([base, list]: Wave['top'], x: number) => base + list.reduce((n, [a, k, p]) => n + a * Math.sin(Math.PI * 2 * k * (x / SEA_W + at) + p), 0);
  ctx.beginPath();
  for (let x = -6; x <= SEA_W + 6; x += 6) ctx.lineTo(x, y(w.top, x));
  for (let x = SEA_W + 6; x >= -6; x -= 6) ctx.lineTo(x, y(w.foot, x));
  ctx.closePath();
};
/** 字拉满右边那一截，头顶到浪外面 */
const WORD_X = 26, WORD_W = 196, WORD_FACE = '400 40px "Velvet Red Narrow", "Noto Sans SC Black", "Velvet Heavy SC", "Velvet Sans SC", sans-serif';

/**
 * 一片海浪从右边漫过来，WEEKDAY / WEEKEND 泡在水里，字不动、水位线在字上动。
 * 画在一张小画布上，一秒二十来帧；收起来、滚出去、盖着弹层、动效关着的时候只画一帧。
 * 以前是五张双倍宽的图各走各的，每张都要单独占一层，手机上一页就多出半屏画布内存。
 */
const Sea = ({ word, still }: { word: string; still: boolean }) => {
  const ref = useRef<HTMLCanvasElement>(null), shown = usePageLive(), run = shown && !still;
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    // 颜色写在 date.css：白天、夜里、粉、影时间、主题包各有一套，每次画都现取
    const css = getComputedStyle(cv), ink = (name: string) => css.getPropertyValue(name).trim() || '#1c5cff';
    const draw = (t: number) => {
      const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1);
      if (!w || !h) return;
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.setTransform(cv.width / SEA_W, 0, 0, cv.height / SEA_H, 0, 0);
      const fill = (o: Wave) => { ctx.globalAlpha = o.alpha; ctx.fillStyle = ink(o.ink); lap(ctx, o, t); ctx.fill(); };
      const text = (name: string, alpha: number) => { ctx.save(); ctx.font = WORD_FACE; ctx.globalAlpha = alpha; ctx.fillStyle = ink(name); ctx.translate(WORD_X, 43); ctx.scale(WORD_W / Math.max(1, ctx.measureText(word).width), 1.1); ctx.fillText(word, 0, 0); ctx.restore(); };
      fill(BACK); fill(FOOT); text('--dt-word', 1); fill(MID);
      ctx.save(); lap(ctx, MID, t); ctx.clip(); text('--dt-lit', 0.72); ctx.restore();
      fill(LOW); ctx.globalAlpha = 1;
    };
    const now = () => performance.now() / 1000;
    let live = true, raf = 0, seen = true, last = 0;
    draw(now());
    // 字体晚到、换主题、换昼夜：不动的时候也要补画一帧
    void document.fonts?.load(WORD_FACE, word).then(() => { if (live) draw(now()); });
    const again = () => { if (live) draw(now()); };
    const skin = new MutationObserver(again); skin.observe(document.documentElement, { attributes: true });
    const size = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(again) : null; size?.observe(cv);
    const step = (at: number) => { raf = 0; if (at - last > 44) { last = at; draw(at / 1000); } go(); };
    const go = () => { if (run && seen && !raf && live) raf = requestAnimationFrame(step); };
    const eye = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (!seen) { cancelAnimationFrame(raf); raf = 0; } else go(); }) : null; eye?.observe(cv);
    go();
    return () => { live = false; cancelAnimationFrame(raf); skin.disconnect(); size?.disconnect(); eye?.disconnect(); };
  }, [word, run]);
  return <canvas ref={ref} aria-hidden className="dt3-sea" />;
};

const P3 = ({ f, sky, still }: { f: Face; sky: Sky; still: boolean }) => (
  <>
    <Sea word={f.word} still={still} />
    <span className="dt3-main">
      <span className="dt3-line"><b className="dt3-date">{f.month}<i>/</i>{f.day}</b><span className="dt3-wk"><i>{f.wk}</i></span></span>
      <span className="dt3-sub"><SeasonStampBadge dateKey={f.key} align="right" pop="below" /><b>{f.slot}</b></span>
    </span>
    <button type="button" className="dt3-sky" data-coach="sky" onClick={sky.toggle} aria-label={sky.label}>
      <span className="dt3-moon"><Orb sky={sky} size={sky.weather ? 26 : 30} /></span>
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
    <button type="button" className="dt4-sky" data-coach="sky" onClick={sky.toggle} aria-label={sky.label}>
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
    <button type="button" className="dt5-sky" data-coach="sky" onClick={sky.toggle} aria-label={sky.label}>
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
      <Form f={f} sky={sky} still={!bold || covered} />
      {children}
    </div>
  );
};
