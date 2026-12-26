/**
 * 蓝频道的主角：一只玻璃蝶（Persona 系列里引路的那种蓝蝴蝶，这一只是我们自己画的）。
 * 12-26 按作者的意思重画：原来每片翅膀切成二十几格、格与格之间全是黑线，和扁平的画面不搭。
 * 现在一片翅膀只有三四块平涂，从亮到深往下排，块和块直接挨着不勾线；外面只留一道深蓝的边和一圈白边。
 * 只画了右半边的正面，左边是镜像；每半边各自绕身体开合（scaleX），所以同一张画能摊开、能合拢、能侧着飞。
 *   open   左右各张开多少：1 = 平摊，.3 = 快合上了，负的 = 翻到另一侧（侧着飞时两片翅都在同一边）
 * 扇翅膀在 hero.css：外面套 data-flap 就动。
 */
import type { CSSProperties, SVGProps } from 'react';
import './hero.css';

type Tone = 'a' | 'b' | 'c' | 'd' | 'e';
export interface Wing { /** 整片翅膀的外形 */ sil: string; /** 底色 */ base: Tone; /** 压在底色上的几块，后写的在上 */ planes: Array<[Tone, string]> }
export const FORE: Wing = {
  sil: 'M4-10C30-104 92-186 190-224C212-196 224-156 214-112C208-80 196-54 176-34C116-26 58-18 4-4Z', base: 'c',
  planes: [
    ['a', 'M4-10C30-104 92-186 190-224C199-211 206-197 211-182C150-128 76-68 4-10Z'],
    ['d', 'M4-7C78-42 146-76 215-104C208-78 196-54 176-34C116-26 58-18 4-4Z'],
    ['e', 'M190-224C212-196 224-156 214-112C208-80 196-54 176-34C192-62 199-90 201-118C203-154 199-192 190-224Z'],
  ],
};
export const HIND: Wing = {
  sil: 'M4 2C60-8 116-14 168-18C172 14 160 46 138 74C130 104 124 134 112 176C70 142 26 86 4 14Z', base: 'd',
  planes: [
    ['b', 'M4 2C60-8 116-14 168-18C169 2 165 22 157 40C104 34 52 20 4 2Z'],
    ['c', 'M4 6C54 28 104 44 153 48C148 58 143 66 138 74C134 88 131 100 128 113C80 90 36 52 4 6Z'],
    ['e', 'M138 74C130 104 124 134 112 176C96 163 82 149 68 133C96 124 120 104 138 74Z'],
  ],
};
const TONES: Record<Tone, string> = { a: 'var(--hb-a, #e9fcff)', b: 'var(--hb-b, #b6f2ff)', c: 'var(--hb-c, #45d4ff)', d: 'var(--hb-d, #2199ff)', e: 'var(--hb-e, #0a4dff)' };
const INK = 'var(--hb-ink, #0a2bb8)', HALO = 'var(--hb-halo, #fff)';

const Pane = ({ w }: { w: Wing }) => (
  <>
    <path d={w.sil} fill={INK} stroke={INK} strokeWidth="6" strokeLinejoin="round" /><path d={w.sil} fill={TONES[w.base]} />
    {w.planes.map(([k, d]) => <path key={d} d={d} fill={TONES[k]} />)}
  </>
);
/** 半边翅膀：后翅垫在前翅底下 */
const Half = ({ halo }: { halo: number }) => <>{halo > 0 && <path d={HIND.sil + FORE.sil} fill={HALO} stroke={HALO} strokeWidth={6 + halo * 2} strokeLinejoin="round" />}<Pane w={HIND} /><Pane w={FORE} /></>;
export const BODY = 'M0-34C7-30 8-18 7-8 9 8 8 34 0 78-8 34-9 8-7-8-8-18-7-30 0-34Z', FEEL = 'M-2-32C-8-62-24-84-46-94M2-32C8-62 24-84 46-94';

export const Butterfly = ({ open = [1, 1], halo = 5, ...rest }: { open?: readonly [left: number, right: number]; halo?: number } & SVGProps<SVGSVGElement>) => (
  <svg aria-hidden viewBox="-240 -230 480 420" fill="none" overflow="visible" {...rest}>
    {halo > 0 && <><path d={FEEL} stroke={HALO} strokeWidth={5 + halo * 2} strokeLinecap="round" /><path d={BODY} fill={HALO} stroke={HALO} strokeWidth={halo * 2} strokeLinejoin="round" /></>}
    <g className="hb-l" style={{ '--o': -open[0] } as CSSProperties}><Half halo={halo} /></g>
    <g className="hb-r" style={{ '--o': open[1] } as CSSProperties}><Half halo={halo} /></g>
    <path d={FEEL} stroke={INK} strokeWidth="5" strokeLinecap="round" /><path d={BODY} fill={INK} />
  </svg>
);
