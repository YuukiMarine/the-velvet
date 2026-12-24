/**
 * 黄频道的五项属性：P4R 的 SOCIAL STATUS（官方公开的 4K 截图量的）。
 *   暗下来的教室，一块柠檬黄的大圆盘套着橙圈和一圈半透明的棕；左上两行斜体大字，前几个字母淡进暗处；
 *   中间五边形一圈套一圈，一圈一级：橙色的一块到这一级，后面露出来的橄榄色是往下一级攒了多少；
 *   五枚圆徽章压在五个角上：两截颜色的圆、探出去的图标、描边的白字、大数字、✦称号。
 * 尖上那团光标的是刚涨的一项；统计页里标选中的那项（没选就标最高的）。
 * 升级（up）：一枚金色的音符从左下飞到那个角上，撞出一团光，橙色那块往外顶一圈，徽章放大、换数字。
 */
import { Fragment, useId, type CSSProperties } from 'react';
import { wordEm } from '@/components/cheer/fit';
import { t } from '@/i18n/core';
import { Spot, type SocialProps, type StatFace } from './face';
import './social-p4.css';

const vars = (o: Record<string, string | number>) => o as CSSProperties;
/** 五边形的中心、满级那一圈的半径、整个歪了几度；五枚徽章各自的方位和远近是量的，不是正好 72° 一个 */
const CX = 188, CY = 408, TOP = 81.2, LEAN = -85.2, SPOT = [[-86, 137], [-12, 131], [57.5, 137], [132, 137], [199, 134]];
const at = (deg: number, r: number): [number, number] => [CX + r * Math.cos((deg * Math.PI) / 180), CY + r * Math.sin((deg * Math.PI) / 180)];
const poly = (r: (i: number) => number, turn = 0) => Array.from({ length: 5 }, (_, i) => at(LEAN + turn + i * 72, r(i)).map((n) => n.toFixed(1)).join(',')).join(' ');
const STAR = 'M0-7C.9-1.700 1.700-.9 7 0 1.700.9.9 1.700 0 7-.9 1.700-1.700.9-7 0-1.700-.9-.9-1.700 0-7Z';

/** 照 P4R 的画法：一整块深色剪影探出圆外，里面只留一两笔亮的。at = 摆在圆心的哪儿、放多大 */
const SHAPE: Record<string, { at: string; d: string; lit?: JSX.Element }> = {
  knowledge: { at: '-7 -27', d: 'M-2-15C-10-23-22-24-31-20V17C-22 13-10 13-2 21ZM2-15C10-23 22-24 31-20V17C22 13 10 13 2 21Z', lit: <path d="M-25-11C-18-13-12-12-8-8M-25-2C-18-4-12-3-8 1M25-11C18-13 12-12 8-8M25-2C18-4 12-3 8 1" fill="none" strokeWidth="3" /> },
  guts: { at: '-8 -26', d: 'M-38-9-32-22-18-24-10-14-10-9 8-6 10-14 24-20 37-12 39 6 30 19 15 20 5 11 5 4-13 1-15 9-28 14-38 6Z', lit: <><path d="M18-9 27-6 28 5 21 11 12 8 11-4Z" fill="none" strokeWidth="3.400" strokeLinejoin="round" /><path d="M-12-5 7-2" fill="none" strokeWidth="3" /><path d="M-32-4-29-14-21-17" fill="none" strokeWidth="3" strokeLinejoin="round" /></> },
  dexterity: { at: '-7 -27', d: 'M0-28A28 28 0 1 1 0 28A28 28 0 1 1 0-28Z', lit: <><circle r="16.500" fill="none" strokeWidth="5" /><circle r="5.500" stroke="none" /></> },
  kindness: { at: '-9 -25', d: 'M-4 8C-26 11-34-6-32-19-16-24-1-13 0 0 0-18 13-29 32-29 36-10 24 4 6 5 6 12 8 20 10 28H-1C-3 20-4 14-4 8Z', lit: <path d="M-23-11C-15-10-10-6-6-1M24-21C16-17 11-12 7-7" fill="none" strokeWidth="3" /> },
  charm: { at: '-7 -24', d: 'M-35-14C-20-24 20-24 35-14 36 9 20 21 8 11 4 8-4 8-8 11-20 21-36 9-35-14Z', lit: <><ellipse cx="-16.500" cy="-3" rx="8" ry="5" stroke="none" /><ellipse cx="16.500" cy="-3" rx="8" ry="5" stroke="none" /></> },
};

/** 名字太长就折成两行（中文对半，西文找空格）；折不开的长单词自己往左多占一点 */
const halve = (s: string): string[] => {
  if (wordEm(s) <= 4.6) return [s];
  if (/[\u3400-\u9fff]/.test(s)) { const n = Math.ceil([...s].length / 2); return [[...s].slice(0, n).join(''), [...s].slice(n).join('')]; }
  const w = s.split(/\s+/), n = Math.ceil(w.length / 2);
  return w.length > 1 ? [w.slice(0, n).join(' '), w.slice(n).join(' ')] : [s];
};

const Badge = ({ m, id, big, lv }: { m: StatFace; id: string; big: boolean; lv: string }) => {
  const g = SHAPE[m.id], title = m.title, long = lv.length > 1, far = long ? 40 : big ? 58 : 48;
  const lines = halve(m.name), wide = Math.max(...lines.map((l) => wordEm(l))), word = lines.length < 2 && wide > 4.6, size = Math.min(lines.length > 1 ? 17 : 28, (word ? 70 : 62) / wide - (long ? 2 : 0));
  /** 满级以后数字不再动：角上添一小截，有星写星，没星写 MAX */
  const top = m.stars ? `★${m.stars}` : m.lv >= m.top ? t('stat.max') : '';
  const put = (text: string, x: number, y: number, s: number, cls: string, end = false) => <text x={x} y={y} fontSize={s.toFixed(1)} textAnchor={end ? 'end' : undefined} className={cls}>{text}</text>;
  return (
    <svg aria-hidden viewBox="-62 -62 124 124">
      <clipPath id={`h${id}`}><path d="M-80 26 80-22V90H-80Z" /></clipPath><clipPath id={`k${id}`}><path d="M-46 8 46-15V46H-46Z" /></clipPath>
      <circle r="47" fill="var(--a)" /><circle r="47" fill="var(--b)" clipPath={`url(#h${id})`} />
      <g transform={`translate(${g.at}) rotate(-8)`}>
        <path d={g.d} fill="var(--a)" stroke="var(--a)" strokeWidth="7" strokeLinejoin="round" /><path d={g.d} fill="var(--b)" /><path d={g.d} fill="var(--c)" clipPath={`url(#k${id})`} />
        <g fill="var(--a)" stroke="var(--a)" strokeLinecap="round">{g.lit}</g>
      </g>
      <g transform="rotate(-8)">
        {[1, 0].map((k) => <g key={k} className={k ? 'ss4-rim' : undefined}>
          {lines.map((l, i) => <Fragment key={i}>{put(l, word ? -53 : -48, 17 - (lines.length - 1 - i) * size * 1.04, size, 'ss4-nm')}</Fragment>)}{put(lv, 55, 13, far, 'ss4-lv', true)}{top && put(top, 57, 9 - far * 0.74, 13, 'ss4-top', true)}
        </g>)}
        <path d={STAR} transform={`translate(${-Math.min(29, title.length * 5.500 + 5)} 30) scale(.72)`} fill="var(--t)" />
        {put(title, -Math.min(29, title.length * 5.500 + 5) + 7, 34, Math.min(11.500, 58 / wordEm(title)), 'ss4-tt')}
      </g>
    </svg>
  );
};

/** 金色的八分音符：圆头套橙心，一根往上收的杆，一面大旗；棕色那层是厚度。圆头的正中是 (0,0) */
const Note = () => (
  <>
    <circle r="33" fill="#fffbb0" opacity=".16" /><circle r="22" fill="#fffbb0" opacity=".2" />
    <path d="M4-13C12-9 17 0 13 10 9 19-2 23-12 18L-6 15C4 16 11 8 11 0L32-80 34-79 40-64C46-55 58-42 58-28 59-19 50-19 42-17 38-15 36-13 33-10 35-20 49-22 46-34 43-42 37-46 31-50L16 2Z" fill="#6b2400" />
    <circle r="14.500" fill="#f6ff66" /><circle r="8.200" fill="#ffb71e" /><path d="M11.500 1 29-65 34-79 34-52 28-47 14.500 0Z" fill="#f08200" />
    <path d="M34-79C38-62 59-46 58-31 57-23 48-25 40-22 36-20 34-17 32-15 33-26 48-26 46-37 43-46 31-48 29-64Z" fill="#f3ff5c" />
    <path d="M-12-22C-11-12-9-10 1-9-9-8-11-6-12 4-13-6-15-8-25-9-15-10-13-12-12-22Z" fill="#ffffff" />
  </>
);

export const SocialP4 = ({ five, who, onPick, up, from = 1, was }: SocialProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), words = t('stat.five.word.p4').split(' '), size = Math.min(70, 300 / Math.max(...words.map((w) => wordEm(w))));
  const got = (m: StatFace) => (TOP * Math.min(m.lv, m.top)) / m.top, then = (m: StatFace) => got(m) + (TOP / m.top) * (m.lv >= m.top ? 0 : m.toward ?? 0), on = up ?? who;
  const rings = five[0].top > 8 ? 5 : five[0].top, lit = five.some((m) => m.id === on) ? five.findIndex((m) => m.id === on) : five.reduce((b, m, i) => (then(m) > then(five[b]) ? i : b), 0);
  const [fx, fy] = at(LEAN + lit * 72, got(five[lit]));
  /** 橙色那块：先画涨之前的，再换成涨之后的 */
  const before = five.map((m) => (m.id === up ? { ...m, lv: from, toward: 1, title: was ?? m.title } : m));
  const core = (all: StatFace[], cut: string) => (
    <>
      <polygon points={poly((i) => then(all[i]))} fill="var(--ss4-g0)" stroke="var(--ss4-g1)" strokeWidth="1.600" strokeLinejoin="round" />
      <g clipPath={`url(#${cut})`}>{Array.from({ length: rings }, (_, i) => rings - i).map((k) => <polygon key={k} points={poly(() => (TOP * k) / rings + 0.6)} fill={`var(--ss4-o${Math.min(4, Math.round(((k - 1) / Math.max(1, rings - 1)) * 4))})`} />)}</g>
      <path d={STAR} transform={`translate(${CX} ${CY})`} fill="#000000" />
    </>
  );
  return (
    <div className="ss4">
      <svg aria-hidden className="ss4-room" viewBox="0 0 390 646">
        <rect x="-1500" y="-200" width="3400" height="1100" fill="var(--ss4-0)" />
        <g fill="var(--ss4-1)">{Array.from({ length: 34 }, (_, i) => <rect key={i} x={132 + i * 19 + (i % 3) * 2} y={i % 4 ? 6 : 14} width={9 + (i * 7) % 6} height={38 - (i % 4 ? 0 : 8)} opacity={0.5 + ((i * 5) % 7) / 14} />)}{Array.from({ length: 30 }, (_, i) => <rect key={`b${i}`} x={210 + i * 21} y={64} width={8 + (i * 5) % 8} height={42} opacity={0.4 + ((i * 3) % 6) / 12} />)}</g>
        <path d="M-1500 50H1900v10H-1500zM120 108H1900v9H120z" fill="var(--ss4-2)" opacity=".6" />
        <path d="M-1500-40H-30L6 150H-1500ZM18-40h34l6 168H24Z" fill="var(--ss4-3)" /><path d="M66-40h58v190H78Z" fill="var(--ss4-2)" /><circle cx="98" cy="14" r="22" fill="var(--ss4-4)" /><circle cx="98" cy="14" r="17" fill="var(--ss4-2)" opacity=".35" />
        <path d="M-1500 430 60 396 150 470 90 760H-1500Z" fill="var(--ss4-1)" opacity=".8" /><path d="M-1500 470 30 440 96 486 60 512-1500 560Z" fill="var(--ss4-2)" /><path d="M-60 456 6 452 18 462-50 468ZM-20 494 28 486 44 496-6 508Z" fill="var(--ss4-4)" opacity=".5" /><path d="M-90 540-20 520 0 700H-90ZM420 480 900 440V800H420Z" fill="var(--ss4-3)" />
      </svg>
      <svg aria-hidden className="ss4-art" viewBox="0 0 390 646">
        <defs>
          <linearGradient id={`d${id}`} gradientUnits="userSpaceOnUse" x1="10" x2="410" y1="300" y2="360"><stop offset="0" stopColor="var(--ss4-d0)" /><stop offset=".62" stopColor="var(--ss4-d1)" /><stop offset="1" stopColor="var(--ss4-d1)" /></linearGradient>
          <linearGradient id={`w${id}`} gradientUnits="userSpaceOnUse" x1="0" x2="318" y1="0" y2="0"><stop offset="0" stopColor="var(--ss4-w)" stopOpacity=".28" /><stop offset=".3" stopColor="var(--ss4-w)" stopOpacity=".5" /><stop offset=".62" stopColor="var(--ss4-w)" /><stop offset=".9" stopColor="var(--ss4-w)" /><stop offset="1" stopColor="var(--ss4-w2)" /></linearGradient>
          <radialGradient id={`f${id}`}><stop offset="0" stopColor="#ffffff" /><stop offset=".3" stopColor="#ffffff" stopOpacity=".75" /><stop offset="1" stopColor="#ffffff" stopOpacity="0" /></radialGradient>
          <clipPath id={`v${id}`}><polygon points={poly((i) => got(five[i]))} /></clipPath>{up && <clipPath id={`o${id}`}><polygon points={poly((i) => got(before[i]))} /></clipPath>}<clipPath id={`l${id}`}><circle cx="212" cy="408" r="212" /></clipPath>
        </defs>
        <g className="ss4-disc">
          <circle cx="206" cy="426" r="296" fill="var(--ss4-r2)" /><circle cx="206" cy="420" r="250" fill="var(--ss4-r1)" /><circle cx="212" cy="408" r="212" fill={`url(#d${id})`} />
          <path d="M300 150C250 280 262 460 420 550V150Z" fill="#ffffff" opacity=".13" clipPath={`url(#l${id})`} />
        </g>
        <g className="ss4-rays" fill="none" stroke="var(--ss4-ray)" strokeLinecap="round">
          <circle cx={CX} cy={CY} r="139" strokeWidth="2.800" strokeDasharray="0 6.720" /><path d="M197 268 204-60M55 364-1405-336M319 378 1847 10M97 506-797 1502M261 524 915 1532" strokeWidth="2" strokeDasharray="0 5" opacity=".7" />
        </g>
        <g className="ss4-five">
          <polygon points={poly(() => 158, 1.500)} fill="var(--ss4-ray)" opacity=".3" /><polygon points={poly(() => 132, 1)} fill="var(--ss4-ray)" opacity=".55" /><polygon points={poly(() => 113, 1.500)} fill="var(--ss4-p0)" />
          {Array.from({ length: rings }, (_, i) => rings - i).map((k) => <polygon key={k} points={poly(() => (TOP * k) / rings)} fill={`var(--ss4-p${(rings - k) % 2 ? 2 : 1})`} />)}
          {Array.from({ length: rings }, (_, k) => Array.from({ length: 5 }, (__, i) => { const [x, y] = at(LEAN + i * 72, (TOP * (k + 1)) / rings); return <circle key={`${k}${i}`} cx={x} cy={y} r="1.100" fill="var(--ss4-dot)" />; }))}
        </g>
        {up && <g className="ss4-core ss4-old">{core(before, `o${id}`)}</g>}
        <g className="ss4-core" data-up={up && ''}>{core(five, `v${id}`)}</g>
        <g key={lit} className="ss4-flare" data-up={up && ''} transform={`translate(${fx.toFixed(1)} ${fy.toFixed(1)})`}><circle r="23" fill={`url(#f${id})`} /></g>
        <g className="ss4-word" fill={`url(#w${id})`} transform="rotate(-9)">{words.map((w, i) => <text key={i} x={i * 22 - 4} y={114 + i * size * 0.84} fontSize={size.toFixed(1)}>{w}</text>)}<text className="ss4-cap" x="20" y={114 + (words.length - 1) * size * 0.84 + 22} fontSize="14" fill="var(--ss4-w)">{t('stat.five.name')}</text></g>
      </svg>
      {up && <svg aria-hidden className="ss4-art ss4-fly" viewBox="0 0 390 646"><g transform={`translate(${fx.toFixed(1)} ${fy.toFixed(1)})`}><g className="ss4-note"><Note /></g></g></svg>}
      {five.map((m, i) => {
        const [x, y] = at(SPOT[i][0], SPOT[i][1]), hot = m.id === up;
        return (
          <Spot key={m.id} m={m} who={who} onPick={onPick} up={up} className="ss4-b" style={vars({ left: `calc(var(--u) * ${x.toFixed(1)})`, top: `calc(var(--u) * ${y.toFixed(1)})`, '--i': i, '--ox': i === 1 ? '100%' : i === 4 ? '0%' : '50%' })}>
            {hot && from !== m.lv && <Badge m={before[i]} id={`${id}w${i}`} big={false} lv={String(from)} />}
            <Badge m={m} id={`${id}${i}`} big={m.id === on} lv={String(m.lv)} />
          </Spot>
        );
      })}
    </div>
  );
};
