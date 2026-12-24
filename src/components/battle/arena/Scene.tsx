/**
 * 战场首屏的那张画：塔还没进去，人站在门口。
 *   p3  塔的入口大厅：两排柱子、绿窗、铺着蓝毯的台阶，尽头是一座停在零点的大钟（夜里整厅泛绿）
 *   p4  电视里面：棋盘地、红毯、两边一扇扇亮黄拱窗，走廊尽头的门透着冷光
 *   p5  满月底下的宫殿：红天、黑剪影、网点，人站在屋脊上
 *   其余 一座线描的塔，爬到哪层亮到哪层
 * 门口站着的是这个频道的那件东西（hero/）：蓝蝶往钟那边飞，老电视立在红毯上，短刀把宣告卡钉在屋脊上。
 * 画板 390×400，左右画出去很远，宽屏不露白边。
 */
import { useId } from 'react';
import { Butterfly } from '@/components/hero/Butterfly';
import { Dagger } from '@/components/hero/Dagger';
import { Telly } from '@/components/hero/Telly';
import { starPts } from '@/components/p5r/kit';
import { usePackImage } from '@/themepack/runtime';
import type { UIChannel } from '@/ui/channel';

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ── 蓝 ───────────────────────────────────────────────────────────────────────
const gear = (n: number, R: number, r: number): string => {
  const out: string[] = [];
  for (let k = 0; k < n; k++) for (const [t, d] of [[-0.3, r], [-0.2, R], [0.2, R], [0.3, r]] as const) {
    const a = ((k + t) / n) * Math.PI * 2;
    out.push(`${(Math.sin(a) * d).toFixed(1)} ${(-Math.cos(a) * d).toFixed(1)}`);
  }
  return `M${out.join('L')}Z`;
};
const GEAR = gear(20, 56, 49), GEAR2 = gear(12, 23, 18);
const TICKS = Array.from({ length: 12 }, (_, k) => { const a = (k * Math.PI) / 6, s = Math.sin(a), c = -Math.cos(a); return `M${(s * 33).toFixed(1)} ${(c * 33).toFixed(1)}L${(s * (k % 3 ? 37 : 39)).toFixed(1)} ${(c * (k % 3 ? 37 : 39)).toFixed(1)}`; }).join('');
/** 台阶：越近越宽、越高 */
const STEPS = Array.from({ length: 13 }, (_, i) => { const t = (i / 13) ** 1.35, u = ((i + 1) / 13) ** 1.35; return { y: lerp(156, 272, t), h: lerp(156, 272, u) - lerp(156, 272, t), w: lerp(24, 80, t) }; });
const COLUMNS = [[84, 15, 64, 238], [18, 27, 20, 280], [-92, 40, -40, 330], [-250, 54, -120, 380], [-450, 70, -200, 420]];

const P3 = ({ id }: { id: string }) => (
  <>
    <defs>
      <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ls-0)" /><stop offset="1" stopColor="var(--ls-1)" /></linearGradient>
      <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ls-2)" /><stop offset="1" stopColor="var(--ls-0)" /></linearGradient>
      <linearGradient id={`${id}c`}><stop offset="0" stopColor="var(--ls-4)" /><stop offset=".34" stopColor="var(--ls-3)" /><stop offset="1" stopColor="var(--ls-5)" /></linearGradient>
      <radialGradient id={`${id}g`}><stop offset="0" stopColor="var(--ls-lit)" stopOpacity=".85" /><stop offset=".45" stopColor="var(--ls-lit)" stopOpacity=".3" /><stop offset="1" stopColor="var(--ls-lit)" stopOpacity="0" /></radialGradient>
      <radialGradient id={`${id}s`}><stop offset="0" stopColor="var(--ls-3)" stopOpacity=".9" /><stop offset="1" stopColor="var(--ls-3)" stopOpacity="0" /></radialGradient>
      <pattern id={`${id}p`} width="9" height="13" patternUnits="userSpaceOnUse"><path d="M1 1h7v11H1Z" fill="var(--ls-lit)" /><path d="M1 1h7L1 7Z" fill="#fff" opacity=".3" /></pattern>
    </defs>
    <rect x="-900" y="-300" width="2190" height="572" fill={`url(#${id}w)`} />
    <ellipse cx="195" cy="-14" rx="250" ry="124" fill={`url(#${id}s)`} />
    <path d="M150-60 20 272h110L186-60ZM240-60l130 332H260L204-60Z" fill="var(--ls-3)" opacity=".08" />
    {/* 后墙的窗 */}
    {[[-190, 0, 54, 169], [-66, 26, 54, 143], [46, 78, 36, 91]].map(([x, y, w, h]) => <g key={x} fill={`url(#${id}p)`}><rect x={x} y={y} width={w} height={h} /><rect x={390 - x - w} y={y} width={w} height={h} /></g>)}
    <path d="M-900 238h2190v34H-900Z" fill="var(--ls-0)" opacity=".7" /><path d="M-900 236h2190v3H-900Z" fill="var(--ls-4)" />
    {/* 地：反光的圆台 */}
    <rect x="-900" y="272" width="2190" height="700" fill={`url(#${id}f)`} />
    <g fill="none" stroke="var(--ls-4)" opacity=".55"><path d="M-900 290h2190M-900 316h2190M-900 354h2190M-900 408h2190" /><path d={Array.from({ length: 17 }, (_, i) => `M${195 + (i - 8) * 42} 272L${195 + (i - 8) * 128} 420`).join('')} /></g>
    <g fill="none"><ellipse cx="195" cy="352" rx="262" ry="62" stroke="var(--ls-gold)" strokeWidth="7" /><ellipse cx="195" cy="350" rx="240" ry="54" stroke="var(--ls-3)" strokeWidth="2" opacity=".8" /><ellipse cx="195" cy="348" rx="206" ry="44" stroke="var(--ls-gold)" strokeWidth="2.500" strokeDasharray="22 9" opacity=".8" /></g>
    {/* 钟门 */}
    <circle cx="195" cy="100" r="150" fill={`url(#${id}g)`} />
    <g fill="var(--ls-gold2)"><path d="M126 158V96h11v62ZM253 158V96h11v62ZM120 90h23v8h-23ZM247 90h23v8h-23ZM131 90l-6-22h13ZM259 90l-6-22h13Z" /></g><path d="M112 158h166v8H112Z" fill="var(--ls-gold)" />
    <g transform="translate(195 100)">
      <path d={GEAR} fill="var(--ls-gold)" /><circle r="45" fill="var(--ls-gold2)" /><circle r="42" fill="var(--ls-dial)" /><circle r="42" fill="none" stroke="var(--ls-0)" strokeWidth="1.500" />
      <g className="ls-turn"><path d={GEAR2} fill="none" stroke="var(--ls-gold)" strokeWidth="2.500" /></g>
      <path d={TICKS} stroke="var(--ls-0)" strokeWidth="2.400" strokeLinecap="round" /><path d="M0 6V-21M0 6V-32" stroke="var(--ls-0)" strokeLinecap="round" strokeWidth="4" /><circle r="4" fill="var(--ls-0)" />
      <path d="M0-72 9-58H-9Z" fill="var(--ls-gold)" />
    </g>
    {/* 台阶、蓝毯 */}
    {STEPS.map(({ y, h, w }, i) => <g key={i}><path d={`M${195 - w} ${y}h${w * 2}v${h + 0.6}h${-w * 2}Z`} fill={i % 2 ? 'var(--ls-4)' : 'var(--ls-3)'} opacity=".9" /><path d={`M${195 - w * 0.68} ${y}h${w * 1.36}v${h + 0.6}h${-w * 1.36}Z`} fill={i % 2 ? 'var(--ls-rug)' : 'var(--ls-rug2)'} /></g>)}
    <path d="M171 156l-57 118H98l64-126h9ZM219 156l57 118h16l-64-126h-9Z" fill="var(--ls-3)" /><path d="M171 156l-57 118h-5l57-120ZM219 156l57 118h5l-57-120Z" fill="var(--ls-5)" opacity=".6" />
    <path d="M141 272h108l74 148H67Z" fill="var(--ls-rug)" /><path d="M147 272h96l66 148H81ZM153 272h84l58 148H95Z" fill="none" stroke="var(--ls-rug2)" strokeWidth="2" />
    {/* 柱子 */}
    {COLUMNS.flatMap(([x, w, top, base]) => [x, 390 - x - w].map((cx) => (
      <g key={cx} transform={`translate(${cx} 0)`}><path d={`M0 ${top}h${w}v${base - top}H0Z`} fill={`url(#${id}c)`} /><path d={[0.24, 0.42, 0.6, 0.78].map((k) => `M${(w * k).toFixed(1)} ${top}V${base}`).join('')} stroke="var(--ls-5)" strokeWidth={w * 0.05} opacity=".55" />
        <path d={`M${-w * 0.24} ${top}h${w * 1.48}v${w * 0.26}H${-w * 0.24}ZM${-w * 0.12} ${top + w * 0.26}h${w * 1.24}v${w * 0.16}H${-w * 0.12}ZM${-w * 0.24} ${base}h${w * 1.48}v${w * 0.3}H${-w * 0.24}ZM${-w * 0.12} ${base - w * 0.18}h${w * 1.24}v${w * 0.18}H${-w * 0.12}Z`} fill="var(--ls-4)" /></g>
    )))}
  </>
);

// ── 黄 ───────────────────────────────────────────────────────────────────────
/** 走廊左墙上的一块：x 从 a 到 b，高度取顶棚线到地脚线之间的 p..q */
const wallY = (x: number, t: number) => { const k = (195 - x) / 45; return lerp(110 - 48 * k, 110 + 54 * k, t); };
const pane = (a: number, b: number, p: number, q: number, arch = 0) => `M${a} ${wallY(a, q).toFixed(1)}V${wallY(a, p).toFixed(1)}${arch ? `Q${a} ${wallY(a, p - arch * 0.8).toFixed(1)} ${(a + b) / 2} ${wallY((a + b) / 2, p - arch).toFixed(1)}T${b} ${wallY(b, p).toFixed(1)}` : `L${b} ${wallY(b, p).toFixed(1)}`}V${wallY(b, q).toFixed(1)}Z`;
const BAYS: [number, number][] = [[133, 143], [111, 126], [73, 100], [2, 52], [-128, -36], [-380, -190]];
const DEEP = [1, 1.18, 1.42, 1.76, 2.26, 3.02, 4.3, 6.6];
const CHECK = DEEP.slice(0, -1).flatMap((k, r) => Array.from({ length: 24 }, (_, i) => i - 12).filter((c) => (r + c) & 1).map((c) => { const j = DEEP[r + 1], x = (i: number, d: number) => (195 + i * 15 * d).toFixed(1), y = (d: number) => (110 + 54 * d).toFixed(1); return `M${x(c, k)} ${y(k)}H${x(c + 1, k)}L${x(c + 1, j)} ${y(j)}H${x(c, j)}Z`; })).join('');

const P4 = ({ id }: { id: string }) => (
  <>
    <defs>
      <linearGradient id={`${id}w`}><stop offset="0" stopColor="var(--ls-1)" /><stop offset="1" stopColor="var(--ls-0)" /></linearGradient>
      <linearGradient id={`${id}y`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ls-lit)" /><stop offset="1" stopColor="var(--ls-lit2)" /></linearGradient>
      <radialGradient id={`${id}g`}><stop offset="0" stopColor="#fff" /><stop offset=".22" stopColor="var(--ls-cold)" stopOpacity=".95" /><stop offset="1" stopColor="var(--ls-cold)" stopOpacity="0" /></radialGradient>
      <radialGradient id={`${id}l`}><stop offset="0" stopColor="#fff" /><stop offset=".3" stopColor="var(--ls-lit)" stopOpacity=".8" /><stop offset="1" stopColor="var(--ls-lit)" stopOpacity="0" /></radialGradient>
    </defs>
    <rect x="-900" y="-1100" width="2190" height="2600" fill="var(--ls-0)" />
    {[1, -1].map((d) => (
      <g key={d} transform={d < 0 ? 'matrix(-1 0 0 1 390 0)' : undefined}>
        <path d="M-900-1058 150 62V164L-900 1424Z" fill={`url(#${id}w)`} />
        {BAYS.map(([a, b]) => <g key={a}><path d={pane(a, b, 0.34, 0.86, 0.16)} fill={`url(#${id}y)`} stroke="var(--ls-line)" strokeWidth={(b - a) * 0.07} /><path d={`M${(a + b) / 2} ${wallY((a + b) / 2, 0.19)}V${wallY((a + b) / 2, 0.86)}M${a} ${wallY(a, 0.52)}L${b} ${wallY(b, 0.52)}M${a} ${wallY(a, 0.7)}L${b} ${wallY(b, 0.7)}`} stroke="var(--ls-ink)" strokeWidth={(b - a) * 0.07} /></g>)}
        {[[126, 133], [100, 111], [52, 73], [-36, 2], [-190, -128]].map(([a, b]) => <path key={a} d={pane(a, b, 0, 1)} fill="var(--ls-ink)" />)}
        <path d="M-900-866 150 73v5L-900-790ZM-900 1232 150 153v4L-900 1290Z" fill="var(--ls-line)" opacity=".8" />
      </g>
    ))}
    <path d="M150 62h90L1290-1058H-900Z" fill="var(--ls-ink)" /><path d="M160 62-300-1058M230 62 690-1058M184 62 90-1058M206 62l94-1120" stroke="var(--ls-line)" strokeWidth="1.500" opacity=".5" />
    <path d="M150 164h90l1050 1260H-900Z" fill="var(--ls-tile)" /><path d={CHECK} fill="var(--ls-ink)" />
    <path d="M150 62h90v102h-90Z" fill="var(--ls-ink)" /><path d="M167 164v-58a28 28 0 0 1 56 0v58Z" fill="var(--ls-cold)" /><path d="M174 164v-56a21 21 0 0 1 42 0v56Z" fill="#fff" opacity=".85" /><path d="M195 87v77M174 126h42" stroke="var(--ls-cold)" strokeWidth="2" />
    <path d="M176 164h38l134 262H42Z" fill="var(--ls-rug)" /><path d="M180 164h30l104 262H76Z" fill="var(--ls-rug2)" /><path d="M179 164 68 426M211 164l111 262" stroke="var(--ls-lit)" strokeWidth="2.500" />
    <circle cx="195" cy="124" r="118" fill={`url(#${id}g)`} opacity=".62" />
    <path d="M182 164h26l58 210H124Z" fill="#fff" opacity=".2" />
    {/* 吊灯 */}
    <path d="M194-300h2V28h-2ZM195 20l9 12-9 8-9-8ZM150 44c10 12 26 10 38 0l7-6 7 6c12 10 28 12 38 0-2 16-18 24-34 20l-11 12-11-12c-16 4-32-4-34-20Z" fill="var(--ls-ink)" stroke="var(--ls-line)" strokeWidth="1" />
    {[150, 172, 195, 218, 240].map((x, i) => <circle key={x} cx={x} cy={[38, 46, 34, 46, 38][i]} r="13" fill={`url(#${id}l)`} />)}
  </>
);

// ── 红 ───────────────────────────────────────────────────────────────────────
const FAR = 'M-900 300V236H-120V206h16v-26h12v26h36V168l13-30 13 30v38h40V188h12v18h22v-30l10-26 10 26v30h64v-24h10v24h26V168h-6v-12h7V112l19-52 19 52v44h7v12h-6v38h22v-20h9v20h20V150h-6v-11h7V84l22-64 22 64v55h7v11h-6v56h26v-28h10v28h34v-52l12-28 12 28v52h46v-22h12v22h1000v94Z';
const LIGHTS = 'M208 122h7v12h-7ZM206 176h5v9h-5ZM214 176h5v9h-5ZM274 98h8v15h-8ZM290 98h8v15h-8ZM272 160h6v11h-6ZM284 160h6v11h-6ZM296 160h6v11h-6ZM282 126h8v13h-8ZM378 176h5v10h-5ZM60 190h5v9h-5ZM-70 186h5v9h-5Z';
const P5 = ({ id }: { id: string }) => (
  <>
    <defs>
      <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ls-0)" /><stop offset=".62" stopColor="var(--ls-1)" /><stop offset="1" stopColor="var(--ls-2)" /></linearGradient>
      <pattern id={`${id}d`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><circle cx="4" cy="4" r="2.200" fill="var(--ls-ink)" /></pattern>
      <linearGradient id={`${id}m`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" /><stop offset=".4" stopColor="#fff" stopOpacity="0" /></linearGradient><mask id={`${id}k`}><rect x="-900" y="-200" width="2190" height="600" fill={`url(#${id}m)`} /></mask>
    </defs>
    <rect x="-900" y="-200" width="2190" height="700" fill={`url(#${id}s)`} /><rect x="-900" y="-200" width="2190" height="600" fill={`url(#${id}d)`} mask={`url(#${id}k)`} opacity=".8" />
    <circle cx="112" cy="134" r="112" fill="var(--ls-moon2)" opacity=".28" /><circle cx="112" cy="134" r="98" fill="var(--ls-moon)" />
    <path d="M66 82c14-10 32-6 34 6s-18 20-30 18-14-16-4-24ZM132 150c16-6 34 2 32 16s-24 20-36 10-10-22 4-26ZM58 168c10-4 20 0 20 8s-14 12-22 8-6-12 2-16ZM150 74c8-2 14 2 14 8s-10 8-15 4-5-10 1-12Z" fill="var(--ls-moon2)" />
    <path d="M208 206 420-120h90L262 206ZM60 206-160-120h-50L30 206Z" fill="#fff" opacity=".1" />
    <path d={FAR} fill="var(--ls-ink)" /><path d={LIGHTS} fill="var(--ls-moon)" />
    <path d="M221 60V38l17 5-17 6ZM287 20V-4l19 6-19 7ZM33 138v-18l14 4-14 5Z" fill="var(--ls-ink)" />
    {/* 近处的屋脊 */}
    <path d="M-900 372-60 346 134 286l120 34 176-36 860 40v300H-900Z" fill="var(--ls-paper)" /><path d="M-900 380-60 353 134 293l120 34 176-36 860 40v300H-900Z" fill="var(--ls-ink)" />
    <path d="M134 293 96 420M134 293l70 127M60 316l-46 104M-10 338l-44 82M210 315l60 105M300 318l50 102M360 306l60 114M20 352l110-34 122 34 150-30M-40 386l172-50 132 38 170-34" stroke="var(--ls-soft)" strokeWidth="2" fill="none" />
  </>
);

// ── 自定义 ───────────────────────────────────────────────────────────────────
const P0 = ({ id, climbed }: { id: string; climbed: number }) => (
  <>
    <defs><radialGradient id={`${id}g`}><stop offset="0" stopColor="var(--color-primary)" stopOpacity=".5" /><stop offset="1" stopColor="var(--color-primary)" stopOpacity="0" /></radialGradient></defs>
    <circle cx="195" cy="180" r="210" fill={`url(#${id}g)`} />
    {Array.from({ length: 11 }, (_, i) => { const w = 24 + (10 - i) * 4.6, y = 262 - i * 17, on = i / 11 < climbed; return <path key={i} d={`M${195 - w + (i % 2) * 5} ${y}h${w * 2 - (i % 3) * 4}v-12.5h${-(w * 2 - (i % 3) * 4) + 5}Z`} fill={on ? 'var(--color-primary)' : '#fff'} opacity={on ? 0.9 : 0.12} />; })}
    <path d="M195 57l10 21h-20Z" fill="#fff" opacity=".3" /><ellipse cx="195" cy="266" rx="102" ry="8" fill="none" stroke="#fff" strokeWidth="1.500" opacity=".3" />
  </>
);

/** 主角画在同一张画板上，屏高屏矮都跟着场景一起缩。主题包给了 hero.stand 就站包里的人 */
const Stand = ({ skin }: { skin: 'p3' | 'p4' | 'p5' }) => {
  const own = usePackImage('hero.stand');
  if (own) return <image href={own} {...(skin === 'p5' ? { x: 28, y: 198, width: 164, height: 262 } : { x: 110, y: 239, width: 158, height: 253 })} preserveAspectRatio="xMidYMax meet" />;
  if (skin === 'p3') return <g className="ls-fly"><g><Butterfly x="134" y="172" width="124" height="108" open={[0.72, 1]} halo={9} data-flap="" /></g></g>;
  if (skin === 'p4') return <g className="ls-set"><ellipse cx="197" cy="301" rx="58" ry="8" fill="var(--ls-ink)" opacity=".5" /><g><Telly x="146" y="188" width="102" height="114" ears={[-46, 40]} /></g></g>;
  return (
    <g className="ls-knife">
      <g className="card"><g transform="translate(112 302) rotate(-13)"><path d="M-40-20h82v52h-82Z" fill="#000" /><path d="M-44-25h82v52h-82Z" fill="var(--ls-1)" stroke="#fff" strokeWidth="3.500" /><path d="M-38-19h70v40h-70Z" fill="none" stroke="#000" strokeWidth="1.500" />{[21, 14, 7].map((r, i) => <polygon key={r} points={starPts(0, 1, r, -90)} fill={i % 2 ? '#fff' : '#000'} />)}</g></g>
      <g className="blade"><g transform="rotate(-8 112 303)"><Dagger x="77" y="73" width="70" height="233" halo={15} /></g></g>
    </g>
  );
};

/** climbed：爬了多少，0..1（只有线描的塔看它）。hero：门口要不要站着主角 */
export const Scene = ({ skin, climbed, hero }: { skin: UIChannel; climbed: number; hero?: boolean }) => {
  const id = `ls${useId().replace(/[^a-z0-9]/gi, '')}`;
  return <svg aria-hidden className="ls" viewBox={skin === 'neutral' ? '85 50 220 226' : '0 0 390 400'} preserveAspectRatio="xMidYMax meet" fill="none">{skin === 'p3' ? <P3 id={id} /> : skin === 'p4' ? <P4 id={id} /> : skin === 'p5' ? <P5 id={id} /> : <P0 id={id} climbed={climbed} />}{hero && skin !== 'neutral' && <Stand skin={skin} />}</svg>;
};
