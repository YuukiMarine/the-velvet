/**
 * 蓝频道的五项属性：P3R 的 SOCIAL STATUS（玩家公开的截图量的，三级和满级都有）。
 *   一项一个平涂的圆，颜色跟着属性走；圆心不动，一级大一圈，外面还套着几道细圈就是还差几级；
 *   叠着的地方更亮；当中一块玻璃，几个角各指着一个圆；大数字压在圆心上，名字和一条黑签朝外伸，斜着往上走。
 * 升级（up）：先照原来的级数长出来，再涨到新的那一圈，这一项的数字、名字、称号一起变黄。
 */
import { useId, type CSSProperties } from 'react';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { t } from '@/i18n/core';
import { Spot, type SocialProps } from './face';
import { fit } from './plateKit';
import './social-p3.css';

const vars = (o: Record<string, string | number>) => o as CSSProperties;
const u = (n: number) => `calc(var(--u) * ${n.toFixed(1)})`;
/** 圆心离当中多远、满级那一圈多大；五个方位从上面那项起顺时针 */
const CX = 195, CY = 262, FAR = 97, FULL = 86, TURN = [-94, -22, 50, 122, 194];
const at = (deg: number, r: number): [number, number] => [CX + r * Math.cos((deg * Math.PI) / 180), CY + r * Math.sin((deg * Math.PI) / 180)];
const SPOT = TURN.map((a) => at(a, FAR));
/** 原作六级：一级是满级的 .545，往上每级等距 */
const size = (lv: number, top: number) => FULL * (top > 1 ? 0.545 + (0.455 * (Math.min(lv, top) - 1)) / (top - 1) : 1);
/** 签的那一头朝哪边、数字离圆心挪多少、名字最多占多宽 */
const SIGN: ['r' | 'l', number, number, number][] = [['r', -12, -6, 108], ['r', -26, -4, 98], ['r', -8, 2, 108], ['l', 7, 2, 84], ['l', 12, 0, 86]];
/** 叠着的两个圆里有深色的，叠出来就暗一点 */
const MIX = [0.8, 0.55, 0.55, 0.55, 1];
const GLASS = TURN.map((a) => at(a, 40)), pts = (d: number) => GLASS.map(([x, y]) => `${(x + d).toFixed(1)},${(y + d * 0.6).toFixed(1)}`).join(' ');

export const SocialP3 = ({ five, who, onPick, up, from = 1, was }: SocialProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const discs = five.map((m, i) => ({ m, x: SPOT[i][0], y: SPOT[i][1], r: size(m.lv, m.top), c: `var(--ss3-c${i})`, hot: m.id === up }));
  return (
    <div className="ss3">
      <svg aria-hidden className="ss3-art" viewBox="0 0 390 524">
        <defs>
          {discs.map((d, i) => <clipPath key={i} id={`d${id}${i}`}><circle cx={d.x} cy={d.y} r={d.r} /></clipPath>)}
          <linearGradient id={`g${id}`} x1=".1" y1="1" x2=".8" y2="0"><stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="var(--ss3-glass)" stopOpacity=".8" /><stop offset="1" stopColor="#ffffff" stopOpacity=".92" /></linearGradient>
        </defs>
        {discs.map((d, i) => (
          <g key={i} className="ss3-rings" data-on={d.m.id === who || d.hot || undefined} stroke={d.c} style={vars({ '--i': i })}>
            {Array.from({ length: Math.max(0, d.m.top - d.m.lv) }, (_, k) => <circle key={k} cx={d.x} cy={d.y} r={size(d.m.lv + k + 1, d.m.top)} />)}
          </g>
        ))}
        {discs.map((d, i) => (
          <g key={i}>
            {d.hot && <circle className="ss3-wave" cx={d.x} cy={d.y} r={d.r} fill={d.c} />}
            <circle className="ss3-disc" data-up={d.hot || undefined} cx={d.x} cy={d.y} r={d.r} fill={d.c} style={vars({ '--i': i, '--was': (size(from, d.m.top) / d.r).toFixed(3) })} />
          </g>
        ))}
        <g className="ss3-mix" data-up={up ? '' : undefined}>
          {discs.map((d, i) => { const e = discs[(i + 1) % 5]; return Math.hypot(d.x - e.x, d.y - e.y) < d.r + e.r && <g key={i} clipPath={`url(#d${id}${i})`}><circle cx={e.x} cy={e.y} r={e.r} fill="var(--ss3-mix)" opacity={MIX[i]} /></g>; })}
          {discs.map((d, i) => d.m.lv >= d.m.top && <circle key={i} className="ss3-full" cx={d.x} cy={d.y} r={d.r * 0.735} />)}
        </g>
        <g className="ss3-glass">
          <polygon points={pts(-1.4)} fill="var(--ss3-edge-a)" /><polygon points={pts(1.4)} fill="var(--ss3-edge-b)" />
          <polygon points={pts(0)} fill={`url(#g${id})`} stroke="#ffffff" strokeWidth="4.500" strokeLinejoin="round" />
          <path d={`M${GLASS[0].map((n) => n.toFixed(1)).join(' ')}L${CX - 5} ${CY + 3}L${GLASS[4].map((n) => n.toFixed(1)).join(' ')}Z`} fill="#ffffff" opacity=".55" /><path d={`M${GLASS[1].map((n) => n.toFixed(1)).join(' ')}L${CX - 5} ${CY + 3}L${GLASS[2].map((n) => n.toFixed(1)).join(' ')}Z`} fill="var(--ss3-edge-b)" opacity=".28" />
        </g>
      </svg>
      {discs.map(({ m, x, y, hot }, i) => {
        const [side, dx, dy, room] = SIGN[i], wide = String(m.lv).length > 1, more = m.stars ? `★${m.stars}` : m.lv >= m.top ? t('stat.max') : '', num = u(wide ? 44 : 57);
        return (
          <Spot key={m.id} m={m} who={who} onPick={onPick} up={up} className="ss3-st" data-side={side} style={vars({ left: u(x + dx), top: u(y + dy), '--i': i })}>
            <b className="ss3-n" style={{ fontSize: num }}>{hot && from !== m.lv && <s>{from}</s>}<span>{m.lv}</span></b>
            <span className="ss3-nm" data-wide={wide || undefined} style={fit(m.name, room - (wide ? 10 : 0), 26)}>{m.name}</span>
            {more && <em className="ss3-mx" data-wide={wide || undefined}>{Array.from(more).map((c, k) => <i key={k}>{c}</i>)}</em>}
            <span className="ss3-rb"><i><P5AttrGlyph id={m.id} size={26} color="currentColor" /></i><span style={fit(m.title, 78, 13)}>{hot && was && <s style={fit(was, 78, 13)}>{was}</s>}<u>{m.title}</u></span></span>
          </Spot>
        );
      })}
    </div>
  );
};
