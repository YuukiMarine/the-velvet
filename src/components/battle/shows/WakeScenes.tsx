/**
 * 人格觉醒那一屏的底图，画在 390×844 的画板上半截（下半截留给六句话）。外层的 data-n 是念到第几句，画面跟着往前走：
 *   蓝 —— P3R 开枪那一刻：发光的碎片绕成一圈，劈成两半的面具隔空悬着；第四句起蓝火和玻璃碎片炸开，第五句两半合上、睁眼
 *   黄 —— P4 的「我是影，真我」：青白色的光柱里站着一个黄眼睛的高大影子，牌从天上落下来；第五句它的眼睛变白、背后的光轮亮起来，第六句牌碎成光
 *   红 —— P5 的觉醒：被锁链捆住的面具；第三句锁链崩开，第四句烧起蓝火，第五句睁开黄眼睛
 *   自定义 —— 往上飘的光点
 * 生成要等多久说不准，所以每一段停下来都是能一直循环的画面，只动 transform 和 opacity。
 */
import { type CSSProperties } from 'react';
import { CardReverse } from '@/components/SuitCard';

const FULL = { x: -1500, y: -900, width: 3400, height: 2700 };
const at = (i: number) => ({ '--i': i }) as CSSProperties;
/** 固定的伪随机：每次画出来都一样 */
const rnd = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
/** 一片碎玻璃：中心、大小、朝向 */
const shard = (x: number, y: number, s: number, rot: number, r: () => number) => {
  const n = 3 + Math.floor(r() * 2);
  return `M${Array.from({ length: n }, (_, i) => { const a = (i / n) * 6.283 + r() * 0.8 + rot, q = s * (0.55 + r() * 0.65); return `${(x + Math.cos(a) * q * 0.6).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; }).join('L')}Z`;
};

/** 一团火，画在 100×160 的格子里，根在底边正中 */
const FIRE = ['M50 160C14 160 0 134 6 108 10 88 24 80 22 56 34 66 38 76 38 88 48 70 46 38 34 8 62 24 76 54 72 84 78 78 82 70 82 60 96 82 104 108 94 132 88 150 72 160 50 160Z', 'M50 160C24 160 14 142 18 122 21 106 32 102 32 84 42 92 44 100 44 108 52 96 52 72 46 52 66 66 72 88 68 108 74 104 76 100 78 92 88 110 90 126 82 140 76 154 66 160 50 160Z', 'M50 160C34 160 28 148 30 136 32 126 40 122 40 112 48 118 48 124 50 128 56 120 56 108 52 96 66 108 70 122 66 132 70 148 62 160 50 160Z'];
const Fire = ({ x, y, w, h, i = 0 }: { x: number; y: number; w: number; h: number; i?: number }) => (
  <g transform={`translate(${x - w / 2} ${y - h}) scale(${w / 100} ${h / 160})`}><g className="wk-fire" style={at(i)}>{FIRE.map((d, k) => <path key={k} className={`f${k}`} d={d} />)}</g></g>
);

// ── 蓝 ──────────────────────────────────────────────────────────────────────

const R3 = rnd(17);
const FLAKES = Array.from({ length: 46 }, (_, i) => { const a = (i / 46) * 6.283 + R3() * 0.09, r = 152 + R3() * 34; return shard(Math.cos(a) * r, Math.sin(a) * r, 6 + R3() * 11, a, R3); });
const MOTES = Array.from({ length: 26 }, (_, i) => { const a = (i / 26) * 6.283 + R3() * 0.2, r = 118 + R3() * 16; return shard(Math.cos(a) * r, Math.sin(a) * r, 2.5 + R3() * 4, a, R3); });
const GLASS = [[26, 84, 58, 0.3], [92, 30, 44, 1.2], [306, 40, 50, 2], [372, 104, 60, 0.7], [-22, 210, 66, 1.6], [420, 232, 64, 2.4], [18, 336, 52, 0.9], [366, 346, 58, 1.9], [74, 176, 24, 0.4], [322, 180, 28, 1.1], [110, 330, 26, 2.2], [292, 322, 22, 0.2], [196, 18, 30, 1.5], [-80, 60, 90, 0.5], [470, 60, 90, 1.7]].map(([x, y, s, q]) => shard(x, y, s, q, R3));
const STREAKS = [[60, 0.16], [104, 0.3], [150, 0.18], [320, 0.24], [364, 0.34], [408, 0.2]] as const;

const Half = ({ dark = false }) => (
  <g className={`wk3-half ${dark ? 'r' : 'l'}`}>
    <g transform={dark ? 'translate(200 0) scale(-1 1)' : undefined}>
      <path className="rim" d="M100 6C54 6 26 42 24 92 22 146 52 200 100 212l-6-30 8-22-10-26 9-28-10-30 9-34Z" /><path className="skin" d="M100 6C54 6 26 42 24 92 22 146 52 200 100 212l-6-30 8-22-10-26 9-28-10-30 9-34Z" />
      <path className="cheek" d="M24 92C22 146 52 200 100 212l-3-15C62 184 42 142 44 98 45 62 60 34 88 18 50 22 26 52 24 92Z" />
      <path className="hole" d="M36 98C48 80 74 78 88 95 80 113 52 116 36 98ZM38 72C52 58 74 57 90 68 72 63 54 64 38 72ZM95 172C82 172 74 175 66 170 74 163 86 161 97 164Z" /><path className="hole" d="M56 122l5 9-4 26-5-26Z" />
      <path className="eye" d="M46 98C54 88 72 87 80 95 74 105 56 107 46 98Z" />
    </g>
  </g>
);
export const WakeP3 = () => (
  <svg aria-hidden className="ch-art wk3" viewBox="0 0 390 844">
    <defs>
      <radialGradient id="wk3-b" gradientUnits="userSpaceOnUse" cx="195" cy="232" r="430"><stop offset="0" className="b0" /><stop offset=".34" className="b1" /><stop offset=".72" className="b2" /><stop offset="1" className="b3" /></radialGradient>
      <linearGradient id="wk3-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" className="g0" /><stop offset=".5" className="g1" /><stop offset="1" className="g2" /></linearGradient>
    </defs>
    <rect {...FULL} fill="url(#wk3-b)" />
    <g className="wk3-streak">{STREAKS.map(([y, o], i) => <path key={y} d={`M-900 ${y + (y > 232 ? 90 : -90)}Q195 ${y + (y > 232 ? -24 : 24)} 1300 ${y + (y > 232 ? 90 : -90)}`} opacity={o} strokeWidth={2 + (i % 3) * 3} />)}</g>
    <g className="wk3-glass">{GLASS.map((d, i) => <path key={i} style={at(i)} className={i % 4 === 1 ? 'white' : ''} d={d} fill="url(#wk3-g)" />)}</g>
    <circle className="wk3-halo" cx="195" cy="232" r="136" />
    <g transform="translate(195 232) rotate(-7) scale(1 .76)"><g className="wk3-ring">{FLAKES.map((d, i) => <path key={i} d={d} />)}</g><g className="wk3-ring in">{MOTES.map((d, i) => <path key={i} d={d} />)}</g></g>
    <g className="wk-fires"><Fire x={128} y={392} w={92} h={120} i={1} /><Fire x={264} y={392} w={96} h={132} i={2} /><Fire x={196} y={402} w={150} h={158} /></g>
    <g transform="translate(112 142) scale(.83)"><Half /><Half dark /></g>
    <circle className="wk3-snap" cx="195" cy="232" r="150" />
    <path className="bar" d="M-1500-900H1900V14Q195 50-1500 14Z" />
  </svg>
);

// ── 黄 ──────────────────────────────────────────────────────────────────────

const BEAMS = [[-60, 90, 0.5], [16, 46, 0.7], [70, 74, 0.9], [134, 40, 0.6], [196, 120, 1], [262, 44, 0.65], [318, 80, 0.85], [384, 50, 0.6], [452, 90, 0.5]] as const;
/** 披着长斗篷的高大影子：帽兜、立领、护肩、裂成一条条的下摆 */
const CLOAK = 'M150 162C118 168 94 186 82 216 64 262 72 330 36 414L76 396 90 424 120 398 146 428 172 400 195 430 218 400 244 428 270 398 300 424 314 396 354 414C318 330 326 262 308 216 296 186 272 168 240 162Z';
const HOOD = 'M195 52C164 56 152 84 153 114 154 138 160 150 148 168L195 190 242 168C230 150 236 138 237 114 238 84 226 56 195 52Z';
const TRIM = 'M152 178 122 112 176 160ZM238 178l30-66-54 48ZM84 218C56 206 46 182 54 154c18 14 42 20 68 14ZM306 218c28-12 38-36 30-64-18 14-42 20-68 14Z';
const VISOR = 'M195 82C176 82 169 98 170 118 171 138 182 154 195 162 208 154 219 138 220 118 221 98 214 82 195 82Z';
const HALO = Array.from({ length: 16 }, (_, i) => `M0-${i % 4 ? 96 : 108}L4-84H-4Z`);
const R4 = rnd(29);
const BITS = Array.from({ length: 18 }, (_, i) => { const a = (i / 18) * 6.283, r = 70 + R4() * 130; return shard(195 + Math.cos(a) * r, 262 + Math.sin(a) * r * 0.9, 8 + R4() * 14, a, R4); });

export const WakeP4 = () => (
  <>
    <svg aria-hidden className="ch-art wk4" viewBox="0 0 390 844">
      <defs>
        <linearGradient id="wk4-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="b0" /><stop offset=".5" className="b1" /><stop offset="1" className="b0" /></linearGradient>
        <linearGradient id="wk4-e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="b1" stopOpacity="0" /><stop offset="1" className="b1" /></linearGradient>
        <linearGradient id="wk4-h"><stop offset="0" className="c1" stopOpacity="0" /><stop offset=".5" className="c0" /><stop offset="1" className="c1" stopOpacity="0" /></linearGradient>
        <radialGradient id="wk4-f"><stop offset="0" className="c0" stopOpacity=".95" /><stop offset=".4" className="c1" stopOpacity=".6" /><stop offset="1" className="c1" stopOpacity="0" /></radialGradient>
      </defs>
      <rect {...FULL} fill="url(#wk4-b)" />
      <g>{BEAMS.map(([x, w, o], i) => <g key={x} opacity={o}><rect className="wk4-beam" style={at(i)} x={x - w / 2} y={-900} width={w} height={1330} fill="url(#wk4-h)" /></g>)}</g>
      <rect x="-1500" y="330" width="3400" height="101" fill="url(#wk4-e)" />
      <ellipse cx="195" cy="420" rx="330" ry="66" fill="url(#wk4-f)" />
      <g className="wk4-giant">
        <g transform="translate(195 116)"><g className="wk4-halo"><circle r="80" /><circle r="70" />{HALO.map((d, i) => <path key={i} d={d} transform={`rotate(${i * 22.5})`} />)}</g></g>
        <path className="rim" d={CLOAK + TRIM + HOOD} /><path className="body" d={CLOAK} /><path className="fold" d="M150 200C130 268 132 340 122 396l24 30 26-28 23 30 23-30 26 28 24-30c-10-56-8-128-28-196l-45 30Z" /><path className="seam" d="M112 214C100 280 102 340 92 420M278 214c12 66 10 126 20 206M195 232v194M168 224c-10 60-6 120-20 200M222 224c10 60 6 120 20 200" />
        <path className="body" d={TRIM + HOOD} /><path className="visor" d={VISOR} /><path className="body" d="M195 82v80C208 154 219 138 220 118 221 98 214 82 195 82Z" opacity=".5" /><path className="eyes" d="M176 114l15 8-3 7-11-6ZM214 114l-15 8 3 7 11-6Z" />
      </g>
      <g className="wk-fires"><Fire x={86} y={430} w={104} h={150} i={1} /><Fire x={306} y={430} w={108} h={164} i={2} /></g>
      <g className="wk4-bits">{BITS.map((d, i) => <path key={i} style={at(i)} d={d} />)}</g>
    </svg>
    <span aria-hidden className="wk4-card"><i><CardReverse /></i></span>
    <i aria-hidden className="wk4-pop" />
  </>
);

// ── 红 ──────────────────────────────────────────────────────────────────────

/** 一截锁链：从 (x,y) 起往右 n 节，每节 26 */
const links = (n: number) => Array.from({ length: n }, (_, i) => (i % 2 ? `M${i * 26 - 5} 0h36` : `M${i * 26 + 4}-8h18a8 8 0 0 1 0 16H${i * 26 + 4}a8 8 0 0 1 0-16Z`)).join('');
const Chain = ({ x, y, rot, n, i }: { x: number; y: number; rot: number; n: number; i: number }) => <g transform={`translate(${x} ${y}) rotate(${rot})`}><g className="wk5-chain" style={at(i)}><path className="o" d={links(n)} /><path className="n" d={links(n)} /></g></g>;
const DOMINO = 'M200 74C172 52 126 42 76 40 44 38 18 26 0 6 0 58 6 110 34 146 58 178 104 184 140 168 168 156 184 132 200 132 216 132 232 156 260 168 296 184 342 178 366 146 394 110 400 58 400 6 382 26 356 38 324 40 274 42 228 52 200 74Z';
const PLUME = 'M34 44C-8 24-30-26-26-84-8-58 10-44 30-38 18-74 26-118 56-150 58-112 74-86 98-70 100-108 122-140 160-160 150-122 160-92 182-66L200-20 218-66C240-92 250-122 240-160 278-140 300-108 302-70 326-86 342-112 344-150 374-118 382-74 370-38 390-44 408-58 426-84 430-26 408 24 366 44L200 96Z';
export const WakeP5 = () => (
  <svg aria-hidden className="ch-art wk5" viewBox="0 0 390 844">
    <defs>
      <radialGradient id="wk5-b" gradientUnits="userSpaceOnUse" cx="195" cy="230" r="460"><stop offset="0" className="b0" /><stop offset=".5" className="b1" /><stop offset="1" className="b2" /></radialGradient>
      <pattern id="wk5-d" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="5" cy="5" r="2.200" className="dot" /></pattern>
    </defs>
    <rect {...FULL} fill="url(#wk5-b)" /><rect {...FULL} fill="url(#wk5-d)" opacity=".35" />
    <g className="wk-fires"><Fire x={10} y={440} w={170} h={330} i={1} /><Fire x={382} y={440} w={176} h={350} i={2} /><Fire x={110} y={450} w={120} h={190} i={3} /><Fire x={286} y={450} w={124} h={180} i={4} /></g>
    <g className="wk5-mask">
      <g transform="translate(27 176) scale(.84)">
        <g className="wk5-plume"><path className="p0" d={PLUME} /><path className="p1" d={PLUME} transform="translate(200 40) scale(.78 .74) translate(-200 -40)" /></g>
        <path className="rim" d={DOMINO} /><path className="face" d={DOMINO} /><path className="lit" d="M200 74C172 52 126 42 76 40 44 38 18 26 0 6c0 24 1 48 6 70 40 4 98 2 144 22 22 10 36 12 50 4 14 8 28 6 50-4 46-20 104-18 144-22 5-22 6-46 6-70-18 20-44 32-76 34-50 2-96 12-124 34Z" />
        <g className="sock"><path d="M62 92C94 72 140 78 168 114 140 140 86 140 62 92ZM338 92C306 72 260 78 232 114 260 140 314 140 338 92Z" /></g>
        <g className="wk5-eyes"><path className="ball" d="M72 95C98 82 136 86 160 112 136 130 90 130 72 95ZM328 95C302 82 264 86 240 112 264 130 310 130 328 95Z" /><g className="iris"><circle cx="122" cy="105" r="15" /><circle cx="278" cy="105" r="15" /></g><g className="dot"><circle cx="122" cy="105" r="6" /><circle cx="278" cy="105" r="6" /></g></g>
      </g>
    </g>
    <g><Chain x={-60} y={92} rot={27} n={11} i={0} /><Chain x={196} y={222} rot={27} n={11} i={1} /><Chain x={450} y={106} rot={152} n={11} i={2} /><Chain x={196} y={241} rot={152} n={11} i={3} /></g>
    <path className="bar" d="M-1500-900H1900V-20L420 12 404 26 150 8 132 20-1500 60Z" />
  </svg>
);

// ── 自定义 ──────────────────────────────────────────────────────────────────

const DUST = Array.from({ length: 28 }, (_, i) => ({ x: (i * 61) % 100, s: 2 + (i % 4), t: 5 + (i % 5), d: -((i * 1.7) % 8), w: ((i * 37) % 80) - 40 }));
export const WakePlain = () => (
  <div aria-hidden className="wk0">{DUST.map((p, i) => <i key={i} style={{ left: `${p.x}%`, width: p.s, height: p.s, animationDuration: `${p.t}s`, animationDelay: `${p.d}s`, '--w': `${p.w}px` } as CSSProperties} />)}</div>
);
