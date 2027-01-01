/**
 * 软件简介的四张图（第 48 批 c）：记录变成点数、要做的事一件件勾、同伴和影时间、助手。
 * 全是代码画的，颜色走 intro.css 的变量，所以四个频道各是各的样子；第三张用的是 App 里自己的牌面和面具。
 * 五项属性写的是用户自己起的名字。画板 360×300。
 */
import type { ReactNode } from 'react';
import { MaskArt } from '@/components/battle/codex/MaskArt';
import type { AttributeNames } from '@/types';
import { useSvgId } from '@/ui/svgId';

export type IntroLook = 'p3' | 'p4' | 'p5' | 'p0';
const IDS = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'] as const;
const Word = ({ children, x = 8, y = 62 }: { children: string; x?: number; y?: number }) => <text className="ia-word" x={x} y={y}>{children}</text>;
/** 一块板：歪着、带影子。字从里面的 (x, y) 起 */
const Slip = ({ x, y, w, h, turn = 0, tone = 'plate', children }: { x: number; y: number; w: number; h: number; turn?: number; tone?: 'plate' | 'dark' | 'hot'; children: ReactNode }) => (
  <g transform={`translate(${x} ${y}) rotate(${turn} ${w / 2} ${h / 2})`}>
    <path className="ia-cast" d={`M6 5H${w + 8}L${w} ${h + 6}H-1Z`} /><path className={`ia-${tone}`} d={`M7 0H${w}L${w - 7} ${h}H0Z`} />{children}
  </g>
);
const Chip = ({ x, y, w, children }: { x: number; y: number; w: number; children: ReactNode }) => <g transform={`translate(${x} ${y})`}><path className="ia-chip" d={`M5 0H${w}L${w - 5} 19H0Z`} /><text className="ia-chipt" x={w / 2} y="14" textAnchor="middle">{children}</text></g>;
const spark = (x: number, y: number, r: number) => `M${x} ${y - r}C${x + r * 0.12} ${y - r * 0.2} ${x + r * 0.2} ${y - r * 0.12} ${x + r} ${y}C${x + r * 0.2} ${y + r * 0.12} ${x + r * 0.12} ${y + r * 0.2} ${x} ${y + r}C${x - r * 0.12} ${y + r * 0.2} ${x - r * 0.2} ${y + r * 0.12} ${x - r} ${y}C${x - r * 0.2} ${y - r * 0.12} ${x - r * 0.12} ${y - r * 0.2} ${x} ${y - r}Z`;
const Box = ({ x, y, on, bare }: { x: number; y: number; on?: boolean; /** 直接画在底上，不在板子上 */ bare?: boolean }) => <g transform={`translate(${x} ${y})`}><path className="ia-box" data-bare={bare || undefined} d="M3 0H16L13 15H0Z" />{on && <path className="ia-tick" d="M2.500 7.500 6.500 11.500 15-1.500" />}</g>;

/** 1 写一句，点数飞进五角星 */
const Grow = ({ names }: { names: AttributeNames }) => {
  const c = { x: 250, y: 188 }, len = [72, 68, 50, 62, 44];
  const at = (i: number, r: number, off = 0) => { const a = -Math.PI / 2 + ((i + off) * Math.PI * 2) / 5; return [c.x + Math.cos(a) * r, c.y + Math.sin(a) * r] as const; };
  const round = (k: number, w: number) => len.flatMap((r, i) => [at(i, r * k), at(i, w, 0.5)]).map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
  return (
    <>
      <Word>JOURNAL</Word>
      {[28, 54, 80].map((r) => <circle key={r} className="ia-ring" cx={c.x} cy={c.y} r={r} />)}
      {IDS.map((id, i) => { const [x, y] = at(i, 80); return <line key={id} className="ia-ring" x1={c.x} y1={c.y} x2={x} y2={y} />; })}
      <polygon className="ia-star" points={round(1, 27)} /><polygon className="ia-starlit" points={round(0.62, 16)} />
      {IDS.map((id, i) => { const [x, y] = at(i, i === 0 ? 92 : 97); return <text key={id} className="ia-name" x={Math.min(x, 334)} y={y + 5} textAnchor="middle">{names[id].slice(0, 4)}</text>; })}
      <Slip x={12} y={212} w={142} h={46} turn={3} tone="dark"><text className="ia-line" x="17" y="29">读完一本书</text></Slip>
      <Slip x={14} y={86} w={154} h={60} turn={-5}><text className="ia-big" x="17" y="28">晨跑三公里</text><Chip x={16} y={35} w={72}>{names.guts.slice(0, 4)} +2</Chip></Slip>
      <path className="ia-fly" d="M172 104C200 92 214 112 226 134" /><path className="ia-fly" d="M158 236C178 238 192 232 206 220" />
      <path className="ia-spark" d={`${spark(194, 92, 11)}${spark(216, 108, 7)}${spark(178, 224, 8)}${spark(30, 176, 6)}`} />
    </>
  );
};

/** 2 大事、今天的、做完的、连着好多天的，旁边是数日子的卡和一个愿望 */
const Do = () => (
  <>
    <Word>TASKS</Word>
    <Slip x={16} y={84} w={212} h={46} tone="dark">
      <text className="ia-tag" x="16" y="29">BIG</text><text className="ia-line" x="52" y="20">把论文写完</text>
      <rect className="ia-slot" x="52" y="28" width="130" height="6" /><rect className="ia-fill" x="52" y="28" width="65" height="6" /><text className="ia-small" x="204" y="20" textAnchor="end">2/4</text>
    </Slip>
    <Slip x={10} y={144} w={230} h={50} turn={-1.500}><Box x={18} y={17} /><text className="ia-big" x="47" y="32">喝一杯水</text><text className="ia-next" x="214" y="32" textAnchor="end">NEXT</text></Slip>
    <g transform="translate(22 208)"><Box x={10} y={4} on bare /><text className="ia-gone" x="40" y="17">练琴半小时</text><path className="ia-cut" d="M38 11.500H120" /></g>
    <g transform="translate(20 246)"><Box x={10} y={4} bare /><text className="ia-open" x="40" y="17">背十个单词</text><Chip x={126} y={2} w={82}>连续 12 天</Chip></g>
    <g transform="translate(252 50) rotate(8 48 68)">
      <path className="ia-cast" d="M6 7H104V145H6Z" /><path className="ia-plate" d="M0 0H98V138H0Z" /><path className="ia-frame" d="M6 6H92V132H6Z" />
      <text className="ia-tag" x="49" y="31" textAnchor="middle">考试</text><text className="ia-num" x="49" y="90" textAnchor="middle">12</text><text className="ia-big" x="49" y="118" textAnchor="middle">天后</text>
    </g>
    <Slip x={246} y={228} w={100} h={38} turn={-5} tone="hot"><text className="ia-say" x="50" y="25" textAnchor="middle">去看海</text></Slip>
    <path className="ia-spark" d={`${spark(240, 76, 8)}${spark(350, 214, 7)}${spark(238, 220, 6)}`} />
  </>
);

/** 3 左边是身边的人，右边是影时间 */
const Bond = ({ look }: { look: IntroLook }) => {
  const id = useSvgId('ia-bond'), deck = look === 'p0' ? 'p3' : look, pic = (n: string) => `${import.meta.env.BASE_URL}tarot/${deck}/${n}.webp`;
  return (
    <>
      <clipPath id={id}><path d="M218 0H360V300H146Z" /></clipPath>
      <g clipPath={`url(#${id})`}>
        <path className="ia-night" d="M140 0H360V300H140Z" /><circle className="ia-halo" cx="284" cy="122" r="98" /><circle className="ia-moon" cx="284" cy="122" r="76" />
        <path className="ia-tower" d="M140 300V252H162V230H180V252H196V190H208V168H217V190H228V244H246V218H264V300ZM264 300V236H284V206H295V188H304V206H315V256H332V232H350V300ZM342 300V262H360V300Z" />
        <MaskArt id="raven" look={look} x="206" y="52" width="150" height="150" />
      </g>
      <path className="ia-edge" d="M218 0 146 300" />
      {[['lovers', 14, 44, -9], ['star', 84, 30, 5]].map(([n, x, y, r]) => (
        <g key={n} transform={`translate(${x} ${y}) rotate(${r} 50 84)`}><path className="ia-cast" d="M6 7H108V176H6Z" /><path className="ia-plate" d="M-3-3H103V171H-3Z" /><image href={pic(n as string)} width="100" height="168" preserveAspectRatio="xMidYMid slice" /></g>
      ))}
      <Slip x={18} y={228} w={128} h={38} turn={-4}><text className="ia-big" x="64" y="26" textAnchor="middle">羁绊 Lv.4</text></Slip>
    </>
  );
};

/** 4 你说一句，它记好 */
const Help = () => (
  <>
    <Word y={286}>ASSIST</Word>
    <g transform="translate(-12 78) scale(8)"><path className="ia-cat" d="M6.600 2.300 10 5.550Q12 5.100 14 5.550L17.400 2.300 18.330 7.300A8 8.500 0 1 1 5.670 7.300Z" /><path className="ia-eye" d="M6.900 12.700Q8.600 10.800 10.400 12.900 8.600 14.500 6.900 12.700ZM13.600 12.900Q15.400 10.800 17.100 12.700 15.400 14.500 13.600 12.900Z" /></g>
    <Slip x={172} y={28} w={170} h={44} turn={2} tone="hot"><text className="ia-say" x="85" y="29" textAnchor="middle">午饭花了 28</text></Slip>
    <Slip x={134} y={92} w={212} h={66} turn={-2}><text className="ia-big" x="18" y="29">记好了，餐饮 28 元</text><text className="ia-sub" x="17" y="51">今天还能花 86</text></Slip>
    <Slip x={160} y={182} w={184} h={42} turn={1.500} tone="hot"><text className="ia-say" x="92" y="28" textAnchor="middle">明早提醒我交表</text></Slip>
    <Slip x={166} y={242} w={166} h={38} turn={-2} tone="dark"><text className="ia-line" x="18" y="25">加好了，就在清单里</text></Slip>
    <path className="ia-spark" d={`${spark(154, 50, 10)}${spark(146, 176, 7)}${spark(28, 84, 7)}`} />
  </>
);

export const IntroArt = ({ n, look, names }: { n: number; look: IntroLook; names: AttributeNames }) => (
  <svg className={`ia ia-${look}`} viewBox="0 0 360 300" aria-hidden>
    <rect className="ia-bg" width="360" height="300" /><path className="ia-beam" d="M84 0H138L8 300H-46ZM188 0H214L84 300H58ZM340 0H410L280 300H210Z" />
    {n === 0 ? <Grow names={names} /> : n === 1 ? <Do /> : n === 2 ? <Bond look={look} /> : <Help />}
  </svg>
);
