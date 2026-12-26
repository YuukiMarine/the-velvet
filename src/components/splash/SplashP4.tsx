/**
 * 黄色警戒线 —— 午夜频道。照 P4R 官方预告片两段接起来的：
 *   开头是关了灯的屋子里那台亮起来的老显像管（0 → 4 秒），外面下着雨——午夜频道只在下雨的半夜出现；
 *   电视前面拉着两道警戒带，字和滚法都是作者最早那版开屏里的，「黄色警戒线」这个名字就是从它来的，镜头一冲就绷断；
 *   镜头冲进屏幕，后面接 107.3 → 109.8 秒出标志那一段：四角星一圈黑、一圈天空、一圈黄地撑开 → 沿着黄色的走廊往前跑，
 *   彩虹带绕着人飞 → 尽头的白光扑满 → 蓝天白云，橙黄的斜杠把标志推出来，圆圈散开，停住。
 * 走廊是一格一格相似的「门框」，每格比前一格大同样的倍数，所以整张图从灭点往外放大就是一直往前跑，不用三维。
 * 收场是黄色四角星从正中开开，颜色接 App 的底色。
 */
import { useState } from 'react';
import { latinName } from '@/i18n/core';
import { Telly } from '@/components/hero/Telly';
import { bigRows, Ink, latinLine, nudge, Sheet, Splash, T, type SplashProps } from './kit';
import './splash-p4.css';

const MS = 3150;
/** 四条边往里凹的四角星，半径 100 */
export const STAR4 = 'M0-100Q13-13 100 0 13 13 0 100-13 13-100 0-13-13 0-100Z';

// ── 走廊 ──────────────────────────────────────────────────────────────────
/** 每往里一格缩到几分之几；灭点在原点。离镜头最近那一格半宽 620、顶 -560、地 520 */
const STEP = 0.62, BAYS = 9, W = 620, UP = -560, LOW = 520;
type V = [number, number];
const at = (d: number, x: number, y: number): V => { const k = STEP ** d; return [x * k, y * k]; };
const quad = (...p: V[]) => `M${p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
/** 墙上的一块：side -1 左 1 右；d0–d1 从第几格到第几格；y0–y1 墙的高度里从哪到哪（0 顶 1 地） */
const wall = (side: number, d0: number, d1: number, y0: number, y1: number) => { const y = (v: number) => UP + (LOW - UP) * v; return quad(at(d0, side * W, y(y0)), at(d1, side * W, y(y0)), at(d1, side * W, y(y1)), at(d0, side * W, y(y1))); };
const flat = (y: number, d0: number, d1: number, x0: number, x1: number) => quad(at(d0, x0 * W, y), at(d0, x1 * W, y), at(d1, x1 * W, y), at(d1, x0 * W, y));
const Hall = () => (
  <>
    {Array.from({ length: BAYS }, (_, i) => {
      const d = i - 1;
      return (
        <g key={i}>
          <path d={wall(-1, d, d + 1.02, 0, 1)} className="s4-wl" /><path d={wall(1, d, d + 1.02, 0, 1)} className="s4-wr" /><path d={flat(UP, d, d + 1.02, -1, 1)} className="s4-top" /><path d={flat(LOW, d, d + 1.02, -1, 1)} className="s4-low" />
          {/* 左边是教室：上面一排小窗，下面拉门 */}
          <path d={wall(-1, d + 0.1, d + 0.46, 0.13, 0.22) + wall(-1, d + 0.52, d + 0.86, 0.13, 0.22)} className="s4-sky2" /><path d={wall(-1, d + 0.1, d + 0.46, 0.28, 0.6)} className="s4-sky2" /><path d={wall(-1, d + 0.52, d + 0.86, 0.28, 1)} className="s4-door" /><path d={wall(-1, d + 0.58, d + 0.8, 0.33, 0.56)} className="s4-sky2" />
          {/* 右边对着外面：一整排大窗 */}
          <path d={wall(1, d + 0.08, d + 0.46, 0.14, 0.62) + wall(1, d + 0.52, d + 0.88, 0.14, 0.62)} className="s4-sky" /><path d={wall(1, d + 0.08, d + 0.46, 0.4, 0.5) + wall(1, d + 0.52, d + 0.88, 0.34, 0.46)} className="s4-cloud" /><path d={wall(1, d + 0.26, d + 0.275, 0.14, 0.62) + wall(1, d + 0.7, d + 0.715, 0.14, 0.62) + wall(1, d + 0.08, d + 0.88, 0.3, 0.312)} className="s4-bar" />
          {/* 柱子、梁、窗子投在地上的光 */}
          <path d={wall(-1, d + 0.92, d + 1.02, 0, 1) + wall(1, d + 0.92, d + 1.02, 0, 1)} className="s4-post" /><path d={flat(UP, d + 0.92, d + 1.02, -1, 1)} className="s4-beam" /><path d={flat(UP, d + 0.36, d + 0.5, -0.2, 0.2)} className="s4-lamp" />
          <path d={flat(LOW, d + 0.12, d + 0.44, -0.5, 0.02) + flat(LOW, d + 0.12, d + 0.44, 0.08, 0.6) + flat(LOW, d + 0.52, d + 0.84, -0.5, 0.02) + flat(LOW, d + 0.52, d + 0.84, 0.08, 0.6)} className="s4-sun" />
        </g>
      );
    })}
  </>
);
/** 彩虹带：六道颜色挨着，越靠近镜头越宽。两条边各是一根曲线，正着走一遍、倒着走回来就是一道 */
const RAIN = ['#ff5470', '#ff9f2e', '#fff27a', '#8df26a', '#7fe0ff', '#cba4ff'];
type Rib = V[];
const RIBS: Array<(i: number) => Rib> = [
  (i) => [[0, 1 + i * 0.4], [-50, -8 + i * 3], [-84, -52 + i * 8], [-170, -66 + i * 17], [-270, -84 + i * 27], [-390, -46 + i * 40], [-560, -96 + i * 58]],
  (i) => [[0, -2 + i * 0.4], [44, 4 + i * 3], [92, 34 + i * 10], [170, 46 + i * 20], [262, 58 + i * 30], [384, 44 + i * 42], [560, 74 + i * 60]],
];
const xy = ([x, y]: V) => `${x} ${y.toFixed(1)}`;
const stripe = (rib: (i: number) => Rib, i: number) => { const a = rib(i), b = rib(i + 1.04); const out = ([x, y]: V) => `${x * 3} ${(y * 3).toFixed(1)}`; return `M${xy(a[0])}C${a.slice(1, 4).map(xy).join(' ')}C${a.slice(4).map(xy).join(' ')}L${out(a[6])}L${out(b[6])}L${xy(b[6])}C${xy(b[5])} ${xy(b[4])} ${xy(b[3])}C${xy(b[2])} ${xy(b[1])} ${xy(b[0])}Z`; };

/** 四角星形的洞（和 STAR4 同一条边），给走廊那一层当窗口用；R 是稿子像素 */
const peep = (R: number) => { const c = [[0, -1], [1, 0], [0, 1], [-1, 0]], q = [[0.13, -0.13], [0.13, 0.13], [-0.13, 0.13], [-0.13, -0.13]]; return `polygon(${c.flatMap((a, i) => { const b = c[(i + 1) % 4]; return Array.from({ length: 9 }, (_, j) => { const t = j / 9, f = (n: 0 | 1) => (1 - t) ** 2 * a[n] + 2 * t * (1 - t) * q[i][n] + t * t * b[n]; return `calc(50% + var(--u) * ${(f(0) * R).toFixed(1)}) calc(50% + var(--u) * ${(f(1) * R).toFixed(1)})`; }); }).join(',')})`; };
/** 显像管的雪花：一小张随机噪点，铺开了抖 */
export const snow = () => {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 72; const g = c.getContext('2d'); if (!g) return undefined;
    const d = g.createImageData(72, 72); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random(), k = v < 0.5 ? 0.16 + v * 0.7 : 0.5 + v * 0.5; d.data[i] = 226 * k; d.data[i + 1] = 232 * k; d.data[i + 2] = 58 * k; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); return `url(${c.toDataURL()})`;
  } catch { return undefined; }
};

/** 警戒带上的字（作者定的） */
const tape = () => '⚠\ufe0e THE VELVET ⚠\ufe0e CAUTION ⚠\ufe0e THE VELVET ⚠\ufe0e DANGER '.split('THE VELVET').join(latinName()).repeat(4);

/** 标志后面甩出去的斜杠：[离中线多远, 粗, 从哪到哪, 颜色, 晚多久] */
const BARS: Array<[number, number, number, number, string, number]> = [[-104, 40, 20, 330, '#ff9a1f', 0], [-66, 26, 60, 300, '#ffe600', 30], [-128, 12, 90, 380, '#ffb347', 50], [84, 34, -330, -30, '#ff9a1f', 20], [118, 14, -380, -90, '#ffe600', 60], [52, 6, -300, 240, '#d6003c', 40], [-30, 6, 40, 420, '#d6003c', 70], [146, 8, -240, 60, '#ffb347', 80]];
const RINGS: Array<[number, number, number, string, number]> = [[126, -118, 62, '#ffe600', 0], [168, -40, 22, '#ff9a1f', 60], [-142, 116, 46, '#ffe600', 40], [96, 128, 30, '#ff9a1f', 90], [-176, -26, 16, '#ffe600', 120]];

export const SplashP4 = (p: SplashProps) => {
  const rows = bigRows(318, [98, 98]), latin = latinLine(186, 30, 0.02), [grain] = useState(snow);
  return (
    <Splash name="p4" ms={MS} {...p}>
      {/* 关了灯的屋子，窗外的雨，亮起来的电视 */}
      <div data-show="" className="spl-full spl-a spl-off s4-dark" style={T(780)}>
        <Ink until={760} s={p.s} paint={(ctx, ms, w, h) => {
          ctx.lineWidth = 1.1; ctx.lineCap = 'round';
          for (let i = 0; i < 90; i++) { const a = Math.sin(i * 91.7) * 43758.5, q = a - Math.floor(a), b = Math.sin(i * 47.3) * 24634.6, v = b - Math.floor(b), len = 34 + v * 60, y = ((q * h * 2 + ms * (1.05 + v * 0.8)) % (h + 160)) - h / 2 - 80, x = (v - 0.5) * w * 1.1 - y * 0.06; ctx.strokeStyle = `rgba(168, 196, 150, ${(0.1 + v * 0.26).toFixed(2)})`; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - len * 0.06, y + len); ctx.stroke(); }
        }} />
        <div className="spl-a s4-glow" style={T(60, 220)} />
        <div className="spl-a s4-dive" style={T(420, 330)}>
          <Telly specs={false} className="s4-tv" lit={<path fill="#0b0d06" d="M20 20H306V280H20Z" />} />
          <div className="s4-tube">
            <i className="s4-snow" style={{ backgroundImage: grain }} /><b className="spl-a s4-word" style={T(180, 100)}>MIDNIGHT CHANNEL</b><i className="s4-scan" />
            <i className="spl-a s4-lid t" style={T(60, 140)} /><i className="spl-a s4-lid b" style={T(60, 140)} /><i className="spl-a s4-beamline" style={T(20, 160)} />
          </div>
        </div>
        {[0, 1].map((n) => <div key={n} className={`spl-a s4-snap n${n}`} style={T(440 + n * 30, 210)}><div className="spl-a s4-tape" style={T(60, 220)}><span className="spl-a s4-roll" style={T(0, 800)}>{tape()}</span></div></div>)}
      </div>
      {/* 四角星撑开：黑、天空、黄，再里面就是走廊 */}
      <div data-show="" className="spl-full spl-a spl-off" style={T(1770)}>
        <Sheet>
          <path className="spl-a s4-iris" style={T(660, 230)} d={STAR4} fill="#0b0608" /><path className="spl-a s4-iris" style={T(700, 230)} d={STAR4} fill="#19b6f5" /><path className="spl-a s4-iris" style={T(750, 230)} d={STAR4} fill="#fff200" />
        </Sheet>
        <div className="spl-a s4-peep" style={T(805, 230, { '--p0': peep(1), '--p1': peep(2300) })}>
          <div className="spl-full s4-hall">
            <Sheet><g className="spl-a s4-run" style={T(800, 980)}><Hall /></g></Sheet>
            {/* 彩虹带：一条从左边绕过来，一条从右边甩过去 */}
            <Sheet>
              {[0, 1].map((n) => <g key={n} className={`spl-a s4-ribbon r${n}`} style={T(840 + n * 50, 900)}>{RAIN.map((c, i) => <path key={c} d={stripe(RIBS[n], i)} fill={c} />)}</g>)}
            </Sheet>
            <div className="spl-a s4-exit" style={T(800, 960)} /><div className="spl-full spl-a spl-fade" style={T(1480, 240, { background: '#fff' })} />
          </div>
        </div>
      </div>
      {/* 蓝天、标志 */}
      <div className="spl-full spl-a spl-on s4-air" style={T(1750)}>
        <i className="spl-a s4-drift" style={T(1750, 1400)} />
        <Sheet><g transform="rotate(-22)">{BARS.map(([y, w, a, b, c, late]) => <g key={y} data-show="" className="spl-a s4-dash" style={T(1765 + late, 480, { '--go': `${b - a}px` })}><path d={`M${a} ${y}H${b}`} stroke={c} strokeWidth={w} strokeLinecap="round" /></g>)}</g>
          {RINGS.map(([x, y, r, c, late]) => <g key={x} transform={`translate(${x} ${y})`}><circle data-show="" className="spl-a s4-ring" style={T(1840 + late, 640)} r={r} stroke={c} strokeWidth="3" /></g>)}</Sheet>
        <div className="spl-a s4-logo" style={T(1770, 220)}>
          {rows.map((r, i) => <b key={r.text} data-t={r.text} style={{ fontSize: `calc(var(--u) * ${r.px})`, marginLeft: i ? `calc(var(--u) * ${nudge(r, 318, 70)})` : 0 }}>{r.text}</b>)}
          <span className="s4-foot"><i aria-hidden className="s4-bars" /><em data-t={latin.text} style={latin.style}>{latin.text}</em></span>
        </div>
        <div data-show="" className="spl-full spl-a s4-dazzle" style={T(1750, 220)} />
      </div>
      <Sheet><path className="spl-a s4-close" style={T(MS - 250, 240)} d={STAR4} /></Sheet>
    </Splash>
  );
};
