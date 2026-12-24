/**
 * 黄频道的「总攻击」，照 P4R 的 CHANCE：黄橙绿几道弯弧共用一个箭头尖，弧上压着半透明的大字，
 * 深色的签说这一下是什么；整条都能按。
 * 出场照预告片 98.60 秒起逐帧对过：绿的领头，几道弧带着圆头从右下跑到左边、绕上去收成箭尖；
 * 按键先显出来，签先是平灰、再铺开深色、最后才上字；大字从右往左一个个显。时刻在 chance-p4.css
 */
import { useId, type ReactNode } from 'react';
import { useT } from '@/i18n/core';
import { Mark } from '@/ui/Mark';
import './chance-p4.css';

type Point = [x: number, y: number];
/** 每道弧三个数：最左在哪、最低在哪、到右边多高。从外往里排，共用左上那个箭头 */
const EDGES: [left: number, low: number, end: number][] = [[-38, 86, 71], [-27, 82, 68.5], [-15, 78.5, 66.5], [5, 71, 61], [30, 63, 55], [50, 45, 23], [61, 36, 6]];
const trace = ([l, m, e]: (typeof EDGES)[number]): Point[] => {
  const k = (l + 38) / 99, x = 93 + 2 * k, y = -35.5 + 3.5 * k, side = 24 - 32 * k;
  return [[x, y], [x - 28 + 10 * k, y - 9 + 7 * k], [l, y - 18 + 10 * k], [l, side], [l, side + (m - side) * .62], [l + (152 - l) * .5, m], [152, m], [254, m], [330, e + (m - e) * .34], [420, e], [560, e - (m - e) * .8], [820, e - 40], [1400, e - 90]];
};
const curve = (p: Point[]) => p.slice(1).reduce((d, [x, y], i) => `${d}${i % 3 ? ' ' : 'C'}${x.toFixed(1)} ${y.toFixed(1)}`, '');
const lines = EDGES.map(trace), inner = [...lines[6]].reverse(), back = `L${inner[0].join(' ')}${curve(inner)}Z`;
/** 第 n 道往里全部填上，后画的盖住先画的 */
const bands = lines.slice(0, 6).map(p => `M${p[0].join(' ')}${curve(p)}${back}`);
/** 每道弧跑出来的路：沿着它自己的中线，从右边进来、贴着底往左、绕过左边到箭尖。一笔圆头的线当蒙版，画到哪儿露到哪儿 */
const runs = EDGES.slice(1).map((e, i) => {
  const o = EDGES[i], q = trace([(e[0] + o[0]) / 2, (e[1] + o[1]) / 2, (e[2] + o[2]) / 2]).slice(0, 10).reverse();
  return { d: `M${q[0].join(' ')}${curve(q)}L124-20`, w: Math.max(e[0] - o[0], o[1] - e[1], o[2] - e[2]) + 14 };
});

export const ChanceP4 = ({ kill, note, off, onTap }: { kill: boolean; note: ReactNode; off: boolean; onTap: () => void }) => {
  const t = useT(), id = useId().replace(/[^a-z0-9]/gi, ''), word = t(kill ? 'battle.kill' : 'battle.chance');
  const ghost = <text textLength={262} lengthAdjust="spacingAndGlyphs">{word}</text>;
  return (
    <button type="button" className="bt-all bt-ch" data-kill={kill || undefined} disabled={off} onClick={onTap}>
      <svg className="bt-sweep" viewBox="0 0 390 84" aria-hidden>
        <clipPath id={`${id}a`}><path d={bands[3]} /></clipPath><clipPath id={`${id}b`}><path d={bands[5]} /></clipPath>
        {bands.map((d, i) => <mask key={d} id={`${id}m${i}`} maskUnits="userSpaceOnUse" x="-60" y="-170" width="1480" height="300"><path className="bt-ch-run" data-n={i} d={runs[i].d} strokeWidth={runs[i].w} pathLength="1" /><path d="M418-170H1420V130H418Z" fill="#fff" /></mask>)}
        <g className="bt-ch-word" data-a="0">{ghost}</g>
        <g className="bt-ch-arc">{bands.map((d, i) => <g key={d} data-n={i} mask={`url(#${id}m${i})`}>{!i && <path className="bt-ch-rim" d={d} />}<path d={d} />{!i && <path d="M85-50 116-26 91-31Z" />}</g>)}<path className="bt-ch-line" d="M176 13C250 11 322-2 400-17L560-40 820-74 1400-124" pathLength="1" /></g>
        <g clipPath={`url(#${id}a)`}><g className="bt-ch-word" data-a="1">{ghost}</g></g><g clipPath={`url(#${id}b)`}><g className="bt-ch-word" data-a="2">{ghost}</g></g>
        <g className="bt-ch-stars">{[[104, 57, 10, 1], [356, 45, 11, 0], [28, 40, 7, 1], [196, 71, 7, 0]].map(([x, y, r, hot], i) => <path key={x} className="bt-ch-star" data-hot={hot || undefined} style={{ animationDelay: `${i * .37}s` }} d={`M${x} ${y - r}q${r * .14} ${r * .86} ${r} ${r}q${-r * .86} ${r * .14} ${-r} ${r}q${-r * .14} ${-r * .86} ${-r} ${-r}q${r * .86} ${-r * .14} ${r} ${-r}Z`} />)}</g>
      </svg>
      <small><span><Mark name="gleam" size={13} />{note}</span></small>
      <b><Mark name="burst" size={17} />{t('battle.go')}</b>
    </button>
  );
};
