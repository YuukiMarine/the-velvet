/**
 * 战斗发生的地方。远处一面墙、一块往里收的地，敌人就站在地平线上。
 *   p3  塔里的蓝厅：一格一格亮着的窗，地上一圈发光的符。夜里整个厅泛绿（影时间）
 *   p4  电视里的舞台：黑线勾的布景、亮黄拱窗、反光的彩色大砖，外面套着显像管的边框
 *   p5  红幕布的大厅：吊灯、网点、黑红棋盘地
 */
import { useId } from 'react';
import type { UIChannel } from '@/ui/channel';

const VX = 214, HY = 392, FOOT = 900;
const ROWS = [0, 7, 17, 32, 54, 88, 140, 222, 344, 508];
const rowX = (i: number, y: number, spread: number) => VX + i * spread * (0.12 + (0.88 * (y - HY)) / (FOOT - HY));
/** 往里收的砖：pick 挑出要上色的那几块 */
const tiles = (spread: number, pick: (r: number, c: number) => boolean): string => {
  const out: string[] = [];
  for (let r = 0; r < ROWS.length - 1; r++) for (let c = -9; c < 9; c++) {
    if (!pick(r, c)) continue;
    const a = HY + ROWS[r], b = HY + ROWS[r + 1], x = (i: number, y: number) => rowX(i, y, spread).toFixed(1);
    if (Math.max(+x(c + 1, b), +x(c + 1, a)) < -8 || Math.min(+x(c, b), +x(c, a)) > 398) continue;
    out.push(`M${x(c, a)} ${a}L${x(c + 1, a)} ${a}L${x(c + 1, b)} ${b}L${x(c, b)} ${b}Z`);
  }
  return out.join('');
};
const lines = (spread: number): string => [
  ...Array.from({ length: 19 }, (_, i) => `M${rowX(i - 9, HY, spread).toFixed(1)} ${HY}L${rowX(i - 9, FOOT, spread).toFixed(1)} ${FOOT}`),
  ...ROWS.map(r => `M-1700 ${HY + r}H2100`),
].join('');
const GRID3 = lines(170), GRID4 = lines(230);
const T5 = tiles(150, (r, c) => (r + c) % 2 === 0);
const T4 = (n: number) => tiles(230, (r, c) => (((r * 3 + c * 5) % 11) + 11) % 11 === n);
const T4Y = [T4(1), T4(3), T4(6), T4(9)];

const P3 = ({ id }: { id: string }) => (
  <>
    <defs>
      <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--bh-0, #04052c)" /><stop offset="1" stopColor="var(--bh-1, #0c1570)" /></linearGradient>
      <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--bh-2, #16238a)" /><stop offset=".3" stopColor="var(--bh-3, #0a1050)" /><stop offset="1" stopColor="var(--bh-4, #03041e)" /></linearGradient>
      <radialGradient id={`${id}g`}><stop offset="0" stopColor="var(--bh-lit, #3dff62)" stopOpacity=".42" /><stop offset="1" stopColor="var(--bh-lit, #3dff62)" stopOpacity="0" /></radialGradient>
      <pattern id={`${id}p`} width="13" height="17" patternUnits="userSpaceOnUse"><rect x="1" y="1" width="10.500" height="14" fill="var(--bh-lit, #3dff62)" /><path d="M1 1h10.500L1 9Z" fill="#fff" opacity=".28" /></pattern>
      {/* 窗格上暗下亮：喊话字和连击数都从上半截经过，底不能比字还亮 */}
      <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--bh-0, #04052c)" stopOpacity=".66" /><stop offset=".55" stopColor="var(--bh-0, #04052c)" stopOpacity=".38" /><stop offset="1" stopColor="var(--bh-0, #04052c)" stopOpacity=".1" /></linearGradient>
    </defs>
    <rect x="-1700" y="-500" width="3800" height="892" fill={`url(#${id}w)`} />
    {/* 墙：柱子、横梁、窗 */}
    <g fill="var(--bh-5, #070a44)"><path d="M-1700-500H2100V-17L195 96-1700-18ZM-14 60h34v332h-34ZM118 86h20v306h-20ZM272 86h20v306h-20ZM372 66h40v326h-40Z" /></g>
    <g fill="var(--bh-6, #1a2aa0)"><path d="M18 60h3v332h-3ZM136 86h3v306h-3ZM290 86h3v306h-3ZM-1700 336H2100v5H-1700ZM-1700-20 195 94 2100-20v5L195 99-1700-15Z" opacity=".7" /></g>
    {[[34, 118, 6, 7], [150, 116, 9, 7], [302, 118, 5, 7], [34, 256, 6, 3], [302, 256, 5, 3]].map(([x, y, c, r]) => (
      <g key={`${x}${y}`} transform={`translate(${x} ${y})`}><ellipse cx={c * 6.5} cy={r * 8.5} rx={c * 13} ry={r * 14} fill={`url(#${id}g)`} /><rect width={c * 13} height={r * 17} fill={`url(#${id}p)`} /><rect width={c * 13} height={r * 17} fill={`url(#${id}s)`} /></g>
    ))}
    <rect x="-1700" y="392" width="3800" height="1100" fill={`url(#${id}f)`} />
    <path d={GRID3} stroke="var(--bh-7, #4b62e8)" strokeWidth="1.300" opacity=".36" />
    {/* 窗光落在地上 */}
    <g fill="var(--bh-lit, #3dff62)" opacity=".1"><path d="M150 392h118l60 200H120ZM34 392h78L-20 600h-120ZM302 392h66l190 210H400Z" /></g>
    <g className="bt-hall-ring" stroke="var(--bh-lit, #3dff62)" fill="none"><ellipse cx={VX} cy="446" rx="162" ry="33" strokeWidth="9" strokeDasharray="26 9" opacity=".62" /><ellipse cx={VX} cy="446" rx="122" ry="23" strokeWidth="2" opacity=".9" /><ellipse cx={VX} cy="446" rx="92" ry="16" strokeWidth="6" strokeDasharray="7 12" opacity=".7" /></g>
  </>
);

const Arch = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d={`M0 ${h}V${w / 2}A${w / 2} ${w / 2} 0 0 1 ${w} ${w / 2}V${h}Z`} fill="var(--bh-1, #ffe500)" /><path d={`M0 ${h}V${h * 0.6}L${w} ${h * 0.2}V${h}Z`} fill="var(--bh-2, #ffb400)" opacity=".55" />
    <path d={`M${w / 2} 0V${h}M0 ${h * 0.55}H${w}`} stroke="#0b0905" strokeWidth="3" /><path d={`M-7 ${h}V${w / 2}A${w / 2 + 7} ${w / 2 + 7} 0 0 1 ${w + 7} ${w / 2}V${h}`} stroke="#0b0905" strokeWidth="13" fill="none" /><path d={`M-10 ${h}V${w / 2}A${w / 2 + 10} ${w / 2 + 10} 0 0 1 ${w + 10} ${w / 2}V${h}`} stroke="var(--bh-7, #7d7763)" strokeWidth="1.200" fill="none" />
  </g>
);
const TRUSS = Array.from({ length: 16 }, (_, i) => `M${-40 + i * 32} 74l16 26 16-26`).join('');
const P4 = ({ id }: { id: string }) => (
  <>
    <defs>
      <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--bh-3, #8d8a00)" /><stop offset=".22" stopColor="var(--bh-4, #f2de00)" /><stop offset="1" stopColor="var(--bh-5, #ffef1a)" /></linearGradient>
      <radialGradient id={`${id}l`}><stop offset="0" stopColor="#fff" /><stop offset=".3" stopColor="#c9dcff" stopOpacity=".9" /><stop offset="1" stopColor="#88a4ff" stopOpacity="0" /></radialGradient>
    </defs>
    <rect x="-1700" y="-500" width="3800" height="892" fill="var(--bh-0, #0b0905)" />
    <path d="M-60-40 120 60 40 250-60 210ZM300 40 460-30v300L330 250Z" fill="var(--bh-2, #ffb400)" opacity=".5" /><path d="M96 34h198v64H96Z" fill="var(--bh-1, #ffe500)" opacity=".92" /><path d="M96 34h90L132 98H96ZM240 34h54v64h-26Z" fill="var(--bh-2, #ffb400)" />
    <g stroke="var(--bh-7, #7d7763)" strokeWidth="1.400" fill="none" opacity=".85"><path d="M-40 74H470M-40 100H470" strokeWidth="3" /><path d={TRUSS} /><path d="M96 34h198v64H96Z" strokeWidth="4" stroke="#0b0905" /></g>
    {[54, 112, 278, 336].map(x => <g key={x}><path d={`M${x - 9} 100h18l5 17h-28Z`} fill="#15120b" stroke="var(--bh-7, #7d7763)" /><circle cx={x} cy="121" r="26" fill={`url(#${id}l)`} opacity=".85" /><circle cx={x} cy="120" r="5" fill="#fff" /></g>)}
    {/* 布景 */}
    <g fill="#0b0905"><path d="M-60 210h540v190H-60Z" /></g>
    <Arch x={164} y={232} w={98} h={166} /><Arch x={34} y={278} w={50} h={120} /><Arch x={326} y={278} w={50} h={120} />
    <g stroke="var(--bh-7, #7d7763)" strokeWidth="1.300" fill="none"><path d="M150 226c10-30 34-34 44-46 6 10 12 14 19 14s13-4 19-14c10 12 34 16 44 46M170 212c14-6 24-6 32 4M224 216c8-10 18-10 32-4" /><path d="M100 236h40v160h-40ZM106 246h28v60h-28ZM106 318h28v68h-28ZM286 236h32v160h-32ZM292 246h20v60h-20ZM292 318h20v68h-20ZM-10 250h30v146h-30ZM-60 236h196M290 236h200M-60 244h160M320 244h160" /><path d="M120 262l10 14-10 14-10-14ZM302 262l8 14-8 14-8-14Z" /></g>
    <rect x="-1700" y="392" width="3800" height="1100" fill={`url(#${id}f)`} />
    <path d={T4Y[0]} fill="var(--bh-green, #7fd321)" /><path d={T4Y[1]} fill="#fffbe0" opacity=".9" /><path d={T4Y[2]} fill="var(--bh-red, #ee2b3d)" opacity=".92" /><path d={T4Y[3]} fill="var(--bh-2, #ffb400)" />
    <path d={GRID4} stroke="#14110a" strokeWidth="5" />
    <path d="M164 392h98l56 170H96Z" fill="#fff" opacity=".2" /><path d="M-60 392h100L-140 700ZM330 392h80l200 300Z" fill="#fff" opacity=".16" />
    <ellipse cx={VX} cy="446" rx="118" ry="22" fill="#14110a" opacity=".5" />
  </>
);
/** 显像管的边：外黄、里绿、压一圈红。盖在最上面，不挡手 */
export const Tube = () => (
  <svg aria-hidden className="bt-tube" viewBox="0 0 390 844" preserveAspectRatio="none">
    <path fillRule="evenodd" d="M-2-2h394v848H-2ZM36 12C140 5 260 5 354 12c16 2 24 11 25 26 6 200 6 560 0 766-1 15-9 24-25 26-94 7-214 7-318 0-16-2-24-11-25-26C5 598 5 238 11 38c1-15 9-24 25-26Z" fill="var(--bt-tube-out, #ffee00)" />
    <path d="M36 12C140 5 260 5 354 12c16 2 24 11 25 26 6 200 6 560 0 766-1 15-9 24-25 26-94 7-214 7-318 0-16-2-24-11-25-26C5 598 5 238 11 38c1-15 9-24 25-26Z" fill="none" stroke="var(--bt-tube-green, #8be01b)" strokeWidth="7" vectorEffect="non-scaling-stroke" />
    <path d="M38 17c102-6 212-6 314 0 14 1 21 9 22 23 6 198 6 566 0 762-1 14-8 22-22 23-102 6-212 6-314 0-14-1-21-9-22-23-6-196-6-564 0-762 1-14 8-22 22-23Z" fill="none" stroke="var(--bt-tube-red, #f0102e)" strokeWidth="3" vectorEffect="non-scaling-stroke" />
  </svg>
);

const drape = (x: number, w: number) => `M${x} -40H${x + w}C${x + w - 4} 90 ${x + w * 0.62} 190 ${x + w * 0.34} 250C${x + w * 0.2} 282 ${x + w * 0.2} 330 ${x + w * 0.24} 394H${x}Z`;
const P5 = ({ id }: { id: string }) => (
  <>
    <defs>
      <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--bh-0, #12020a)" /><stop offset="1" stopColor="var(--bh-1, #7a0612)" /></linearGradient>
      <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--bh-2, #b00a18)" /><stop offset=".24" stopColor="var(--bh-3, #57060e)" /><stop offset="1" stopColor="var(--bh-4, #1d0206)" /></linearGradient>
      <pattern id={`${id}d`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(34)"><circle cx="4.500" cy="4.500" r="2.300" fill="#000" /></pattern>
      <linearGradient id={`${id}m`} x1="0" y1="0" x2="0" y2="1"><stop offset=".1" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" /></linearGradient><mask id={`${id}k`}><rect x="-1700" y="-500" width="3800" height="892" fill={`url(#${id}m)`} /></mask>
    </defs>
    <rect x="-1700" y="-500" width="3800" height="892" fill={`url(#${id}w)`} />
    <g fill="#0a0103"><path d="M150 392V210c0-46 28-78 64-78s64 32 64 78v182ZM62 392V250c0-30 14-50 34-50s34 20 34 50v142ZM298 392V250c0-30 14-50 34-50s34 20 34 50v142Z" opacity=".72" /></g>
    <path d="M214 152c26 4 46 28 46 62v178H168V214c0-34 20-58 46-62Z" fill="var(--bh-2, #b00a18)" opacity=".85" /><path d="M214 152v240M168 262h92" stroke="#0a0103" strokeWidth="5" />
    <rect x="-1700" y="-500" width="3800" height="892" fill={`url(#${id}d)`} mask={`url(#${id}k)`} opacity=".34" />
    {/* 吊灯 */}
    <g fill="#0a0103"><path d="M212-60h4V66h-4ZM176 66h76l-10 14h-56ZM166 82h96l-14 12h-68ZM186 96h56l-28 22Z" /></g><g fill="#ffd9a0"><path d="M178 52l4 14h-8ZM196 46l4 20h-8ZM232 46l4 20h-8ZM250 52l4 14h-8Z" /></g>
    <path d={drape(-30, 150)} fill="var(--bh-5, #c3091b)" /><path d={drape(-30, 150)} fill="none" stroke="#000" strokeWidth="4" /><path d="M0-40C2 80-4 190-14 392M34-40C32 90 14 200 2 392M74-40C66 80 38 180 14 300" stroke="var(--bh-6, #5c0410)" strokeWidth="7" fill="none" />
    <g transform="matrix(-1 0 0 1 428 0)"><path d={drape(-30, 150)} fill="var(--bh-5, #c3091b)" /><path d={drape(-30, 150)} fill="none" stroke="#000" strokeWidth="4" /><path d="M0-40C2 80-4 190-14 392M34-40C32 90 14 200 2 392M74-40C66 80 38 180 14 300" stroke="var(--bh-6, #5c0410)" strokeWidth="7" fill="none" /></g>
    <rect x="-1700" y="392" width="3800" height="1100" fill={`url(#${id}f)`} /><path d={T5} fill="#0a0103" opacity=".82" />
    <path d="M168 392h92l90 300H70Z" fill="#fff" opacity=".07" /><ellipse cx={VX} cy="446" rx="128" ry="24" fill="#000" opacity=".6" />
  </>
);
const Plain = ({ id }: { id: string }) => (
  <>
    <defs><radialGradient id={`${id}g`}><stop offset="0" stopColor="var(--color-primary)" stopOpacity=".5" /><stop offset="1" stopColor="var(--color-primary)" stopOpacity="0" /></radialGradient></defs>
    <rect x="-1700" y="-500" width="3800" height="2000" fill="var(--bt-base, #10121c)" /><rect x={VX - 370} y="-40" width="740" height="760" fill={`url(#${id}g)`} />
    <g className="bt-hall-ring" fill="none" stroke="#fff" opacity=".2"><ellipse cx={VX} cy="446" rx="150" ry="30" strokeWidth="2" /><ellipse cx={VX} cy="446" rx="110" ry="21" /></g>
  </>
);

export const Hall = ({ skin }: { skin: UIChannel }) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), Scene = skin === 'p3' ? P3 : skin === 'p4' ? P4 : skin === 'p5' ? P5 : Plain;
  return <svg aria-hidden className="bt-hall" viewBox="0 0 390 844" preserveAspectRatio="xMidYMid meet" fill="none"><Scene id={`h${id}`} /></svg>;
};
