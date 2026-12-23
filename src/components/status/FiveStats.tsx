/**
 * 统计页中间那幅：五项属性各几级、叫什么称号。点一项，上面的牌子和下面的曲线都换成它；再点一次回到「你自己」。
 *   蓝 —— P3R「SOCIAL STATS」：几个平涂的圆，级数越高越大越亮，叠着的地方更亮，中间一块玻璃；大数字和名字往右上斜，底下一条黑签写称号
 *   黄 —— P4R「Stats」的队伍名单：橙底上斜着排开，左边橙块写 LV，右边奶油纸写名字和两根条，选中的那条翻成深灰
 *   红 —— P5 的社交属性：黑底一颗大灰星，中间那颗橙星五个角各长各的，沿角一串小点是级数；五块剪报签
 *   自定义 —— 五行条
 */
import { useId, type CSSProperties } from 'react';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { t, useCopyVersion } from '@/i18n/core';
import type { AttributeId } from '@/types';
import { P4Flower } from '@/ui/p4Kit';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { fit } from './StatusPlate';
import type { Who } from './track';
import type { Member } from './useStatus';
import './status.css';

const vars = (o: Record<string, string | number>) => o as CSSProperties;
const rad = (deg: number) => (deg * Math.PI) / 180;
const u = (n: number) => `calc(var(--u) * ${n.toFixed(1)})`;
interface FiveProps { five: Member[]; who: Who; onPick: (id: Who) => void }
/** 名字、级数、称号念成一句 */
const say = (m: Member) => `${m.name} Lv.${m.lv}${m.stars ? ` ★${m.stars}` : ''} ${m.lead.name}`;

/** 五个方位：从顶上那项起顺时针 */
const TURN = [-94, -22, 50, 122, 194];
const P3 = ({ five, who, onPick }: FiveProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), cx = 203, cy = 262;
  const discs = five.map((m, i) => ({ m, r: 54 + 31 * m.reach, x: cx + (66 + 30 * m.reach) * Math.cos(rad(TURN[i])), y: cy + (66 + 30 * m.reach) * Math.sin(rad(TURN[i])), c: `var(--zt-c${Math.round(m.reach * 4)})` }));
  return (
    <>
      <p className="zt3-fh"><b>{t('stat.five.word')}</b><small>{t('stat.five.name')}</small></p>
      <svg aria-hidden className="zt3-discs" viewBox="0 0 390 470">
        <defs>{discs.map((d, i) => <clipPath key={i} id={`d${id}${i}`}><circle cx={d.x} cy={d.y} r={d.r} /></clipPath>)}<linearGradient id={`w${id}`} x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".5" stopColor="var(--zt-glass)" /><stop offset="1" stopColor="#ffffff" /></linearGradient></defs>
        {discs.map((d, i) => <g key={i} className="zt3-rings" data-on={d.m.id === who || undefined} stroke={d.c} style={vars({ '--i': i })}>{[6, 10, 15].map((k) => <circle key={k} cx={d.x} cy={d.y} r={d.r + k} />)}</g>)}
        {discs.map((d, i) => <circle key={i} className="zt3-disc" cx={d.x} cy={d.y} r={d.r} fill={d.c} style={vars({ '--i': i })} />)}
        <g className="zt3-mix">{discs.map((_, i) => { const e = discs[(i + 1) % 5]; return <g key={i} clipPath={`url(#d${id}${i})`}><circle cx={e.x} cy={e.y} r={e.r} fill="var(--zt-mix)" /></g>; })}</g>
        <polygon className="zt3-glass" points={TURN.map((a) => `${(cx + 40 * Math.cos(rad(a + 36))).toFixed(1)},${(cy + 40 * Math.sin(rad(a + 36))).toFixed(1)}`).join(' ')} fill={`url(#w${id})`} />
      </svg>
      {five.map((m, i) => {
        const a = rad(TURN[i]), left = i > 2;
        return (
          <button key={m.id} type="button" aria-pressed={m.id === who} aria-label={say(m)} onClick={() => onPick(m.id === who ? 'all' : m.id)} className="zt3-st" data-left={left || undefined} style={vars({ left: u(cx + 116 * Math.cos(a) * (i === 0 ? 1 : 0.96)), top: u(cy + 118 * Math.sin(a)), '--i': i, '--w': left ? -1 : 1 })}>
            <span className="zt3-ln"><b>{m.lv}</b><i style={fit(m.name, 78, 23)}>{m.name}</i></span>
            <span className="zt3-rb"><em><P5AttrGlyph id={m.id as AttributeId} size={14} color="currentColor" /></em><span style={fit(m.lead.name, 88, 12.5)}>{m.lead.name}{m.stars > 0 && ` ★${m.stars}`}</span></span>
          </button>
        );
      })}
      <p className="zt3-guide">{t('stat.five.pick')}</p>
    </>
  );
};

const P4 = ({ five, who, onPick }: FiveProps) => (
  <>
    <p aria-hidden className="zt4-big">{t('menu.statistics.word')}</p>
    <div className="zt4-rows">
      {five.map((m, i) => (
        <button key={m.id} type="button" aria-pressed={m.id === who} aria-label={say(m)} onClick={() => onPick(m.id === who ? 'all' : m.id)} className="zt4-row" style={vars({ '--i': i })}>
          <i aria-hidden className="zt4-rbg" />
          <span className="zt4-rl" data-long={m.lv > 9 || undefined}><small>LV</small>{m.lv}</span><i aria-hidden className="zt4-rk">{m.role}</i>
          <span className="zt4-rn"><b style={fit(m.name, 92, 18)}>{m.name}</b><small style={fit(m.lead.name, 92, 11.5)}>{m.lead.name}{m.stars > 0 && ` ★${m.stars}`}</small></span>
          <span className="zt4-rg">{m.gauges.map((g, k) => <span key={g.label} data-k={k} style={vars({ '--p': g.ratio })}><small>{g.label}</small><b>{k ? `${Math.round(g.ratio * 100)}%` : m.next === null ? t('stat.max') : g.now}</b><i aria-hidden /></span>)}</span>
        </button>
      ))}
    </div>
    <P4Flower size={64} color="var(--zt-ink)" className="zt4-fl3" />
    <p className="zt4-guide"><span>{t('stat.five.pick')}</span></p>
  </>
);

/** 红：外面那颗大灰星和里面这颗共用一个中心；角尖往外到满级为止 */
const P5 = ({ five, who, onPick }: FiveProps) => {
  const cx = 195, cy = 226, turn = [-90, -18, 54, 126, 198].map((a) => a + 3), tip = five.map((m) => 52 + 92 * m.reach);
  const at = (deg: number, r: number) => `${(cx + r * Math.cos(rad(deg))).toFixed(1)} ${(cy + r * Math.sin(rad(deg))).toFixed(1)}`;
  const pit = five.map((_, i) => 20 + 0.27 * (tip[i] + tip[(i + 1) % 5]) / 2), star = (r: number, q: number, k: number) => `M${turn.flatMap((a) => [at(a + k, r), at(a + 36 + k, r * q)]).join('L')}Z`;
  const spots: [number, number][] = [[195, 58], [324, 168], [286, 372], [104, 372], [68, 168]];
  return (
    <>
      <svg aria-hidden className="zt5-star" viewBox="0 0 390 452">
        <path className="zt5-back" d={star(236, 0.44, -9)} fill="var(--zt-star)" />
        {[['knowledge', 214, 6, 92, 10], ['guts', 292, 132, 96, 12], ['dexterity', 268, 338, 100, 14], ['kindness', 28, 336, 100, -12], ['charm', 4, 128, 100, -8]].map(([k, x, y, s, r]) => <g key={k} transform={`translate(${x} ${y}) rotate(${r})`} opacity=".5"><P5AttrGlyph id={k as AttributeId} size={s as number} color="var(--zt-ink)" /></g>)}
        <g className="zt5-core">
          {turn.map((a, i) => <g key={i}><path d={`M${cx} ${cy}L${at(a - 36, pit[(i + 4) % 5])} ${at(a, tip[i])}Z`} fill={`var(--zt-f${i % 2 ? 1 : 0})`} /><path d={`M${cx} ${cy}L${at(a, tip[i])} ${at(a + 36, pit[i])}Z`} fill={`var(--zt-f${i === 1 ? 3 : 2})`} /></g>)}
        </g>
        <g className="zt5-dots">{turn.flatMap((a, i) => Array.from({ length: 5 }, (_, k) => { const r = 52 + 92 * (k / 4); return <circle key={`${i}${k}`} cx={cx + r * Math.cos(rad(a))} cy={cy + r * Math.sin(rad(a))} r="2" data-on={r <= tip[i] + 1 || undefined} />; }))}</g>
      </svg>
      {five.map((m, i) => (
        <button key={m.id} type="button" aria-pressed={m.id === who} aria-label={say(m)} onClick={() => onPick(m.id === who ? 'all' : m.id)} className="zt5-st" style={vars({ left: u(spots[i][0]), top: u(spots[i][1]), '--i': i, '--r': `${[-4, 6, -5, 5, -7][i]}deg` })}>
          <span className="zt5-tag"><Ransom text={m.name} seed={m.id} tiles={0.5} style={fit(m.name, 78, 25)} /><em>{m.next === null && !m.stars ? t('stat.max') : `Lv${m.lv}`}</em></span>
          <small style={fit(m.lead.name, 116, 13)}>{m.lead.name}{m.stars > 0 && ` ★${m.stars}`}</small>
        </button>
      ))}
      <p className="zt5-guide">{t('stat.five.pick')}</p>
    </>
  );
};

const P0 = ({ five, who, onPick }: FiveProps) => (
  <div className="zt0-list">
    {five.map((m) => (
      <button key={m.id} type="button" aria-pressed={m.id === who} aria-label={say(m)} onClick={() => onPick(m.id === who ? 'all' : m.id)} className="zt0-row" style={vars({ '--p': m.gauges[0].ratio })}>
        <span className="zt0-ico"><P5AttrGlyph id={m.id as AttributeId} size={20} color="currentColor" /></span>
        <span className="zt0-rn"><b>{m.name}<small>Lv.{m.lv}{m.stars > 0 && ` ★${m.stars}`}</small></b><em>{m.lead.name}</em><i aria-hidden /></span>
        <strong>{m.points}</strong>
      </button>
    ))}
  </div>
);

export const FiveStats = (props: FiveProps) => {
  useCopyVersion();
  const channel = useUiChannel(), bold = useBoldness(), k = channel === 'neutral' ? '0' : channel[1];
  const Body = { p3: P3, p4: P4, p5: P5, neutral: P0 }[channel];
  return <section className={`zt zt-p${k} zt-five`} data-still={!bold || undefined} aria-label={t('stat.five.name')}>{channel === 'neutral' ? <Body {...props} /> : <div className="zt-in"><Body {...props} /></div>}</section>;
};
