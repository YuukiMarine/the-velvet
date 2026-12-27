/**
 * 年终总结的入口卡（第 38 批 bb）：首页、成长总结、归档里是同一张——就是开场里那座城，亮着的窗是真的来过的那些天。
 *
 * 只管样子：上面写什么、点了去哪，由外面给（HomeYearCard / SummaryModal）。大卡整张能点，小卡有一到两个按钮。
 * 只画一帧；这次打开软件头一回见到大卡时，窗子从一月亮到今天（减弱动效时直接是亮好的）。
 * 画完就换成一张普通的图：画布一直单独占一层，排在它后面的整页内容都得跟着另起一层，切页时手机的画布内存就紧了。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { TAROT_BY_ID } from '@/constants/tarot';
import { useAppStore } from '@/store';
import type { PeriodSummary } from '@/types';
import { replayAnnual, useAnnualShow } from '@/utils/annualShow';
import { useBoldness } from '@/utils/boldness';
import { isLocalRecap } from '@/utils/summaryAI';
import { yearGlance } from '@/utils/yearRecap';
import { easeIO, moon, slab } from './art/kit';
import { type YearSeed, buildYearModel } from './art/model';
import { painterOf, paintStill, useRecapSkin } from './paint';
import { type SkinId, worldOf } from './show';
import './yearcard.css';
import { usePageLive } from '@/ui/pageLive';
export interface CardAct { label: string; onClick: () => void; testid?: string }
export interface YearCardProps {
  /** open 大卡；tease 预告；small 看过以后、归档里 */
  size: 'open' | 'tease' | 'small';
  seed: YearSeed;
  tag?: string;
  title: string;
  sub: string;
  act?: CardAct;
  second?: CardAct;
  onDismiss?: () => void;
  busy?: boolean;
  testid?: string;
}

const HEIGHT = { open: 178, tease: 116, small: 104 } as const;
/** 左边那层底：和夜空 / 黄昏同一个颜色，字不跟窗子打架 */
const VEIL: Record<Exclude<SkinId, 'p5'>, string> = { p3: '4, 24, 58', pink: '52, 10, 44', n: '12, 20, 44', p4: '249, 168, 30' };
/** 蓝色的夜里是影时间：城和水都染成绿的，只有月亮是黄的 */
const HOUR = { veil: '2, 30, 25', tint: '#0b7a5a', moon: { glow: '#f6ee9a', a: '#fff8c4', b: '#e6d54a', dark: '#0a3a2c', mare: '#c4b23a' } };
/** 这次打开软件，窗子亮过一遍了 */
let lighted = false;
/** 标题和副行里最靠右的那个字到哪（offset 量的，不受按下去缩一点的影响） */
const wordsEnd = (cv: HTMLCanvasElement) => {
  const box = cv.parentElement?.querySelector<HTMLElement>('.in');
  return box ? Math.max(150, ...Array.from(box.querySelectorAll<HTMLElement>('.h, .s'), e => box.offsetLeft + e.offsetLeft + e.offsetWidth)) : 172;
};

function Town({ skin, seed, size, anim }: { skin: SkinId; seed: YearSeed; size: YearCardProps['size']; anim: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null), [still, setStill] = useState('');
  // 首页还没上屏：先黑着灯，等人来了再从一月亮起
  const shown = usePageLive(), wait = size === 'open' && anim && !lighted && !shown;
  const M = useMemo(() => buildYearModel(seed), [seed]), hour = useAppStore(s => !!s.settings.darkMode) && skin === 'p3';
  useEffect(() => () => { if (still) URL.revokeObjectURL(still); }, [still]);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    cv.style.display = '';
    const painter = painterOf(skin, M), open = size === 'open', tz = open ? 0.6 : 0.5;
    const draw = (lit: number) => {
      const w = cv.clientWidth, h = cv.clientHeight;
      if (!w || !h) return;
      // 城缩小后靠右站，左边留给字
      const c = paintStill(cv, skin, painter, w, h, Math.min(3, Math.max(1, window.devicePixelRatio || 1)), {
        lit, tz, sx: w - 195 * tz + (open ? -2 : 4), sy: h - (open ? 34 : 24), mirror: 0.6,
        ...(worldOf(skin) === 'sea' ? { sky: 'night' as const, stars: 0.9, ma: open ? 1 : 0, mx: w - 30, my: 30, mr: 13, mf: 0.26 } : {}),
      }, 2.1);
      if (!c) return;
      if (skin === 'p5') {
        const top = w * (open ? 0.66 : 0.78), foot = w * (open ? 0.5 : 0.66);
        // 最窄的手机上副行会顶到这道斜边：整道往右让一点
        const push = Math.max(0, wordsEnd(cv) + 8 - (top + (foot - top) * 0.66)), a = top + push, b = foot + push;
        slab(c, [[0, 0], [a, 0], [b, h], [0, h]], '#070707');
        slab(c, [[a, 0], [a + 7, 0], [b + 5, h], [b, h]], '#c00008');
        return;
      }
      if (hour) {
        c.globalCompositeOperation = 'color'; c.globalAlpha = 0.94; c.fillStyle = HOUR.tint; c.fillRect(0, 0, w, h);
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
        if (open) moon(c, w - 30, 30, 13, 0.26, -24, HOUR.moon, 1);
      }
      // 字有多宽就盖多宽（量出来的，不写死）：窄屏、长标题上城少露一点，字不压在楼上
      const solid = wordsEnd(cv) + 6, end = solid + 118, g = c.createLinearGradient(0, 0, end, 0);
      for (const [p, o] of [[0, 0.98], [solid / end, 0.95], [(solid + 48) / end, 0.6], [1, 0]]) g.addColorStop(p, `rgba(${hour ? HOUR.veil : VEIL[skin]}, ${o})`);
      c.fillStyle = g;
      c.fillRect(0, 0, Math.min(w, end), h);
    };
    let raf = 0, live = true;
    const keep = () => cv.toBlob((b) => { if (live && b) setStill(URL.createObjectURL(b)); });
    setStill('');
    if (wait) draw(0);
    else if (open && anim && !lighted) {
      draw(0);
      const t0 = performance.now() + 380;
      const step = (now: number) => {
        const p = Math.max(0, Math.min(1, (now - t0) / 1500));
        if (p > 0) draw(easeIO(p) * 366);
        if (p < 1) raf = requestAnimationFrame(step); else { lighted = true; keep(); }
      };
      raf = requestAnimationFrame(step);
    } else { draw(366); keep(); }
    // 画布收起来以后量不到宽，量外面那张卡
    const card = cv.parentElement ?? cv; let was = card.clientWidth;
    const ro = new ResizeObserver(() => { if (card.clientWidth && card.clientWidth !== was) { was = card.clientWidth; cancelAnimationFrame(raf); setStill(''); cv.style.display = ''; draw(366); keep(); } });
    ro.observe(card);
    return () => { live = false; cancelAnimationFrame(raf); ro.disconnect(); };
  }, [skin, M, size, anim, wait, hour]);
  return <><canvas ref={ref} aria-hidden style={still ? { display: 'none' } : undefined} />{still && <img src={still} alt="" draggable={false} />}</>;
}

/** 红色皮肤的年份：四个字各贴一块 */
const Tiles = ({ text }: { text: string }) => <>{[...text].map((c, i) => <b key={i} className={`t${(i * 2) % 5}`}>{c}</b>)}</>;

export function YearCard({ size, seed, tag, title, sub, act, second, onDismiss, busy = false, testid }: YearCardProps) {
  const skin = useRecapSkin(), anim = useBoldness(), cls = `yc w-${worldOf(skin)} k-${skin} m-${size}`;
  const words = (
    <>
      <Town skin={skin} seed={seed} size={size} anim={anim} />
      <span className="in">
        {tag && <span className="tg">{skin === 'p5' ? <Tiles text={tag} /> : tag}</span>}
        <span className="h">{title}</span>
        <span className="s">{sub}</span>
        {size === 'open' && act && <span className="g">{act.label}</span>}
        {size !== 'open' && (act || second) && (
          <span className="two">
            {act && <button type="button" className="g" onClick={act.onClick} disabled={busy} data-testid={act.testid}>{act.label}</button>}
            {second && <button type="button" className="g q" onClick={second.onClick} disabled={busy} data-testid={second.testid}>{second.label}</button>}
          </span>
        )}
      </span>
      {onDismiss && <button type="button" className="x" onClick={onDismiss} aria-label="收起这张卡" data-testid="annual-card-x"><svg viewBox="0 0 24 24" aria-hidden><path d="M5 5l14 14M19 5L5 19" /></svg></button>}
    </>
  );
  // 大卡整张就是一个按钮；小卡里另有按钮，外面不能再套一层
  return size === 'open' && act
    ? <button type="button" className={cls} style={{ height: HEIGHT.open }} onClick={act.onClick} disabled={busy} aria-label={`${title}，${sub}，${act.label}`} data-testid={testid}>{words}</button>
    : <div className={cls} style={{ height: HEIGHT[size] }} data-testid={testid}>{words}</div>;
}

/** 这一年的窗子：直接翻手头的记录，和点开以后看到的是同一套口径 */
export function useYearGlance(year: number) {
  const acts = useAppStore(s => s.activities), settings = useAppStore(s => s.settings);
  return useMemo(() => yearGlance(year, acts, settings), [year, acts, settings]);
}

/** 还没看过的那张大卡 */
export function YearOpenCard({ year, busy, onOpen, testid = 'annual-card' }: { year: number; busy: boolean; onOpen: () => void; testid?: string }) {
  const world = worldOf(useRecapSkin()), name = useAppStore(s => s.user?.name)?.trim(), seed = useYearGlance(year);
  const long = seed.records >= 60 ? '两' : '一';
  return (
    <YearCard size="open" seed={seed} busy={busy} testid={testid}
      tag={world === 'tv' ? '年度特别节目' : world === 'red' ? String(year) : `${name || '你'}的 ${year}`}
      title={world === 'tv' ? `${year}，从头放一遍` : world === 'red' ? '今晚全部翻出来' : '翻翻这一年'}
      sub={`一共 ${seed.records} 条，${long}分钟${world === 'tv' ? '放' : '翻'}完`}
      act={{ label: busy ? '正在翻出来…' : world === 'tv' ? '开始放送' : '翻开', onClick: onOpen }} />
  );
}

/** 归档里的一份：再放一遍，或者直接看信。老存档没存开场的数字，窗子就按现在的记录亮 */
export function YearKeptCard({ summary, onRead }: { summary: PeriodSummary; onRead?: () => void }) {
  const year = Number(summary.startDate.slice(0, 4)), glance = useYearGlance(year), seed = summary.recap ?? glance, busy = useAnnualShow(s => s.busy);
  const card = summary.recap?.card && TAROT_BY_ID[summary.recap.card.id]?.name;
  return (
    <YearCard size="small" seed={seed} busy={busy} testid="annual-kept" title={card ? `${year} · ${card}` : `${year} 年`} sub={`亮了 ${seed.daysRecorded} 盏灯，记下 ${seed.records} 条`}
      act={{ label: '再放一遍', onClick: () => void replayAnnual(summary), testid: 'annual-kept-replay' }}
      second={onRead && { label: isLocalRecap(summary) ? '看文字' : '看信', onClick: onRead, testid: 'annual-kept-read' }} />
  );
}

/** 12 月前三周的预告 */
export function YearTeaseCard({ year }: { year: number }) {
  const seed = useYearGlance(year);
  return <YearCard size="tease" seed={seed} testid="annual-teaser" title={seed.daysRecorded ? `今年已经亮了 ${seed.daysRecorded} 盏灯` : '今年的灯还没点上'} sub="12 月 24 日起，可以从头翻一遍" />;
}
