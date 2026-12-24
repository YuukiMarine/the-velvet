/**
 * 红频道的据点：车站那条玻璃连廊（P5R 开会的地方）——雨天的大楼、亮着的广告屏，栏杆前面站人，地上一道黄盲道。
 * 每升一级多一样：楼上多亮几格灯、广告屏通电、信号塔和探照灯、红星竖幅、满级地上嵌一颗金星。红频道没有夜间版。
 */
import { memo } from 'react';
import { rng, shape, type P } from './town';

/** 窗外的楼：从左到右一栋挨一栋，窗格按固定的种子亮 */
const city = (seed: number, step: [number, number], roof: [number, number], glow: number, cell: number) => {
  const r = rng(seed); let body = '', lit = '', dim = '';
  for (let x = -262; x < 660;) {
    const w = step[0] + r() * (step[1] - step[0]), y = roof[0] + r() * (roof[1] - roof[0]);
    body += `M${x.toFixed(1)} 176V${y.toFixed(1)}h${(w - 1.2).toFixed(1)}V176Z`;
    for (let v = y + 5; v < 146; v += cell * 1.5) for (let u = x + 3; u < x + w - cell - 2; u += cell * 1.45) {
      const k = r(), c = `M${u.toFixed(1)} ${v.toFixed(1)}h${cell}v${(cell * 0.72).toFixed(1)}h-${cell}Z`;
      if (k < glow) lit += c; else if (k < glow + 0.3) dim += c;
    }
    x += w;
  }
  return { body, lit, dim };
};
const FAR = city(31, [30, 58], [-24, 46], 0.2, 3.4), MID = city(907, [44, 86], [18, 84], 0.12, 4.4), MORE = city(907, [44, 86], [18, 84], 0.3, 4.4);
/** 地砖：正对着我们，往中间一点收 */
const VX = 232, VY = 96, fl = (x: number, y: number): P => [VX + ((x - VX) * (y - VY)) / (330 - VY), y];
const SEAMS = Array.from({ length: 38 }, (_, i) => -560 + i * 46).map((x) => shape([fl(x, 206), fl(x, 336)]).slice(0, -1)).join('') + [212, 220, 230, 243, 260, 283, 312].map((y) => `M-262 ${y}H660`).join('');
const RAIN = (() => { const r = rng(55); return Array.from({ length: 90 }, () => { const x = -250 + r() * 900, y = r() * 130, l = 8 + r() * 16; return `M${x.toFixed(1)} ${y.toFixed(1)}l-1 ${l.toFixed(1)}`; }).join(''); })();
/** 满级嵌在地上的金星：平面图上的五角星按同一个灭点躺下去 */
const INLAY = (k: number) => shape(Array.from({ length: 10 }, (_, i): P => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = (i % 2 ? 26 : 62) * k; return fl(78 + r * Math.cos(a), VY + (330 - VY) / (1 + (62 - r * Math.sin(a)) / 260)); }));
const star = (x: number, y: number, r: number) => `M${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / 5, k = i % 2 ? r * 0.42 : r; return `${(x + k * Math.cos(a)).toFixed(1)} ${(y + k * Math.sin(a)).toFixed(1)}`; }).join('L')}Z`;

export const StationP5 = memo(({ level }: { level: number }) => (
  <>
    <defs>
      <linearGradient id="oc5-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--oc-sky0)" /><stop offset="1" stopColor="var(--oc-sky1)" /></linearGradient>
      <linearGradient id="oc5-floor" x1="0" y1="204" x2="0" y2="330" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--oc-floor0)" /><stop offset=".3" stopColor="var(--oc-floor1)" /><stop offset="1" stopColor="var(--oc-floor2)" /></linearGradient>
      <radialGradient id="oc5-ad" cx=".5" cy=".5" r=".6"><stop offset="0" stopColor="#fff" /><stop offset=".55" stopColor="var(--oc-ad)" /><stop offset="1" stopColor="var(--oc-ad2)" /></radialGradient>
      <linearGradient id="oc5-low" x1="0" y1="120" x2="0" y2="206" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--oc-floor2)" stopOpacity="0" /><stop offset="1" stopColor="var(--oc-floor2)" stopOpacity=".8" /></linearGradient>
    </defs>
    <rect x="-262" y="-10" width="920" height="220" fill="url(#oc5-sky)" />
    {level >= 4 && <g fill="var(--oc-lamp)" opacity=".16"><path d="M246 150 168-20h52ZM250 150 312-20h46Z" /></g>}
    <path d={FAR.body} fill="var(--oc-far)" /><path d={FAR.dim} fill="var(--oc-dim)" opacity=".5" /><path d={FAR.lit} fill="var(--oc-lamp)" opacity=".9" />
    {level >= 4 && <g><path d="M244 150 248 30 250-6 252 30 256 150ZM241 62h18v4h-18ZM243 36h14v3h-14Z" fill="var(--oc-frame)" /><circle cx="250" cy="-4" r="3" fill="var(--oc-red)" /></g>}
    <path d={MID.body} fill="var(--oc-mid)" /><path d={MID.dim} fill="var(--oc-dim)" opacity=".4" /><path d={level >= 2 ? MORE.lit : MID.lit} fill="var(--oc-lamp)" />
    {/* 广告屏：三级以后才通电 */}
    <g><path d="M190 26h66v44h-66Z" fill="var(--oc-frame)" /><path d="M193 29h60v38h-60Z" fill={level >= 3 ? 'url(#oc5-ad)' : 'var(--oc-far)'} />{level >= 3 && <path d="M193 58h60v9h-60Z" fill="var(--oc-sign)" opacity=".8" />}{level >= 3 && <path d="M208 44l7-9 6 7 8-8 5 11 7-5-4 13h-24Z" fill="var(--oc-ad2)" opacity=".65" />}</g>
    <g fill="var(--oc-sign)"><path d="M160 62h11v84h-11ZM276 74h10v76h-10ZM292 84h9v66h-9Z" /></g><path d="M163 70h5M163 78h5M163 86h5M163 94h5M279 84h4M279 94h4M279 104h4M295 92h3M295 101h3" stroke="#fff" strokeWidth="3" opacity=".8" />
    <g><path d="M356 34h30v44h-30ZM356 88h30v50h-30Z" fill="var(--oc-ad3)" /><path d="M360 40h12v16h-12ZM360 94h16v20h-16Z" fill="#fff" opacity=".5" /><path d="M358 62h26v5h-26ZM358 122h26v5h-26Z" fill="var(--oc-red)" /></g>
    {level >= 5 && <g>{[172, -70, 452].map((x) => <g key={x}><path d={`M${x - 13} 14h26v96l-13-10-13 10Z`} fill="var(--oc-red)" /><path d={star(x, 44, 9.5) + star(x, 70, 6)} fill="#fff" /></g>)}</g>}
    <path d={RAIN} stroke="#fff" strokeWidth=".7" opacity=".3" fill="none" /><rect x="-262" y="110" width="920" height="96" fill="url(#oc5-low)" />

    {/* 窗框、地、栏杆 */}
    <g fill="var(--oc-frame)"><path d="M-262 12H660v8H-262ZM-262 22H660v2H-262Z" />{[-216, -118, -20, 78, 180, 262, 344, 442, 540, 638].map((x) => <path key={x} d={`M${x} 0h9v206h-9Z`} />)}</g>
    <path d="M-262 204H660V340H-262Z" fill="url(#oc5-floor)" /><path d={SEAMS} fill="none" stroke="var(--oc-seam)" strokeWidth=".8" opacity=".55" />{level >= 6 && <g><path d={INLAY(1.16)} fill="var(--oc-frame)" /><path d={INLAY(1)} fill="#ffc52e" /><path d={INLAY(0.55)} fill="#fff3b8" /></g>}
    <g fill="#fff" opacity=".13"><path d="M96 206h64l-60 64H8ZM196 206h50l-10 50h-70ZM282 206h48l36 64h-66ZM364 206h64l96 64h-90Z" /></g>
    <path d={shape([[-262, 246], [660, 246], [660, 255], [-262, 255]])} fill="var(--oc-strip)" /><path d={shape([fl(214, 255), fl(254, 255), fl(254, 336), fl(214, 336)])} fill="var(--oc-strip)" /><path d="M-262 250.500H660" stroke="var(--oc-strip2)" strokeWidth="1.600" strokeDasharray="2.500 2.500" />
    <g fill="var(--oc-frame)"><path d="M-262 142H660v4.500H-262ZM-262 152H660v2.500H-262ZM-262 197H660v9H-262Z" /><path d={Array.from({ length: 102 }, (_, i) => `M${-262 + i * 9} 154h2v44h-2Z`).join('')} /></g><path d="M-262 142.600H660" stroke="#fff" strokeWidth=".8" opacity=".5" />
  </>
));
StationP5.displayName = 'StationP5';
