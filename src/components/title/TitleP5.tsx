/**
 * 红频道标题画面 —— P5R 的标题画面排成 9:16。
 *
 * 对着原作来的：低机位、歪着拍的夜街路口，黑天，楼上的窗亮得东一块西一块，圆筒大楼，红墙，一地斑马线；
 * 过马路的人全是平灰的剪影，只有口罩是白的；真正站着不动的是红的、平涂的、大得不讲道理的那几个。
 * 这里不画人：红的是匕首，最大的那把扎在路中间，远处楼顶和阳台上还立着几把（原作远处站着的是同伴）。
 * 标志在右上：厚黑边的白字往右倒，后面垫一个金的、一圈圈描出来的大字母，挂几颗细长的星芒。
 * 菜单照「按任意键」那一条：剪报字，选中的那行后面交叉垫一块青、一块蓝。
 * 原作只有静态图，动法是推的：匕首先砸下来，地裂开，标志横着切进来，菜单一行一行甩上来；人群一直慢慢地走。
 */
import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { fitPx } from '@/components/cheer/fit';
import { Crack, Dagger } from '@/components/hero/Dagger';
import { DaggerHero } from '@/components/hero/Hero';
import { usePackImage } from '@/themepack/runtime';
import { Ransom } from '@/components/p5r/Ransom';
import { face, panes, rules, VP, WALKERS, zebra, type Quad4 } from './night';
import { splitLatin } from './TitleP3';
import type { TitleProps } from './types';
import { useStage } from './useStage';
import './title-p5.css';

/* —— 楼 —— */
const LEFT: Quad4 = [[-60, -150], [262, 118], [238, 448], [-60, 530]], MID: Quad4 = [[252, 258], [356, 266], [336, 452], [226, 462]];
const SIGN: Quad4 = [[505, 150], [590, 162], [586, 204], [498, 194]], SIGN2: Quad4 = [[498, 194], [586, 204], [582, 238], [492, 226]], SHAFT: Quad4 = [[492, 226], [582, 238], [566, 500], [452, 500]], PIC: Quad4 = [[492, 240], [566, 251], [550, 352], [474, 336]];
const RED: Quad4 = [[764, 292], [1300, 176], [1300, 442], [764, 474]], GLASS: Quad4 = [[952, 330], [1184, 292], [1184, 424], [946, 440]], SLAB: Quad4 = [[822, 470], [1300, 426], [1300, 468], [822, 506]], HIGH: Quad4 = [[930, -60], [1086, -60], [1044, 236], [905, 262]], LAMP: Quad4 = [[1158, -40], [1310, -40], [1310, 214], [1186, 208]], SHOP: Quad4 = [[830, 508], [1300, 470], [1300, 640], [846, 612]];
const DRUM = 'M640 160C652 138 756 138 770 162L748 560C720 580 640 580 612 556Z';
const W = { left: panes(LEFT, 9, 13, 0.46, 3), mid: panes(MID, 9, 11, 0.7, 7, [0.24, 0.34]), glass: panes(GLASS, 12, 6, 0.3, 11, [0.3, 0.5]), lamp: panes(LAMP, 2, 4, 1, 1, [0.1, 0.1]), shop: panes(SHOP, 7, 1, 0.62, 5, [0.06, 0.16]), shaft: panes(SHAFT, 5, 12, 0.22, 9, [0.4, 0.5]) };
const drum = (k: number) => `M${(640 + 130 * k).toFixed(1)} ${(160 - 20 * Math.sin(Math.PI * k)).toFixed(1)}L${(612 + 136 * k).toFixed(1)} ${(556 + 20 * Math.sin(Math.PI * k)).toFixed(1)}`;
const DRUM_V = Array.from({ length: 15 }, (_, i) => drum((i + 1) / 16)).join('');
const DRUM_H = Array.from({ length: 9 }, (_, i) => { const k = (i + 1) / 10, x0 = 640 - 28 * k, x1 = 770 - 22 * k, y = 160 + 398 * k; return `M${x0.toFixed(1)} ${y.toFixed(1)}C${(x0 + 24).toFixed(1)} ${(y - 18 + 34 * k).toFixed(1)} ${(x1 - 24).toFixed(1)} ${(y - 18 + 34 * k).toFixed(1)} ${x1.toFixed(1)} ${y.toFixed(1)}`; }).join('');
const LEAVES = Array.from({ length: 46 }, (_, i) => { const a = i * 2.4, r = 14 + (i % 9) * 11, x = 1240 + Math.cos(a) * r * 1.1, y = 92 + Math.sin(a) * r * 0.9, s = 9 + (i % 4) * 3; return `M${(x - s).toFixed(1)} ${y.toFixed(1)}Q${x.toFixed(1)} ${(y - s * 0.7).toFixed(1)} ${(x + s).toFixed(1)} ${y.toFixed(1)}Q${x.toFixed(1)} ${(y + s * 0.7).toFixed(1)} ${(x - s).toFixed(1)} ${y.toFixed(1)}Z`; }).join('');
const STREET = zebra(-0.2, 0.62, 16, 74, 900);

/* —— 过马路的人：[第几种, 脚的 x, 脚的 y, 多高, 朝左?, 深浅] —— */
type Body = readonly [v: number, x: number, y: number, h: number, left: 0 | 1, tone: 0 | 1 | 2 | 3];
const FAR: Body[] = [[2, 452, 590, 104, 0, 2], [0, 486, 596, 112, 1, 1], [4, 540, 600, 122, 0, 3], [3, 588, 598, 112, 1, 2], [1, 634, 602, 126, 0, 1], [0, 676, 598, 116, 1, 2], [2, 720, 604, 124, 0, 3], [4, 764, 600, 118, 1, 1], [3, 806, 606, 126, 0, 2], [0, 852, 604, 124, 1, 3], [1, 902, 608, 130, 1, 1], [2, 1010, 610, 134, 1, 2], [4, 1100, 612, 140, 1, 1], [0, 1190, 612, 140, 1, 3]];
const NEAR: Body[] = [[3, 520, 626, 168, 0, 1], [0, 610, 634, 188, 1, 0], [2, 700, 640, 196, 0, 3], [1, 772, 662, 236, 1, 1], [4, 912, 676, 266, 1, 0], [0, 1000, 690, 288, 1, 3], [3, 1088, 684, 262, 1, 1], [2, 1180, 712, 318, 1, 0], [1, 1268, 700, 292, 1, 2]];
const People = ({ list }: { list: Body[] }) => (
  <svg aria-hidden viewBox="0 0 1280 720" fill="none" overflow="visible">
    {list.map(([v, x, y, h, left, tone], i) => {
      const p = WALKERS[v], s = h / 300;
      return (
        <g key={i} className={`t5-g${tone}`} transform={`translate(${x} ${y}) scale(${left ? -s : s} ${s}) translate(-60 -300)`}>
          <path className="t5-body" d={p.body} /><path className="t5-limb" d={p.limb} strokeWidth={p.w} />
          {p.prop && <path className={p.glow ? 't5-phone' : 't5-bag'} d={p.prop} />}{p.mask && <path className="t5-mask" d={p.mask} />}
        </g>
      );
    })}
  </svg>
);
/** 远处站着不动的几把 */
const SMALL: Array<[x: number, y: number, h: number, r: number]> = [[545, 158, 78, 8], [846, 474, 104, -9], [1044, 456, 92, 7], [130, 612, 150, 14]];

/** 剪报字的种子：挑过的，F 和 I 都留成大写才认得出 */
const SEED: Record<string, string> = { load: 'load7', look: 'look8' };

/** 细长的四角星芒 */
const Glint = ({ x, y, r, d = 0 }: { x: number; y: number; r: number; d?: number }) => <path className="t5-glint" style={{ '--d': `${d}s` } as CSSProperties} transform={`translate(${x} ${y}) rotate(38)`} d={`M0 ${-r}L${r * 0.05} ${-r * 0.05} ${r * 0.62} 0 ${r * 0.05} ${r * 0.05} 0 ${r} ${-r * 0.05} ${r * 0.05} ${-r * 0.62} 0 ${-r * 0.05} ${-r * 0.05}Z`} />;
/** 一圈圈描出来的金字母：同一个字从粗到细，金一层、黑一层 */
const Rings = ({ children }: { children: ReactNode }) => <>{[60, 53, 46, 39, 32, 25, 18, 11].map((w, i) => <g key={w} className={i % 2 ? 't5-dark' : 't5-gilt'} strokeWidth={w}>{children}</g>)}</>;

export const TitleP5 = ({ entries, at, title, latin, hello, lead, live }: TitleProps) => {
  const { w, h, u } = useStage(), own = usePackImage('hero.menu');
  const g = useMemo(() => {
    const wide = w > h * 1.05;
    if (wide) { const k = Math.max(w / 1280, h / 720), s = Math.min(w / 1280, h / 720); return { wide, u: s, k, x: (w - 1280 * k) * 0.5, y: h - 720 * k, tip: [236 * s, h - 60 * s] as const, len: 630 * s, lean: 24 }; }
    // 竖屏：街景缩到八成往上提，下面的马路留给菜单
    const k = 0.8 * u, room = Math.min(1, Math.max(0, (h / u - 660) / 184));
    return { wide, u, k, x: w / 2 - 663 * k, y: h - (176 + 24 * room) * u - 720 * k, tip: [w / 2 - 118 * u, h - (206 + 20 * room) * u] as const, len: (290 + 96 * room) * u, lean: 21 };
  }, [w, h, u]);
  const [head, rest] = splitLatin(latin), size = fitPx(title, g.wide ? 470 : 312, g.wide ? 104 : 74);

  return (
    <div className="ttl-root ttl5" data-still={live ? undefined : ''} data-wide={g.wide || undefined} style={{ '--u': `${g.u}px`, minHeight: h } as CSSProperties}>
      <div aria-hidden className="t5-town" style={{ width: 1280 * g.k, height: 720 * g.k, transform: `translate(${g.x}px, ${g.y}px)` }}>
        <svg viewBox="0 0 1280 720" fill="none" overflow="visible">
          <defs><radialGradient id="t5-flare"><stop offset="0" stopColor="#fff" /><stop offset=".12" stopColor="var(--ttl5-hot)" /><stop offset=".5" stopColor="var(--ttl5-red)" stopOpacity=".55" /><stop offset="1" stopColor="var(--ttl5-red)" stopOpacity="0" /></radialGradient></defs>
          <path className="t5-wall" d={face(...LEFT)} /><path className="t5-off" d={W.left.off} /><path className="t5-on" d={W.left.on} />
          <path className="t5-neon" d={face([188, 274], [210, 282], [198, 346], [172, 338])} /><path className="t5-neon2" d={face([212, 338], [224, 341], [218, 368], [205, 365])} />
          <path className="t5-wall2" d={face(...MID)} /><path className="t5-off" d={W.mid.off} /><path className="t5-cool" d={W.mid.on} />
          <path className="t5-wall2" d={face(...SHAFT)} /><path className="t5-cool" d={W.shaft.on} /><path className="t5-pic" d={face(...PIC)} /><path className="t5-pic2" d={face([500, 300], [548, 262], [556, 306], [528, 340])} />
          <path className="t5-sign" d={face(...SIGN)} /><path className="t5-plate" d={face(...SIGN2)} />
          <path className="t5-drum" d={DRUM} /><path className="t5-drum2" d="M708 146C740 148 764 154 770 162L748 560C738 568 722 572 700 574Z" /><path className="t5-line" d={DRUM_V + DRUM_H} />
          <path className="t5-crown" d="M632 170C648 116 760 112 780 172L776 190C752 166 664 164 638 186Z" /><path className="t5-line2" d="M640 168L664 134 690 158 712 128 736 158 758 136 774 170" />
          <path className="t5-wall3" d={face(...HIGH)} /><path className="t5-line" d={rules(HIGH, 7, 'h')} /><path className="t5-warm" d={W.lamp.on} /><path className="t5-leaf" d={LEAVES} />
          <path className="t5-brick" d={face(...RED)} /><path className="t5-line2" d={rules(RED, 4, 'h')} /><path className="t5-glass" d={face(...GLASS)} /><path className="t5-on" d={W.glass.on} />
          <path className="t5-glass" d={face(...SHOP)} /><path className="t5-warm" d={W.shop.on} /><path className="t5-slab" d={face(...SLAB)} /><path className="t5-slab2" d={face([822, 470], [1300, 426], [1300, 433], [822, 478])} />
          <path className="t5-neon3" d={face([590, 262], [606, 264], [590, 420], [572, 418])} />
          <g className="t5-flare"><circle cx="398" cy="44" r="74" fill="url(#t5-flare)" /><circle cx="356" cy="4" r="52" fill="url(#t5-flare)" /><path className="t5-ray" d="M398-70 402 40 520 44 402 48 398 160 394 48 276 44 394 40Z" transform="rotate(24 398 44)" /></g><circle className="t5-flare2" cx="604" cy="318" r="34" fill="url(#t5-flare)" />
          <path className="t5-road" d={`M-600 ${VP[1] + 34}L2200 ${VP[1] + 34}V1500H-600Z`} /><path className="t5-stripe" d={STREET} />
        </svg>
        <div className="t5-far"><People list={FAR} /></div>
        {SMALL.slice(g.wide ? 0 : 1).map(([x, y, len, r]) => <Dagger key={x} halo={0} className="t5-small" style={{ left: `${(x / 1280) * 100}%`, top: `${((y - len) / 720) * 100}%`, height: `${(len / 720) * 100}%`, transform: `translateX(-50%) rotate(${r}deg)` }} />)}
        <div className="t5-near"><People list={NEAR} /></div>
      </div>
      <i aria-hidden className="t5-dim" />

      {/* 扎在路中间的那把：转轴在刀尖上 */}
      <div aria-hidden className="t5-hero" style={{ left: g.tip[0], top: g.tip[1] - g.len, height: g.len, '--lean': `${g.lean}deg` } as CSSProperties}><DaggerHero slot="hero.menu" pic="t5-pic-own" className="t5-knife" halo={0} /></div>
      {!own && <svg aria-hidden className="t5-crack" viewBox="-110 -60 220 120" style={{ left: g.tip[0], top: g.tip[1] }}><g transform="scale(1 .42)"><Crack /></g></svg>}

      <header className="t5-logo">
        <svg aria-hidden className="t5-letter" viewBox="0 0 300 260" fill="none" overflow="visible"><Rings><text x="150" y="214" textAnchor="middle">{Array.from(rest)[0]}</text></Rings></svg>
        <h1 style={{ '--fs': `calc(var(--u) * ${size})` } as CSSProperties}>{title}</h1>
        <p aria-hidden className="t5-ed" style={{ '--fs': `calc(var(--u) * ${fitPx(`${head}  ${rest}`, g.wide ? 330 : 236, g.wide ? 46 : 34, 0.7)})` } as CSSProperties}><i>{head}</i><b>{rest}</b></p>
        <svg aria-hidden className="t5-stars" viewBox="0 0 300 260" overflow="visible"><Glint x={252} y={62} r={64} /><Glint x={150} y={30} r={38} d={1.3} /><Glint x={42} y={176} r={26} d={2.2} /></svg>
      </header>
      <p className="t5-lead"><b>{hello}</b><span>{lead}</span></p>

      <nav aria-label="开始" className="t5-menu" data-n={entries.length}>
        {entries.map((e, i) => (
          <button key={e.key} type="button" data-testid={e.testId} data-menu-key={e.key} data-on={i === at ? '' : undefined} aria-current={i === at || undefined} aria-label={e.name} onClick={e.onPress} style={{ '--i': i, '--r': `${[-3.4, 1.8, -1.6][i % 3]}deg`, '--fs': `calc(var(--u) * ${fitPx(e.word, 208, entries.length > 3 ? 32 : 38, 0.77)})` } as CSSProperties}>
            <i aria-hidden className="t5-x1" /><i aria-hidden className="t5-x2" />
            <Ransom text={e.word.toUpperCase()} seed={SEED[e.key] ?? e.key} tiles={0.34} className="t5-word" /><span className="t5-tag">{e.name}</span>
          </button>
        ))}
      </nav>
      <p className="t5-note" key={at}>{entries[at]?.note}</p>
    </div>
  );
};
