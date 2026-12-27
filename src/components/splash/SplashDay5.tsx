/**
 * 日期动画（红）—— P5R 每过一天放的那张日历页，照玩家录像的定格画的：
 *   鱼眼镜头里一整座城，大日期一个个站在楼顶上，越远越小；天还黑着 → 零点一到，一整排往前走一格、天亮，
 *   天上是红黑相间的弧（开了天气的人看到的是今天的天）→ 一把刀顺着刀身扎在今天那个数字上，数字背后炸开一颗黑星。原作扎的就是刀，这里用的是红频道自己那把。
 * 左上角的年月、右下角那块问答板也是原作的位置；板子上原来是「怪盗正义吗」的得票，这里换成今年已经过了多少。
 * 然后 App 的名字一片片砸在天上。日期、星期、天气全是真的今天。
 */
import { useMemo, type CSSProperties } from 'react';
import { Crack, Dagger } from '@/components/hero/Dagger';
import { STAR } from '@/components/p5r/burst';
import { roughQuad } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { skyToday } from '@/utils/lastSky';
import { seededRand } from '@/components/transition/starPath';
import { daysAround, PACE, WEEKDAY, yearShare } from './day';
import { bigRows, Ink, latinLine, Sheet, Splash, Still, T, type SplashProps } from './kit';
import { CORE, HORIZON, paintNight, paintTown } from './skyline';
import './splash-day5.css';

const MS = 3300, FLIP = 640, STAB = 1080, NAME = 1420;
const STAR5 = STAR.map(([x, y]) => `${(x * 56).toFixed(1)},${(y * 56).toFixed(1)}`).join(' ');

/** 离今天 j 天的那个数字站在哪、多大：今天在正中最前面，往后的一路退到右上，过去的退到左边 */
const place = (j: number): [number, number, number] => {
  if (j > 0) { const k = 0.62 * 0.84 ** (j - 1); return [104 + (j - 1) * 66, -34 - (j - 1) * 46 + (j - 1) ** 2 * 3, k]; }
  if (j < 0) { const n = -j, k = 0.66 * 0.86 ** (n - 1); return [-126 - (n - 1) * 88, 34 - (n - 1) * 40 + (n - 1) ** 2 * 5, k]; }
  return [-8, 104, 1.24];
};
const spin = (j: number) => [-3, 2, -4, 3][((j % 4) + 4) % 4];

/** 一枚日期：黑字、一圈白、再一圈黑。周六蓝、周日红，底下一条剪字的星期 */
const Num = ({ n, w, j }: { n: number; w: number; j: number }) => {
  const tone = w === 0 ? '#e60012' : w === 6 ? '#49bdf2' : '#0b0a0b', t = String(n);
  return (
    <><svg aria-hidden viewBox="-100 -92 200 184" overflow="visible">
      <g transform={`rotate(${spin(j)})`} className="d5-dig" textAnchor="middle" strokeLinejoin="round">
        {([['#0b0a0b', 25], ['#ffffff', 17]] as const).map(([c, k]) => <text key={k} x="0" y="26" fill={c} stroke={c} strokeWidth={k}>{t}</text>)}<text x="0" y="26" fill={tone}>{t}</text>
      </g>
    </svg><span className="d5-week"><Ransom text={WEEKDAY[w]} seed={`d5${w}`} tiles={0} /></span></>
  );
};

/** 每一片剪报：底、字、描边、歪多少、字体 */
const CUT = [
  { bg: '#0b0a0b', fg: '#ffffff', edge: '#ffffff', r: -6, f: 'sans' }, { bg: '#f7efe1', fg: '#0b0a0b', r: 5, f: 'serif' }, { bg: '#e60012', fg: '#ffffff', edge: '#ffffff', r: -4, f: 'sans' },
  { bg: '#ffffff', fg: '#e60012', r: 4, f: 'sans' }, { bg: '#0b0a0b', fg: '#e9c86a', edge: '#ffffff', r: -5, f: 'serif' }, { bg: '#e9c86a', fg: '#0b0a0b', r: 3, f: 'sans' },
];
const RINGS = Array.from({ length: 9 }, (_, i) => CORE - HORIZON - 34 + i * 74);
/** 漫画里那种一团一团的云 */
const CLOUD = 'M-70 24C-96 22-98-4-74-8-76-32-44-42-30-24-20-48 20-48 26-22 44-36 72-24 66-4 92-4 92 24 66 24Z';
const DROPS = Array.from({ length: 64 }, (_, i) => ({ x: seededRand(i * 2.3), y: seededRand(i * 4.9 + 1), k: 0.6 + seededRand(i * 7.1) * 0.7 }));

/** 比屏幕四边各多画 14 像素：刀扎下来画面一震，不露边 */
const OVER = { inset: -14, width: 'calc(100% + 28px)', height: 'calc(100% + 28px)' };

export const SplashDay5 = (p: SplashProps) => {
  const { rows, year, month, old, share, sky } = useMemo(() => {
    const now = new Date();
    return { rows: daysAround(now, -6, 7), year: now.getFullYear(), month: now.getMonth() + 1, old: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getMonth() + 1, share: yearShare(now) * 100, sky: skyToday(now) };
  }, []);
  const names = bigRows(286, [82, 98], 0.78), latin = latinLine(200, 19, 0.1), beat = Math.min(56, 300 / names.reduce((k, r) => k + r.text.length, 0));
  const wet = sky === 'rain' || sky === 'thunder', grey = wet || sky === 'cloud' || sky === 'snow' || sky === 'fog';
  let n = -1;
  return (
    <Splash name="day5" ms={MS} {...p} s={p.s * PACE}>
      <div className="spl-full spl-a d5-jolt" style={T(STAB + 10, 260)}><div className="spl-full spl-a d5-push" style={T(0, MS)}>
        {/* 天 */}
        <div className="spl-full d5-over d5-sky" data-sky={sky === 'clear' ? 'blue' : grey ? 'grey' : 'arcs'} />
        {!grey && sky !== 'clear' && <Sheet><g className="spl-a d5-bloom" style={T(FLIP + 40, 420, { '--cy': `${CORE}px` })} transform={`translate(0 ${CORE})`}>{RINGS.map((r) => <circle key={r} r={r} stroke="#e60012" strokeWidth="38" />)}</g></Sheet>}
        {(grey || sky === 'clear') && <Sheet className="d5-clouds"><g className="spl-a d5-float" style={T(FLIP, MS - FLIP)}>{[[-118, -262, 1], [96, -318, 1.2], [150, -190, 0.8], [-300, -210, 1.3], [330, -270, 1.4]].slice(0, grey ? 5 : 2).map(([x, y, k]) => <path key={x} d={CLOUD} transform={`translate(${x} ${y}) scale(${k})`} fill={wet ? '#c9c9cf' : '#ffffff'} stroke="#0b0a0b" strokeWidth="3" strokeLinejoin="round" />)}</g></Sheet>}
        <Still paint={paintTown} style={OVER} />
        {/* 夜里那一层：零点一到就揭掉 */}
        <div data-show="" className="spl-full spl-a spl-off d5-over d5-night" style={T(FLIP, 260)}><Still paint={paintNight} /></div>
        {(wet || sky === 'snow') && <Ink until={MS} s={p.s * PACE} paint={(ctx, ms, w, h) => { ctx.strokeStyle = ctx.fillStyle = 'rgba(255, 255, 255, .72)'; ctx.lineWidth = 1.4; ctx.beginPath(); for (const d of DROPS) { const go = (d.y + (ms / 1000) * (wet ? 1.7 : 0.22) * d.k) % 1, y = (go - 0.5) * (h + 60), x = ((d.x + (wet ? -go * 0.12 : Math.sin(go * 9 + d.x * 9) * 0.02)) % 1 - 0.44) * w; if (wet) { ctx.moveTo(x, y); ctx.lineTo(x - 5 * d.k, y + 24 * d.k); } else { ctx.moveTo(x + 2 * d.k, y); ctx.arc(x, y, 2 * d.k, 0, 7); } } if (wet) ctx.stroke(); else ctx.fill(); }} />}
        {/* 刀扎进去，今天背后炸开一颗黑星，一下就撤（整屏白闪晃眼，不用） */}
        <Sheet><g data-show="" className="spl-a spl-off" style={T(STAB + 230)} transform="translate(-6 88)"><polygon className="spl-a d5-burst" style={T(STAB, 230)} points={STAR5} fill="#0b0a0b" stroke="#e60012" strokeWidth="2.6" strokeLinejoin="round" /></g></Sheet>
        {/* 一整排日期 */}
        <div className="d5-row">
          {rows.map((r) => {
            const [x0, y0, k0] = place(r.j + 1), [x1, y1, k1] = place(r.j);
            return (
              <div key={r.j} className="spl-a d5-step" data-today={r.j === 0 || undefined} style={{ ...T(FLIP, 300, { '--x0': x0.toFixed(1), '--y0': y0.toFixed(1), '--k0': k0.toFixed(3), '--x1': x1.toFixed(1), '--y1': y1.toFixed(1), '--k1': k1.toFixed(3) }), zIndex: 20 - Math.abs(r.j) }}>
                <div className="spl-a d5-pop" style={T(60 + (r.j + 6) * 22, 160)}><div className={r.j === 0 ? 'spl-a d5-hit' : undefined} style={r.j === 0 ? T(STAB, 240) : undefined}><Num n={r.n} w={r.w} j={r.j} /></div></div>
              </div>
            );
          })}
        </div>
        {/* 年月 */}
        <div className="spl-a d5-gone" style={T(NAME - 90, 130)}><div className="spl-a d5-ym" style={T(40, 200)}>
          <svg aria-hidden viewBox="0 0 190 56" overflow="visible" strokeLinejoin="round">
            {([['#0b0a0b', 15], ['#ffffff', 9], ['#0b0a0b', 0]] as const).map(([c, k]) => <text key={k} x="4" y="42" className="d5-year" fill={c} stroke={k ? c : undefined} strokeWidth={k || undefined}>{year}</text>)}
            <g transform="translate(112 0)" className="d5-mon">{([[old, 'spl-a spl-off'], [month, 'spl-a spl-on']] as const).map(([m, cls], i) => <g key={i} className={old === month ? (i ? undefined : 'd5-none') : cls} style={old === month ? undefined : T(FLIP + 120)}>{([['#0b0a0b', 17], ['#ffffff', 0]] as const).map(([c, k]) => <text key={k} x="0" y="45" fill={c} stroke={k ? c : undefined} strokeWidth={k || undefined}>{m}</text>)}</g>)}</g>
          </svg>
        </div></div>
      </div></div>
      {/* 刀 */}
      <Sheet><g className="spl-a spl-on" style={T(STAB)} transform="translate(26 74) scale(.62)" fill="#0b0a0b"><g className="spl-a d5-crack" style={T(STAB, 180)}><Crack /></g></g></Sheet>
      <div className="d5-knife"><div className="spl-a spl-on" style={T(STAB - 170)}><div className="spl-a d5-plunge" style={T(STAB - 170, 440)}><Dagger halo={11} width="100%" /></div></div></div>
      {/* 名字 */}
      <Sheet><g className="spl-a spl-on" style={T(NAME - 60)}><g className="spl-a d5-slab" style={T(NAME - 60, 170)}><path fill="#0b0a0b" d="M-1500-96L-128-268L-166-290L64-330L44-352L1500-520V-300L108-196L148-176L-70-142L-48-120L-1500 34Z" /><path d="M-1500-108L-140-280M1500-292L120-190" stroke="#fff" strokeWidth="2" /></g></g></Sheet>
      <div className="d5-name">
        {names.map((row, i) => (
          <div key={row.text} className="d5-line" style={{ fontSize: `calc(var(--u) * ${row.px})`, marginRight: i ? `calc(var(--u) * ${Math.max(0, Math.min(44, 300 - row.w))})` : 0 }} aria-hidden>
            {Array.from(row.text).map((c, k) => {
              if (c === ' ') return <span key={k} style={{ width: '.22em' }} />;
              n += 1; const x = CUT[n % CUT.length];
              return (
                <b key={k} className="spl-a d5-tile" data-face={x.f} data-slim={c.codePointAt(0)! < 0x2e80 || undefined} style={{ ...T(Math.round(NAME + n * beat), 130), '--r': `${x.r}deg`, color: x.fg } as CSSProperties}>
                  <i style={{ clipPath: roughQuad(140 + n * 7, 8), background: x.edge ?? '#0b0a0b' }} /><i className="in" style={{ clipPath: roughQuad(141 + n * 7, 7), background: x.bg }} /><u>{c}</u>
                </b>
              );
            })}
          </div>
        ))}
        <span className="spl-a d5-latin" style={T(NAME + 340, 160)}><em style={latin.style}>{latin.text}</em></span>
      </div>
      {/* 问答板：今年过了多少 */}
      <div className="spl-a d5-poll" style={T(260, 220)}>
        <b>Q</b><span className="d5-pollhead"><Ransom text={String(year)} seed="d5q" tiles={0.4} even /></span><small>How much of the year is <i>gone</i>?</small>
        <span className="d5-meter"><i className="spl-a d5-fill" style={T(FLIP, 520, { '--p': share / 100 })} /></span><strong>{share.toFixed(1)}%</strong>
      </div>
      <Sheet><polygon className="spl-a d5-close" style={T(MS - 340, 330)} points={STAR5} /></Sheet>
    </Splash>
  );
};
