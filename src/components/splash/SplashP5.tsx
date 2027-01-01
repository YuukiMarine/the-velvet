/**
 * 红黑剪报风 —— 照 P5R 官方预告片开头那一段排的（14.6 → 19.5 秒，逐帧对过）：
 *   网点白星弹出来 → 大红星、白漆甩开 → 星心翻黑、撞到脸上 → 红底上三个硬切的大白线条特写
 *   → 白光往外一冲、标志在正中 → 砸到满屏，红青错版闪一格、白底反相闪一格 → 星芒亮着停住。
 * 标志不照抄原作的字标：红底、一道黑色的裂片、剪报字的名字，用的是同一支片子里字卡的排法（22 秒「THE PHANTOM THIEVES…」）。
 * 字卡底下照 P5R 的日历页（12-27 加的）：天上红黑相间的弧，鱼眼镜头里一整座黑白的城从底下顶上来，一张预告函飞过来扎在楼顶上；
 * 最底下一行剪字 TAKE YOUR TIME，原作读盘时就放在角上。
 * 收场是一颗星从正中长出来盖满，颜色接 App 的底色。
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { STAR } from '@/components/p5r/burst';
import { roughQuad } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { useStage } from '@/components/title/useStage';
import { bigRows, Ink, latinLine, nudge, Sheet, Splash, Still, T, type SplashProps } from './kit';
import { makeKit, paintPhantom, PHANTOM_CARD, PHANTOM_END } from './phantom';
import './splash-p5.css';

const MS = 2800;
const WHITE = STAR.map(([x, y]) => `${(x * 56).toFixed(1)},${(y * 56).toFixed(1)}`).join(' ');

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

/** 预告函：红底黑边，一顶礼帽、一只独眼的面具，底下一行歪字 */
const Card = () => (
  <g>
    <path d="M-46-30L44-34 48 28-42 34Z" fill="#0b0a0b" transform="translate(4 5)" opacity=".55" /><path d="M-46-30L44-34 48 28-42 34Z" fill="#fff" /><path d="M-42-26L40-30 44 24-38 30Z" fill="#e00022" />
    <path d="M-16-14C-14-24 14-25 17-15L18-6 27-5C27 0-26 2-26-2L-17-5Z" fill="#0b0a0b" /><path d="M-13 1L15 0C15 9 9 14 1 14-7 14-12 9-13 1Z" fill="#fff" /><path d="M-8 4L-1 5C-2 9-7 9-8 4ZM4 5L11 3C11 8 6 9 4 5Z" fill="#0b0a0b" /><path d="M-30 21L34 17" stroke="#0b0a0b" strokeWidth="3" strokeDasharray="7 3 11 3 5 3" />
  </g>
);

export const SplashP5 = (p: SplashProps) => {
  const rows = bigRows(322, [102, 130], 0.78), latin = latinLine(210, 21, 0.1), beat = Math.min(62, 330 / rows.reduce((k, r) => k + r.text.length, 0));
  const { u } = useStage(), [kit] = useState(makeKit), front = useRef<HTMLDivElement>(null);
  // 画布万一起不来，名字也得有
  useEffect(() => { const id = window.setTimeout(() => front.current?.removeAttribute('data-wait'), (PHANTOM_CARD + 260) * p.s); return () => clearTimeout(id); }, [p.s]);
  let n = -1;
  return (
    <Splash name="p5" ms={MS} {...p}>
      {/* 炸开的星 → 三个特写 → 字卡的红底、城、黑裂片：一张画布（phantom.ts），落定以后停在那一格 */}
      {p.lite ? <Still paint={(g, w, h) => paintPhantom(g, PHANTOM_END, w, h, kit, 1 / u)} /> : <Ink hold until={PHANTOM_END} s={p.s} fine={2} paint={(g, ms, w, h) => { paintPhantom(g, ms, w, h, kit, 1 / u); if (ms >= PHANTOM_CARD) front.current?.removeAttribute('data-wait'); }} />}
      {/* 字卡上的小件。等画布切到字卡了再露面：手机一卡，画布会晚一两拍，不等的话字块会贴在上一个镜头上 */}
      <div ref={front} data-wait={p.lite ? undefined : ''} className="spl-full spl-a spl-on s5-front" style={T(PHANTOM_CARD)}>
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
          <radialGradient id="s5-halo"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset=".32" stopColor="#ffb7a8" stopOpacity=".42" /><stop offset="1" stopColor="#ff3b30" stopOpacity="0" /></radialGradient>
          <g transform="translate(106 236) scale(1.360)"><g className="spl-a s5-stab" style={T(1420, 200)}><Card /></g></g>
          <Glint x={-128} y={-206} r={74} at={1260} /><Glint x={172} y={176} r={46} turn={24} at={1600} /><Glint x={112} y={-262} r={34} turn={8} at={1480} />
        </Sheet>
        <span className="spl-a s5-time" style={T(1500, 200)}><Ransom text="TAKE YOUR TIME" seed="open2" tiles={0.3} /></span>
      </div>
      <Sheet><polygon className="spl-a s5-close" style={T(MS - 380, 370)} points={WHITE} /></Sheet>
    </Splash>
  );
};
