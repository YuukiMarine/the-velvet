/**
 * 黄频道的钱牌照 P4R 买饮料那一屏排：左边一条菜单，右边是店门口的实景，右上角压着价钱牌，底下一块 INFO 和「所持数」。
 * 这里是实景和价钱牌上那个毛笔味的 ¥。贩卖机、货架、砖墙都是拿色块拼的，没有牌子，也没画人。
 */
import { memo } from 'react';

/** 一格货架上的八样：形状（瓶 / 罐 / 矮罐）和颜色 */
type Drink = readonly ['b' | 'c' | 's', string];
const SHELF: readonly (readonly Drink[])[] = [
  [['b', '#5b4a78'], ['b', '#3c3654'], ['b', '#2f8fc4'], ['b', '#2ba287'], ['b', '#dfe6ea'], ['s', '#e0a02c'], ['c', '#d8dde4'], ['c', '#b9c4d6']],
  [['c', '#b3283c'], ['c', '#3fae52'], ['s', '#8a6bc4'], ['s', '#8cc63c'], ['c', '#e8b53a'], ['c', '#1f8fc6'], ['c', '#1f8fc6'], ['c', '#1f8fc6']],
  [['c', '#a99ad8'], ['c', '#a99ad8'], ['c', '#c9d98a'], ['c', '#c9d98a'], ['c', '#5aa7e8'], ['c', '#5aa7e8'], ['c', '#7a5a48'], ['c', '#7a5a48']],
  [['b', '#2ba287'], ['b', '#dfe6ea'], ['b', '#e0702c'], ['b', '#e0702c'], ['c', '#b3283c'], ['c', '#d8dde4'], ['s', '#e0a02c'], ['s', '#e0a02c']],
];
/** 一瓶 / 一罐：底边在 y，左边在 x，宽 7.6 */
const shape = (kind: Drink[0], x: number, y: number) => kind === 'b'
  ? `M${x} ${y}v-10.5q0-3 2.2-4.2v-3.6h3.2v3.6q2.2 1.2 2.2 4.2v10.5z`
  : kind === 'c' ? `M${x} ${y}v-14.6l1-1.4h5.6l1 1.4v14.6z` : `M${x} ${y}v-10l1-1.2h5.6l1 1.2v10z`;

const Machine = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 18)`}>
    <path className="b2" d="M-7 5L0 0V190H-7Z" />
    <path className="b1" d="M0 0H92V190H0Z" />
    <path className="b0" d="M0 0H92V3H0Z" />
    <path className="g0" d="M6 8H86V122H6Z" /><path className="g1" d="M6 8H86V17H6Z" /><path className="lamp" d="M16 10.4H74V12.8H16Z" />
    {SHELF.map((row, r) => {
      const y = 33 + r * 28;
      return (
        <g key={r}>
          {row.map(([kind, fill], i) => <path key={i} d={shape(kind, 9.4 + i * 9.4, y)} fill={fill} />)}
          {row.map((_, i) => <path key={i} className="shine" d={`M${10.6 + i * 9.4} ${y - 9}h1.5v7.4h-1.5z`} />)}
          <path className="rail" d={`M6 ${y}H86V${y + 2.6}H6Z`} /><path className="step" d={`M6 ${y + 2.6}H86V${y + 9}H6Z`} />
          {row.map((_, i) => <path key={i} className="btn" d={`M${9.6 + i * 9.4} ${y + 4.2}h7.2l-.9 2.8h-5.4z`} />)}
        </g>
      );
    })}
    <path className="p0" d="M6 127H46V146H6Z" /><path className="p1" d="M6 146L22 131L30 138L37 133L46 141V146Z" />
    <circle className="p2" cx="37.5" cy="132.5" r="3.2" />
    <path className="hole" d="M52 128H64V135H52ZM52 139H64V146H52ZM70 128H86V135H70ZM74 139H82V146H74Z" />
    <path className="slot" d="M54 142H62V143.4H54Z" />
    <path className="blue" d="M0 151H92V190H0Z" /><path className="hole" d="M8 158H62V172H8ZM72 160H84V172H72Z" /><path className="slot" d="M32 163.6H38V167H32ZM41 163.6H47V167H41Z" />
  </g>
);

/** 砖墙：一层错半块 */
const BRICKS = (() => {
  let d = '';
  for (let r = 0; r < 20; r++) { const y = 10 + r * 10; d += `M352 ${y}H1400`; for (let x = 352 + (r % 2 ? 13 : 0); x < 1400; x += 26) d += `M${x} ${y}v10`; }
  return d;
})();

/** 一只塑料箱：左上角在 (x, y)，宽 46 高 21 */
const Crate = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}><path className="crt0" d="M0 0H46V21H0Z" /><path className="crt1" d="M0 0H46V4H0Z" /><path className="crt2" d="M5 8H14V16H5ZM18.5 8H27.5V16H18.5ZM32 8H41V16H32Z" /></g>
);

/** 店门口：遮雨棚、卷帘门、两台亮着的贩卖机、砖墙；两块黄影是原作画面自带的斜切 */
export const VendScene = memo(function VendScene() {
  return (
    <span aria-hidden className="wl4-scene">
      <svg viewBox="0 0 390 196" preserveAspectRatio="xMinYMin meet">
        <path className="wall" d="M0 0H1400V196H0Z" />
        <path className="shut" d="M60 26H352V196H60Z" /><path className="fold" d="M60 40H352M60 54H352M60 68H352M60 82H352M60 96H352M60 110H352M60 124H352M60 138H352M60 152H352M60 166H352M60 180H352" />
        <path className="brick" d="M352 10H1400V196H352Z" /><path className="seam" d={BRICKS} />
        <path className="awn" d="M0 0H1400V13H0Z" /><path className="awn2" d="M0 13H1400V19H0Z" />
        <Machine x={160} /><Machine x={262} />
        <path className="pipe" d="M440 19H446V196H440ZM438 60H448V64H438ZM438 140H448V144H438Z" />
        <Crate x={372} y={175} /><Crate x={375} y={154} /><Crate x={371} y={133} />
        <path className="wood" d="M470 44H596V122H470Z" /><path className="cork" d="M475 49H591V117H475Z" />
        <path className="note" d="M482 56H506V88H482ZM511 60H545V82H511ZM550 54H584V74H550ZM514 88H536V112H514ZM544 80H572V110H544Z" /><path className="ink" d="M486 62H502V64H486ZM486 68H502V70H486ZM486 74H496V76H486ZM516 66H540V68H516ZM516 72H534V74H516ZM554 60H580V62H554ZM554 66H572V68H554ZM548 86H568V88H548ZM548 92H568V94H548ZM548 98H560V100H548Z" />
        <path className="wood" d="M642 150H790V157H642ZM642 128H790V134H642ZM654 134H660V196H654ZM772 134H778V196H772Z" />
        <path className="shade" d="M0 0H262L0 158Z" /><path className="shade2" d="M1400 0V196H306L620 0Z" />
        <path className="e1" d="M132 0H136L166.7 196H162.7Z" /><path className="e2" d="M136 0H137.6L168.3 196H166.7Z" /><path className="e3" d="M137.6 0H141L171.7 196H168.3Z" /><path className="e4" d="M141 0H143.6L174.3 196H171.7Z" />
      </svg>
    </span>
  );
});

/** 原作价钱牌上的 ¥：左臂是一笔重的，右臂和两横都细 */
export const YenBrush = () => (
  <svg aria-hidden className="wl4-yen" viewBox="0 0 28 38"><path d="M2.6 4.2L9.6 0Q14.4 8.4 16 15.8L24.8 1.6L26.4 2.6L16.6 20.2L16 23H25.6L25.4 25.2H15.4L14.6 28.6H24L23.8 30.8H14L11.8 38L9 37.4L11 30.8H1.4L1.6 28.6H11.7L12.6 25.2H2L2.2 23H13L13.4 21Q10.6 12 2.6 4.2Z" /></svg>
);
