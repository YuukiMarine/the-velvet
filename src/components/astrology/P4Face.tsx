/**
 * 黄频道的程序化卡面：56 张小牌，和作者那套黄色大牌配成一副（12-27；以前是浅黄纸上一个靶心）。
 * 照着大牌来的几样：黑边圆角、亮黄的底上一圈圈光、斜插进来的一块蓝天白云，东西都是一半奶油一半墨、从金到黑的渐变，
 * 四处散着米字花、药丸、菱形、小圆点和四角星；顶上一个又窄又重的衬线数字，底下一座黄色的拱，牌名写在拱里。
 * 每个花色底下是自己的地方：权杖一片火，圣杯一汪水，宝剑一排山，星币一丛花草。大牌的图没载出来时也用它兜底。
 */
import { useSvgId } from '@/ui/svgId';
import { MarkAt } from '@/ui/Mark';
import { emOf } from '@/components/cheer/fit';
import { COURT, spread, SUIT, type Suit } from './pips';
import type { TarotFaceProps } from './TarotFaces';

const INK = '#0b0703', BROWN = '#6a3a04', GOLD = '#e79a05', CREAM = '#fff4d2', SUN = '#fdca0c', LIT = '#ffdc4e';
const SKY = `${import.meta.env.BASE_URL}assets/terminal/p4-cloud-sky-480.webp`;
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const TYPE = { fontFamily: '"Velvet Yellow Display", "Velvet Heavy Serif SC", "Noto Serif SC", serif', textAnchor: 'middle' } as const;

/** 又窄又重的衬线字：横着压扁，放不下就再压一点 */
const Tight = ({ x, y, px, room, children }: { x: number; y: number; px: number; room: number; children: string }) => { const w = emOf(children, 0.66) * px, k = Math.min(0.62, room / w); return <g transform={`translate(${x} ${y}) scale(${k.toFixed(3)} 1)`}><text fontSize={px} fill={INK} {...TYPE}>{children}</text></g>; };

/** 米字花：八片水滴 */
const PETALS = Array.from({ length: 8 }, (_, i) => `rotate(${i * 45})`);
const Bloom = ({ x, y, r, fill = INK }: { x: number; y: number; r: number; fill?: string }) => <g transform={`translate(${x} ${y}) scale(${r / 10})`} fill={fill}>{PETALS.map((t) => <path key={t} transform={t} d="M0-1.500C-2-4-2.600-8 0-10 2.600-8 2-4 0-1.500Z" />)}</g>;
/** 四角星：左上亮、右下深一点 */
const Spark = ({ x, y, r }: { x: number; y: number; r: number }) => <g transform={`translate(${x} ${y}) scale(${r / 10})`}><path d="M0-10C1-2.600 2.600-1 10 0 2.600 1 1 2.600 0 10-1 2.600-2.600 1-10 0-2.600-1-1-2.600 0-10Z" fill={CREAM} /><path d="M0-10C1-2.600 2.600-1 10 0H0ZM0 10C-1 2.600-2.600 1-10 0H0Z" fill="#ffe08a" /></g>;
const Pill = ({ x, y, r = 34 }: { x: number; y: number; r?: number }) => <g transform={`translate(${x} ${y}) rotate(${r})`}><rect x="-9" y="-4" width="18" height="8" rx="4" fill={INK} /><rect x="-7.500" y="-2.500" width="7" height="5" rx="2.500" fill={GOLD} /></g>;
const Dots = ({ x, y, n = 6 }: { x: number; y: number; n?: number }) => <>{Array.from({ length: n }, (_, i) => <circle key={i} cx={x} cy={y + i * 4.4} r={0.7 + (i % 3) * 0.35} fill={INK} />)}</>;

/** 一团火：一大两小三条舌头 */
const FLAME = 'M-24 14C-32-4-20-10-24-26-14-20-12-10-14-2-6-12-10-26-4-44 0-32 14-26 10-8 16-12 18-20 16-28 28-16 30 0 22 14Z';
/** 每个花色底下那片地方 */
type Ink = (name: 'lit' | 'dusk' | 'gold' | 'water') => string;
const GROUND: Record<Suit, (u: Ink) => JSX.Element> = {
  wands: (u) => <><path d="M0 262C30 254 60 264 100 258 140 252 170 264 200 256V320H0Z" fill="#3a1f04" />{[[14, 262, 1.15, 1], [52, 258, 1.35, 0], [96, 262, 1.2, 1], [140, 256, 1.4, 0], [184, 262, 1.2, 1]].map(([x, y, k, m]) => <path key={x} d={FLAME} transform={`translate(${x} ${y}) scale(${m ? -k : k} ${k})`} fill={u('dusk')} />)}{[[0, 276, 1, 0], [32, 274, 1.05, 1], [70, 276, 0.95, 0], [118, 276, 1, 1], [160, 274, 1.1, 0], [198, 276, 1, 1]].map(([x, y, k, m]) => <path key={x} d={FLAME} transform={`translate(${x} ${y}) scale(${m ? -k : k} ${k})`} fill={u('lit')} />)}<path d="M0 284H200V320H0Z" fill={u('gold')} /></>,
  cups: (u) => <><path d="M0 236 26 218 58 232 90 224 128 238 164 220 200 234V320H0Z" fill={u('dusk')} /><path d="M0 252C40 240 70 246 104 248 140 250 170 240 200 248V320H0Z" fill={u('water')} /><g fill="none" stroke="#7cc2ff" strokeWidth="1.300" opacity=".85"><ellipse cx="42" cy="264" rx="34" ry="6" /><ellipse cx="42" cy="264" rx="20" ry="3.500" /><ellipse cx="156" cy="258" rx="40" ry="7" /><ellipse cx="156" cy="258" rx="23" ry="4" /></g></>,
  swords: (u) => <><path d="M0 250 24 206 44 236 66 196 96 246 118 214 140 240 168 192 200 244V320H0Z" fill={u('dusk')} /><path d="M24 206 44 236 30 250 18 232ZM66 196 96 246 76 262 62 230ZM168 192 200 244V262L172 244Z" fill={u('gold')} opacity=".85" /><path d="M0 272 34 244 70 268 104 246 146 272 200 246V320H0Z" fill={u('dusk')} /></>,
  pentacles: (u) => <><path d="M0 246C40 230 70 244 104 236 140 228 170 240 200 232V320H0Z" fill={u('dusk')} />{[[14, 240, -14], [34, 250, 10], [166, 246, -8], [187, 236, 14]].map(([x, y, r], i) => <g key={x} transform={`translate(${x} ${y}) rotate(${r})`}><path d="M0 40C-2 20-1 4 0-14" stroke={i % 2 ? BROWN : INK} strokeWidth="2" fill="none" />{[-12, -2, 8, 18].map((q) => <path key={q} d={`M0 ${q}C-10 ${q - 3}-13 ${q - 11}-12 ${q - 17}-5 ${q - 14}-1 ${q - 8} 0 ${q}C1 ${q - 8} 5 ${q - 14} 12 ${q - 17} 13 ${q - 11} 10 ${q - 3} 0 ${q}Z`} fill={i % 2 ? u('gold') : u('dusk')} />)}</g>)}</>,
};

export function P4Face(p: TarotFaceProps) {
  const [suit, n] = p.cardId.split('_') as [Suit, string], num = Number(n), art = SUIT[suit], pips = art && num <= 10 ? spread(suit, num) : [], bust = art && num > 10 ? COURT[p.court ?? 'P'] : undefined;
  const seed = [...p.cardId].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), flip = seed % 2 === 1, id = useSvgId('t4'), u: Ink = (name) => `url(#${id}-${name})`;
  const one = (k: number) => <><path d={art.d} fill="none" stroke={CREAM} strokeWidth={5 / k} strokeLinejoin="round" /><path d={art.d} fill={u('lit')} /><path d={art.half} fill={u('dusk')} /><path d={art.line} stroke={INK} strokeWidth="1.600" fill="none" opacity=".75" /><path d={art.gem} fill={suit === 'pentacles' ? INK : GOLD} stroke={suit === 'pentacles' ? undefined : INK} strokeWidth="1.200" /></>;
  return (
    <>
      <defs>
        <linearGradient id={`${id}-lit`} x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stopColor={CREAM} /><stop offset=".45" stopColor="#ffd34a" /><stop offset="1" stopColor={GOLD} /></linearGradient>
        <linearGradient id={`${id}-dusk`} x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stopColor="#c57a08" /><stop offset=".4" stopColor={BROWN} /><stop offset="1" stopColor={INK} /></linearGradient>
        <linearGradient id={`${id}-gold`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffd248" /><stop offset="1" stopColor="#c97a04" /></linearGradient>
        <linearGradient id={`${id}-water`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1c86ea" /><stop offset="1" stopColor="#0a3f9c" /></linearGradient>
        <clipPath id={`${id}c`}><rect x="4.500" y="4.500" width="191" height="311" rx="8" /></clipPath><clipPath id={`${id}s`}><path d="M146 48 195 28V124L132 158 130 104Z" /></clipPath>
        {art && <g id={`${id}p`}>{one(1)}</g>}
      </defs>
      <rect width="200" height="320" rx="11" fill="#000000" />
      <g clipPath={`url(#${id}c)`}>
        <rect width="200" height="320" fill={SUN} />
        {/* 数字后面、正中间各一圈圈光 */}
        <g fill={LIT}><circle cx="100" cy="24" r="34" opacity=".55" /><circle cx="100" cy="138" r="92" opacity=".34" /><circle cx="100" cy="138" r="70" opacity=".5" /><circle cx="100" cy="138" r="48" opacity=".6" /></g><circle cx="100" cy="24" r="21" fill={SUN} />
        <g transform={flip ? 'translate(200 0) scale(-1 1)' : undefined}><image href={SKY} x="104" y="14" width="110" height="160" preserveAspectRatio="xMidYMid slice" clipPath={`url(#${id}s)`} /></g>
        {bust && <>
          {Array.from({ length: 14 }, (_, i) => <rect key={i} transform={`rotate(${(i + 0.5) * (360 / 14)} 100 106)`} x="97.200" y="20" width="5.600" height="22" rx="1" fill={GOLD} />)}
          <g transform="translate(100 151) scale(1.100)"><path d={`${bust.back ?? ''}${bust.robe}${bust.hat}${bust.face}`} fill="none" stroke={CREAM} strokeWidth="3.600" strokeLinejoin="round" />{bust.back && <path d={bust.back} fill={u('dusk')} />}<path d={bust.robe} fill={u('dusk')} /><path d={bust.fold} fill={u('gold')} opacity=".5" /><path d={bust.face} fill={u('gold')} /><path d={bust.collar} fill={u('lit')} /><path d={bust.hair} fill={INK} /><path d={bust.hat} fill={u('lit')} /><path d={bust.shade} fill={u('dusk')} opacity=".82" /><path d={bust.trim} fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></g>
        </>}
        {art && GROUND[suit](u)}
        {/* 散着的小东西 */}
        <g transform={flip ? 'translate(200 0) scale(-1 1)' : undefined}>
          <Bloom x={19} y={21} r={10} /><Bloom x={182} y={18} r={7.5} /><Pill x={34} y={52} /><Pill x={178} y={190} r={-38} /><path d="M52 14 56 19 52 24 48 19ZM146 16 150 21 146 26 142 21ZM16 104 20 109 16 114 12 109Z" fill={INK} /><path d="M184 168 189 174 184 180 179 174Z" fill="none" stroke={INK} strokeWidth="1.600" /><circle cx="25" cy="78" r="2" fill={INK} /><Dots x={14} y={124} /><Dots x={188} y={134} n={5} /><ellipse cx="30" cy="176" rx="9" ry="4" transform="rotate(-38 30 176)" fill="none" stroke={GOLD} strokeWidth="1.300" />
        </g>
        {/* 正面的东西 */}
        {art && num === 1 && Array.from({ length: 16 }, (_, i) => <path key={i} transform={`rotate(${i * 22.5} 100 138)`} d="M98 58 100 34 102 58Z" fill={GOLD} opacity={i % 2 ? 0.55 : 1} />)}
        {pips.map((q, i) => <use key={i} href={`#${id}p`} transform={`translate(${q.x.toFixed(1)} ${q.y.toFixed(1)}) rotate(${q.r.toFixed(1)}) scale(${q.k.toFixed(3)})`} />)}
        {bust && <g transform={`translate(${flip ? 46 : 154} 206) rotate(${suit === 'swords' || suit === 'wands' ? (flip ? -16 : 16) : 0}) scale(${suit === 'pentacles' ? 0.92 : 0.98})`}><use href={`#${id}p`} /></g>}
        {!art && <MarkAt name={p.centerMark} x={100} y={138} size={96} fill={INK} />}
        <Spark x={flip ? 158 : 42} y={flip ? 86 : 92} r={9} /><Spark x={flip ? 28 : 170} y={216} r={7.500} /><Spark x={flip ? 176 : 22} y={206} r={6} />
        {/* 底下那座拱和牌名 */}
        <path d="M0 288 58 282 100 250 142 282 200 288V320H0Z" fill={SUN} /><path d="M46 320C52 280 78 262 100 262 122 262 148 280 154 320Z" fill={LIT} opacity=".7" /><Bloom x={100} y={271} r={7.5} /><Bloom x={17} y={303} r={7} /><Bloom x={183} y={303} r={7} />
        <g data-card-name=""><Tight x={100} y={307} px={26} room={136}>{p.nameEn.toUpperCase()}</Tight></g>
        <Tight x={100} y={36} px={33} room={62}>{p.isMajor ? p.rankLabel : p.court ?? ROMAN[num] ?? p.rankLabel}</Tight>
      </g>
    </>
  );
}
