/**
 * 黄频道的据点：商场屋顶的美食广场（P4R 里大家碰头的地方）——绿白条的遮阳棚、陶砖地、一圈铁架椅子，
 * 前面那张大圆桌就是你们的。每升一级多一样：灯串、狮子立牌、大象水池、小舞台和气球、摩天轮。
 * 夜里翻成紫，灯串和窗里的彩灯亮起来。颜色全走 --oc-*（org.css）。
 */
import { memo } from 'react';
import { rng, shape, type P } from './town';

const HZ = 36, K = 264, F = 390, A = (38 * Math.PI) / 180, C = Math.cos(A), S = Math.sin(A);
const at = (X: number, Z: number): P => [195 + (X * F) / Z, HZ + K / Z];
/** 陶砖地：斜着铺的方砖，砖缝一条线、零星几块深浅不一 */
const FLOOR = (() => {
  const r = rng(1129), s = 0.118, near = 0.94, far = 3.9;
  let grout = '', dark = '', lit = '';
  const cut = (px: number, pz: number, dx: number, dz: number) => { const a = (near - pz) / dz, b = (far - pz) / dz; return shape([at(px + dx * a, near), at(px + dx * b, far)]).slice(0, -1); };
  for (let i = -46; i < 60; i++) grout += cut(i * s * C, i * s * S, -S, C) + cut(-i * s * S, i * s * C, C, S);
  for (let i = -40; i < 60; i++) for (let j = -30; j < 40; j++) {
    const k = r(); if (k > 0.24) continue;
    const q = ([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as P[]).map(([u, v]): P => [u * s * C - v * s * S, u * s * S + v * s * C]);
    if (q.some(([, z]) => z < near || z > 3) || q.some(([x, z]) => Math.abs((x * F) / z) > 460)) continue;
    if (k < 0.14) dark += shape(q.map(([x, z]) => at(x, z))); else lit += shape(q.map(([x, z]) => at(x, z)));
  }
  return { grout, dark, lit };
})();

/** 遮阳棚：一条一条往下垂，每条底下一个半圆 */
const awning = (x0: number, x1: number, top: number, low: number, w: number, lean: number) => {
  let a = '', b = '';
  for (let x = x0, i = 0; x < x1; x += w, i++) {
    const t = (v: number) => 195 + (v - 195) * lean, d = `M${t(x).toFixed(1)} ${top}L${x} ${low}a${w / 2} ${w / 2.3} 0 0 0 ${w} 0L${t(x + w).toFixed(1)} ${top}Z`;
    if (i % 2) a += d; else b += d;
  }
  return { a, b };
};
const BIG = awning(-262, 296, -30, 46, 18, 0.92), BACK = awning(296, 660, 24, 37, 9, 0.99);

const Chair = ({ x, y, s = 1, flip }: { x: number; y: number; s?: number; flip?: boolean }) => (
  <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
    <path className="oc4-tube" d="M-10 16V-20q0-4 4-4H7q4 0 4 4V16M-10-2l-7 5V18M11-2l7 5V18M-17 3h8M18 3h-7" />
    <path className="oc4-wood" d="M-9-22H10v4.500H-9ZM-9-15.500H10V-11H-9ZM-9-9H10v4.500H-9ZM-11-1H12l5 7H-16Z" />
  </g>
);
const Table = ({ x, y, r, s = 1 }: { x: number; y: number; r: number; s?: number }) => (
  <g><path className="oc4-leg" d={`M${x - r * 0.5} ${y + 3}L${x - r * 0.1} ${y + r * 0.62 * s}M${x + r * 0.5} ${y + 3}L${x + r * 0.1} ${y + r * 0.62 * s}M${x - r * 0.12} ${y + 3}L${x - r * 0.52} ${y + r * 0.66 * s}M${x + r * 0.12} ${y + 3}L${x + r * 0.52} ${y + r * 0.66 * s}`} />
    <ellipse className="oc4-rim" cx={x} cy={y + r * 0.07} rx={r} ry={r * 0.3} /><ellipse className="oc4-top" cx={x} cy={y} rx={r} ry={r * 0.285} /></g>
);
/** 棚子底下挂的灯串：三段弧，灯泡吊在线上 */
const WIRE = (x: number) => { const k = ((((x - 90) % 208) + 208) % 208) / 208; return 58 + 64 * k * (1 - k); };
const BULBS = Array.from({ length: 24 }, (_, i) => -196 + i * 26).filter((x) => x < 294);
const PARTY = ['#e8564a', '#f3c22f', '#4a9be0', '#52b56a', '#f3c22f'];

export const CourtP4 = memo(({ level }: { level: number }) => (
  <>
    <defs>
      <linearGradient id="oc4-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--oc-sky0)" /><stop offset="1" stopColor="var(--oc-sky1)" /></linearGradient>
      <linearGradient id="oc4-floor" x1="0" y1="104" x2="0" y2="306" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--oc-tile0)" /><stop offset="1" stopColor="var(--oc-tile1)" /></linearGradient>
      <linearGradient id="oc4-shade" x1="0" y1="40" x2="0" y2="120" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="#000" stopOpacity=".34" /><stop offset="1" stopColor="#000" stopOpacity="0" /></linearGradient>
    </defs>
    <rect x="-262" y="-10" width="920" height="60" fill="url(#oc4-sky)" />
    {level >= 6 && (
      <g><path className="oc4-pole" d="M352 34 332 86M352 34 372 86" /><g className="oc4-wheel"><circle cx="352" cy="26" r="34" /><circle cx="352" cy="26" r="28" />{Array.from({ length: 8 }, (_, i) => <path key={i} transform={`rotate(${i * 45} 352 26)`} d="M352 26V-8" />)}</g>
        {Array.from({ length: 8 }, (_, i) => <circle key={i} cx={352 + 34 * Math.cos((i * Math.PI) / 4)} cy={26 + 34 * Math.sin((i * Math.PI) / 4)} r="4.500" fill={PARTY[i % 5]} />)}</g>
    )}
    {/* 楼：一排黑玻璃，里头挂着彩灯 */}
    <path d="M-262 40H300V32H660V108H-262Z" fill="var(--oc-wall)" /><path d="M-262 50H300V42H660V48H300V56H-262Z" fill="var(--oc-wall2)" />
    <path fill="var(--oc-glass)" d="M-250 58h84v46h-84ZM-152 58h84v46h-84ZM-54 58h48v46h-48ZM8 58h70v46H8ZM92 58h78v46H92ZM184 58h78v46h-78ZM276 58h52v42h-52ZM342 58h70v42h-70ZM426 58h84v42h-84ZM524 58h84v42h-84Z" />
    <path stroke="var(--oc-wall2)" strokeWidth="1.300" d="M-208 58v46M-110 58v46M-30 58v46M43 58v46M131 58v46M223 58v46M302 58v42M377 58v42M468 58v42M566 58v42" />
    <g>{Array.from({ length: 72 }, (_, i) => { const x = -246 + i * 12.1; return <circle key={i} cx={x} cy={74 + 5 * Math.abs(Math.sin(i * 0.52))} r="1.700" fill={PARTY[i % 5]} />; })}</g>
    <path d="M-262 104H660V312H-262Z" fill="url(#oc4-floor)" /><path d={FLOOR.dark} fill="var(--oc-tile2)" opacity=".55" /><path d={FLOOR.lit} fill="var(--oc-tile3)" opacity=".5" /><path d={FLOOR.grout} fill="none" stroke="var(--oc-grout)" strokeWidth=".9" />

    {level >= 4 && (
      <g><path d="M92 116 112 98H250L268 116Z" fill="var(--oc-pool0)" /><path d="M100 113.500 117 101H246L259 113.500Z" fill="var(--oc-pool1)" />
        <path d="M118 106c-3-16 5-25 18-25h10c8 0 12 6 13 12v13h-8l-1-8h-14l-1 8h-8l-2-8-1 8Z" fill="var(--oc-blue)" /><path d="M150 84c5-6 17-5 19 4 1 5 1 9 5 11 3 1 5-1 5-3h3.500c0 6-5 9-10 7.500-6-2-6-8-9-9.500-5 2-12-1-13.500-10Z" fill="var(--oc-blue)" /><path d="M148 85c4-3 9-1 9 5s-4 9-8 8-5-10-1-13Z" fill="var(--oc-pool0)" opacity=".6" /><path d="M126 83c5-3 13-3 17 0l-1 12h-15Z" fill="#f0dc46" /><circle cx="163.500" cy="88" r="1.300" fill="#1d2a33" /></g>
    )}
    {level >= 5 && (
      <g><path d="M-10 98 4 76H84L96 98Z" fill="var(--oc-red)" opacity=".92" /><path d="M-10 98H96v9H-10Z" fill="var(--oc-red2)" /><path d="M10 78h10l-3 18H4ZM34 78h9v18H31ZM58 78h9l2 18H58Z" fill="#fff" opacity=".28" />
        {([[14, 60, 0], [26, 52, 1], [36, 62, 2], [364, 66, 3], [376, 58, 0]] as const).map(([x, y, k]) => <g key={x}><path d={`M${x} ${y + 7}q2 12-2 22`} fill="none" stroke="var(--oc-tube)" strokeWidth=".7" /><ellipse cx={x} cy={y} rx="6" ry="7" fill={PARTY[k]} /><ellipse cx={x - 2} cy={y - 2.500} rx="1.600" ry="2.200" fill="#fff" opacity=".6" /></g>)}</g>
    )}
    {/* 绿篱和靠里的桌椅 */}
    <path d="M-262 92H22L44 108 40 134-262 156Z" fill="var(--oc-hedge)" /><path d="M-262 92H22L44 108-262 116Z" fill="var(--oc-hedge2)" /><path d="M-262 146 40 126V136L-262 162Z" fill="var(--oc-wood2)" />
    <Chair x={86} y={116} s={0.52} /><Table x={112} y={121} r={27} /><Chair x={138} y={128} s={0.56} flip />
    <Chair x={252} y={114} s={0.52} flip /><Table x={284} y={119} r={29} /><Chair x={312} y={126} s={0.56} />
    {/* 黄栏杆 */}
    <g className="oc4-fence"><path d="M330 116H660M330 150H660" /><path d={Array.from({ length: 34 }, (_, i) => `M${334 + i * 9.6} 117V149`).join('')} strokeWidth="1.500" /><path d="M330 152V113q0-4 4-4h40q4 0 4 4v39M388 152V113q0-4 4-4h44q4 0 4 4v39" strokeWidth="3" /></g>
    {level >= 3 && (
      <g transform="rotate(4 356 146)"><path d="M340 122h30v42h-30Z" fill="#f4f0e2" /><path d="M342 124h26v38h-26Z" fill="#6cc0da" /><path d="M342 150h26v12h-26Z" fill="#6fb35a" /><g fill="#d9622b"><circle cx="355" cy="139" r="10.500" /></g><circle cx="355" cy="139" r="6.800" fill="#f2b23c" /><path d="M351.500 137v2M358.500 137v2M352 142q3 2.600 6 0" stroke="#4a2a14" strokeWidth="1.200" fill="none" strokeLinecap="round" /><path d="M349 150h12l2 10h-16Z" fill="#f2b23c" /></g>
    )}

    {/* 你们那张桌子 */}
    <g><Chair x={196} y={150} s={0.72} /><Chair x={124} y={166} s={0.86} flip /><Chair x={268} y={166} s={0.86} /></g>
    <ellipse cx="195" cy="236" rx="86" ry="14" fill="#000" opacity=".2" /><Table x={195} y={190} r={82} s={0.94} />
    <Chair x={106} y={226} s={1.16} /><Chair x={284} y={226} s={1.16} flip />

    {/* 柱子和遮阳棚压在最前面 */}
    <path d="M88 40h4v82h-4ZM298 40h4v80h-4ZM-120 40h4v96h-4Z" fill="var(--oc-tube)" /><rect x="-262" y="44" width="562" height="76" fill="url(#oc4-shade)" />
    <path d={BACK.a} fill="var(--oc-red)" /><path d={BACK.b} fill="var(--oc-cloth)" /><path d={BIG.a} fill="var(--oc-green)" /><path d={BIG.b} fill="var(--oc-cloth)" />
    {level >= 2 && <g className="oc4-bulbs"><path d={`M${Array.from({ length: 63 }, (_, i) => -200 + i * 8).map((x) => `${x} ${WIRE(x).toFixed(1)}`).join('L')}`} fill="none" />{BULBS.map((x, i) => <circle key={x} cx={x} cy={WIRE(x) + 4} r="3" data-k={i % 3} />)}</g>}
  </>
));
CourtP4.displayName = 'CourtP4';
