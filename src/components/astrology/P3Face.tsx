/**
 * 蓝频道的程序化卡面：56 张小牌，和作者那套水下大牌配成一副（12-26 作者定；以前是一张深紫金框的通用卡）。
 * 照着大牌来的几样：海面透光、斜插下来的暗柱、断成几截的圆环、窄长的白色大数字带一道青影，右下角斜着的牌名压一条黑杠和一枚粉三角。
 * 数字牌是几点就摆几件花色；侍从、骑士、王后、国王各戴各的，底下托着花色。大牌的图没载出来时也用它兜底。
 * 颜色都是变量：自定义皮肤跟主题色走（index.css 的 --tf-*），粉皮用的是同一套蓝色大牌，小牌也保持蓝。
 */
import type { ReactNode } from 'react';
import { useSvgId } from '@/ui/svgId';
import { MarkAt } from '@/ui/Mark';
import { emOf } from '@/components/cheer/fit';
import type { TarotFaceProps } from './TarotFaces';

const C = {
  top: 'var(--tf-top, #0ab4ff)', mid: 'var(--tf-mid, #0074f2)', low: 'var(--tf-low, #0022b4)', foam: 'var(--tf-foam, #7ff0ff)', cy: 'var(--tf-cy, #0cd4ff)', navy: 'var(--tf-navy, #061460)', deep: 'var(--tf-deep, #0a2fd0)', w: '#fdfeff', hot: 'var(--tf-hot, #ff5f6f)',
};

// ── 大数字：和大牌一样是直杠拼的，不用字体 ─────────────────────────────────────
const GLYPH: Record<string, [w: number, d: string]> = {
  I: [21, 'M0 0H21V100H0Z'], V: [62, 'M0 0H21L31 60 41 0H62L42 100H20Z'], X: [62, 'M0 0H22L31 31 40 0H62L43 50 62 100H40L31 69 22 100H0L19 50Z'],
  P: [62, 'M0 0H40L62 18V46L40 64H21V100H0ZM21 19V45H36L41 40V24L36 19Z'], N: [64, 'M0 0H21L43 52V0H64V100H43L21 48V100H0Z'],
  Q: [66, 'M17 0H49L66 17V80L76 94 60 106 50 100H17L0 83V17ZM27 20 21 26V74L27 80H39L45 74V26L39 20Z'], K: [66, 'M0 0H21V38L42 0H66L43 45 68 100H45L29 62 21 74V100H0Z'],
  0: [62, 'M17 0H45L62 17V83L45 100H17L0 83V17ZM27 20 21 26V74L27 80H35L41 74V26L35 20Z'],
};
const roman = (n: number): string => ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n] ?? '';
const Numeral = ({ text }: { text: string }) => {
  let x = 0; const set = [...text].map((ch) => { const g = GLYPH[ch] ?? GLYPH.I, at = x; x += g[0] + 6; return { d: g[1], at }; });
  const w = x - 6, k = Math.min(0.92, 84 / w), h = Math.min(0.96, Math.max(0.78, k * 1.35));
  const word = (dx: number, dy: number, fill: string) => <g transform={`translate(${dx} ${dy})`}>{set.map((g, i) => <path key={i} d={g.d} transform={`translate(${g.at} 0)`} fill={fill} fillRule="evenodd" />)}</g>;
  return <g transform={`translate(22 34) skewY(-13) skewX(-9) scale(${k.toFixed(3)} ${h.toFixed(3)})`}>{word(5 / k, 3, C.cy)}{word(0, 0, C.w)}</g>;
};

// ── 花色：画在 100×100 的格子里，中心在 0,0 ─────────────────────────────────────
type Suit = 'wands' | 'cups' | 'swords' | 'pentacles';
const STAR = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 11.500 : 27; return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`; }).join('L');
const SUIT: Record<Suit, ReactNode> = {
  wands: <><path d="M-7 50-5-34 7-34 9 50Z" fill={C.w} /><path d="M2 50 2-34 7-34 9 50Z" fill={C.cy} /><path d="M-5-30C-24-34-30-48-22-62-14-54-6-52 0-54 6-52 14-54 22-62 30-48 24-34 5-30Z" fill={C.w} /><path d="M0-54C6-52 14-54 22-62 30-48 24-34 5-30H1Z" fill={C.cy} /><path d="M6 2C22 2 30-8 30-22 16-22 7-14 6-2ZM-6 20C-22 20-30 10-30-4-16-4-7 4-6 16Z" fill={C.w} /></>,
  cups: <><path d="M-34-46H34L30-14C26 6 14 14 6 16V32L24 44V50H-24V44L-6 32V16C-14 14-26 6-30-14Z" fill={C.w} /><path d="M4-46H34L30-14C26 6 14 14 6 16V32L24 44V50H2Z" fill={C.cy} /><path d="M-26-38H26L23-22C8-14-8-30-24-22Z" fill={C.navy} /></>,
  swords: <><path d="M0-62 11-48 8 20H-8L-11-48Z" fill={C.w} /><path d="M0-62 11-48 8 20H0Z" fill={C.cy} /><path d="M-26 20-20 14H20L26 20 20 28H-20Z" fill={C.w} /><path d="M-5 28H5V46H-5Z" fill={C.navy} /><path d="M0 44 8 51 0 58-8 51Z" fill={C.w} /></>,
  pentacles: <><circle r="42" fill={C.w} /><path d="M0-42A42 42 0 0 1 0 42Z" fill={C.cy} /><circle r="33" fill={C.navy} /><path d={`M${STAR}Z`} fill={C.w} /></>,
};
/** 几点就摆几件：[x, y] 是牌面上的位置，前面是大小。顺着大数字的斜度往上走，左上让给数字，右下让给牌名 */
const SPOTS: Array<[size: number, at: Array<[number, number]>]> = [
  [0, []],
  [1.32, [[110, 170]]],
  [0.86, [[72, 196], [140, 152]]],
  [0.7, [[56, 206], [106, 176], [154, 142]]],
  [0.55, [[60, 172], [144, 146], [60, 232], [144, 204]]],
  [0.5, [[58, 172], [146, 146], [102, 189], [58, 232], [146, 204]]],
  [0.47, [[50, 175], [102, 163], [154, 150], [50, 229], [102, 217], [154, 204]]],
  [0.4, [[50, 166], [102, 154], [154, 142], [76, 198], [128, 186], [50, 236], [102, 224]]],
  [0.38, [[46, 162], [92, 151], [138, 140], [66, 198], [112, 187], [158, 176], [46, 236], [92, 225]]],
  [0.36, [[48, 162], [104, 148], [160, 135], [48, 200], [104, 186], [160, 173], [48, 238], [104, 224], [160, 211]]],
  [0.34, [[42, 160], [88, 149], [134, 138], [62, 192], [108, 181], [154, 170], [36, 230], [80, 220], [124, 209], [168, 198]]],
];

// ── 宫廷牌戴的：中心在 0,0 ────────────────────────────────────────────────────
const COURT: Record<string, ReactNode> = {
  P: <><path d="M-46 18C-38-16-4-32 34-14L52 6C20 10-14 14-46 18Z" fill={C.w} /><path d="M6-24C22-22 36-10 52 6 32 9 16 11 0 13Z" fill={C.cy} /><path d="M12-18C24-56 48-68 72-60 66-38 46-20 18-10Z" fill={C.w} /><path d="M16-12C36-30 52-44 72-60 66-38 46-20 18-10Z" fill={C.cy} /></>,
  N: <><path d="M-34 38-38-8C-34-36-10-48 10-44 34-38 44-14 42 14L24 10 26 38Z" fill={C.w} /><path d="M8-44C34-38 44-14 42 14L24 10 26 38H6Z" fill={C.cy} /><path d="M-36-2 24-8 22 6-34 10Z" fill={C.navy} /><path d="M-6-44C-24-66-50-64-62-46-44-48-34-40-28-28Z" fill={C.w} /></>,
  Q: <><path d="M-50 26C-54 4-46-14-36-28L-20-6 0-48 20-6 36-28C46-14 54 4 50 26Z" fill={C.w} /><path d="M0-48 20-6 36-28C46-14 54 4 50 26H0Z" fill={C.cy} /><path d="M-50 32H50L46 43H-46Z" fill={C.w} /><path d="M0 32H50L46 43H0Z" fill={C.cy} /><path d="M0-12 9 4 0 20-9 4Z" fill={C.hot} /><circle cx="-36" cy="-32" r="6" fill={C.w} /><circle cx="36" cy="-32" r="6" fill={C.cy} /></>,
  K: <><path d="M-50 30-58-26-28 2 0-46 28 2 58-26 50 30Z" fill={C.w} /><path d="M0-46 28 2 58-26 50 30H0Z" fill={C.cy} /><path d="M-50 36H50V48H-50Z" fill={C.w} /><path d="M0 36H50V48H0Z" fill={C.cy} /><path d="M0-6 9 10 0 26-9 10Z" fill={C.navy} /></>,
};

/** 牌名最后一个词大写成青色，前面的小一点压在上面：THE / FOOL、SIX OF / SWORDS */
const Title = ({ en }: { en: string }) => {
  const words = en.toUpperCase().split(/\s+/), last = words.pop() ?? '', first = words.join(' ');
  const px = Math.min(33, 108 / Math.max(0.6, emOf(last, 0.6))), small = Math.min(px * 0.72, 100 / Math.max(0.6, emOf(first, 0.6)));
  const type = { fontFamily: '"Velvet Blue Display", "Velvet Heavy SC", "Velvet Sans SC", sans-serif', fontStyle: 'italic', textAnchor: 'end' } as const;
  return (
    <g transform="translate(184 296) rotate(-7)" data-card-name="">
      <path d="M-122-2H-10L-14 6H-126Z" fill="#02040f" /><path d="M-10 6 6-9 2 4Z" fill={C.hot} />
      <g transform="scale(.8 1)"><text x="-14" y="-7" fontSize={px.toFixed(1)} fill={C.cy} {...type}>{last}</text>{first && <text x={(-14 - px * 0.12).toFixed(1)} y={(-7 - px * 0.82).toFixed(1)} fontSize={small.toFixed(1)} fill={C.w} {...type}>{first}</text>}</g>
    </g>
  );
};

export function P3Face(p: TarotFaceProps) {
  const id = useSvgId('tf'), [suit, n] = p.cardId.split('_'), num = Number(n), art = SUIT[suit as Suit], spots = SPOTS[num] ?? SPOTS[0];
  const seed = [...p.cardId].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), lean = 18 + (seed % 5) * 9;
  return (
    <>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2=".25" y2="1"><stop offset="0" style={{ stopColor: C.top }} /><stop offset=".42" style={{ stopColor: C.mid }} /><stop offset="1" style={{ stopColor: C.low }} /></linearGradient>
        <pattern id={`${id}d`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(30)"><circle cx="2.500" cy="2.500" r="1.300" fill={C.cy} /></pattern>
        <clipPath id={`${id}c`}><rect width="200" height="320" rx="6" /></clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        <rect width="200" height="320" fill={`url(#${id}s)`} />
        {/* 海面透下来的光、斜插的暗柱 */}
        <path d={`M${96 + lean} 0H${128 + lean}L${190 + lean} 320H${132 + lean}Z`} fill={C.foam} opacity=".13" /><path d={`M${150 + lean / 2} 66 214 30V92L${60 + lean / 2} 320H${14 + lean / 2}Z`} fill={C.navy} opacity=".62" />
        <path d="M0 6C28 2 46 14 78 9 116 3 142 16 200 7V17C160 25 128 12 96 18 62 25 32 12 0 20ZM52 32C86 25 118 38 158 30 178 26 190 30 200 32V38C170 35 142 46 108 40 84 36 66 40 52 32ZM118 53C146 47 170 58 200 51V57C176 64 146 58 118 53Z" fill={C.foam} opacity=".78" />
        <path d="M8 176 58 160 40 300 0 312V190Z" fill={`url(#${id}d)`} opacity=".5" />
        {/* 断成几截的圆环 */}
        <g fill="none" transform="translate(106 180)"><circle r="78" stroke={C.cy} strokeWidth="4" strokeDasharray="58 12 104 16 40 260" transform="rotate(-64)" /><circle r="78" stroke={C.w} strokeWidth="4" strokeDasharray="74 416" transform="rotate(150)" /><path d="M-88-46-106-56M92-34 112-42M-84 40-100 48" stroke={C.w} strokeWidth="1.600" /></g>
        <path d="M168 104 176 92 180 106 172 118ZM150 118 155 110 158 119 153 127ZM22 132 27 124 30 133 25 141Z" fill={C.cy} />
        {art && num > 0 && num < 11 && spots[1].map(([x, y], i) => <g key={i} transform={`translate(${x} ${y}) rotate(${suit === 'wands' || suit === 'swords' ? 14 : -6}) scale(${spots[0]})`}>{art}</g>)}
        {art && num > 10 && <><g transform="translate(120 154) rotate(-7) scale(.96)">{COURT[p.court ?? 'P']}</g><g transform={`translate(${suit === 'pentacles' ? 48 : 50} 242) rotate(${suit === 'wands' || suit === 'swords' ? 24 : -8}) scale(${suit === 'pentacles' ? 0.5 : 0.56})`}>{art}</g></>}
        {!art && <MarkAt name={p.centerMark} x={108} y={176} size={104} fill={C.w} />}
        <Numeral text={p.isMajor ? p.rankLabel : p.court ?? roman(num)} />
        <Title en={p.nameEn} />
        {/* 四边那圈断断续续的小条 */}
        <g fill="none" strokeWidth="3"><path d="M4 316V4H196V316Z" stroke={C.navy} strokeDasharray="34 6 5 6 5 9 22 60 8 14 40 40" /><path d="M4 316V4H196V316Z" stroke={C.cy} strokeDasharray="12 88 18 44 9 130" strokeDashoffset="-52" /></g>
      </g>
    </>
  );
}
