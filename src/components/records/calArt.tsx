/**
 * 月历的几样道具（全是代码画的）。对照的是三作自己的日历画面：
 * P3R 主菜单的 CALENDAR、P5R 的 CALENDAR、P4R 天鹅绒房间的合体预报。
 */
import type { CSSProperties } from 'react';
import { useSvgId } from '@/ui/svgId';
import { P4_FLOWER_PATH } from '@/ui/p4Kit';
import type { MoonMark } from '@/utils/moonPhase';

/** P5R 的星期是大小写混着剪的，每个字母高低、歪斜都不一样 */
const CUTS = ['SuN', 'MoN', 'TUE', 'WeD', 'THu', 'FRi', 'SAT'];
export const CutWeek = ({ at }: { at: number }) => (
  <b className="mc-cutw">{[...CUTS[at]].map((c, i) => <i key={i} style={{ '--s': 1 + (((at * 5 + i * 3) % 4) - 1.5) * 0.09, '--t': `${((at * 7 + i * 5) % 5) - 2}deg`, '--d': ((at + i * 2) % 3) - 1 } as CSSProperties}>{c}</i>)}</b>
);

/** 蓝：圆盘外头那两圈水光，越往下越淡，化进水里。格子和圆盘一样，半径 296 */
export const Halo = () => { const id = useSvgId('mc-halo'); return (
  <svg className="mc-halo" viewBox="-320 -320 640 640" aria-hidden>
    <linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset=".08" stopColor="currentColor" /><stop offset=".74" stopColor="currentColor" stopOpacity="0" /></linearGradient>
    <g fill="none" stroke={`url(#${id})`}><circle r="300.500" strokeWidth="9" opacity=".22" /><circle r="305.600" strokeWidth="1.300" opacity=".62" /><circle r="312" strokeWidth="11.800" opacity=".13" /><circle r="318.300" strokeWidth=".9" opacity=".34" /></g>
  </svg>
); };

/** 蓝：这一天的月亮。原作只是几个圆，看不出是月亮，这里画出亮面、暗面和坑；新月只留一道边 */
const LIT: Record<MoonMark, string> = { full: 'M0-21A21 21 0 0 1 0 21 21 21 0 0 1 0-21Z', first: 'M0-21A21 21 0 0 1 0 21C2.500 8 2.500-8 0-21Z', last: 'M0-21A21 21 0 0 0 0 21C-2.500 8-2.500-8 0-21Z', new: 'M14.800-14.900A21 21 0 0 1 14.800 14.900 23.500 23.500 0 0 0 14.800-14.900Z' };
export const Lune = ({ k }: { k: MoonMark }) => { const id = useSvgId('mc-lune'); return (
  <svg className="mc-lune" data-k={k} viewBox="-26 -26 52 52" aria-hidden>
    <clipPath id={id}><path d={LIT[k]} /></clipPath>{k === 'full' && <circle className="mc-glow" r="25.500" />}<circle className="mc-dark" r="21" /><path className="mc-lit" d={LIT[k]} />
    {k !== 'new' && <g className="mc-pit" clipPath={`url(#${id})`}><circle cx="-9" cy="-8" r="5.200" /><circle cx="8.500" cy="-11" r="3" /><circle cx="11" cy="5.500" r="5.600" /><circle cx="-4" cy="10.500" r="3.600" /><circle cx="-14.500" cy="5" r="2.200" /></g>}
  </svg>
); };

/** 选中的那天：蓝 = 垫在数字后面的粉色尖三角 */
export const Fang = () => <svg className="mc-fang" viewBox="-36 -28 72 56" aria-hidden><path d="M0-23.500 27.500 8.500-32.500 23.500Z" /></svg>;

/** P4R 每格右下角那朵六瓣的小花，瓣是水滴形的；底下那条带子左边的是同一种花的八瓣大号 */
const DROP = 'M0-7C1.500-14 2-19 5.400-25.500A6.200 6.200 0 1 0-5.400-25.500C-2-19-1.500-14 0-7Z';
export const Bloom = ({ star = false }: { /** 重要的日子：花换成四角星 */ star?: boolean }) => (
  <svg className="mc-bloom" viewBox="-13 -13 26 26" aria-hidden data-star={star || undefined}><circle r="12.500" />{star ? <path d="M0-10.500C1.300-3 3-1.300 10.500 0 3 1.300 1.300 3 0 10.500-1.300 3-3 1.300-10.500 0-3-1.300-1.300-3 0-10.500Z" /> : <path d={P4_FLOWER_PATH} transform="scale(.7)" />}</svg>
);

export const BigBloom = () => <svg className="mc-splash" viewBox="-36 -36 72 72" aria-hidden><circle r="15" />{Array.from({ length: 8 }, (_, i) => <path key={i} d={DROP} transform={`rotate(${i * 45})${i % 2 ? ' scale(.62)' : ''}`} />)}</svg>;

/** 上个月、下个月的箭头：红边里再走一道白线 */
export const Nib = () => <svg className="mc-nib" viewBox="0 0 22 28" aria-hidden><path className="mc-nib-a" d="M20 2 2 14l18 12Z" /><path className="mc-nib-b" d="M16 8.500 7.500 14l8.500 5.500Z" /></svg>;

/** 红频道右上角那块斜纸：底边是折过一下的，上沿缺一个小角 */
export const Paper = () => <svg className="mc-paper" viewBox="0 0 264 98" preserveAspectRatio="none" aria-hidden><path d="M0 0H164L176 19 189 0H264V60L112 74 42 98Z" /></svg>;
