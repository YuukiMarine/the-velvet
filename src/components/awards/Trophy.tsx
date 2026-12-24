/**
 * 红频道挂在墙上的一枚奖章（P5R 怪盗纪念馆的 AWARD 墙）：
 *   拿到的 —— 一块歪着的黑牌，牌上一圈套一圈的金星，金色的物件压在前面，旁边闪几颗四角星
 *   没拿到的 —— 小一号的黑牌，只有黑白的星纹
 * 图形是这个应用自己的一套图标，在这里镀成金色：黑边、橙底、错开半格的亮黄面。
 * 颜色在 .aw-p5 里，单独拿出来用的地方（成就详情、解锁那一屏）外面套一层这个类。
 */
import { starPts } from '@/components/p5r/kit';
import { markOf } from '@/ui/Mark';
import { MARKS } from '@/ui/marks';
import './award-wall.css';

const PLATES = ['M-40-23 32-37 43 23-31 38Z', 'M-42-31 36-27 32 37-36 27Z', 'M-33-37 43-28 36 32-43 24Z', 'M-41-19 27-39 43 21-23 40Z'];
/** 星心、星的转角、物件往哪边歪、闪光落在哪 */
const HANG: Array<[number, number, number, number, [number, number, number][]]> = [
  [7, -4, -82, -7, [[-37, -33, 9], [39, 31, 11], [33, -41, 5]]], [-7, -1, -100, 8, [[39, -35, 10], [-41, 30, 8], [-31, 41, 5]]],
  [8, 3, -76, 6, [[-42, -28, 8], [41, -26, 5], [34, 37, 10]]], [-4, -5, -94, -9, [[40, 36, 9], [-38, 34, 6], [-29, -40, 9]]],
];
/** 四角星，半径 1 */
export const TWINKLE = 'M0-1C.06-.2.2-.06 1 0 .2.06.06.2 0 1-.06.2-.2.06-1 0-.2-.06-.06-.2 0-1Z';

/** 一圈套一圈的星 */
const Rings = ({ x, y, r, rot, a, b, step = 4.200 }: { x: number; y: number; r: number; rot: number; a: string; b: string; step?: number }) => (
  <>{Array.from({ length: Math.floor(r / step) }, (_, i) => <polygon key={i} points={starPts(x, y, r - i * step, rot, 0.5)} fill={i % 2 ? a : b} />)}</>
);

const Gold = ({ icon, tilt }: { icon: string; tilt: number }) => {
  const name = markOf(icon);
  // 用户自己填的表情没有对应的图形：整枚滤成金色
  if (!name) return <text className="aw5-gilt" y="4" fontSize="50" textAnchor="middle" dominantBaseline="central" transform={`rotate(${tilt})`}>{icon}</text>;
  const [fill, line, width = 2] = MARKS[name] as readonly [string, string?, number?];
  const draw = (color: string, fat: number) => (
    <g fill={color} stroke={color} strokeLinecap="round" strokeLinejoin="round" fillRule="evenodd">
      {fill && <path d={fill} strokeWidth={fat} />}{line && <path d={line} fill="none" strokeWidth={width + fat} />}
    </g>
  );
  return (
    <g transform={`rotate(${tilt}) translate(-31 -29) scale(2.580)`}>
      {draw('var(--aw-ink)', 3.200)}<g transform="translate(.55 .7)">{draw('var(--aw-bronze)', 0.5)}</g>{draw('var(--aw-gold)', 0.1)}
    </g>
  );
};

/** 金色的一张牌：图鉴里收到的塔罗、岁时 */
const Leaf = ({ text, tilt }: { text: string; tilt: number }) => {
  const zh = text.codePointAt(0)! > 0x2e7f, chars = zh ? Array.from(text).slice(0, 3) : [text];
  return (
    <g transform={`rotate(${tilt})`}>
      <rect x="-24" y="-35" width="48" height="70" fill="var(--aw-ink)" /><rect x="-21" y="-32" width="42" height="64" fill="var(--aw-bronze)" /><path d="M-21-32H21V8L-21 28Z" fill="var(--aw-gold)" /><rect x="-16.500" y="-27.500" width="33" height="55" fill="none" stroke="var(--aw-ink)" strokeWidth="1.500" />
      {chars.map((c, i) => <text key={i} y={zh ? (i - (chars.length - 1) / 2) * 20 : 0} textAnchor="middle" dominantBaseline="central" fill="var(--aw-ink)" fontSize={zh ? (chars.length > 2 ? 17 : 20) : Math.min(22, 34 / Math.max(1, text.length * 0.52))} style={{ fontFamily: zh ? '"Noto Sans SC Black", "Velvet Sans SC", sans-serif' : '"Velvet Yellow Display", serif', fontWeight: zh ? 900 : 400 }}>{c}</text>)}
    </g>
  );
};

export const Trophy = ({ icon, card, seed = 0, lock, plain }: { icon?: string; /** 不是奖章，是图鉴里的一张牌：牌面写这几个字 */ card?: string; seed?: number; lock?: boolean; /** 底下要压一块签：左下、右下的闪光不画 */ plain?: boolean }) => {
  const k = seed % 4, [x, y, rot, tilt, glints] = HANG[k];
  if (lock) {
    return (
      <svg aria-hidden viewBox="-50 -50 100 100" className="aw5-tr" data-lock="">
        <g transform={`rotate(${[-14, 7, -5, 11][k]})`}><path d="M-38-23 37-24 39 22-37 24Z" fill="var(--aw-ink)" /><svg x="-33" y="-19" width="66" height="38" viewBox="-33 -19 66 38"><Rings x={0} y={2} r={62} rot={-90} a="var(--aw-ink)" b="var(--aw-paper)" step={5} /></svg></g>
      </svg>
    );
  }
  return (
    <svg aria-hidden viewBox="-50 -50 100 100" className="aw5-tr">
      <path d={PLATES[k]} fill="var(--aw-ink)" />
      <Rings x={x} y={y} r={48} rot={rot} a="var(--aw-stripe)" b="var(--aw-ink)" />
      {card ? <Leaf text={card} tilt={tilt * 1.6} /> : <Gold icon={icon ?? ''} tilt={tilt} />}
      {glints.filter(([, gy]) => !plain || gy < 0).map(([gx, gy, r], i) => <path key={i} d={TWINKLE} transform={`translate(${gx} ${gy}) scale(${r})`} fill="var(--aw-glint)" stroke="var(--aw-ink)" strokeWidth={0.13} />)}
    </svg>
  );
};
