/**
 * 红频道的人物牌：P5R 队伍的 STATS 那一屏（Steam 截图量的）。
 *   暗红的底上压一大块撕开的黑纸，右上一张撕边的灰纸，纸上一圈套一圈的黑白星，人像剪下来贴在上面；
 *   选中的那一行：薄荷白的长条，底下错开两片青和红，左头一块带尖的签；等级、两根下划线似的细条照原作的 LV / HP / SP；
 *   再往下红字「Technical RANK」那一行写最强的一项（或者这一项的称号），星星沿弧排开；底下一片灰纸，剪贴的大数字
 */
import { useId } from 'react';
import { Ransom } from '@/components/p5r/Ransom';
import { starPts } from '@/components/p5r/kit';
import { t } from '@/i18n/core';
import { cut, emOf, Face, fit, Pad, vars, type PlateSkin } from './plateKit';

/** 一圈套一圈的星：从大往小一黑一灰 */
const Rings = ({ x, y, from, rot, tone }: { x: number; y: number; from: number; rot: number; tone: string }) => <>{Array.from({ length: Math.floor(from / 8) }, (_, i) => <polygon key={i} points={starPts(x, y, from - i * 8, rot, 0.52)} fill={i % 2 ? 'var(--zt-ink)' : tone} />)}</>;

export const PlateP5 = ({ m, pager, act }: PlateSkin) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), n = String(m.points), lead = m.lead, rank = lead.lv ?? (m.id === 'all' ? null : m.lv), top = lead.top ?? m.top;
  const side = lead.text || (rank === null ? '' : m.nextSay);
  // 左上那条黑纸只有这么长：天数到了三位、或者换成长词，两截一起缩
  const flash = `${m.flash.tag} ${m.flash.text}`, tape = Math.min(1, 128 / (emOf(flash) * 13.5 + 7 + emOf(m.flash.note) * 11));
  const cols = [
    { over: m.nextName ? t('stat.next') : '', label: m.nextName ?? (m.next === null ? '' : t('stat.next')), big: m.next === null ? t('stat.max') : String(m.next), small: '', p: m.toward },
    ...m.gauges.map((g) => ({ over: '', label: g.label, big: cut(g)[0], small: cut(g)[1], p: g.ratio })),
  ];
  return (
    <div className="zt-in">
      <svg aria-hidden className="zt5-art" viewBox="0 0 390 448">
        <defs><linearGradient id={`b${id}`} x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="var(--zt-blood)" /><stop offset="1" stopColor="var(--zt-blood2)" /></linearGradient><clipPath id={`c${id}`}><path d="M214 6 254-3 291 1 303-30 497-39 482 1 505 32 487 66 501 113 397 120 369 140 341 126 304 144 266 128 236 139 244 111 216 92 230 60 209 37Z" /></clipPath></defs>
        <path d="M-900 128 40 104 1290 30V420H-900Z" fill={`url(#b${id})`} />
        <path d="M-900 44-24 9 40 2 92 8 150 3 238 9 1290-30V356L70 352 62 342 6 338 14 300-4 282 18 246 8 214 26 182 12 150-900 196Z" fill="var(--zt-ink)" />
        <g className="zt5-paper">
          <path d="M210 2 252-8 288-4 300-36 508-46 490 0 514 32 495 66 511 120 398 128 370 148 340 134 304 152 266 136 230 148 238 114 210 94 224 60 202 36Z" fill="var(--zt-fog)" />
          <g clipPath={`url(#c${id})`}><path d="M200-70H530V160H200Z" fill="var(--zt-ink)" /><Rings x={326} y={44} from={296} rot={-84} tone="var(--zt-fog)" /><Rings x={226} y={118} from={56} rot={-70} tone="var(--zt-ash)" /></g>
        </g>
        <path className="zt5-swoosh" d="M-900 318-20 352C90 366 262 366 1290 300V560H-900Z" fill="var(--zt-fog)" />
        <g fill="var(--zt-paper)"><path d="M10 310C13 304 18 308 15 314 12 320 7 317 10 310ZM3 326a3 3 0 1 0 6 0 3 3 0 1 0-6 0ZM17 328a1.600 1.600 0 1 0 3.200 0 1.600 1.600 0 1 0-3.200 0Z" /></g>
      </svg>
      <div key={`f${m.id}`} aria-hidden className="zt5-face"><i /><Face m={m} size={84} /><em /></div>
      {pager}
      <div key={m.id} className="zt5-body">
        <p className="zt5-team">
          <svg aria-hidden viewBox="0 0 190 40" preserveAspectRatio="none"><path d="M3 1 187 7 185 39 1 32Z" fill="var(--zt-fog)" /><path d="M9 6 17 6 17 25 34 27 34 30 9 28ZM182 12 173 12 173 27 182 34Z" fill="var(--zt-ink)" /><path d="M22 6 168 10 164 33 112 27 20 25Z" fill="var(--zt-ink)" /></svg>
          <span style={vars({ '--k': tape.toFixed(3) })}><b>{flash}</b>{m.flash.note && <small>{m.flash.note}</small>}</span>
        </p>
        <svg aria-hidden className="zt5-shards" viewBox="0 0 390 80">
          <path d="M52 70 112 8 384 14 396 54 376 57 196 68Z" fill="var(--zt-cyan)" /><path d="M78 46 84 13 128 13 380 56 356 77 200 68Z" fill="var(--zt-rose)" /><path d="M74 50 108 18 386 20 368 58 84 64Z" fill="var(--zt-mint)" />
        </svg>
        <p className="zt5-role">
          <svg aria-hidden viewBox="0 0 114 54"><path d="M4 20 37 9 89 21 86 30 101 34 96 44 113 52 82 47 75 55 19 50Z" fill="var(--zt-mint)" stroke="var(--zt-ink)" strokeWidth="6" paintOrder="stroke" strokeLinejoin="round" /></svg>
          <b style={fit(m.role, 62, 27, 0.5)}>{m.role}</b>
        </p>
        <p className="zt5-row"><b className="zt5-name" style={fit(m.name, 136, 21)}>{m.name}</b><i aria-hidden /><span className="zt5-lv"><small>LV</small>{m.lv}</span></p>
        <div className="zt5-cols">{cols.map((c, i) => <span key={i} className="zt5-g" data-k={i} aria-label={i ? undefined : m.nextSay} style={vars({ '--p': c.p, '--i': i })}><span style={{ fontSize: `calc(var(--u) * ${Math.min(24, 74 / Math.max(1.200, emOf(c.big, 0.6) + emOf(c.small, 0.6) * 0.56)).toFixed(1)})` }}><small data-two={!!c.over || undefined} style={fit(c.label, 34, 12.500)}>{c.over && <i>{c.over}</i>}{c.label}</small><b>{c.big}</b><em>{c.small}</em></span><i aria-hidden /></span>)}</div>
        <p className="zt5-tech">
          <span><small>{lead.tag}</small><b style={fit(lead.name, rank === null ? 220 : 150, 33)}>{lead.name}</b></span>
          {rank !== null && <span className="zt5-rank" aria-label={`Lv.${rank}`}>
            <svg aria-hidden viewBox="0 0 84 26">{Array.from({ length: top }, (_, i) => { const k = top > 1 ? i / (top - 1) : 0; return <polygon key={i} data-on={i < rank || undefined} style={vars({ '--i': i })} points={starPts(8 + k * 66, 20 - Math.sin(k * 2.200) * 8, top > 6 ? 4.500 + k * 2 : 6 + k * 3.400, -100 + k * 24, 0.44)} />; })}</svg>
            <small aria-hidden>RANK</small><b aria-hidden>{rank}</b>
          </span>}
          {side && <em style={fit(side, 104, 14)}>{side}</em>}
        </p>
        <p className="zt5-nums">{m.nums.map((x, i) => <span key={x.label} style={vars({ '--i': i })}>{x.label}<i aria-hidden /><b><Pad n={x.n} /></b></span>)}</p>
        <p className="zt5-pts" aria-label={`${t('stat.points')} ${n}`}><Ransom text={n} seed="pts" even tiles={2} style={fit(n, 200, 70, 0.94)} /></p>
        <p aria-hidden className="zt5-cap">{t('stat.points')}</p>
      </div>
      {act}
    </div>
  );
};
