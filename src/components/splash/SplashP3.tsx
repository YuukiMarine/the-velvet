/**
 * 深夜月光录 —— 照 P3R 官方预告片结尾出标志那一段排的（53.6 → 57.5 秒，逐帧对过）：
 *   影时间的大满月，一群黑碎块打着旋聚过来，聚出名字的样子 → 几块蓝色的板子横着划过去，底下已经是印好的黑字
 *   → 青色的取景框一层层往里套，字错版、放大重影 → 闪一格白 → 黑底白字，水从左边灌进下面那一格。
 * 碎块落在哪不是写死的：先把名字画在一小块看不见的画布上，挑有墨的地方落，所以主题包换成别的名字也聚得出来。
 * 底下那行「00:00　MEMENTO MORI」是作者旧版开屏里的影时间记号。
 * 收场是浪从底下涨上来盖满，颜色接 App 的底色。
 */
import { useMemo, type ReactNode } from 'react';
import { useStage } from '@/components/title/useStage';
import { seededRand } from '@/components/transition/starPath';
import { wordEm } from '@/components/cheer/fit';
import { bigRows, Ink, latinLine, Sheet, Splash, T, type SplashProps } from './kit';
import './splash-p3.css';

const MS = 3300, FACE = '"Velvet Heavy SC", "Noto Sans SC Black", sans-serif', LEFT = -161, TOP = -132;

interface Lockup { rows: Array<{ text: string; px: number; y: number }>; bar: { x: number; y: number; w: number; h: number; stack: boolean } }
/** 标志怎么摆：两行时第二行后面空出来的地方放那一格水，一行时放在底下 */
const lay = (): Lockup => {
  const list = bigRows(322, [106, 106]), wide = (t: string, px: number) => Array.from(t).reduce((n, c) => n + (c.codePointAt(0)! > 0x2e7f ? 1 : 0.62), 0) * px;
  let y = TOP; const rows = list.map((r) => { y += r.px * 0.94; const at = y; y += r.px * 0.1; return { ...r, y: at }; });
  const last = rows[rows.length - 1], used = wide(last.text, last.px) + 10, room = 322 - used;
  return { rows, bar: rows.length > 1 && room > 74 ? { x: LEFT + used, y: last.y - last.px * 0.82, w: room, h: last.px * 0.88, stack: true } : { x: LEFT, y: last.y + 18, w: 322, h: 44, stack: false } };
};
/** 有墨的地方：每 3 格探一下，再按固定的顺序挑 n 个 */
const inked = ({ rows, bar }: Lockup, n: number): Array<[number, number]> => {
  const spots: Array<[number, number]> = [];
  try {
    const c = document.createElement('canvas'); c.width = 390; c.height = 420;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g) {
      g.fillStyle = '#000'; for (const r of rows) { g.font = `900 ${r.px}px ${FACE}`; g.fillText(r.text, LEFT + 195, r.y + 210); }
      g.fillRect(bar.x + 195, bar.y + 210, bar.w, bar.h);
      const d = g.getImageData(0, 0, 390, 420).data;
      for (let y = 0; y < 420; y += 3) for (let x = 0; x < 390; x += 3) if (d[(y * 390 + x) * 4 + 3] > 90) spots.push([x - 195, y - 210]);
    }
  } catch { /* 量不了就按格子铺 */ }
  if (spots.length < n) for (let i = 0; i < 400; i++) spots.push([LEFT + (i % 25) * 13, TOP + Math.floor(i / 25) * 13]);
  return Array.from({ length: n }, (_, i) => spots[Math.floor(seededRand(i + 0.5) * spots.length)]);
};

/** 碎块：从哪来、多大、转多少、晚多久。落点另算 */
const COUNT = 300, GATHER = 700;
const CHIPS = Array.from({ length: COUNT }, (_, i) => { const r = (k: number) => seededRand(i * 1.7 + k); return { turn: (r(3) - 0.5) * 1.7, from: 70 + r(7) ** 0.7 * 380, size: 2.4 + r(11) ** 2.4 * 8.6, spin: (r(13) - 0.5) * 9, late: r(17) * 210, wob: [r(19), r(23), r(29), r(31)].map((v) => 0.72 + v * 0.5) }; });
/** 满月上深一块浅一块的地方：几团不规则的暗斑，再撒几个坑 */
const blot = (seed: number, x: number, y: number, r: number) => { const n = 13, p = Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, d = r * (0.62 + seededRand(seed + i) * 0.62); return [x + Math.cos(a) * d * 1.18, y + Math.sin(a) * d * 0.84]; }); return p.map(([px, py], i) => { const [qx, qy] = p[(i + 1) % n], m = `${((px + qx) / 2).toFixed(1)} ${((py + qy) / 2).toFixed(1)}`; return i ? `Q${px.toFixed(1)} ${py.toFixed(1)} ${m}` : `M${m}`; }).join('') + `Q${p[0][0].toFixed(1)} ${p[0][1].toFixed(1)} ${((p[0][0] + p[1][0]) / 2).toFixed(1)} ${((p[0][1] + p[1][1]) / 2).toFixed(1)}Z`; };
const SEAS: Array<[string, number]> = [[blot(3, -34, -8, 34), 0.42], [blot(21, 14, 24, 40), 0.46], [blot(41, 40, -26, 24), 0.4], [blot(57, -20, 44, 26), 0.36], [blot(73, 6, 8, 22), 0.4], [blot(91, 58, 18, 18), 0.4], [blot(107, -58, 20, 15), 0.3], [blot(127, 20, -58, 16), 0.26]];
const PITS = Array.from({ length: 26 }, (_, i) => { const a = seededRand(i + 5) * 6.28, d = Math.sqrt(seededRand(i + 45)) * 88; return [Math.cos(a) * d, Math.sin(a) * d, 0.9 + seededRand(i + 85) ** 2 * 4.6] as const; });

/** 四块板子横着划过去：[颜色, 形状, 往哪边, 开始, 走多久]。从屏幕外进来、到屏幕外才停，宽屏也不会停在画面里 */
const SLABS: Array<[string, string, 1 | -1, number, number]> = [
  ['#2384b8', 'M0-120L150-120L262-30V190H0Z', 1, 930, 230], ['#0b5f7a', 'M0-60H78V190L20 150H0Z', -1, 985, 190], ['#0a4a63', 'M0-70H170V190H0Z', -1, 1000, 215], ['#12a6dc', 'M0-10H120L150 14V90H60L40 66H0Z', -1, 1050, 200],
];

const Logo = ({ k, fill, latin, water }: { k: Lockup; fill: string; latin: string; water?: ReactNode }) => {
  const { bar } = k, words = bar.stack ? latin.split(/\s+/) : [latin], fit = Math.min(34, ...words.map((w) => (bar.w - 19) / wordEm(w, 0.01)));
  return (
    <g>
      {k.rows.map((r) => <text key={r.text} x={LEFT} y={r.y} fontFamily={FACE} fontWeight={900} fontSize={r.px} fill={fill}>{r.text}</text>)}
      {water ?? <path d={`M${bar.x} ${bar.y}H${bar.x + bar.w}V${bar.y + bar.h - 12}L${bar.x + bar.w - 12} ${bar.y + bar.h}H${bar.x}Z`} fill={fill} />}
      {words.map((w, i) => <text key={w} className="s3-latin" x={bar.x + 8} y={bar.y + bar.h / 2 + (i - (words.length - 1) / 2) * fit * 0.98 + fit * 0.34} fontSize={fit} fill={water ? '#000' : 'var(--s3-knock, #b9d41c)'}>{w}</text>)}
    </g>
  );
};

export const SplashP3 = (p: SplashProps) => {
  const { w, u } = useStage(), half = Math.round(w / u / 2);
  const k = useMemo(lay, []), to = useMemo(() => inked(k, COUNT), [k]), latin = latinLine(300, 13, 0.42), name = latin.text, { bar } = k;
  return (
    <Splash name="p3" ms={MS} {...p}>
      <div data-show="" className="spl-full spl-a spl-fade s3-hour" style={T(0, 160)}>
        <i className="s3-cloud a" /><i className="s3-cloud b" />
        <div className="spl-a s3-moon" style={T(0, 2000)}>
          <svg viewBox="-100 -100 200 200"><defs><radialGradient id="s3-m" cx=".32" cy=".26" r=".82"><stop offset="0" stopColor="#fbffcf" /><stop offset=".26" stopColor="#eefb62" /><stop offset=".6" stopColor="#c9e31a" /><stop offset="1" stopColor="#7e9c06" /></radialGradient></defs><clipPath id="s3-mc"><circle r="97" /></clipPath><circle r="97" fill="url(#s3-m)" /><g clipPath="url(#s3-mc)">{SEAS.map(([d, o]) => <path key={d} d={d} fill="#5f7404" opacity={o} />)}{PITS.map(([x, y, r]) => <g key={x}><circle cx={x} cy={y} r={r} fill="#55680a" opacity=".42" /><circle cx={x - r * 0.24} cy={y - r * 0.24} r={r * 0.7} fill="#eefb7a" opacity=".3" /></g>)}</g></svg>
        </div>
        <Ink until={1070} s={p.s} paint={(ctx, ms) => {
          // 整群先绕着圈，边转边收；每一片自己也在翻
          const q = Math.min(1, ms / 900), whirl = -0.95 * (1 - q) ** 2.2;
          ctx.rotate(whirl); ctx.scale(1 + 0.2 * (1 - q), 1 + 0.2 * (1 - q));
          CHIPS.forEach((c, i) => {
            const k = Math.min(1, Math.max(0, (ms - c.late) / GATHER)), e = k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, far = 1 - e, [x, y] = to[i], a = Math.atan2(y, x || 1) + c.turn * far;
            const X = x * (0.45 + 0.55 * e) + Math.cos(a) * c.from * far, Y = y * (0.45 + 0.55 * e) + Math.sin(a) * c.from * far, z = c.size * (1 + far * 1.3), r = c.spin * far + 0.2 * Math.sin(ms / 160 + i), cs = Math.cos(r) * z, sn = Math.sin(r) * z, w = c.wob;
            const at = (px: number, py: number): [number, number] => [X + px * cs - py * sn, Y + px * sn + py * cs];
            const A = at(-w[0], -w[1]), B = at(w[2], -w[3]), C = at(w[1], w[0]), D = at(-w[3], w[2]), E = at(w[2] * 0.55, -w[3] * 0.36), F = at(-w[0] * 0.6, -w[1] * 0.4);
            ctx.fillStyle = '#0f1f18'; ctx.beginPath(); ctx.moveTo(...A); ctx.lineTo(...B); ctx.lineTo(...C); ctx.lineTo(...D); ctx.fill();
            ctx.fillStyle = i % 3 ? '#4f6b1c' : '#8fae2a'; ctx.beginPath(); ctx.moveTo(...A); ctx.lineTo(...B); ctx.lineTo(...E); ctx.lineTo(...F); ctx.fill();
          });
        }} />
        <Sheet>
          <g className="spl-a spl-on" style={T(1010)}><g className="spl-a s3-breath" style={T(1010, 900)}><Logo k={k} fill="#0b100c" latin={name} /></g></g>
          {SLABS.map(([fill, d, way, at, dur]) => <path key={fill} className="spl-a s3-slab" style={T(at, dur, { '--from': `${way > 0 ? -half - 290 : half + 20}px`, '--dest': `${way > 0 ? half + 20 : -half - 290}px` })} d={d} fill={fill} />)}
          {/* 取景框一层层往里套 */}
          {Array.from({ length: 7 }, (_, i) => <rect key={i} className="spl-a spl-on" style={T(1530 + i * 42)} x={-178 + i * 13} y={-392 + i * 30} width={356 - i * 26} height={784 - i * 60} transform={`rotate(${i * 1.3 - 2})`} stroke={i % 3 ? '#38d6d0' : '#8bffb0'} strokeWidth={1.3} />)}
          <g className="spl-a spl-blink" style={T(1660, 90)}><g transform="translate(-5 0)" opacity=".8"><Logo k={k} fill="#00d8ff" latin={name} /></g><g transform="translate(5 0)" opacity=".8"><Logo k={k} fill="#ff2a3d" latin={name} /></g><Logo k={k} fill="#0b100c" latin={name} /></g>
          <g className="spl-a spl-blink" style={T(1750, 90)}><g transform="translate(-70 -40) scale(1.8)" opacity=".72"><Logo k={k} fill="#0b100c" latin={name} /></g></g>
        </Sheet>
        <div className="spl-full spl-a spl-blink s3-neg" style={T(1840, 60)}><Sheet><g transform="translate(-40 -20) scale(1.360)" opacity=".7"><Logo k={k} fill="#ffffff" latin={name} /></g></Sheet></div>
        <div className="spl-full spl-a spl-blink s3-white" style={T(1900, 70)}><Sheet><Logo k={k} fill="#000" latin={name} /></Sheet></div>
      </div>
      {/* 黑底白字，水灌进那一格 */}
      <div className="spl-full spl-a spl-on s3-night" style={T(1970)}>
        <Sheet>
          <defs><clipPath id="s3-bar"><path d={`M${bar.x} ${bar.y}H${bar.x + bar.w}V${bar.y + bar.h - 12}L${bar.x + bar.w - 12} ${bar.y + bar.h}H${bar.x}Z`} /></clipPath></defs>
          <Logo k={k} fill="#ffffff" latin={name} water={
            <g clipPath="url(#s3-bar)">
              <rect x={bar.x} y={bar.y} width={bar.w} height={bar.h} fill="#0a1a26" />
              <g transform={`translate(${bar.x} ${bar.y}) scale(${bar.w / 100} ${bar.h / 100})`}>
                <path className="spl-a s3-fill" style={T(2010, 460)} fill="#0b86c9" d="M-140-10H-6C2 8-16 20-4 36 8 52-14 62-2 78 6 90-10 100-2 112H-140Z" />
                <path className="spl-a s3-fill" style={T(2070, 460)} fill="#d8fbff" d="M-140-10H-4C-14 6 10 16-2 32-14 48 8 58-6 74-14 88 2 98-8 112H-140Z" />
                <path className="spl-a s3-fill" style={T(2100, 480)} fill="#22bff5" d="M-140-10H-8C4 10-14 22-2 38 10 54-12 66 0 82 8 94-8 102 0 112H-140Z" />
              </g>
            </g>
          } />
        </Sheet>
        <span className="spl-a s3-motto" style={{ ...T(2180, 420), top: `calc(50% + var(--u) * ${(k.bar.stack ? k.rows[k.rows.length - 1].y + 34 : bar.y + bar.h + 26).toFixed(0)})` }}><b>00:00</b><i>MEMENTO MORI</i></span>
      </div>
      <div data-show="" className="spl-a s3-flood" style={T(MS - 430, 420)}><svg viewBox="0 0 390 60" preserveAspectRatio="none"><path fill="#b8fbff" d="M0 34C40 6 78 44 120 24 168 2 196 46 246 22 292 2 330 40 390 16V60H0Z" /><path fill="#1273e6" d="M0 46C44 20 88 56 134 36 178 16 214 56 262 36 306 18 344 52 390 32V60H0Z" /></svg><i /></div>
    </Splash>
  );
};
