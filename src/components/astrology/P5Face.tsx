/**
 * 红频道的程序化卡面：56 张小牌，和作者那套红黑大牌配成一副（12-27；以前是纸面上一颗五角星）。
 * 照着大牌来的几样：白边黑卡一圈细红线，四角黑方格里一颗青芯的八角星，顶上菱形里白底黑数字，幕布一样往下收的红底暗红光柱，
 * 正中一轮白日往外放针，东西全是黑的、只勾白线、一点红；两边方尖碑，底下斜着的大白字外面裂开一圈红，最底下一条锁链一枚红菱。
 * 大牌的图没载出来时也用它兜底。
 */
import { useSvgId } from '@/ui/svgId';
import { MarkAt } from '@/ui/Mark';
import { emOf } from '@/components/cheer/fit';
import { COURT, spread, SUIT, type Suit } from './pips';
import type { TarotFaceProps } from './TarotFaces';

const INK = '#050304', W = '#fff6f4', RED = '#c60208', DEEP = '#840308', CYAN = '#37b6d6';
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** 八角星：四长四短。核心一点青 */
const RAY = Array.from({ length: 16 }, (_, i) => { const a = (i * Math.PI) / 8, r = i % 2 ? 2.2 : i % 4 ? 7 : 10; return `${(Math.sin(a) * r).toFixed(2)} ${(-Math.cos(a) * r).toFixed(2)}`; }).join('L');
const Star8 = ({ x, y, r, core = true }: { x: number; y: number; r: number; core?: boolean }) => <g transform={`translate(${x} ${y}) scale(${r / 10})`}><path d={`M${RAY}Z`} fill={W} />{core && <circle r="2.100" fill={CYAN} />}</g>;
/** 往外放的针：长短交替 */
const pins = (n: number, r0: number, long: number, short: number, wide: number) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, r1 = i % 2 ? short : long, p = (q: number, t: number) => `${(Math.sin(t) * q).toFixed(1)} ${(-Math.cos(t) * q).toFixed(1)}`; return `M${p(r0, a - wide)}L${p(r1, a)}L${p(r0, a + wide)}Z`; }).join('');
const BEAMS = Array.from({ length: 9 }, (_, i) => { const x = (i - 4) * 46; return `M${100 + x * 0.12 - 5} 0H${100 + x * 0.12 + 5}L${100 + x + 14} 330H${100 + x - 14}Z`; }).join('');
/** 右边那座方尖碑，左边的镜过去 */
const SPIRE = 'M178 262V250H174V240L180 236 184 134 188 236 194 240V250H200V262Z';

/** 牌名：两个词以上折成两行，每个词头一个字母大一号；字外面一圈黑、再裂出一圈红 */
const Name = ({ en }: { en: string }) => {
  const words = en.toUpperCase().split(/\s+/), last = words.pop() ?? '', head = words.join(' '), rows = head ? [head, last] : [last];
  const type = { fontFamily: '"Velvet Red Fat", "Velvet Heavy SC", "Velvet Sans SC", sans-serif', textAnchor: 'middle', strokeLinejoin: 'miter', strokeMiterlimit: 6 } as const;
  return (
    <g transform="translate(100 288) rotate(-4) skewX(-13)" data-card-name="">
      {([[RED, 11], [INK, 7.500], [W, 0]] as const).map(([c, k]) => (
        <g key={k} fill={c} stroke={k ? c : undefined} strokeWidth={k || undefined} {...type}>
          {rows.map((t, i) => { const big = i === rows.length - 1, px = Math.min(big ? 31 : 17, (big ? 158 : 118) / Math.max(1, emOf(t, 0.78) * 0.74)); return <g key={i} transform={`translate(${big ? 4 : -28} ${big ? 6 : -21}) scale(.74 1)`}><text fontSize={px}>{t.split(' ').map((x, j) => <tspan key={j}>{j ? ' ' : ''}<tspan fontSize={px * 1.16}>{x[0]}</tspan>{x.slice(1)}</tspan>)}</text></g>; })}
        </g>
      ))}
    </g>
  );
};

export function P5Face(p: TarotFaceProps) {
  const [suit, n] = p.cardId.split('_') as [Suit, string], num = Number(n), art = SUIT[suit], pips = art && num <= 10 ? spread(suit, num) : [], bust = art && num > 10 ? COURT[p.court ?? 'P'] : undefined;
  const seed = [...p.cardId].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), flip = seed % 2 === 1, id = useSvgId('t5'), label = p.isMajor ? p.rankLabel : p.court ?? ROMAN[num] ?? p.rankLabel, cy = bust ? 98 : 136, R = bust ? 44 : 58;
  return (
    <>
      <defs>
        <clipPath id={`${id}c`}><rect x="8" y="8" width="184" height="304" /></clipPath>
        {art && <g id={`${id}p`}><path d={art.d} fill="none" stroke={INK} strokeWidth="9" strokeLinejoin="round" /><path d={art.d} fill={INK} stroke={W} strokeWidth="3.600" strokeLinejoin="round" /><path d={art.half} fill={DEEP} opacity=".55" /><path d={art.line} stroke={W} strokeWidth="1.700" fill="none" /><path d={art.gem} fill={suit === 'pentacles' ? W : RED} stroke={W} strokeWidth="1.400" /></g>}
      </defs>
      <rect width="200" height="320" rx="3" fill={W} /><rect x="3" y="3" width="194" height="314" fill={INK} /><rect x="5.200" y="5.200" width="189.600" height="309.600" fill="none" stroke={RED} strokeWidth="1" />
      <g clipPath={`url(#${id}c)`}>
        {/* 幕布：上宽下窄的一片红，里头几道暗的 */}
        <path d="M12 34 24 14H176L188 34 178 320H22Z" fill={RED} /><path d={BEAMS} fill={DEEP} opacity=".62" /><path d="M0 0H12L24 320H0ZM200 0H188L176 320H200Z" fill={INK} />
        {/* 白日 */}
        <g transform={`translate(100 ${cy})`}><path d={pins(36, R + 6, R + 34, R + 20, 0.05)} fill={W} /><circle r={R + 9} fill={RED} /><circle r={R + 6} fill="none" stroke={W} strokeWidth="1.600" /><circle r={R} fill={W} /><circle r={R - 5} fill="none" stroke={RED} strokeWidth="1.200" /></g>
        {/* 两边的方尖碑、脚下一片碎裂的黑地 */}
        {[undefined, 'translate(200 0) scale(-1 1)'].map((t, i) => <g key={i} transform={t}><path d={SPIRE} fill={INK} stroke={W} strokeWidth="1.300" strokeLinejoin="round" /><path d="M184 190 188.500 197 184 204 179.500 197Z" fill={RED} stroke={W} strokeWidth="1.200" /></g>)}
        {bust && <g transform="translate(100 149) scale(1.080)" fill={INK} stroke={W} strokeWidth="1.900" strokeLinejoin="round">{bust.back && <path d={bust.back} />}<path d={bust.robe} /><path d={bust.fold} fill={DEEP} strokeWidth="1.200" /><path d={bust.face} /><path d={bust.hair} strokeWidth="1.300" /><path d={bust.collar} fill={RED} strokeWidth="1.500" /><path d={bust.hat} /><path d={bust.shade} fill={DEEP} stroke="none" opacity=".7" /><path d={bust.trim} fill="none" strokeWidth="1.400" strokeLinecap="round" /></g>}
        <path d="M0 262 40 250 66 256 92 244 126 254 156 246 200 262V320H0Z" fill={INK} /><path d="M12 264 42 254 64 262M58 270 92 250 104 266M118 258 128 270M140 254 158 250 188 264M30 272 50 266M150 268 176 270" stroke={W} strokeWidth="1.300" fill="none" strokeLinejoin="round" /><path d="M66 256 78 272 52 268ZM126 254 146 270 122 272Z" fill={DEEP} />
        <Star8 x={36} y={62} r={6} core={false} /><Star8 x={166} y={70} r={7} core={false} /><Star8 x={34} y={168} r={7} core={false} /><Star8 x={163} y={176} r={5.500} core={false} />
        {pips.map((q, i) => <use key={i} href={`#${id}p`} transform={`translate(${q.x.toFixed(1)} ${(q.y - 2).toFixed(1)}) rotate(${q.r.toFixed(1)}) scale(${q.k.toFixed(3)})`} />)}
        {bust && <g transform={`translate(${flip ? 48 : 152} 204) rotate(${suit === 'swords' || suit === 'wands' ? (flip ? -16 : 16) : 0}) scale(${suit === 'pentacles' ? 0.9 : 0.96})`}><use href={`#${id}p`} /></g>}
        {!art && <MarkAt name={p.centerMark} x={100} y={136} size={92} fill={INK} />}
      </g>
      {/* 四角的方格、顶上的菱形 */}
      {[8, 166].map((x) => <g key={x}><rect x={x} y="8" width="26" height="26" fill={INK} stroke={W} strokeWidth="1.200" /><Star8 x={x + 13} y={21} r={9} /></g>)}
      <path d="M100 2 126 26 100 50 74 26Z" fill={INK} stroke={W} strokeWidth="1.600" /><path d="M100 8 119.500 26 100 44 80.500 26Z" fill={W} stroke={RED} strokeWidth="1.200" />
      <g transform={`translate(100 34) scale(${Math.min(0.78, 30 / (emOf(label, 0.62) * 22)).toFixed(3)} 1)`}><text fontSize="22" fill={INK} textAnchor="middle" fontFamily='"Velvet Red Slab", "Velvet Heavy SC", sans-serif'>{label}</text></g>
      <Name en={p.nameEn} />
      {/* 锁链和红菱 */}
      <g fill="none" stroke={W} strokeWidth="1.100">{Array.from({ length: 6 }, (_, i) => [38 + i * 8.5, 119 + i * 8.5].map((x) => <rect key={x} x={x} y="306.500" width="6.500" height="3.600" rx="1.600" />))}</g><path d="M100 299 109 308.500 100 318 91 308.500Z" fill={RED} stroke={W} strokeWidth="1.400" /><Star8 x={100} y={308.500} r={5} />
      <Star8 x={18} y={305} r={6} /><Star8 x={182} y={305} r={6} />
    </>
  );
}
