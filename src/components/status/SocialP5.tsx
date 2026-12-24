/**
 * 红频道的五项属性：P5R 的社交属性那颗星（玩家公开的截图量的，一级、三四级、满级都有）。
 *   黑底一颗大灰星，五样东西的剪影落在星上是黑的、露到外面是灰的；
 *   金星五个角各长各的，每一级往外等距一截，角上一串小点是级数；还没长到的几级，是外面一圈黑一圈灰的星形；
 *   名字两三个字母一块橙纸片拼成，右下角一小块写级数；满级换成黄纸，级数那块变成翘起来的 MAX。
 * 升级（up）：那个角先亮成白的，长到新的一级，再变回金色。
 */
import { useId, type CSSProperties } from 'react';
import { wordEm } from '@/components/cheer/fit';
import { t } from '@/i18n/core';
import { Spot, type SocialProps, type StatFace } from './face';
import { fit } from './plateKit';
import './social-p5.css';

const vars = (o: Record<string, string | number>) => o as CSSProperties;
type P = readonly [number, number];
/** 原作的星是斜着摆的，五个角不一样长：满级时五个角尖、五个凹口（第 i 个在第 i 和 i+1 个角之间），都从中心量 */
const CX = 190, CY = 246, TIP: P[] = [[18, -132], [154, -41], [82, 134], [-108, 123], [-128, -44]], PIT: P[] = [[45, -51], [61, 20], [-7, 62], [-62, 17], [-29, -52]];
/** 一级是满级的 .36，往上每级等距 */
const grow = (lv: number, top: number) => (top > 1 ? 0.36 + (0.64 * (Math.min(lv, top) - 1)) / (top - 1) : 1);
const xy = ([x, y]: P, k = 1) => `${(CX + x * k).toFixed(1)} ${(CY + y * k).toFixed(1)}`;
const starOf = (k: number) => `M${TIP.map((p, i) => `${xy(p, k)}L${xy(PIT[i], k)}`).join('L')}Z`;
/** 后面那颗大灰星：比满级的金星大一倍多，歪过去几度，出到屏幕外面 */
const BACK = `M${([[37, -272], [78, -91], [322, -62], [109, 52], [169, 276], [-37, 131], [-223, 253], [-139, 26], [-274, -115], [-66, -104]] as P[]).map((p) => xy(p)).join('L')}Z`;
/** 每个角两面，一明一暗（顶上那个角反过来） */
const DARK = [1, 0, 0, 0, 0];

/** 五样东西的剪影：眼镜、拳头、罗盘、心、嘴。at = 摆在哪、放多大、歪几度 */
const SHAPE: Record<string, { at: string; d: string }> = {
  knowledge: { at: 'translate(236 30) rotate(-14) scale(.86)', d: 'M0 34C0 20 10 13 24 14 38 15 47 20 48 30 51 26 54 26 57 30 59 20 67 15 81 14 95 13 105 20 105 34 105 51 96 63 80 64 64 65 55 53 56 36 53 33 51 33 49 36 49 53 40 65 25 64 8 63 0 51 0 34ZM9 34C9 48 15 55 25 56 35 56 40 48 40 34 39 27 32 23 24 22 14 21 9 26 9 34ZM65 34C65 48 70 56 80 56 90 55 96 48 96 34 96 26 91 21 81 22 73 23 66 27 65 34ZM2 26-9-12-3-15 10 18ZM103 26 116-10 109-13 94 17Z' },
  guts: { at: 'translate(330 46) rotate(8) scale(.86)', d: 'M12 26C12 13 26 11 30 19 32 8 48 7 50 16 53 7 68 9 69 18 73 11 86 14 87 27L88 54C88 68 80 76 76 82L74 100H31L29 84C16 76 9 64 10 50ZM31 22 32 46 35 46 34 22ZM50 20 50 46 53 46 53 20ZM69 23 68 47 71 47 72 24ZM15 52C30 47 48 49 59 57 64 63 59 71 50 70 41 70 35 66 26 68L27 64C36 61 44 65 51 65 55 64 55 61 51 60 42 55 30 54 16 57ZM31 86 75 86 74.500 90 31.500 90Z' },
  dexterity: { at: 'translate(216 412) rotate(9) scale(.94)', d: 'M0-50A50 50 0 1 1 0 50A50 50 0 1 1 0-50ZM0-40A40 40 0 1 0 0 40A40 40 0 1 0 0-40ZM0 0-9-10 0-62ZM0 0 10-9 58 0ZM0 0 9 10 0 60ZM0 0-10 9-58 0ZM0 0 3-13 30-30ZM0 0 13 4 29 29ZM0 0-3 13-29 29ZM0 0-13-4-30-30Z' },
  kindness: { at: 'translate(-6 318) rotate(-6)', d: 'M50 98C20 74 0 54 2 30 4 8 32 0 50 24 72 0 98 8 99 32 100 56 80 76 50 98ZM12 44C22 66 36 78 50 88 66 76 82 64 89 44 78 52 62 56 48 47 36 38 22 36 12 44Z' },
  charm: { at: 'translate(-20 62) rotate(8) scale(.98)', d: 'M0 34C14 19 30 9 43 13 49 15 54 15 60 12 74 7 92 19 108 32 93 45 86 64 55 64 26 64 14 47 0 34ZM14 35C26 47 40 51 55 51 70 50 82 45 94 33 78 28 66 27 54 30 40 27 28 28 14 35ZM30 33 34 40C46 42 62 42 74 38L78 32C64 30 60 31 54 33 46 31 40 31 30 33Z' },
};

/** 名字拆成纸片：中文一字一片，五个字以上排两行；西文三个字母一片 */
const cutUp = (s: string): string[][] => {
  const c = Array.from(s), wide = /[\u3040-\u9fff\uac00-\ud7af]/.test(s), out: string[] = [];
  if (wide) return c.length > 4 ? [c.slice(0, Math.ceil(c.length / 2)), c.slice(Math.ceil(c.length / 2))] : [c];
  for (let i = 0; i < c.length; i += 3) out.push(c.slice(i, i + 3).join(''));
  if (out.length > 1 && out[out.length - 1].length < 2) { const last = out.pop()!; out[out.length - 1] += last; }
  return [out];
};
const Tag = ({ m, from, room }: { m: StatFace; from?: number; room: number }) => {
  const rows = cutUp(m.name), full = m.lv >= m.top, end = m.stars ? `★${m.stars}` : full ? t('stat.max') : String(m.lv);
  return (
    <span className="ss5-tag" data-full={full || undefined} style={{ fontSize: `calc(var(--u) * ${Math.min(rows.length > 1 ? 21 : 28, (room - (full ? 26 : 18)) / Math.max(...rows.map((r) => wordEm(r.join('')) + r.length * 0.16))).toFixed(1)})` }}>
      {rows.map((cuts, k) => <span key={k} className="ss5-cut">{cuts.map((c, i) => <b key={i} data-k={(i + k) % 2} style={vars({ '--t': `${[-5, 2.5, -2, 4][(i + k) % 4]}deg`, '--y': `${[-0.05, 0.04, -0.02, 0.05][(i + k) % 4]}em` })}>{c}</b>)}</span>)}
      <em>{from !== undefined && <s>{from}</s>}<i>{full && !m.stars ? Array.from(end).map((c, k) => <u key={k}>{c}</u>) : end}</i></em>
    </span>
  );
};

/** 五块名签的中心、歪几度、最多占多宽：两边的挪到角尖上方，屏幕窄，摆不到外面去 */
const SPOTS: [number, number, number, number][] = [[196, 70, -5, 150], [329, 156, -7, 112], [284, 410, -6, 120], [92, 404, -7, 116], [64, 150, -8, 110]];

export const SocialP5 = ({ five, who, onPick, up, from = 1, was: old }: SocialProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), top = five[0].top, f = five.map((m) => grow(m.lv, m.top)), hot = five.findIndex((m) => m.id === up), was = f.map((k, i) => (i === hot ? grow(from, top) : k));
  /** 凹口只跟着旁边两个角里矮的那个 */
  const arm = (k: number[], i: number, side: 0 | 1, s = 1) => { const j = (i + (side ? 1 : 4)) % 5, pit = PIT[side ? i : j], low = Math.min(k[i], k[j]) * s; return side ? `M${xy([0, 0])}L${xy(TIP[i], k[i] * s)}L${xy(pit, low)}Z` : `M${xy([0, 0])}L${xy(pit, low)}L${xy(TIP[i], k[i] * s)}Z`; };
  const facets = (k: number[], i: number) => ([0, 1] as const).map((side) => <path key={side} d={arm(k, i, side)} fill={`var(--ss5-g${(side + DARK[i]) % 2})`} />);
  const base = five.map(() => 0.36);
  return (
    <div className="ss5">
      <svg aria-hidden className="ss5-art" viewBox="0 0 390 480">
        <defs>
          <clipPath id={`b${id}`}><path d={BACK} /></clipPath>
          <radialGradient id={`h${id}`} gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r="150"><stop offset="0" stopColor="var(--ss5-h0)" /><stop offset=".34" stopColor="var(--ss5-h1)" /><stop offset="1" stopColor="var(--ss5-h2)" /></radialGradient>
        </defs>
        <g className="ss5-back">
          <g fill="var(--ss5-star)">{five.map((m) => <path key={m.id} d={SHAPE[m.id].d} transform={SHAPE[m.id].at} fillRule="evenodd" />)}<path d={BACK} /></g>
          <g fill="var(--ss5-bed)" clipPath={`url(#b${id})`}>{five.map((m) => <path key={m.id} d={SHAPE[m.id].d} transform={SHAPE[m.id].at} fillRule="evenodd" />)}</g>
        </g>
        <g className="ss5-rings">{Array.from({ length: top - 1 }, (_, k) => top - k).map((lv, k) => <path key={lv} d={starOf(grow(lv, top))} fill={`var(--ss5-${k % 2 ? 'star' : 'bed'})`} />)}</g>
        <g className="ss5-core">{five.map((_, i) => <g key={i}>{facets(was, i)}</g>)}</g>
        {hot >= 0 && (
          <g className="ss5-arm" style={vars({ '--s': (was[hot] / f[hot]).toFixed(3) })}>
            <path d={`M${xy([0, 0])}L${xy(PIT[(hot + 4) % 5], Math.min(f[hot], f[(hot + 4) % 5]) * 1.1)}L${xy(TIP[hot], f[hot] * 1.06)}L${xy(PIT[hot], Math.min(f[hot], f[(hot + 1) % 5]) * 1.1)}Z`} fill="#ffffff" />
            <g className="ss5-lit"><path d={arm(f, hot, 0)} fill={`url(#h${id})`} /><path d={arm(f, hot, 1)} fill={`url(#h${id})`} /><path d={arm(f, hot, DARK[hot] ? 1 : 0)} fill="var(--ss5-g0)" opacity=".34" /></g>
          </g>
        )}
        <g className="ss5-seed">{five.map((_, i) => i !== hot && <g key={i}>{([0, 1] as const).map((side) => <path key={side} d={arm(base, i, side)} fill={`var(--ss5-y${(side + DARK[i]) % 2})`} />)}</g>)}</g>
        <g className="ss5-dots">{TIP.flatMap((p, i) => Array.from({ length: top }, (_, k) => { const [x, y] = [CX + p[0] * grow(k + 1, top), CY + p[1] * grow(k + 1, top)]; return <circle key={`${i}${k}`} cx={x} cy={y} r="1.900" />; }))}</g>
      </svg>
      {five.map((m, i) => {
        const [x, y, r, room] = SPOTS[i], two = Array.from(m.name).length > 4 && cutUp(m.name).length > 1;
        return (
          <Spot key={m.id} m={m} who={who} onPick={onPick} up={up} className="ss5-st" style={vars({ left: `calc(var(--u) * ${i === 1 && m.lv >= m.top ? x - 9 : x})`, top: `calc(var(--u) * ${two ? y - 15 : y})`, '--i': i, '--r': `${r}deg` })}>
            <Tag m={m} room={room} from={m.id === up && from !== m.lv ? from : undefined} />
            <small data-full={m.lv >= m.top || undefined} style={fit(m.title, 118, 13)}>{m.id === up && old && <s style={fit(old, 118, 13)}>{old}</s>}<u>{m.title}</u></small>
          </Spot>
        );
      })}
    </div>
  );
};
