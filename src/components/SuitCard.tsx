/**
 * 花色牌：三作抽牌画面（Shuffle Time）里的那种。金属边框、右上和左下各缺一角写着数字、菱形格底，当中一个图形。
 * 首页的「今日仪式」、战斗后的战利品共用。配色在 shuffle.css 的 --rt-*，图形的颜色可以用 --rt-suit 单独换。
 */
import type { ReactNode } from 'react';
import { P5AttrGlyph, starPts } from '@/components/p5r/kit';
import { usePackImage } from '@/themepack/runtime';
import type { AttributeId } from '@/types';
import { MarkAt, type MarkName } from '@/ui/Mark';
import { P4_FLOWER_PATH } from '@/ui/p4Kit';
import { useUiChannel } from '@/ui/useUiChannel';
import './shuffle.css';

const SUITS = {
  /** 沙漏 */ glass: 'M29 38h42v7H29ZM29 95h42v7H29ZM35 48h30c0 11-6 16-11 20v4c5 4 11 9 11 20H35c0-11 6-16 11-20v-4c-5-4-11-9-11-20Z',
  /** 往回走的钟 */ clock: 'M50 38a32 32 0 1 1-29 18.500l-8-3 18-13 5 21-8-3A23 23 0 1 0 50 47ZM46 54h8v15l11 8-5 7-14-10Z',
  /** 剑 */ sword: 'M50 24l8 13v44H42V37ZM31 83h38v8H31ZM46 92h8v15h-8ZM50 106a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z',
};
const WAVE = ['M16 96V74c5-24 27-41 48-31 13 6 14 21 3 25-7 2-14-3-12-10-14 0-21 13-14 24 9 13 28 12 43 2v12Z', 'M16 104c11-7 22-7 34 0s23 7 34 0v9H16Z'];
const EDGE = 'M9 9h58a24 24 0 0 0 24 24v98H33A24 24 0 0 0 9 107Z';

export interface SuitProps {
  suit?: keyof typeof SUITS | 'wave';
  /** 用图标集里的一个图形当花色 */ mark?: MarkName;
  /** 两项属性叠着放，像原作的「金币 2」 */ pair?: readonly [AttributeId, AttributeId];
  /** 两只角上的数字 */ n: string;
}

/** 画在 100×140 的格子里，可以放进别的 svg */
export const SuitArt = ({ suit, mark, pair, n }: SuitProps) => (
  <>
    <path className="rt-c-in" d={EDGE} />
    <g className="rt-c-grid">{[0, 1, 2, 3, 4, 5].flatMap((y) => [0, 1, 2, 3].map((x) => <path key={`${x}${y}`} d={`M${13 + x * 21 + (y % 2) * 10.5} ${30 + y * 17}l9 -14 9 14 -9 14Z`} />))}</g>
    <path className="rt-c-line" d={EDGE} />
    {suit && <g className="rt-c-suit">{suit === 'wave' ? WAVE.map((d) => <path key={d} d={d} />) : <path d={SUITS[suit]} />}</g>}
    {mark && <MarkAt name={mark} x={50} y={70} size={54} fill="var(--rt-suit)" />}
    {pair?.map((id, i) => <g key={id} transform={`translate(30 ${i ? 76 : 26})`}><P5AttrGlyph id={id} size={40} color="var(--rt-suit)" /></g>)}
    <text x="80" y="25" fontSize={n.length > 1 ? 15 : 22}>{n}</text><text x="20" y="131" fontSize={n.length > 1 ? 15 : 22}>{n}</text>
  </>
);

export const SuitCard = ({ children, ...art }: SuitProps & { children?: ReactNode }) => (
  <span className="rt-card"><svg viewBox="0 0 100 140" aria-hidden><SuitArt {...art} /></svg>{children}</span>
);

// ── 半日半月的面具 ──────────────────────────────────────────────────────────

const ray = (r: number, a: number) => `${(100 + r * Math.cos(a)).toFixed(1)} ${(100 + r * Math.sin(a)).toFixed(1)}`;
/** 外圈的芒：长短相间 24 根 */
export const SUN_RAYS = Array.from({ length: 24 }, (_, i) => { const a = (i * Math.PI) / 12; return `M${ray(64, a - 0.115)}L${ray(i % 2 ? 84 : 96, a)} ${ray(64, a + 0.115)}Z`; }).join('');
/** 左半是太阳、右半是月亮，画在 200×200 的格子里 */
export const SunMoonFace = () => (
  <>
    <path className="m-mid" d="M100 24C66 24 45 50 43 86c-2 42 20 84 57 90Z" />
    <path className="m-deep" d="M100 24c34 0 55 26 57 62 2 42-20 84-57 90Z" />
    <path className="m-deep" d="M52 94c10-14 26-16 38 0-6 14-28 16-38 0ZM54 75c9-9 22-11 33-4-11-1-22 0-33 4ZM100 128H89l11 12ZM100 148c-7 8-18 8-25 1 9 2 17 0 25-7Z" />
    <path className="m-mid" d="M148 94c-10-14-26-16-38 0 6 14 28 16 38 0ZM146 75c-9-9-22-11-33-4 11-1 22 0 33 4ZM100 128h11l-11 12ZM100 148c7 8 18 8 25 1-9 2-17 0-25-7Z" />
  </>
);

/** 牌背。主题包给了卡背图就用它的 */
export const CardReverse = () => {
  const skin = useUiChannel(), art = usePackImage('tarot.back');
  if (art) return <span className="rt-card"><img src={art} alt="" draggable={false} /></span>;
  return (
    <span className="rt-card">
      <svg viewBox="0 0 100 140" aria-hidden>
        <path className="rt-c-in" d="M9 9h82v122H9Z" />
        {skin === 'p5' ? (
          <g className="rt-b-star">{[52, 41, 30, 19, 9].map((r) => <polygon key={r} points={starPts(50, 71, r, -90)} />)}</g>
        ) : skin === 'p4' ? (
          <><g className="rt-b-ring">{[34, 26].map((r) => <circle key={r} cx="50" cy="70" r={r} />)}</g><path className="rt-c-suit" transform="translate(50 70) scale(1.750)" d={P4_FLOWER_PATH} /></>
        ) : skin === 'p3' ? (
          <svg x="13" y="33" width="74" height="74" viewBox="0 0 200 200"><path className="m-day" d="M100 2a98 98 0 0 0 0 196Z" /><path className="m-ray" d={SUN_RAYS} /><SunMoonFace /></svg>
        ) : (
          <><g className="rt-b-ring">{[36, 30].map((r) => <circle key={r} cx="50" cy="70" r={r} />)}</g><MarkAt name="moon" x={50} y={70} size={36} fill="var(--rt-suit)" /></>
        )}
        <path className="rt-c-line" d="M9 9h82v122H9Z" /><path className="rt-b-in" d="M15 15h70v110H15Z" />
      </svg>
    </span>
  );
};
