/**
 * 红黑剪报风 —— 照 P5R 官方预告片开头那一段排的（14.6 → 19.5 秒，逐帧对过）：
 *   网点白星弹出来 → 大红星、白漆甩开 → 星心翻黑、撞到脸上 → 红底上三个硬切的大白线条特写
 *   → 白光往外一冲、标志在正中 → 砸到满屏，红青错版闪一格、白底反相闪一格 → 星芒亮着停住。
 * 标志不照抄原作的字标：红底、一道黑色的裂片、剪报字的名字，用的是同一支片子里字卡的排法（22 秒「THE PHANTOM THIEVES…」）。
 * 字卡底下照 P5R 的日历页（12-27 加的）：天上红黑相间的弧，鱼眼镜头里一整座黑白的城从底下顶上来，一张预告函飞过来扎在楼顶上；
 * 最底下一行剪字 TAKE YOUR TIME，原作读盘时就放在角上。
 * 收场是一颗星从正中长出来盖满，颜色接 App 的底色。
 */
import type { CSSProperties } from 'react';
import { NEEDLES, PAINT, RED, STAR, type Pt } from '@/components/p5r/burst';
import { roughQuad } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { ARCS, CITY, GROUND, SKY, TOWER, type Block } from './city';
import { bigRows, latinLine, nudge, Sheet, Splash, T, type SplashProps } from './kit';
import './splash-p5.css';

const MS = 2800;
const pts = (p: readonly Pt[], k: number) => p.map(([x, y]) => `${(x * k).toFixed(1)},${(y * k).toFixed(1)}`).join(' ');
const line = (p: readonly Pt[], k: number) => Array.from({ length: p.length / 2 }, (_, i) => `M${(p[i * 2][0] * k).toFixed(1)} ${(p[i * 2][1] * k).toFixed(1)}L${(p[i * 2 + 1][0] * k).toFixed(1)} ${(p[i * 2 + 1][1] * k).toFixed(1)}`).join('');
const U = 56, WHITE = pts(STAR, U), BIG = pts(RED, U), THROW = PAINT.map((p) => pts(p, U)), PINS = line(NEEDLES, U);

/** 三个特写：标志的笔画大得只看得见一角。[粗线…]，都是满屏白 */
const CUTS: Array<{ d: string; w: number }[]> = [
  [{ d: 'M-260-330L300 390 M-240 190L240-290 M60 440L230-120', w: 52 }, { d: 'M-120-420A330 330 0 0 1 150 260', w: 15 }, { d: 'M-230-40L230 20', w: 22 }],
  [{ d: 'M-90-460L250 470 M260-420L-60 470', w: 74 }, { d: 'M-240-120L240-10 M-240 90L240 0', w: 26 }],
  [{ d: 'M-250 70C-250-330 90-420 130-60 160 210-40 330-250 250', w: 46 }, { d: 'M-230 440L240-430 M-40-440L240 330', w: 60 }],
];
/** 往外冲的白光：一圈长短不一的楔子 */
const RUSH = Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.07, w = 0.02 + ((i * 7) % 5) * 0.011, r = 150 + ((i * 13) % 7) * 26, c = (q: number, d: number) => `${(Math.cos(q) * d).toFixed(0)} ${(Math.sin(q) * d).toFixed(0)}`; return `M${c(a, r)}L${c(a - w, 760)}L${c(a + w, 760)}Z`; }).join('');

/** 每一片剪报：底、字、描边、歪多少、用哪套字、缩放 */
const CUT = [
  { bg: '#f7efe1', fg: '#0b0a0b', r: -7, f: 'sans', k: 1 }, { bg: '#0b0a0b', fg: '#ffffff', edge: '#ffffff', r: 5, f: 'serif', k: 0.94 }, { bg: '#e9c86a', fg: '#0b0a0b', r: -4, f: 'sans', k: 1.02 },
  { bg: '#ffffff', fg: '#d5001c', r: 5, f: 'serif', k: 1 }, { bg: '#0b0a0b', fg: '#f7efe1', edge: '#f7efe1', r: -5, f: 'sans', k: 0.98 }, { bg: '#d9d2c4', fg: '#0b0a0b', r: 3, f: 'serif', k: 1 },
];
/** 四角星芒：芯子胖一点，四根针又细又长 */
const Glint = ({ x, y, r, turn = 18, at }: { x: number; y: number; r: number; turn?: number; at: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <g className="spl-a s5-glint" style={T(at, 900)}><circle r={r * 0.62} fill="url(#s5-halo)" /><path transform={`rotate(${turn})`} fill="#fff" d={`M0 ${-r}Q${r * 0.05} ${-r * 0.05} ${r * 0.62} 0 ${r * 0.05} ${r * 0.05} 0 ${r} ${-r * 0.05} ${r * 0.05} ${-r * 0.62} 0 ${-r * 0.05} ${-r * 0.05} 0 ${-r}Z`} /></g>
  </g>
);

/** 一排楼，连同楼脚底下的地 */
const Row = ({ list, foot, tones, dark, glass }: { list: Block[]; foot: number; tones: string[]; dark: string; glass: string }) => <><circle cy={SKY} r={foot} fill={dark} />{list.map((b) => <g key={b.front}><path d={b.side} fill={dark} /><path d={b.front + b.top} fill={tones[b.tone]} stroke="#0b0a0b" strokeWidth="1.600" strokeLinejoin="round" /><path d={b.glass} fill={glass} /></g>)}</>;
/** 预告函：红底黑边，一顶礼帽、一只独眼的面具，底下一行歪字 */
const Card = () => (
  <g>
    <path d="M-46-30L44-34 48 28-42 34Z" fill="#0b0a0b" transform="translate(4 5)" opacity=".55" /><path d="M-46-30L44-34 48 28-42 34Z" fill="#fff" /><path d="M-42-26L40-30 44 24-38 30Z" fill="#e00022" />
    <path d="M-16-14C-14-24 14-25 17-15L18-6 27-5C27 0-26 2-26-2L-17-5Z" fill="#0b0a0b" /><path d="M-13 1L15 0C15 9 9 14 1 14-7 14-12 9-13 1Z" fill="#fff" /><path d="M-8 4L-1 5C-2 9-7 9-8 4ZM4 5L11 3C11 8 6 9 4 5Z" fill="#0b0a0b" /><path d="M-30 21L34 17" stroke="#0b0a0b" strokeWidth="3" strokeDasharray="7 3 11 3 5 3" />
  </g>
);

export const SplashP5 = (p: SplashProps) => {
  const rows = bigRows(322, [102, 130], 0.78), latin = latinLine(210, 21, 0.1), beat = Math.min(62, 330 / rows.reduce((k, r) => k + r.text.length, 0));
  let n = -1;
  return (
    <Splash name="p5" ms={MS} {...p}>
      <div className="spl-full s5-ink" />
      {/* 炸开的星 */}
      <Sheet className="s5-burst">
        <defs>
          <pattern id="s5-d1" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="#fbfaf6" /><circle cx="4.500" cy="4.500" r="1.900" fill="#17161a" /></pattern>
          <pattern id="s5-d2" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="#e6002d" /><circle cx="4.500" cy="4.500" r="1.700" fill="#8f0019" /></pattern>
          <radialGradient id="s5-halo"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset=".32" stopColor="#ffb7a8" stopOpacity=".42" /><stop offset="1" stopColor="#ff3b30" stopOpacity="0" /></radialGradient>
        </defs>
        <g data-show="" transform="translate(0 -20)">
          <g className="spl-a spl-off" style={T(560)}>
            <polygon className="spl-a s5-pop" style={T(66, 90)} points={BIG} fill="url(#s5-d2)" />
            <g className="spl-a s5-throw" style={T(132, 400)}>{THROW.map((d) => <polygon key={d} points={d} fill="url(#s5-d1)" />)}<path d={PINS} stroke="#fbfaf6" strokeWidth="2" /></g>
            <polygon className="spl-a s5-pop" style={T(200, 90)} points={WHITE} fill="none" stroke="#fff" strokeWidth="1.200" transform="scale(2.160) rotate(-6)" />
            <polygon className="spl-a s5-pop" style={T(0, 90)} points={WHITE} fill="url(#s5-d1)" />
            <g className="spl-a spl-on" style={T(300)}><polygon className="spl-a s5-slam" style={T(360, 200)} points={WHITE} fill="#0b0a0b" /></g>
          </g>
        </g>
      </Sheet>
      {/* 红底特写，三个硬切 */}
      <div data-show="" className="spl-full spl-a s5-red spl-on" style={T(540)} />
      {CUTS.map((c, i) => (
        <div key={i} data-show="" className="spl-full spl-a spl-blink" style={T(540 + i * 95, 95)}>
          <Sheet><g className="spl-a s5-drift" style={T(540 + i * 95, 95)}>{c.map((l) => <g key={l.d} stroke="#fff">{[2.3, 1.9, 1.55, 1.25].map((k, j) => <path key={k} d={l.d} strokeWidth={l.w * k} opacity={0.08 + j * 0.05} />)}<path d={l.d} strokeWidth={l.w} /></g>)}</g></Sheet>
        </div>
      ))}
      <Sheet><g data-show="" className="spl-a s5-rush" style={T(825, 240)}><path d={RUSH} fill="#fff" /></g></Sheet>
      {/* 字卡 */}
      <div className="spl-full spl-a spl-on" style={T(905)}>
        <div className="spl-full s5-card" />
        <div data-show="" className="spl-full spl-a spl-blink" style={T(1330, 60, { background: '#fff' })} />
        <Sheet className="s5-low">
          <g data-show="" className="spl-a s5-rise0" style={T(1000, 260)}>{ARCS.map((r, i) => <circle key={r} cy={SKY} r={r} stroke="#0b0a0b" strokeWidth={24 - i * 2} opacity={0.9 - i * 0.17} />)}</g>
          <g className="spl-a s5-rise" style={T(960, 300)}><Row list={CITY.far} foot={GROUND.far} tones={['#f4f1ea', '#dcd8d0', '#ffffff']} dark="#8f8b85" glass="#a9a59e" /><path d={TOWER} fill="#1b1a1d" stroke="#f4f1ea" strokeWidth="1.500" /></g>
          <g className="spl-a s5-rise" style={T(1030, 300)}><Row list={CITY.mid} foot={GROUND.mid} tones={['#8b8781', '#6d6964', '#a8a49d']} dark="#34323a" glass="#e8e4dc" /></g>
          <g className="spl-a s5-rise" style={T(1090, 300)}><Row list={CITY.near} foot={GROUND.near} tones={['#45424a', '#2f2d33', '#5b5860']} dark="#121115" glass="#c9c5bd" /></g>
          <g className="spl-a s5-rise" style={T(1150, 300)}><Row list={CITY.edge} foot={GROUND.edge} tones={['#1b1a1e', '#141316', '#232127']} dark="#050506" glass="#5f5b66" /></g>
        </Sheet>
        <Sheet>
          <g className="spl-a s5-slab" style={T(905, 150)}><path fill="#0b0a0b" d="M-1200 509L-104 74L-150 44L70-92L46-118L1200-689V-258L120 66L164 92L-46 176L-28 206L-1200 659Z" /><path d="M-1200 501L-92 82 M1200-681L30-124" stroke="#fff" strokeWidth="2" /></g>
        </Sheet>
        <div className="spl-a s5-off" style={T(1280, 70)}><div className="spl-a s5-name" style={T(1290, 1300)}>
          {rows.map((row, i) => (
            <div key={row.text} className="s5-row" style={{ fontSize: `calc(var(--u) * ${row.px})`, marginLeft: i ? `calc(var(--u) * ${nudge(row, 326, 44)})` : 0 }} aria-hidden>
              {Array.from(row.text).map((c, k) => {
                if (c === ' ') return <span key={k} style={{ width: '.22em' }} />;
                n += 1; const x = CUT[n % CUT.length];
                return (
                  <b key={k} className="spl-a s5-tile" data-face={x.f} data-slim={c.codePointAt(0)! < 0x2e80 || undefined} style={{ ...T(Math.round(950 + n * beat), 130), '--r': `${x.r}deg`, '--k': x.k, color: x.fg } as CSSProperties}>
                    <i style={{ clipPath: roughQuad(40 + n * 7, 8), background: x.edge ?? '#0b0a0b' }} /><i className="in" style={{ clipPath: roughQuad(41 + n * 7, 7), background: x.bg }} /><u>{c}</u>
                  </b>
                );
              })}
            </div>
          ))}
          <span className="spl-a s5-latin" style={T(1300, 160)}><em style={latin.style}>{latin.text}</em></span>
        </div></div>
        <Sheet>
          <g transform="translate(106 236) scale(1.360)"><g className="spl-a s5-stab" style={T(1420, 200)}><Card /></g></g>
          <Glint x={-128} y={-206} r={74} at={1260} /><Glint x={172} y={176} r={46} turn={24} at={1600} /><Glint x={112} y={-262} r={34} turn={8} at={1480} />
        </Sheet>
        <span className="spl-a s5-time" style={T(1500, 200)}><Ransom text="TAKE YOUR TIME" seed="open2" tiles={0.3} /></span>
      </div>
      <Sheet><polygon className="spl-a s5-close" style={T(MS - 380, 370)} points={WHITE} /></Sheet>
    </Splash>
  );
};
