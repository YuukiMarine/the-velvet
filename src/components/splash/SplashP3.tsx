/**
 * 深夜月光录 —— P3R 每过一天放的那张日期画面（12-27 按作者的意思换掉了照预告片做的那一版；照玩家录像的定格量的）：
 *   深灰的底，一道蓝带斜着横过去，月份的大字被带子的边裁掉一角；一根白线从左下拉到右上，日期一天一天排在线上，
 *   旁边跟着各自的月相，今天的那颗压在线上、亮着黄。底下一声零点，整排往下错一格，昨天换成今天，荡开一圈细环。
 * 日期、星期、月相、离满月几天全是真的今天。然后带子撑开，今天那颗月亮飞过去，落在名字后面。
 * 「00:00」和「MEMENTO MORI」是作者旧版开屏里的影时间记号，这里正好给零点用。
 */
import { useMemo, type ReactNode } from 'react';
import { emOf, wordEm } from '@/components/cheer/fit';
import { copyText } from '@/i18n/core';
import { useStage } from '@/components/title/useStage';
import { daysToFullMoon, moonLitPath, moonMarkOf, moonPhaseOf } from '@/utils/moonPhase';
import { MONTH, noon, PACE, WEEK } from './day';
import { bigRows, latinLine, Sheet, Splash, T, type NameRow, type SplashProps } from './kit';
import './splash-p3.css';

const MS = 3300, FACE = '"Velvet Heavy SC", "Noto Sans SC Black", sans-serif';

/** 蓝带：斜率、过哪一点、多厚；白线的方向；日期隔多远、今天前后各多让出一点 */
const LEAN = 0.268, HOME = [54, 8] as const, THICK = 124, UPWARD = [0.407, -0.914] as const, STEP = 76, ROOM = 36;
const mid = (x: number) => HOME[1] + LEAN * (x - HOME[0]);
const BAND = `M-1400 ${mid(-1400) - THICK / 2}L1400 ${mid(1400) - THICK / 2}V${mid(1400) + THICK / 2}L-1400 ${mid(-1400) + THICK / 2}Z`;
/** 离今天 j 天的那一行在哪 */
const spot = (j: number): [number, number] => { const far = j * STEP + Math.sign(j) * ROOM; return [HOME[0] + UPWARD[0] * far, HOME[1] + UPWARD[1] * far]; };

/** 正着的宽体字：字库里那套蓝频道的大字是斜的，扳正再拉宽一点 */
const Wide = ({ x, y, px, end, gap = 0, children, className }: { x: number; y: number; px: number; end?: boolean; gap?: number; children: string; className?: string }) => (
  <g transform={`translate(${x} ${y}) skewX(9.400) scale(1.1 1)`}><text className={`s3-wide ${className ?? ''}`} fontSize={px} textAnchor={end ? 'end' : undefined} letterSpacing={gap || undefined}>{children}</text></g>
);
/** 一颗月亮：暗的一面、亮的一面 */
const Moon = ({ phase, r, dark, lit }: { phase: number; r: number; dark: string; lit: string }) => <><circle r={r} fill={dark} /><path d={moonLitPath(phase, r, 0)} fill={lit} /></>;

/** 原作在那个位置写离满月还有几天；正好走到新月、弦月、满月的日子写字 */
const limitOf = (d: Date) => ({ new: 'NEW', first: 'HALF', last: 'HALF', full: 'FULL' })[moonMarkOf(d.getFullYear(), d.getMonth(), d.getDate()) as 'new'] ?? String(daysToFullMoon(d));

/** 名字尽量一行写完，字最大 54（12-27 作者：两行大字太大了）；主题包换成很长的名字、一行小得看不清了才折成两行 */
const titleRows = (): NameRow[] => {
  const name = copyText('靛蓝色房间'), em = Math.max(1, emOf(name, 0.62)), px = Math.floor(Math.min(54, 322 / em));
  return px >= 30 ? [{ text: name, px, w: px * em }] : bigRows(322, [54, 54]);
};

export const SplashP3 = (p: SplashProps) => {
  const { w, u } = useStage(), half = Math.round(w / u / 2);
  const { rows, month, old, year, limit, limit0, phase, today } = useMemo(() => {
    const now = new Date(), day = noon(now, 0), last = noon(now, -1);
    return {
      today: day, year: day.getFullYear(), month: day.getMonth(), old: last.getMonth(), phase: moonPhaseOf(day).phase, limit: limitOf(day), limit0: limitOf(last),
      rows: Array.from({ length: 13 }, (_, i) => { const j = i - 6, d = noon(now, j); return { j, n: d.getDate(), w: d.getDay(), phase: moonPhaseOf(d).phase, from: spot(j + 1), to: spot(j) }; }),
    };
  }, []);
  // 名字：月亮跟在最后一行后面，放不下就跟在拉丁那行后面
  const list = titleRows(), latin = latinLine(210, 27, 0.02).text;
  let y = list.length > 1 ? -78 : -50; const names = list.map((r) => { y += r.px * 0.94; const at = y; y += r.px * 0.1; return { ...r, y: at }; });
  const tail = names[names.length - 1], used = emOf(tail.text, 0.62) * tail.px, fits = 322 - used > 40, R = fits ? Math.min(24, (322 - used - 12) / 2, tail.px * 0.42) : 13, foot = tail.y + 31;
  const rest: [number, number] = fits ? [-161 + used + 12 + R, tail.y - tail.px * 0.37] : [161 - R, foot - 9], px = Math.min(19, 214 / (wordEm(latin) * 1.12));
  const slide = (from: readonly number[], to: readonly number[]) => ({ '--x0': `${from[0].toFixed(1)}px`, '--y0': `${from[1].toFixed(1)}px`, '--x1': `${to[0].toFixed(1)}px`, '--y1': `${to[1].toFixed(1)}px` });
  const roll = (a: string, b: string, draw: (s: string) => ReactNode) => (a === b ? draw(b) : <><g className="spl-a s3-up" style={T(560, 220)}>{draw(a)}</g><g className="spl-a s3-in" style={T(640, 260)}>{draw(b)}</g></>);

  return (
    <Splash name="p3" ms={MS} {...p} s={p.s * PACE}>
      <div className="spl-full s3-dusk" />
      <Sheet>
        <defs><clipPath id="s3-band"><path d={BAND} /></clipPath></defs>
        {/* 右下那颗大月亮，垫在带子底下 */}
        <g data-show="" className="spl-a s3-far" style={T(1480, 260)}><g className="spl-a spl-fade" style={T(200, 320)} transform="translate(140 132)"><path d={moonLitPath(phase, 96, 0)} fill="#47453d" /><circle r="104" stroke="#4a4d58" strokeWidth="2" /><circle r="94" stroke="#383b46" strokeWidth="1.500" /></g></g>
        <g className="spl-a s3-wipe" style={T(0, 300)}><path className="spl-a s3-grow" style={T(1500, 380)} d={`M-1400 ${-THICK / 2}H1400V${THICK / 2}H-1400Z`} fill="#074a9d" /></g>
      </Sheet>
      <Sheet><g data-show="" className="spl-a s3-away" style={T(1480, 280)}>
        <path className="spl-a s3-draw" style={T(60, 320)} d={`M${HOME[0] - UPWARD[0] * 900} ${HOME[1] - UPWARD[1] * 900}L${HOME[0] + UPWARD[0] * 900} ${HOME[1] + UPWARD[1] * 900}`} stroke="#fff" strokeWidth="2" />
        {[0, 1].map((i) => <circle key={i} className="spl-a s3-ripple" style={T(940 + i * 130, 620)} cx={HOME[0]} cy={HOME[1]} r="150" stroke="#5b9bee" strokeWidth="1.500" />)}
        {rows.map((r) => (
          <g key={r.j} className="spl-a s3-pop" style={T(130 + (r.j + 6) * 18, 220)}><g className="spl-a s3-step" style={T(560, 380, slide(r.from, r.to))}>
            <Wide x={-62} y={15} px={42} end>{String(r.n)}</Wide><Wide x={-58} y={15} px={13} gap={1.2}>{WEEK[r.w]}</Wide>
            {(r.w === 0 || r.w === 6) && <path d="M-58 20.500H-24" stroke={r.w ? '#3fa9e6' : '#d9302c'} strokeWidth="3" />}
            {/* 平时在线的右边、灰的；轮到自己那天压到线上、亮起来 */}
            {r.j !== 0 && <g transform="translate(29 13)"><g className={r.j === -1 ? 'spl-a s3-in' : undefined} style={r.j === -1 ? T(640, 300) : undefined}><Moon phase={r.phase} r={14} dark="#8c8f98" lit="#ffffff" /></g></g>}
            {r.j === -1 && <g className="spl-a s3-up" style={T(560, 200)}><circle r="21" fill="#fff" /><Moon phase={r.phase} r={18.500} dark="#12131c" lit="#f4e216" /></g>}
            {r.j === 0 && <g transform="translate(29 13)"><g className="spl-a s3-up" style={T(560, 200)}><Moon phase={r.phase} r={14} dark="#8c8f98" lit="#ffffff" /></g></g>}
          </g></g>
        ))}
      </g></Sheet>
      {/* 带子里的字：月份、离满月几天 */}
      <Sheet><g data-show="" clipPath="url(#s3-band)">
        <g className="spl-a s3-left" style={T(1470, 260)}><g className="spl-a s3-rise" style={T(110, 300)}>{roll(String(old + 1), String(month + 1), (s) => <text className="s3-month" x="-190" y={mid(-140) + (s.length > 1 ? 45 : 53)} fontSize={s.length > 1 ? 124 : 146}>{s}</text>)}</g></g>
        <g className="spl-a s3-right s3-limit" style={T(1470, 260)}><g className="spl-a spl-fade" style={T(260, 260)}><Wide x={103} y={mid(120) - 22} px={11} gap={1.5}>LIMIT</Wide>{roll(limit0, limit, (s) => <Wide x={101} y={mid(140) + 38} px={s.length > 2 ? 38 : 66}>{s}</Wide>)}</g></g>
      </g></Sheet>
      <Sheet><g data-show="" className="spl-a s3-left" style={T(1470, 260)}><g className="spl-a spl-fade" style={T(200, 240)}><Wide x={-184} y={mid(-150) - 86} px={20}>{String(year)}</Wide><Wide x={-184} y={mid(-150) - 70} px={12}>{MONTH[month]}</Wide></g></g></Sheet>
      {/* 名字停住以后底下不空着：那条线和前后几天的月亮退成暗纹，从带子后面穿过去 */}
      <Sheet><g data-show="" className="spl-a s3-echo" style={T(1700, 520)}>
        <path d={`M${HOME[0] - UPWARD[0] * 900} ${HOME[1] - UPWARD[1] * 900}L${HOME[0] - UPWARD[0] * 226} ${HOME[1] - UPWARD[1] * 226}M${HOME[0] + UPWARD[0] * 212} ${HOME[1] + UPWARD[1] * 212}L${HOME[0] + UPWARD[0] * 900} ${HOME[1] + UPWARD[1] * 900}`} stroke="#3a3f52" strokeWidth="1.500" />
        {rows.filter((r) => r.j < -2 || r.j > 2).map((r) => <g key={r.j} transform={`translate(${r.to[0].toFixed(1)} ${r.to[1].toFixed(1)})`} opacity=".3"><Wide x={-62} y={15} px={42} end>{String(r.n)}</Wide><Wide x={-58} y={15} px={13} gap={1.2}>{WEEK[r.w]}</Wide><g transform="translate(29 13)"><Moon phase={r.phase} r={14} dark="#5d606b" lit="#ffffff" /></g></g>)}
      </g></Sheet>
      {/* 名字 */}
      <Sheet>
        {/* 中文一个字一个字进来；带字母的名字字宽不一样，整行一起进 */}
        {names.map((r, i) => { const cjk = Array.from(r.text).every((c) => c.codePointAt(0)! > 0x2e7f), parts = cjk ? Array.from(r.text) : [r.text]; return parts.map((c, k) => <g key={`${i}-${k}`} className="spl-a s3-name" style={T(1650 + (i * 3 + k) * 34, 300)}><text x={-161 + k * r.px} y={r.y} fontFamily={FACE} fontWeight={900} fontSize={r.px} fill="#fff">{c}</text></g>); })}
        <g className="spl-a s3-name" style={T(1860, 300)}><Wide x={-160} y={foot} px={px} gap={0.4}>{latin}</Wide></g>
        {fits && <g className="spl-a s3-name" style={T(1900, 300)} opacity=".78"><Wide x={160} y={foot} px={13} end gap={0.6}>{`${month + 1}/${today.getDate()} ${WEEK[today.getDay()]}`}</Wide></g>}
        {/* 今天那颗月亮：先在线上亮起来，再飞到名字后面 */}
        <g className="spl-a s3-fly" style={T(1500, 420, { '--x0': `${HOME[0]}px`, '--y0': `${HOME[1]}px`, '--x1': `${rest[0].toFixed(1)}px`, '--y1': `${rest[1].toFixed(1)}px`, '--k': (R / 21).toFixed(3) })}><g className="spl-a s3-in" style={T(760, 240)}><circle r="21" fill="#fff" /><Moon phase={phase} r={18.500} dark="#12131c" lit="#f4e216" /></g></g>
      </Sheet>
      <span className="spl-a spl-fade s3-motto" style={T(160, 260)}><b><i className="spl-a spl-off" style={T(560)}>23:59</i><i className="spl-a spl-on" style={T(560)}>00:00</i></b><em>MEMENTO MORI</em></span>
      <Sheet><path data-show="" className="spl-a s3-out" style={T(MS - 300, 290, { '--half': `${half + 60}px` })} d="M-2600-1000H0L300 1000H-2600Z" /></Sheet>
    </Splash>
  );
};
