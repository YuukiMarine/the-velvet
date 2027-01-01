/**
 * 影子现身那一屏的底图，都画在 390×844 的画板上（进出场的动作在 warn.css）：
 *   蓝 —— P3R 满月那夜：一轮黄绿色的大月亮，黑色的手举着刀从底下伸上来，当中托起一张面具，额头上刻着它的等级；上下两道宽银幕黑边
 *   黄 —— P4R 的电视堆：一座旧电视垒成的山，屏幕里是一圈圈的红；它就在正中间那一台里
 *   红 —— P5 的凝视：黑白网点的一只眼，红虹膜，白色速度线往外炸；它站在瞳孔里
 *   自定义 —— 扫描线
 */
import { useId, type CSSProperties } from 'react';
import { starPts } from '@/components/p5r/kit';
import type { AttributeId } from '@/types';
import { Foe } from '../stage/Foe';

const FULL = { x: -1500, y: -900, width: 3400, height: 2700 };
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const at = (i: number) => ({ '--i': i }) as CSSProperties;
export interface WarnSceneProps { level: number; weak?: AttributeId }

// ── 蓝 ──────────────────────────────────────────────────────────────────────

/** 一条胳膊：路径、手在哪、刀往哪边歪、多长 */
const ARMS: Array<[string, number, number, number, number, number]> = [
  ['M-52 900C-40 780-96 700-78 610', -78, 602, -50, 230, 30],
  ['M452 900C440 780 494 700 472 604', 472, 596, 52, 230, 30],
  ['M18 930C32 780-26 690 14 566', 14, 558, -27, 286, 31],
  ['M378 930C364 780 424 690 380 556', 380, 548, 29, 296, 32],
  ['M92 940C88 800 40 730 74 640', 74, 632, -13, 300, 27],
  ['M306 940C312 800 356 720 322 634', 322, 626, 14, 310, 28],
];
const Arm = ({ d, x, y, rot, len, w, i }: { d: string; x: number; y: number; rot: number; len: number; w: number; i: number }) => (
  <g className="wr3-arm" style={at(i)}>
    <g transform={`translate(${x} ${y}) rotate(${rot})`}>
      <path className="ink" d={`M-7 8-9-${len - 34} 0-${len} 9-${len - 34} 7 8Z`} /><path className="edge" d={`M0-${len} 9-${len - 34} 7 8H2Z`} /><path className="ink" d="M-20-22c12-7 28-7 40 0v9c-12-6-28-6-40 0Z" />
    </g>
    <path className="rim" d={d} strokeWidth={w + 5} /><path className="arm" d={d} strokeWidth={w} />
    <path className="hand" transform={`translate(${x} ${y}) rotate(${rot})`} d="M-19 16c-7-16-4-34 8-38 5-6 15-6 19-1 9-1 14 7 13 14 6 10 1 24-9 32Z" />
  </g>
);
const CLOUDS = ['M-80 640c30-50 84-52 104-20 26-34 80-24 84 14 34-10 66 14 60 46H-80Z', 'M470 610c-24-46-76-52-100-20-24-30-76-22-82 16-36-6-62 20-54 50h236Z', 'M-60 470c18-30 56-32 72-10 20-20 52-10 54 14 20-4 36 10 32 28H-60Z', 'M452 446c-16-28-52-32-70-10-18-18-50-8-50 14-22-4-38 12-32 28h152Z'];

export const WarnP3 = ({ level }: WarnSceneProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  return (
    <svg aria-hidden className="ch-art wr3" viewBox="0 0 390 844">
      <defs>
        <radialGradient id={`${id}m`} cx=".46" cy=".4" r=".62"><stop offset="0" className="m0" /><stop offset=".6" className="m1" /><stop offset="1" className="m2" /></radialGradient>
        <radialGradient id={`${id}h`}><stop offset=".5" className="m1" stopOpacity=".6" /><stop offset="1" className="m1" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="s0" /><stop offset=".55" className="s1" /><stop offset="1" className="s0" /></linearGradient>
        <linearGradient id={`${id}f`}><stop offset="0" className="m0" stopOpacity="0" /><stop offset=".5" stopColor="#fff" /><stop offset="1" className="m0" stopOpacity="0" /></linearGradient>
      </defs>
      <rect {...FULL} fill={`url(#${id}s)`} />
      <g className="wr3-moon">
        <circle cx="195" cy="318" r="330" fill={`url(#${id}h)`} /><circle cx="195" cy="318" r="226" fill={`url(#${id}m)`} />
        <g className="spot"><ellipse cx="96" cy="232" rx="44" ry="30" /><ellipse cx="258" cy="190" rx="56" ry="26" /><ellipse cx="316" cy="330" rx="38" ry="52" /><ellipse cx="128" cy="396" rx="60" ry="34" /><ellipse cx="196" cy="270" rx="24" ry="18" /><ellipse cx="60" cy="330" rx="22" ry="30" /></g>
      </g>
      <g className="wr3-cloud">{CLOUDS.map((d, i) => <path key={i} className={i < 2 ? 'near' : 'far'} d={d} />)}</g>
      <path className="ink" d="M-1500 1800V716H-60V690H-6v26h38v-44h64v52h210v-60h48v34h66v-30h1476v1116Z" />
      {ARMS.map(([d, x, y, rot, len, w], i) => <Arm key={i} {...{ d, x, y, rot, len, w, i }} />)}
      <g className="wr3-face">
        <path className="rim" d="M196 930C188 830 210 760 194 650" strokeWidth="47" /><path className="arm" d="M196 930C188 830 210 760 194 650" strokeWidth="42" />
        <path className="edge" d="M196 262c62 0 88 58 86 132-2 92-42 186-86 190-44-4-84-98-86-190-2-74 24-132 86-132Z" /><path className="face" d="M194 262c60 0 84 58 82 132-2 92-40 186-82 190-44-4-84-98-86-190-2-74 24-132 86-132Z" />
        <path className="shade" d="M194 262c60 0 84 58 82 132-2 92-40 186-82 190V430l-15 52 15 6Z" />
        <path className="hole" d="M124 398c12-20 38-22 50-2 2 24-10 38-26 38s-26-14-24-36ZM214 396c12-20 38-18 48 2 2 22-8 36-24 36s-26-14-24-38Z" /><path className="hole" d="M118 372c16-16 40-18 58-4-20-4-40-2-58 4ZM212 368c18-14 40-12 56 4-18-6-36-8-56-4Z" />
        <path className="lip" d="M166 528c10-9 20-12 28-8 8-4 18-1 28 8-16 14-40 14-56 0Z" /><path className="hole" d="M160 528c22-3 46-3 68 0-22 4-46 4-68 0Z" />
        <text className="num" x="194" y="336" textAnchor="middle">{ROMAN[level] ?? level}</text>
        <path className="hand" d="M148 606c-3-18 8-30 20-28 6-10 22-11 28-2 12-6 26 2 27 14 14 2 20 16 14 28l-14 40h-60Z" /><path className="rimline" d="M168 578c-5 10-5 20-1 30M196 576c-3 11-3 22 1 32M223 590c-3 8-3 16 0 24" />
      </g>
      <g className="wr3-flare" fill={`url(#${id}f)`}><path d="M-160 448 195 445 550 448 195 451Z" /><path d="M-60 372 250 370 560 372 250 374Z" /></g>
      <path className="bar" d="M-1500-900H1900V52Q195 86-1500 52Z" /><path className="bar b" d="M-1500 1800H1900V792Q195 758-1500 792Z" />
    </svg>
  );
};

// ── 黄 ──────────────────────────────────────────────────────────────────────

/** x、y 是左上角，w 是宽；从后往前画 */
const SETS: Array<[number, number, number, number]> = [
  [148, 34, 112, 9], [54, 86, 118, -13], [226, 92, 120, 12], [-40, 158, 132, -20], [316, 170, 130, 18],
  [-66, 292, 146, -9], [318, 304, 150, 11], [-44, 446, 160, 7], [292, 462, 162, -9], [-70, 604, 190, -8], [92, 640, 200, 4], [276, 622, 190, 12],
];
const RINGS = [33, 26, 19, 12, 5.5];
/** 一台旧电视，画在 100×82 的格子里：外壳、屏幕那个洞、旋钮 */
export const CASE = 'M6 0h88c4 0 6 2 6 6v70c0 4-2 6-6 6H6c-4 0-6-2-6-6V6c0-4 2-6 6-6Z';
export const HOLE = 'M13 7h54c5 0 7 2 7 7 1.500 18 1.500 36 0 54 0 5-2 7-7 7-18 1.500-36 1.500-54 0-5 0-7-2-7-7-1.500-18-1.500-36 0-54 0-5 2-7 7-7Z';
const Screen = () => <svg x="4" y="5" width="72" height="72" viewBox="4 5 72 72"><rect className="glow" x="0" y="0" width="80" height="84" /><g className="wr4-rings">{RINGS.map((r, i) => <ellipse key={r} className={i % 2 ? 'lit' : 'dim'} cx="40" cy="41" rx={r * 1.16} ry={r} />)}</g></svg>;
export const Knobs = () => <><g className="knob"><circle cx="87" cy="17" r="5.500" /><circle cx="87" cy="32" r="4.200" /></g><path className="vent" d="M81 46h12M81 52h12M81 58h12M81 64h12" /></>;

export const WarnP4 = ({ level, weak }: WarnSceneProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  return (
    <div className="wr4">
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs><radialGradient id={id} cx=".5" cy=".42" r=".6"><stop offset="0" className="b0" /><stop offset="1" className="b1" /></radialGradient></defs>
        <rect {...FULL} fill={`url(#${id})`} />
        <g className="far">{[[-330, 300, 200, -12], [-200, 420, 200, 8], [-360, 560, 230, 10], [480, 320, 200, 14], [450, 470, 220, -8], [600, 580, 230, 6]].map(([x, y, w, rot], i) => <g key={i} transform={`translate(${x} ${y}) rotate(${rot}) scale(${w / 100})`}><path className="set" d={CASE} /><Screen /></g>)}</g>
        {SETS.map(([x, y, w, rot], i) => (
          <g key={i} className="wr4-set" style={at(i)}><g transform={`translate(${x} ${y}) rotate(${rot} ${w / 2} ${w * 0.4}) scale(${w / 100})`}>
            {i % 3 === 0 && <path className="ant" d="M46 2 22-34M52 2 82-30" />}
            <path className="set" d={CASE} /><Screen /><path className="set" fillRule="evenodd" d={CASE + HOLE} /><Knobs /><path className="line" d={CASE} />
          </g></g>
        ))}
      </svg>
      <div className="wr4-main">
        <span className="scr"><i /><Foe level={level} weak={weak} size={236} glitch={2} /><i className="scan" /></span>
        <svg aria-hidden viewBox="0 0 100 82"><path className="set" fillRule="evenodd" d={CASE + HOLE} /><Knobs /><path className="line" d={`${CASE}${HOLE}`} /></svg>
      </div>
    </div>
  );
};

// ── 红 ──────────────────────────────────────────────────────────────────────

const LINES = Array.from({ length: 46 }, (_, i) => {
  const a = (i / 46) * Math.PI * 2 + Math.sin(i * 7.3) * 0.05, n = Math.abs(Math.sin(i * 12.9)), r = 170 + n * 110, w = 0.008 + n * 0.012;
  const p = (q: number, d: number) => `${(195 + Math.cos(a + d) * q).toFixed(1)} ${(398 + Math.sin(a + d) * q).toFixed(1)}`;
  return `M${p(r, 0)}L${p(1500, -w)} ${p(1500, w)}Z`;
}).join('');

export const WarnP5 = ({ level, weak }: WarnSceneProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  return (
    <div className="wr5">
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs>
          <pattern id={`${id}a`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="4.500" cy="4.500" r="3.100" fill="#0a0a0a" /></pattern>
          <pattern id={`${id}b`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="4.500" cy="4.500" r="1.700" fill="#0a0a0a" /></pattern>
          <pattern id={`${id}c`} width="11" height="11" patternUnits="userSpaceOnUse"><circle cx="5.500" cy="5.500" r="3" fill="#2a0004" /></pattern>
          <clipPath id={`${id}e`}><path d="M-96 408C40 236 330 222 494 384 352 560 70 584-96 408Z" /></clipPath>
        </defs>
        <rect {...FULL} fill="#8d8d8f" /><rect {...FULL} fill={`url(#${id}a)`} />
        <path d="M-1500 520H-420C-60 140 420 90 820 330H1900V-900H-1500Z" fill="#c9c9cb" /><path d="M-1500 520H-420C-60 140 420 90 820 330H1900V-900H-1500Z" fill={`url(#${id}b)`} />
        <path d="M-1500 620H-300C20 740 380 720 700 520H1900V1800H-1500Z" fill="#b8b8ba" opacity=".75" /><path d="M-1500 620H-300C20 740 380 720 700 520H1900V1800H-1500Z" fill={`url(#${id}b)`} />
        <g className="wr5-eye">
          <path d="M-96 408C40 236 330 222 494 384 352 560 70 584-96 408Z" fill="#ececec" />
          <g clipPath={`url(#${id}e)`}>
            <path d="M-96 408C40 236 330 222 494 384 380 318 60 300-96 408Z" fill={`url(#${id}a)`} opacity=".8" />
            <g className="wr5-iris"><circle cx="195" cy="398" r="152" fill="#0a0a0a" /><circle cx="195" cy="398" r="142" fill="var(--wr5-red)" /><circle cx="195" cy="398" r="142" fill={`url(#${id}c)`} /><circle cx="195" cy="398" r="104" fill="none" stroke="#0a0a0a" strokeWidth="9" /><circle className="pupil" cx="195" cy="398" r="84" fill="#050505" /><path d="M246 300c22 8 40 26 46 48-16-10-36-16-52-16Z" fill="#fff" /></g>
          </g>
          <path d="M-130 424C40 204 340 190 536 382 384 268 50 260-130 424Z" fill="#0a0a0a" /><path d="M-96 408C70 584 352 560 494 384 356 588 60 612-96 408Z" fill="#0a0a0a" />
          <path d="M-60 300C70 170 330 150 470 268 330 180 90 196-60 300ZM40 636c110 40 230 30 320-26-86 70-222 86-320 26Z" fill="#0a0a0a" />
        </g>
        <path className="wr5-rays ch-clip" data-tilt="" d={LINES} fill="#fff" />
      </svg>
      <span className="wr5-foe"><Foe level={level} weak={weak} size={190} glitch={2} /></span>
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <path d="M-1500-900H1900V40L560 14 552 26 230 62 224 50-1500 190ZM-1500 1800H1900V690L420 742 412 730 90 786 84 800-1500 900Z" fill="#0a0a0a" />
        <polygon points={starPts(352, 58, 30, 12)} fill="var(--wr5-red)" stroke="#fff" strokeWidth="4" /><polygon points={starPts(30, 802, 38, -20)} fill="var(--wr5-red)" stroke="#fff" strokeWidth="4" />
      </svg>
    </div>
  );
};

// ── 自定义 ──────────────────────────────────────────────────────────────────

export const WarnPlain = () => <div aria-hidden className="wr0"><i className="scan" /><b /><b /><b /><b /></div>;
