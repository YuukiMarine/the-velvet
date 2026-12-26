/**
 * 靛蓝色房间 —— 进天鹅绒房间。两部原作的天鹅绒房间接在一起：
 *   P4R（官方预告片 29.2 → 31.6 秒）：镜头先贴着那条长毯子往前滑，银蓝色的花纹一节一节从脚底下过去，再慢慢抬头，看见房间尽头和顶上那盏青色的灯；
 *   P3R（官方预告片 63.6 秒）：尽头立着一扇蓝色的门，门一开，白线从门里往四面八方射出来。
 * 原作尽头坐着人；这里没有人，只有门。门里先飞出来的是我们自己的玻璃蝶，擦着镜头过去，白光一亮，名字写在天鹅绒帘子上，蝶停在旁边。
 * 房间和 P4 那条走廊一个画法：一节一节相似，从灭点往外放大就是往前走。地毯上的花纹按真的透视一点一点投下去，近大远小不会歪。
 */
import { useMemo, type CSSProperties } from 'react';
import { Butterfly } from '@/components/hero/Butterfly';
import { emOf, fitPx } from '@/components/cheer/fit';
import { copyText } from '@/i18n/core';
import { bigRows, latinLine, Sheet, Splash, T, type SplashProps } from './kit';
import './splash-velvet.css';

const MS = 3900;
type V = [number, number];

// ── 房间 ──────────────────────────────────────────────────────────────────
/** 每往里一节缩到几分之几；离屏幕最近那节（d = 0）半宽、顶、地；灭点在原点。NEAR → FAR 一共画几节，FAR 处是尽头那面墙 */
const STEP = 0.6, W = 470, UP = -640, LOW = 470, NEAR = -3, FAR = 3;
/** 第 d 节里从近到远走了 v（按真实距离算，不是按画面算） */
const depth = (d: number, v: number) => STEP ** d / (1 + v * (1 / STEP - 1));
const pt = (d: number, v: number, x: number, y: number): V => { const k = depth(d, v); return [x * k, y * k]; };
const ring = (...p: V[]) => `M${p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
const each = <A,>(f: (d: number) => A): A[] => Array.from({ length: FAR - NEAR }, (_, i) => f(NEAR + i));
/** 地上（或顶上）从 x0 到 x1（以半宽计）的一整条 */
const strip = (y: number, x0: number, x1: number) => ring(pt(NEAR, 0, x0 * W, y), pt(NEAR, 0, x1 * W, y), pt(FAR, 0, x1 * W, y), pt(FAR, 0, x0 * W, y));
/** 墙上从高度 y0 到 y1（0 顶 1 地）的一整条 */
const side = (s: number, y0: number, y1: number) => { const y = (q: number) => UP + (LOW - UP) * q; return ring(pt(NEAR, 0, s * W, y(y0)), pt(FAR, 0, s * W, y(y0)), pt(FAR, 0, s * W, y(y1)), pt(NEAR, 0, s * W, y(y1))); };
const panel = (s: number, d: number, v0: number, v1: number, y0: number, y1: number) => { const y = (q: number) => UP + (LOW - UP) * q; return ring(pt(d, v0, s * W, y(y0)), pt(d, v1, s * W, y(y0)), pt(d, v1, s * W, y(y1)), pt(d, v0, s * W, y(y1))); };

/** 毯子上的花纹，一节一个：中间一根茎，两边对称地卷出去，头上一朵百合花。x 以毯子半宽计，v 是这一节里的远近 */
const curl = (cx: number, cv: number, r: number, from: number, turns: number): V[] => Array.from({ length: 22 }, (_, i) => { const t = i / 21, a = from + t * turns * Math.PI * 2, q = r * (1 - 0.82 * t); return [cx + Math.cos(a) * q, cv + Math.sin(a) * q * 0.17] as V; });
const bez = (a: V, b: V, c: V, d: V): V[] => Array.from({ length: 13 }, (_, i) => { const t = i / 12, m = 1 - t; return [0, 1].map((n) => m ** 3 * a[n] + 3 * m * m * t * b[n] + 3 * m * t * t * c[n] + t ** 3 * d[n]) as V; });
const HALF: V[][] = [
  curl(0.4, 0.3, 0.3, Math.PI, 1.5), curl(0.34, 0.56, 0.24, -Math.PI, -1.4), curl(0.24, 0.14, 0.16, Math.PI, 1.2),
  bez([0, 0.2], [0.24, 0.17], [0.12, 0.29], [0.1, 0.3]), bez([0, 0.44], [0.3, 0.42], [0.5, 0.5], [0.1, 0.56]),
  bez([0, 0.98], [0.06, 0.9], [0.44, 0.93], [0.46, 0.84]), bez([0.46, 0.84], [0.47, 0.78], [0.3, 0.79], [0.31, 0.83]), bez([0, 0.98], [0.2, 0.93], [0.17, 0.84], [0, 0.76]),
  bez([0, 0.7], [0.16, 0.69], [0.16, 0.66], [0, 0.65]),
];
const MOTIF: V[][] = [[[0, 0], [0, 0.65]], ...HALF, ...HALF.map((l) => l.map(([x, v]) => [-x, v] as V))];
const RUG = 0.23;
const motif = (d: number) => MOTIF.map((l) => `M${l.map(([x, v]) => pt(d, v, x * RUG * W, LOW).map((n) => n.toFixed(1)).join(' ')).join('L')}`).join('');

/** 两边靠墙的长沙发：菱形的绗缝 */
const quilt = (s: number, d: number) => { const y = (q: number) => UP + (LOW - UP) * q; return [0, 1, 2, 3, 4].flatMap((i) => [[i / 5 - 0.2, 0.71, i / 5 + 0.3, 0.86], [i / 5 + 0.3, 0.71, i / 5 - 0.2, 0.86]]).map(([v0, y0, v1, y1]) => `M${pt(d, v0, s * W, y(y0)).map((n) => n.toFixed(1)).join(' ')}L${pt(d, v1, s * W, y(y1)).map((n) => n.toFixed(1)).join(' ')}`).join(''); };

const Room = () => {
  const end = STEP ** FAR, ew = W * end, et = UP * end, eb = LOW * end;
  return (
    <>
      <path d={strip(LOW, -1, 1)} fill="#070920" /><path d={strip(LOW, -0.86, 0.86)} fill="#12155e" /><path d={strip(LOW, -0.5, 0.5)} fill="#0a0c26" /><path d={strip(LOW, -RUG, RUG)} fill="url(#sv-rug)" />
      <path d={strip(LOW, -RUG - 0.02, -RUG) + strip(LOW, RUG, RUG + 0.02)} fill="#5b74e8" opacity=".7" />
      {each((d) => <path key={d} d={motif(d)} stroke="#b9c9ff" strokeWidth={Math.max(0.5, 2.5 * STEP ** (d + 0.4))} strokeLinecap="round" strokeLinejoin="round" opacity={0.92 - (d - NEAR) * 0.05} />)}
      <path d={strip(UP, -1, 1)} fill="#050617" />
      {each((d) => <path key={d} d={ring(pt(d, 0.3, -0.62 * W, UP), pt(d, 0.3, -0.54 * W, UP), pt(d, 0.42, -0.54 * W, UP), pt(d, 0.42, -0.62 * W, UP)) + ring(pt(d, 0.3, 0.62 * W, UP), pt(d, 0.3, 0.54 * W, UP), pt(d, 0.42, 0.54 * W, UP), pt(d, 0.42, 0.62 * W, UP))} fill="#4fe6e6" />)}
      {[-1, 1].map((s) => (
        <g key={s}>
          <path d={side(s, 0, 1)} fill={s < 0 ? '#0a0d3a' : '#0c1046'} />
          {/* 垂下来的帘子，一褶亮一褶暗；帘子之间漏出外面的白光 */}
          {each((d) => <g key={d}>{[0, 0.13, 0.26, 0.39].map((v, i) => <path key={v} d={panel(s, d, v, v + 0.075, 0, 0.7)} fill={i % 2 ? '#1a1f9a' : '#2529c4'} opacity={0.9} />)}<path d={panel(s, d, 0.56, 0.94, 0.12, 0.66)} fill="#0b2a63" />{[0.6, 0.68, 0.76, 0.84, 0.9].map((v) => <path key={v} d={panel(s, d, v, v + 0.022, 0.12, 0.66)} fill="#d9ecff" />)}<path d={panel(s, d, 0.56, 0.94, 0.37, 0.385)} fill="#0a1240" /></g>)}
          <path d={side(s, 0.68, 0.9)} fill="#1b1fae" /><path d={side(s, 0.68, 0.695)} fill="#53e0ea" opacity=".85" /><path d={side(s, 0.9, 1)} fill="#060822" />
          {each((d) => <path key={d} d={quilt(s, d)} stroke="#0c0f5c" strokeWidth={Math.max(0.6, 2.4 * STEP ** (d + 0.4))} />)}
        </g>
      ))}
      {/* 尽头 */}
      <rect x={-ew} y={et} width={ew * 2} height={eb - et} fill="#0b0f45" />
      <path d={Array.from({ length: 15 }, (_, i) => { const x = -ew + 7 + i * ((ew * 2 - 14) / 14); return Math.abs(x) < 39 ? '' : `M${x.toFixed(1)} ${(et + 26).toFixed(1)}V${(eb - 4).toFixed(1)}`; }).join('')} stroke="#9fc4ff" strokeWidth="1.600" /><path d={`M${-ew} ${et + 74}H${ew}M${-ew} ${et + 150}H${ew}`} stroke="#0b0f45" strokeWidth="5" />
      <rect x="-46" y={et + 52} width="92" height={eb - et - 52} fill="#060a33" /><rect x="-40" y={et + 58} width="80" height={eb - et - 58} fill="#2b4bff" />
      <path d={`M-26 ${et + 40}H26V${et + 48}H-26Z`} stroke="#53e0ea" strokeWidth="1.400" /><path d={`M0 ${et + 41}l3 3-3 3-3-3z`} fill="#53e0ea" />
    </>
  );
};
/** 门板：六块凹下去的格子 */
const DOOR = { x: 34, top: UP * STEP ** FAR + 64, bottom: LOW * STEP ** FAR };
const Leaf = ({ s }: { s: -1 | 1 }) => {
  const { x, top, bottom } = DOOR, h = (bottom - top - 16) / 3;
  return <g className={`spl-a sv-leaf ${s < 0 ? 'l' : 'r'}`} style={{ ...T(1500, 620), transformOrigin: `${s * x}px 0px` }}><rect x={s < 0 ? -x : 0} y={top} width={x} height={bottom - top} fill="#1c30c8" stroke="#6d8cff" strokeWidth=".8" />{[0, 1, 2].map((i) => <rect key={i} x={s < 0 ? -x + 5 : 5} y={top + 5 + i * (h + 3)} width={x - 10} height={h} fill="#13229a" stroke="#3f5cf0" strokeWidth=".8" />)}<circle cx={s * 4.500} cy={(top + bottom) / 2 + 8} r="1.700" fill="#dff1ff" /></g>;
};
/** 门开时往外射的白线 */
const RAYS = Array.from({ length: 58 }, (_, i) => { const q = Math.sin(i * 12.9898) * 43758.5453, f = q - Math.floor(q), g = Math.sin(i * 78.233) * 24634.6345, e = g - Math.floor(g), a = (i / 58) * Math.PI * 2 + f * 0.09, w = 0.0016 + e * 0.0042, r = 84 + f * 130, c = (t: number, d: number) => `${(Math.cos(t) * d).toFixed(1)} ${(Math.sin(t) * d).toFixed(1)}`; return `M${c(a, r)}L${c(a - w, 900)}L${c(a + w, 900)}Z`; }).join('');

/** 名字下面那道花：毯子上那一节横过来 */
const CREST = [...HALF.slice(5, 8), ...HALF.slice(5, 8).map((l) => l.map(([x, v]) => [-x, v] as V))].map((l) => [1, -1].map((s) => `M${l.map(([x, v]) => `${(s * ((0.98 - v) * 150 + 6)).toFixed(1)} ${(x * 24).toFixed(1)}`).join('L')}`).join('')).join('');

export const SplashVelvet = (p: SplashProps) => {
  const name = copyText('靛蓝色房间'), one = fitPx(name, 318, 66, 0.62), rows = one >= 40 || emOf(name, 0.62) <= 3 ? [{ text: name, px: one }] : bigRows(318, [66, 66]), latin = latinLine(280, 15, 0.46), beat = Math.min(75, 380 / name.length);
  const room = useMemo(() => <Room />, []);
  let n = -1;
  return (
    <Splash name="velvet" ms={MS} {...p}>
      <div data-show="" className="spl-full spl-a spl-off sv-hall" style={T(2330)}>
        <div className="spl-full spl-a spl-fade" style={T(0, 260)}><div className="spl-full spl-a sv-push" style={T(1560, 760)}>
          <Sheet className="sv-stage">
            <defs>
              <linearGradient id="sv-rug" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3a44ff" /><stop offset=".45" stopColor="#2a2fe0" /><stop offset="1" stopColor="#1517a8" /></linearGradient>
              <radialGradient id="sv-lamp"><stop offset="0" stopColor="#eaffff" /><stop offset=".22" stopColor="#54f0ee" stopOpacity=".85" /><stop offset="1" stopColor="#1f7be0" stopOpacity="0" /></radialGradient>
              <linearGradient id="sv-out" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dff4ff" /><stop offset=".5" stopColor="#ffffff" /><stop offset="1" stopColor="#bfe3ff" /></linearGradient>
              <linearGradient id="sv-spill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffffff" stopOpacity=".95" /><stop offset="1" stopColor="#8fd0ff" stopOpacity="0" /></linearGradient>
            </defs>
            <g className="spl-a sv-walk" style={T(0, 1620)}>
              {room}
              {/* 顶上那盏灯：青色的弯月叠三层 */}
              <g transform={`translate(0 ${(UP * STEP ** 2.2).toFixed(0)})`}><ellipse rx="150" ry="104" fill="url(#sv-lamp)" opacity=".8" /><path d="M-46-10Q0 26 46-10 30 22 0 22-30 22-46-10Z" fill="#8ffcf6" /><path d="M-28-15Q0 7 28-15 18 5 0 5-18 5-28-15Z" fill="#e6ffff" /></g>
              <rect x={-DOOR.x} y={DOOR.top} width={DOOR.x * 2} height={DOOR.bottom - DOOR.top} fill="url(#sv-out)" />
              <g className="spl-a sv-spill" style={T(1560, 420)}><path d={ring([-DOOR.x, DOOR.bottom], [DOOR.x, DOOR.bottom], [330, 560], [-330, 560])} fill="url(#sv-spill)" /></g>
              <Leaf s={-1} /><Leaf s={1} />
            </g>
          </Sheet>
          <i className="sv-dim" />
        </div></div>
        <Sheet><g transform="translate(0 -26)"><path className="spl-a sv-rays" style={T(1640, 640)} d={RAYS} fill="#fff" /></g></Sheet>
        <div className="spl-a sv-flood" style={T(1840, 440)} />
        <div className="spl-a sv-fly" style={T(1700, 660)}><div data-flap=""><Butterfly halo={4} /></div></div>
      </div>
      {/* 名字写在天鹅绒帘子上 */}
      <div className="spl-full spl-a spl-on sv-cloth" style={T(2300)}>
        <i className="spl-a sv-folds" style={T(2300, 1500)} /><i className="sv-spot" />
        <div className="sv-title">
          {rows.map((r) => <div key={r.text} style={{ fontSize: `calc(var(--u) * ${r.px})` }}>{Array.from(r.text).map((c, i) => { n += 1; return <b key={i} className="spl-a sv-ch" style={T(Math.round(2420 + n * beat), 520)}>{c === ' ' ? '\u00a0' : c}</b>; })}</div>)}
          <svg aria-hidden viewBox="-160 -26 320 52" fill="none" className="spl-a sv-crest" style={T(2780, 520)}><path d={CREST} stroke="#a9bcff" strokeWidth="1.600" strokeLinecap="round" /><path d="M0-9L7 0 0 9-7 0Z" fill="#e8f3ff" /></svg>
          <em className="spl-a spl-fade" style={{ ...T(2900, 420), ...latin.style, paddingLeft: latin.style.letterSpacing } as CSSProperties}>{latin.text}</em>
          <div className="spl-a sv-perch" style={T(2360, 900)}><div data-flap="slow"><Butterfly halo={0} /></div></div>
        </div>
        <div data-show="" className="spl-full spl-a sv-clear" style={T(2300, 420)} />
      </div>
      <div className="spl-full spl-a spl-fade sv-close" style={T(MS - 340, 320)} />
    </Splash>
  );
};
