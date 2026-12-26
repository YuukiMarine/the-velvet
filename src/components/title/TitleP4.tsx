/**
 * 黄频道标题画面 —— P4R 的标题画面排成 9:16。
 *
 * 对着原作来的：放学后没开灯的教室，投影仪把一整块金光打在斜挂着的幕布上，标志烧在光里，四角是摄像机的取景框、REC、
 * 时间码和电池；按下按键之后镜头低头，菜单投在地上——一扇歪着的窗，选中的那行是橙的，下面留着几行空的；
 * 右下的课桌面上写选中那行的说明，第二句是黄的。原作里两屏先后出现，竖屏正好上下都放得下，就合成一屏。
 * 原作教室里坐着一屋子人。这里不放人：讲台上立着那台戴眼镜的老电视，只有朝光的边是亮的。
 * 原作取自试玩版的录像（不是官方截图）。入场照投影仪开机推的：黑着 → 闪两下 → 幕布亮 → 地上那扇窗跟着亮 → 一行行显出来。
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { fitPx } from '@/components/cheer/fit';
import { quad, type Quad } from '@/components/cheer/quad';
import { TellyHero } from '@/components/hero/Hero';
import { Mark } from '@/ui/Mark';
import { splitLatin } from './TitleP3';
import type { TitleProps } from './types';
import { useStage, type Stage } from './useStage';
import './title-p4.css';

/** 摄像机的时间码，一秒走一格 */
const Tape = ({ live }: { live: boolean }) => {
  const [s, setS] = useState(5);
  useEffect(() => { if (!live) return; const id = window.setInterval(() => setS((v) => (v + 1) % 5400), 1000); return () => window.clearInterval(id); }, [live]);
  return <>{[Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, '0')).join(':')}</>;
};

type Pt = [number, number];
/** 幕布 360×240、地上那扇窗 270×196，各自贴到四个角上。竖屏：幕布挂在上面，窗贴着下沿；宽屏照原作的取景，幕布在右，窗在左下 */
const SCREEN = [360, 240] as const, PANE = [270, 196] as const;
const place = ({ w, h, u }: Stage, four: boolean) => {
  const wide = w > h * 1.05, k = wide ? Math.min(h / 720, w / 1060) : u;
  const at = (pts: Pt[], dx: number, dy: number, s = 1): Pt[] => pts.map(([x, y]) => [x * k * s + dx, y * k * s + dy]);
  if (wide) {
    const dx = w - 1280 * k, x = dx * 0.4 + 10 * k, y = h - 720 * k;
    return { wide, k, screen: at([[585, -14], [1200, 74], [1118, 452], [598, 264]], dx, 0), pane: at([[250, 384], [566, 434], [500, 690], [146, 582]], x, y), tv: { x: x + 196 * k, y: y + 128 * k, s: 176 * k } };
  }
  // 矮屏：幕布收小一圈往上提，窗往下坐，中间才放得下
  const f = Math.min(1, Math.max(0, (790 - h / k) / 100)), s = 1 - 0.18 * f, dx = (w - 390 * k) / 2, y = h - (372 - 32 * f + (four ? 30 : 0)) * k;
  return { wide, k, screen: at([[34, 40], [416, 90], [374, 356], [46, 270]], dx + 200 * (1 - s) * k, -22 * f * k, s), pane: at([[92, 0], [362, 40], [320, 252], [18, 166]], dx, y), tv: { x: dx + (6 + 10 * f) * k, y: y - (172 - 22 * f) * k, s: (128 - 26 * f) * k } };
};
const poly = (p: Pt[]) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
/** 四边形里按比例取一点（线性的，够画边框和散光用） */
const mix = ([a, b, c, d]: Pt[], s: number, t: number): Pt => [0, 1].map((i) => (a[i] * (1 - s) + b[i] * s) * (1 - t) + (d[i] * (1 - s) + c[i] * s) * t) as Pt;
/** 光里头那点影子：电线杆、横担和几根电线（原作放的是大家的照片） */
const POLES: Pt[][] = [[[-0.25, -0.2], [-0.25, 0.92]], [[-0.36, -0.02], [-0.13, -0.05]], [[-0.34, 0.1], [-0.15, 0.08]], [[1.13, 0.1], [1.13, 0.9]], [[1.06, 0.24], [1.22, 0.22]]];
const WIRES: Pt[][] = [[[-0.36, -0.02], [-0.42, 0.06]], [[-0.13, -0.05], [0.3, -0.26]], [[-0.15, 0.08], [0.02, 0.0]], [[1.06, 0.24], [1.0, 0.2]], [[1.22, 0.22], [1.34, 0.3]]];
/** 地砖缝：光照到哪儿，缝就显到哪儿 */
const CAST: Pt[] = [[-0.42, -0.34], [1.3, -0.3], [1.34, 1.3], [-0.46, 1.3]];
const TILES: Pt[][] = [[[-0.44, 0.34], [0.5, -0.33]], [[-0.46, 1.04], [1.32, -0.2]], [[0.2, 1.32], [1.34, 0.56]], [[0.06, -0.34], [0.86, 1.3]], [[0.74, -0.32], [1.33, 0.9]], [[-0.43, 0.14], [0.1, 1.31]]];

export const TitleP4 = ({ entries, at, title, latin, hello, lead, live }: TitleProps) => {
  const stage = useStage(), { w, h, u } = stage;
  const four = entries.length > 3, { wide, k, screen, pane, tv } = useMemo(() => place(stage, four), [stage, four]);
  // 矮屏上课桌会盖住窗下面那行字：挪到取景框底下
  const low = !wide && h / k < 760;
  const [head, rest] = splitLatin(latin), on = entries[at];
  const S = (s: number, v: number) => mix(screen, s, v), G = (s: number, v: number) => mix(pane, s, v);
  const seg = (list: Pt[][]) => list.map((l) => `M${l.map(([a, b]) => G(a, b).map((n) => n.toFixed(1)).join(' ')).join('L')}`).join('');
  const lay = ([W, H]: readonly [number, number], q: Pt[]): CSSProperties => ({ width: W * k, height: H * k, transform: quad(W * k, H * k, q as unknown as Quad) });
  // 墙和地的交界、讲台的边：跟幕布下沿一个走向
  const line = (dy: number, x: number): number => { const [a, b] = [screen[3], screen[2]], m = (b[1] - a[1]) / (b[0] - a[0]); return a[1] + dy * k + (x - a[0]) * m; };
  const floorY = wide ? 96 : 74, F = (dy: number) => `M${-20} ${line(dy, -20)}L${w + 20} ${line(dy, w + 20)}`;

  return (
    <div className="ttl-root ttl4" data-still={live ? undefined : ''} data-wide={wide || undefined} style={{ '--u': `${k}px`, '--v': `${u}px`, minHeight: h } as CSSProperties}>
      <svg aria-hidden className="t4-room" viewBox={`0 0 ${w} ${h}`} fill="none">
        <defs>
          <radialGradient id="t4-wall" gradientUnits="userSpaceOnUse" cx={S(0.5, 0.5)[0]} cy={S(0.5, 0.5)[1]} r={400 * k}><stop offset="0" stopColor="var(--ttl4-near)" /><stop offset=".62" stopColor="var(--ttl4-wall)" /><stop offset="1" stopColor="var(--ttl4-far)" /></radialGradient>
          <radialGradient id="t4-floor" gradientUnits="userSpaceOnUse" cx={G(0.5, 0.4)[0]} cy={G(0.5, 0.4)[1]} r={360 * k}><stop offset="0" stopColor="var(--ttl4-near)" /><stop offset=".6" stopColor="var(--ttl4-floor)" /><stop offset="1" stopColor="var(--ttl4-deep)" /></radialGradient>
        </defs>
        <path fill="url(#t4-wall)" d={`M-20-20H${w + 20}V${h}H-20Z`} />
        {/* 幕布后面的黑板、墙上的告示、左边的窗和柜子 */}
        <polygon className="t4-board" points={poly([S(-0.09, -0.06), S(1.12, -0.05), S(1.1, 1.05), S(-0.08, 1.06)])} />
        <polygon className="t4-note" points={poly([S(-0.2, 0.44), S(-0.12, 0.45), S(-0.115, 0.68), S(-0.19, 0.67)])} />
        <path className="t4-shelf" d={`M${S(-0.62, -0.3).join(' ')}L${S(-0.3, -0.24).join(' ')}L${S(-0.29, 1.06).join(' ')}L${S(-0.6, 1.02).join(' ')}Z`} />
        <path className="t4-slot" d={[[-0.58, -0.1], [-0.58, 0.24], [-0.58, 0.58]].map(([s, v]) => `M${S(s, v).join(' ')}L${S(-0.34, v + 0.03).join(' ')}L${S(-0.34, v + 0.29).join(' ')}L${S(s, v + 0.27).join(' ')}Z`).join('')} />
        <path className="t4-book" d={[[-0.5, 0.06], [-0.44, 0.1], [-0.52, 0.72]].map(([s, v]) => `M${S(s, v).join(' ')}L${S(s + 0.045, v + 0.005).join(' ')}L${S(s + 0.045, v + 0.12).join(' ')}L${S(s, v + 0.115).join(' ')}Z`).join('')} />
        <path className="t4-ground" fill="url(#t4-floor)" d={`M-20 ${line(floorY, -20)}L${w + 20} ${line(floorY, w + 20)}V${h + 20}H-20Z`} />
        <path className="t4-step" strokeWidth={5 * k} d={F(floorY - 26)} /><path className="t4-step2" strokeWidth={1.5 * k} d={F(floorY) + F(floorY + 40) + F(floorY + 96)} />
      </svg>

      {/* 幕布 */}
      <div className="t4-screen" style={lay(SCREEN, screen)}>
        <i aria-hidden className="t4-roll" />
        <svg aria-hidden viewBox="0 0 360 240" fill="none">
          <path className="t4-mark" d="M20 44V22H52M308 22H340V44M20 196V218H52M308 218H340V196M170 120H190M180 110V130" />
          <path className="t4-mark" d="M300 36h20v11h-20zM320 39h3v5h-3" /><path className="t4-lit" d="M302.500 38.500h4v6h-4zM308 38.500h4v6h-4zM313.500 38.500h4v6h-4z" />
          <circle className="t4-rec" cx="31" cy="37" r="3.600" />
          <text x="38" y="40.500">REC</text><text x="70" y="40.500">HD 30FPS</text><text x="157" y="40.500"><Tape live={live} /></text>
          <text x="31" y="207">ISO 200</text><text x="74" y="207">-0.4EV</text>{low && <text className="t4-hello" x="331" y="196" textAnchor="end">{hello}</text>}
        </svg>
        <div className="t4-logo">
          <h1 style={{ '--fs': `calc(var(--u) * ${fitPx(title, 292, 60)})` } as CSSProperties}>{title}</h1>
          <p style={{ '--fs': `calc(var(--u) * ${fitPx(head + rest, 250, 30, 0.72)})` } as CSSProperties}><i>{head.toLowerCase()}</i><b>{rest}</b></p>
        </div>
      </div>
      {/* 幕布下沿的粉笔槽：压在光上的几条黑线 */}
      <svg aria-hidden className="t4-room" viewBox={`0 0 ${w} ${h}`} fill="none">
        <path className="t4-tray" strokeWidth={2 * k} d={`M${S(-0.02, 0.9).join(' ')}L${S(1.02, 0.9).join(' ')}M${S(-0.02, 0.935).join(' ')}L${S(1.02, 0.935).join(' ')}`} />
        <path className="t4-peg" d={[[0.05, 0.05], [0.36, 0.09], [0.86, 0.07]].map(([s, l]) => `M${S(s, 0.9).join(' ')}L${S(s + l, 0.9).join(' ')}L${S(s + l, 0.955).join(' ')}L${S(s, 0.955).join(' ')}Z`).join('')} />
      </svg>

      {/* 投在地上的菜单 */}
      <svg aria-hidden className="t4-room t4-cast" viewBox={`0 0 ${w} ${h}`} fill="none">
        <defs><radialGradient id="t4-cast" gradientUnits="userSpaceOnUse" cx={G(0.5, 0.44)[0]} cy={G(0.5, 0.44)[1]} r={250 * k} gradientTransform={`rotate(12 ${G(0.5, 0.44).join(' ')})`}><stop offset="0" stopColor="var(--ttl4-cream)" /><stop offset=".42" stopColor="var(--ttl4-lemon)" /><stop offset=".72" stopColor="var(--ttl4-gold)" /><stop offset="1" stopColor="var(--ttl4-amber)" /></radialGradient></defs>
        <polygon fill="url(#t4-cast)" points={poly(CAST.map(([a, b]) => G(a, b)))} />
        <path className="t4-pole" strokeWidth={9 * k} d={seg(POLES)} /><path className="t4-pole" strokeWidth={1.6 * k} d={seg(WIRES)} />
        <path className="t4-tile" strokeWidth={1.4 * k} d={seg(TILES)} />
        <path className="t4-fringe-g" strokeWidth={1.6 * k} d={seg([[CAST[1], CAST[2], CAST[3]]])} /><path className="t4-fringe-r" strokeWidth={1.6 * k} d={seg([[CAST[3], CAST[0], CAST[1]]])} />
        <path className="t4-mark" strokeWidth={1.4 * k} d={`M${G(-0.32, 0.0).join(' ')}L${G(-0.32, -0.2).join(' ')}L${G(-0.14, -0.2).join(' ')}M${G(1.04, -0.18).join(' ')}L${G(1.2, -0.18).join(' ')}L${G(1.2, 0.04).join(' ')}M${G(-0.34, 0.98).join(' ')}L${G(-0.34, 1.18).join(' ')}L${G(-0.14, 1.18).join(' ')}M${G(-0.035, 0.1).join(' ')}L${G(-0.035, -0.05).join(' ')}L${G(1.035, -0.05).join(' ')}L${G(1.035, 1.05).join(' ')}L${G(-0.035, 1.05).join(' ')}Z`} />
      </svg>
      <nav aria-label="开始" className="t4-menu" data-n={entries.length} style={lay(PANE, pane)}>
        {entries.map((e, i) => (
          <button key={e.key} type="button" data-testid={e.testId} data-menu-key={e.key} data-on={i === at ? '' : undefined} aria-current={i === at || undefined} aria-label={e.name} onClick={e.onPress} style={{ '--i': i } as CSSProperties}>
            <b aria-hidden style={{ fontSize: `calc(var(--u) * ${fitPx(e.word, 146, 25, 0.68)})` }}>{e.word}</b><span>{e.name}</span>
          </button>
        ))}
        {entries.length < 4 && <i aria-hidden>- - -</i>}
        <em aria-hidden className="t4-keys">{(['gear', 'camera', 'again', 'play'] as const).map((n) => <Mark key={n} name={n} size={16} />)}</em>
        <em aria-hidden className="t4-code"><i />REC<b><Tape live={live} /></b></em>
        {!low && <p>{hello}</p>}
      </nav>

      {/* 老电视趴在光的边上往下看：原作这儿是熊 */}
      <div aria-hidden className="t4-hero" style={{ left: tv.x, top: tv.y, width: tv.s, height: tv.s * 1.119 }}><TellyHero slot="hero.menu" pic="t4-pic" className="t4-tv" ears={[-30, 34]} /></div>

      {/* 右下的课桌：说明写在桌面上 */}
      <div className="t4-side">
        <svg aria-hidden viewBox="0 0 300 130" preserveAspectRatio="none" fill="none"><path className="t4-side-s" d="M-10 44 214-10H300V130H12Z" /><path className="t4-side-a" d="M0 40 214 0H300V130H22Z" /><path className="t4-side-b" d="M0 40 22 130H15L-3 47Z" /><path className="t4-rim" vectorEffect="non-scaling-stroke" d="M22 130 0 40 214 0" /></svg>
        <p key={at}><b>{on?.name}</b><em>{on?.note}</em><small>{lead}</small></p>
      </div>
      <i aria-hidden className="t4-dusk" />
    </div>
  );
};
