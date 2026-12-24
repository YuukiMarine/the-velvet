/**
 * 红频道的奖章墙，照 P5R 怪盗纪念馆的 AWARD 那一屏（Steam 上的截图量的）：
 *   深灰的金属墙板，一条红纸带折来折去，拿到的奖章一枚一枚挂在折角上；墙顶吊着半透明的红色大字
 *   左边一块从天花板折下来的红板，带透视的剪贴字是分类，选中的那一类压着蓝飘带，盖到哪儿字就变成青色
 *   板角上一颗金星，写「获得率」
 * 上面这一屏是 AwardWall（成就、图鉴都用），下面到手的那一段是 TrophyWall。
 */
import { useId, useRef } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useUnit } from '@/components/astrology/useUnit';
import { quad, type Quad } from '@/components/cheer/quad';
import { fitPx, wordEm } from '@/components/cheer/fit';
import { starPts } from '@/components/p5r/kit';
import { t, useCopyVersion } from '@/i18n/core';
import { usePhoneLayout } from '@/ui/usePhoneLayout';
import { useAppStore } from '@/store';
import { useBoldness } from '@/utils/boldness';
import { triggerNavFeedback } from '@/utils/feedback';
import { useLongPress } from '@/utils/useLongPress';
import { useOnSight } from '@/utils/useOnSight';
import { Trophy, TWINKLE } from './Trophy';

const vars = (o: Record<string, string | number>) => o as CSSProperties;
const u = (n: number) => `calc(var(--u) * ${Number(n.toFixed(2))})`;

/** 折纸带：一串折点（x、y、半宽），两点之间一片，深浅交替 */
type Fold = [x: number, y: number, half: number];
const facets = (pts: Fold[]) => pts.slice(1).map(([x1, y1, h1], i) => {
  const [x0, y0, h0] = pts[i], len = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
  const at = (x: number, y: number, h: number) => `${(x + nx * h).toFixed(1)} ${(y + ny * h).toFixed(1)}`;
  return { d: `M${at(x0, y0, h0)} ${at(x1, y1, h1)} ${at(x1, y1, -h1)} ${at(x0, y0, -h0)}Z`, tone: ['var(--aw-red)', 'var(--aw-red2)', 'var(--aw-red)', 'var(--aw-red3)'][i % 4] };
});

/** 墙板的缝：一条深线挨着一条亮线 */
const Seam = ({ d }: { d: string }) => <g fill="none"><path d={d} stroke="var(--aw-seam)" strokeWidth="1.800" /><path d={d} stroke="var(--aw-gleam)" strokeWidth="1" transform="translate(1.600 1.400)" /></g>;

/** 用户自己设了背景图：墙板退成半透明，让图露出来 */
const useWallpaper = () => useAppStore((s) => !!s.settings.backgroundImage) || undefined;

/** 剪贴字：大半是黑体，夹几个衬线，一个词里最多一个反白的方块。同一个词每次都剪成一样 */
export const CutWord = ({ text }: { text: string }) => {
  let h = Array.from(text).reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7), boxed = text.length < 5;
  const next = () => ((h = (Math.imul(h, 1103515245) + 12345) >>> 0) >>> 16) / 65536;
  return <>{Array.from(text).map((c, i) => {
    if (c === ' ') return <span key={i} className="aw5-gap" />;
    const r = next(), kind = i === 0 || r < 0.5 ? 'g' : r < 0.74 || boxed ? 's' : 'b', low = kind !== 'g' && c !== 'L' && next() < 0.6;
    if (kind === 'b') boxed = true;
    return <span key={i} className="aw5-c" data-k={kind}>{low ? c.toLowerCase() : c}</span>;
  })}</>;
};

export interface WallTab { id: string; /** 剪贴的英文 */ word: string; /** 旁边那行小字 */ label: string; n?: number }
export interface Hang { key: string; icon?: string; card?: string; state: 'got' | 'new' | 'lock'; label?: string; onTap?: () => void }

/** 五个挂钩：中心和大小。最新的挂在第一个 */
const HOOKS: Array<[x: number, y: number, size: number]> = [[334, 52, 106], [276, 104, 72], [344, 148, 82], [282, 188, 70], [355, 226, 74]];
const SLAB: Quad = [[56, 38], [238, 98], [242, 266], [8, 214]], BOX = [230, 172] as const;
/** 金星的中心 */
const CX = 203, CY = 284;

export const AwardWall = ({ word, say, share, tabs, value, onPick, label, hang, side }: {
  /** 墙顶的大字 */ word: string; /** 红板上面那句黑字 */ say: string; /** 拿到几成（0～1） */ share: number;
  tabs: WallTab[]; value: string; onPick: (id: string) => void; /** 读屏用：这一排是干什么的 */ label: string;
  hang: Hang[]; /** 左下角的按钮 */ side?: ReactNode;
}) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), bold = useBoldness(), un = useUnit(), at = Math.max(0, tabs.findIndex((x) => x.id === value)), full = share >= 1;
  useCopyVersion();
  const pct = Math.floor(share * 100 + 1e-6), star = Array.from({ length: 10 }, (_, k) => { const r = k % 2 ? 23 : 51, a = (180 + k * 36) * Math.PI / 180; return [CX + Math.cos(a) * r, CY + Math.sin(a) * r].map((n) => n.toFixed(1)).join(' '); });
  // 字画两遍：底下一遍白字接手指，飘带里再画一遍青字
  const row = tabs.length > 2 ? 50 : 70, size = Math.min(tabs.length > 2 ? 31 : 38, ...tabs.map((x) => (BOX[0] - 30 - 12.5 * (x.label.length + (x.n == null ? 0 : 0.4 + String(x.n).length * 0.6))) / (wordEm(x.word) * 1.12)));
  const rows = (live: boolean) => tabs.map((x, i) => {
    const body = <><b><CutWord text={x.word} /></b><small>{x.label.toLowerCase() !== x.word.toLowerCase() && x.label}{x.n != null && <i>{x.n}</i>}</small></>;
    return live
      ? <button key={x.id} type="button" role="tab" aria-selected={x.id === value} aria-label={x.n == null ? x.label : `${x.label} ${x.n}`} style={vars({ '--i': i })} onClick={() => { if (x.id !== value) { triggerNavFeedback(); onPick(x.id); } }}>{body}</button>
      : <span key={x.id}>{body}</span>;
  });
  return (
    <section className="aw-p5 aw5-room" data-still={bold ? undefined : ''} data-wallpaper={useWallpaper()} style={vars({ '--u': `${un}px` })}>
      <svg aria-hidden className="aw5-art" viewBox="0 0 390 340">
        <defs>
          <linearGradient id={`w${id}`} x1="0" x2="0" y1="-160" y2="330" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--aw-wall3)" /><stop offset=".5" stopColor="var(--aw-wall)" /><stop offset="1" stopColor="var(--aw-wall2)" /></linearGradient>
          <radialGradient id={`l${id}`} cx="262" cy="-6" r="210" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--aw-lamp)" /><stop offset="1" stopColor="var(--aw-lamp)" stopOpacity="0" /></radialGradient>
          <linearGradient id={`g${id}`} x1="0" x2="0" y1="-110" y2="-14" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--aw-glass2)" /><stop offset="1" stopColor="var(--aw-glass)" /></linearGradient>
        </defs>
        <g className="aw5-panel">
          <path d="M-1500-900H1900V316C1200 346 700 366 390 366 250 366 120 362-1500 306Z" fill={`url(#w${id})`} />
          <path d="M-1500-900H1900V-420C1000-260 520-168 392-124 300-92 214-46 172 6L160 120-1500 170Z" fill="var(--aw-ceil)" />
          <Seam d="M206-24 204 312M256-56 257 318M318-88 322 323M394-124 402 326M494-152 508 326M630-186 652 322M812-226 846 312" /><Seam d="M170 58C232 38 306 20 394 6 700-42 1200-96 1900-150M166 156C240 146 320 142 394 142 900 142 1400 132 1900 110M170 250C240 254 320 258 394 260 900 262 1400 240 1900 200" />
          <Seam d="M-1500-300 40-150 392-124M60-900 110-160 172 6" />
          <rect x="-1500" y="-900" width="3400" height="1300" fill={`url(#l${id})`} />
        </g>
        <g className="aw5-tape">{facets([[404, -900, 30], [372, -120, 22], [334, 46, 25], [270, 104, 17], [348, 154, 24], [278, 194, 16], [368, 230, 26], [470, 170, 18], [700, 250, 34], [1000, 60, 24], [1900, 200, 40]]).map((f, i) => <path key={i} d={f.d} fill={f.tone} style={vars({ '--i': i })} />)}</g>
        <g className="aw5-glass">
          <text x="304" y="-22" fontSize="104" fill="var(--aw-glass3)" transform="rotate(-3 304 -22) translate(0 6)">{word}</text>
          <text x="304" y="-22" fontSize="104" fill={`url(#g${id})`} stroke="var(--aw-rim)" strokeWidth="1.200" transform="rotate(-3 304 -22)">{word}</text>
        </g>
        <path d="M-1500-900H150L64-46 18 14-1500-70Z" fill="var(--aw-red)" /><path d="M64-46 56 38 8 214 18 14Z" fill="var(--aw-red3)" />
      </svg>
      {hang.slice(0, 5).map((h, i) => {
        const [x, y, s] = HOOKS[i], off = h.state === 'lock', box = vars({ left: u(x), top: u(y), width: u(s * (off ? 0.72 : 1)), '--i': i }), pic = <Trophy icon={h.icon} card={h.card} lock={off} plain={h.state === 'new'} seed={i} />;
        return h.onTap ? <button key={h.key} type="button" className="aw5-hang" data-side={x < 310 ? 'r' : 'l'} aria-label={h.label} style={box} onClick={h.onTap}>{pic}{h.state === 'new' && <em aria-hidden>{t('award.new')}</em>}</button> : <span key={h.key} aria-hidden className="aw5-hang" data-off={off || undefined} style={box}>{pic}</span>;
      })}
      <div className="aw5-board">
        <svg aria-hidden className="aw5-art" viewBox="0 0 390 340"><path d="M56 38 238 98 242 266 8 214Z" fill="var(--aw-red)" /><path d="M186 254 242 266 422 376 270 376Z" fill="var(--aw-red2)" /></svg>
        <div className="aw5-words" role="tablist" aria-label={label} style={vars({ '--k': size, '--row': row, '--fold': quad(BOX[0] * un, BOX[1] * un, SLAB.map(([x, y]) => [x * un, y * un]) as Quad) })}>
          {rows(true)}
          <span aria-hidden className="aw5-sash" style={{ transform: `translate3d(0, ${u(at * row)}, 0)` }}><i style={{ transform: `translate3d(0, ${u(-at * row)}, 0)` }}>{rows(false)}</i></span>
        </div>
      </div>
      <p className="aw5-say" style={{ fontSize: u(fitPx(say, 196, 15)) }}>{say}</p>
      <svg aria-hidden className="aw5-art aw5-star" viewBox="0 0 390 340">
        <g><polygon points={starPts(CX, CY, 66, 180, 0.46)} fill="var(--aw-ink)" /><polygon points={starPts(CX, CY, 57.5, 180, 0.46)} fill="none" stroke="var(--aw-iron)" strokeWidth="2.400" />
          {star.map((p, k) => <path key={k} d={`M${CX} ${CY} ${p} ${star[(k + 1) % 10]}Z`} fill={k % 2 ? 'var(--aw-sun)' : 'var(--aw-sun2)'} />)}</g>
      </svg>
      {[[-50, -30, 24], [-66, 22, 17]].map(([x, y, s], i) => <svg key={i} aria-hidden viewBox="-1 -1 2 2" className="aw5-spark" style={vars({ left: u(CX + x), top: u(CY + y), width: u(s), '--i': i })}><path d={TWINKLE} fill="var(--aw-paper)" stroke="var(--aw-iron)" strokeWidth=".05" /></svg>)}
      <p className="aw5-rate" data-full={full || undefined} aria-label={`${t('award.rate')} ${pct}%`}><small>{t('award.rate')}</small><b>{pct}<i>%</i></b></p>
      {side && <div className="aw5-side">{side}</div>}
    </section>
  );
};

export interface WallItem { key: string; icon: string; title: string; when?: string; testId?: string; onTap: () => void; onHold?: () => void }

/** 墙上的一枚：点开看，按住直接改（能改的才给 onHold） */
const Pinned = ({ x, i, at: [sx, sy] }: { x: WallItem; i: number; at: [number, number] }) => {
  const held = useRef(false), { bindings } = useLongPress(() => { if (x.onHold) { held.current = true; x.onHold(); } });
  return (
    <li data-testid={x.testId} style={vars({ left: u(sx), top: u(sy), '--i': Math.min(i, 9) })}>
      <button type="button" {...(x.onHold ? bindings : {})} onPointerDown={(e) => { held.current = false; if (x.onHold) bindings.onPointerDown(e); }} onClick={() => { if (!held.current) x.onTap(); }}>
        <Trophy icon={x.icon} seed={i} />
        <span className="aw5-tag"><b style={{ fontSize: u(x.title.length > 14 ? 11.5 : 13.5) }}>{x.title}</b>{x.when && <small>{x.when}</small>}</span>
      </button>
    </li>
  );
};

/** 到手的那些：红纸带一折一折往下走，奖章左一枚右一枚挂在折角上，名字写在旁边的白条里 */
export const TrophyWall = ({ cap, items, empty }: { cap: string; items: WallItem[]; empty?: string }) => {
  const phone = usePhoneLayout(), un = useUnit(), cols = phone ? 2 : Math.max(2, Math.min(5, Math.floor((window.innerWidth - 272) / (195 * un)))), bold = useBoldness(), ref = useRef<HTMLElement>(null), wait = useOnSight(ref, !bold, 0.05);
  const W = cols * 195, rows = Math.max(1, Math.ceil(items.length / cols)), STEP = 142, H = 64 + rows * STEP + 46;
  const spot = (i: number): [number, number] => { const r = Math.floor(i / cols), c = r % 2 && cols > 2 ? cols - 1 - (i % cols) : i % cols; return [c * 195 + 97 + (c % 2 ? 12 : -14), 92 + r * STEP + (c % 2 ? 48 : 0)]; };
  const pts: Fold[] = [[W - 60, -80, 26], ...(items.length ? items.map((_, i): Fold => [...spot(i), [24, 17, 28, 20][i % 4]]) : [[W * 0.3, 90, 24], [W * 0.7, 140, 18]] as Fold[]), [W + 700, H - 60, 34]];
  return (
    <section ref={ref} className="aw-p5 aw5-gal" data-still={bold ? undefined : ''} data-wallpaper={useWallpaper()} data-wait={wait || undefined} style={vars({ '--u': `${un}px`, '--w': W, '--h': H })}>
      <svg aria-hidden className="aw5-back" viewBox={`0 0 ${W} ${H}`}>
        <g className="aw5-panel">
          <rect x="-1500" y="-40" width={3000 + W} height={H + 80} fill="var(--aw-wall)" />
          <Seam d={Array.from({ length: rows + 1 }, (_, r) => `M-1500 ${40 + r * STEP}H${W + 1500}`).join('')} /><Seam d={Array.from({ length: cols * 2 + 17 }, (_, c) => `M${(c - 8) * 130 + 62}-40V${H + 40}`).join('')} />
        </g>
        <g className="aw5-tape">{facets(pts).map((f, i) => <path key={i} d={f.d} fill={f.tone} style={vars({ '--i': Math.min(i, 9) })} />)}</g>
      </svg>
      <p className="aw5-cap"><b>{cap}</b>{items.length > 0 && <i>{items.length}</i>}</p>
      {items.length === 0 && <p className="aw5-none">{empty}</p>}
      <ul>{items.map((x, i) => <Pinned key={x.key} x={x} i={i} at={spot(i)} />)}</ul>
    </section>
  );
};
