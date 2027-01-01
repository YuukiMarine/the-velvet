/**
 * 黄频道的庆祝画面，对照 P4R 的三幅：
 *   升级  电视墙那一屏：一格格圆角屏幕拼成一整面墙，亮着的几块连成一幅画——黄底大圆环、斜压的深灰面板、
 *         「LEVEL UP!」压在面板上沿，左下那几块屏幕里是戴眼镜的老电视，右边浅灰衬线 LV 和柠檬黄的数，黄名牌
 *   解锁  抽卡那一屏：金色大菱格，斜着的石框牌，黑色衬线大字坐在一条深灰长条上，左下一堆深色晶块写着「抽到 1」
 *   完成  「4 MORE」：橙黄圆头管子斜着顶上来，橙色大数字和粗斜体带白边和重影；右上角小电视里的那副眼镜喊一句，
 *         左边深灰名牌底下一道红；四周一圈荧光绿框
 */
import { useId, type CSSProperties, type ReactNode } from 'react';
import { HeroFace, TellyHero } from '@/components/hero/Hero';
import { Telly } from '@/components/hero/Telly';
import type { SceneProps } from './Cheer';
import { Pop4 } from './beats';
import { Band4 } from './callouts';
import { CrossStar } from './CrossStar';
import { Emblem } from './emblems';
import { fitPx } from './fit';

const SERIF = 'var(--p4-display-font, "Velvet Serif SC", serif)';
const cap = (w: string) => w.charAt(0) + w.slice(1).toLowerCase();
const Hint = () => <p className="ch-hint"><svg aria-hidden viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" /><circle cx="10" cy="10" r="3.2" /></svg>点任意处继续</p>;
/** 四角收腰的菱形：P4R 到处拿它当暗纹 */
const CONCAVE = 'M0 -20Q4 -4 20 0Q4 4 0 20Q-4 4 -20 0Q-4 -4 0 -20Z';
const Star4 = ({ x, y, r, c, d = 0 }: { x: number; y: number; r: number; c: string; d?: number }) => <path className="ch-tw" d={`M${x} ${y - r}Q${x + r * 0.16} ${y - r * 0.16} ${x + r} ${y}Q${x + r * 0.16} ${y + r * 0.16} ${x} ${y + r}Q${x - r * 0.16} ${y + r * 0.16} ${x - r} ${y}Q${x - r * 0.16} ${y - r * 0.16} ${x} ${y - r}Z`} fill={c} style={{ '--i': d } as CSSProperties} />;

/** 电视墙：中间两列三行亮着，外圈黑屏 */
const COLS = [-352, -156, -4, 197, 398, 594], ROWS = [-210, -52, 74, 306, 538, 772, 930];
export const LevelP4 = ({ shout, heading, name, from = 1, to = 2, star, next, stats, lines }: SceneProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), lit = (c: number, r: number) => (c === 2 || c === 3) && r >= 1 && r <= 4;
  const cells = COLS.slice(0, -1).flatMap((x, c) => ROWS.slice(0, -1).map((y, r) => ({ c, r, x: x + 4, y: y + 4, w: COLS[c + 1] - x - 8, h: ROWS[r + 1] - y - 8 })));
  const num = String(to);
  return (
    <div className="ch4 ch4-lv">
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs>
          <clipPath id={`c${id}`}>{cells.filter((q) => lit(q.c, q.r)).map((q) => <rect key={`${q.c}${q.r}`} x={q.x} y={q.y} width={q.w} height={q.h} rx="13" />)}</clipPath>
          <pattern id={`d${id}`} width="46" height="46" patternUnits="userSpaceOnUse"><path d={CONCAVE} transform="translate(12 12)" fill="var(--ch4-panel-2)" /><path d={CONCAVE} transform="translate(35 35)" fill="var(--ch4-panel-2)" /></pattern>
          <pattern id={`y${id}`} width="46" height="46" patternUnits="userSpaceOnUse"><path d={CONCAVE} transform="translate(12 12)" fill="var(--ch4-sun-2)" opacity=".5" /><path d={CONCAVE} transform="translate(35 35)" fill="var(--ch4-sun-2)" opacity=".5" /></pattern>
          <pattern id={`l${id}`} width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0h4v1.2H0Z" fill="#000" opacity=".16" /></pattern>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2=".7" y2="1"><stop offset="0" stopColor="var(--ch4-glass-0)" /><stop offset="1" stopColor="var(--ch4-glass-1)" /></linearGradient>
          <radialGradient id={`f${id}`} cx=".1" cy="0" r=".9"><stop offset="0" stopColor="var(--ch4-flare)" stopOpacity=".5" /><stop offset="1" stopColor="var(--ch4-flare)" stopOpacity="0" /></radialGradient>
        </defs>
        <rect x="-1500" y="-900" width="3400" height="2700" fill="var(--ch4-room)" />
        <g className="ch4-wall ch-clip">
          <g transform="rotate(-5 195 420)">
            {cells.filter((q) => !lit(q.c, q.r)).map((q) => <rect key={`${q.c}${q.r}`} x={q.x} y={q.y} width={q.w} height={q.h} rx="13" fill={`url(#g${id})`} />)}
            <g className="ch4-on" clipPath={`url(#c${id})`}>
              <rect x="-20" y="-60" width="440" height="850" fill="var(--ch4-sun)" /><rect x="-20" y="-60" width="440" height="850" fill={`url(#y${id})`} />
              <circle cx="60" cy="470" r="420" fill="none" stroke="var(--ch4-sun-2)" strokeWidth="58" /><circle cx="60" cy="470" r="342" fill="none" stroke="var(--ch4-sun-2)" strokeWidth="12" />
              <path d="M-40 332 440 250v456L-40 752Z" fill="var(--ch4-panel)" /><path d="M-40 332 440 250v456L-40 752Z" fill={`url(#d${id})`} />
              <g className="ch4-set"><TellyHero slot="hero.bust" box={{ x: -92, y: 302, width: 306, height: 363 }} x="-14" y="396" width="196" height="219" ears={[-46, 24]} /></g>
              <path d="M-40 724 440 678v140H-40Z" fill="var(--ch4-sun)" />
              <text className="ch4-lvup" x="0" y="0" fontSize={fitPx(shout, 372, 62, 0.72)}>{shout}</text>
              <text className="ch4-lvgh" x="188" y="418">{star ? '★' : 'LV'}</text>
              <text className="ch4-num" x="368" y="486" textAnchor="end" fontSize={num.length > 1 ? 116 : 146}>{num}</text>
              <rect x="-20" y="-60" width="440" height="850" fill={`url(#l${id})`} />
              {cells.filter((q) => lit(q.c, q.r)).map((q) => <path key={`${q.c}${q.r}`} d={`M${q.x} ${q.y + 40}V${q.y}h${q.w}v18Q${q.x + q.w * 0.4} ${q.y + 10} ${q.x} ${q.y + 40}Z`} fill="#fff" opacity=".1" />)}
            </g>
          </g>
          <rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#f${id})`} />
        </g>
      </svg>
      <div className="ch4-tx">
        <p className="ch4-hd">{heading}</p>
        <p className="ch4-tag" style={{ fontSize: fitPx(name, 158, 22) }}>{name}</p>
        <p className="ch4-nx">{star ? '★' : 'Lv'} <b>{from}</b> → <b>{to}</b></p>
        {next ? <p className="ch4-nx">• 离下一级 <b>{next}</b> 点</p> : null}
      </div>
      {stats && <ul className="ch4-st">{stats.map((s) => <li key={s.id} data-up={s.up || undefined}><b>{s.name}</b><span>{s.lv}</span></li>)}</ul>}
      <p className="ch4-say">{lines?.[0]}</p>
      <i aria-hidden className="ch4-scan" />
      <Hint />
    </div>
  );
};

export const UnlockP4 = ({ shout, heading, name, lines, emblem = 'trophy', pin, meter, card }: SceneProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const Card = ({ cls, children }: { cls: string; children: ReactNode }) => (
    <svg aria-hidden className={cls} viewBox="0 0 120 172">
      <rect width="120" height="172" rx="3" fill="var(--ch4-stone)" /><rect x="3.500" y="3.500" width="113" height="165" fill="none" stroke="var(--ch4-stone-2)" strokeWidth="3" strokeDasharray="5 3" />
      <path d="M9 9h84v10a8 8 0 0 0 8 8h10v136H27v-10a8 8 0 0 0-8-8H9Z" fill="#141210" /><path d="M9 9h84v10a8 8 0 0 0 8 8h10v136H27v-10a8 8 0 0 0-8-8H9Z" fill={`url(#k${id})`} stroke="var(--ch4-stone-3)" strokeWidth="1.500" />
      {children}
      <text x="106" y="21" className="ch4-pip">1</text><text x="14" y="164" className="ch4-pip">1</text>
    </svg>
  );
  return (
    <div className="ch4 ch4-un">
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ch4-gold-0)" /><stop offset=".5" stopColor="var(--ch4-gold-1)" /><stop offset="1" stopColor="var(--ch4-gold-0)" /></linearGradient>
          <pattern id={`k${id}`} width="26" height="26" patternUnits="userSpaceOnUse"><path d="M13 0 26 13 13 26 0 13Z" fill="#fff" opacity=".13" /></pattern>
        </defs>
        <rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#g${id})`} />
        <g className="ch4-facet ch-clip">
          <path d="M-60 -40 90 180-60 400-210 180ZM450 -40 600 180 450 400 300 180Z" fill="var(--ch4-gold-2)" opacity=".7" /><path d="M195 -140 345 80 195 300 45 80Z" fill="var(--ch4-gold-3)" opacity=".5" />
          <path d="M195 300 345 520 195 740 45 520Z" fill="var(--ch4-gold-3)" opacity=".34" /><path d="M-60 400 90 620-60 840-210 620ZM450 400 600 620 450 840 300 620Z" fill="var(--ch4-gold-2)" opacity=".55" /><path d="M195 740 345 960H45Z" fill="var(--ch4-gold-2)" opacity=".6" />
          <path d="M45 80 195 300 45 520-105 300ZM345 80 495 300 345 520 195 300Z" fill="#fff" opacity=".1" />
        </g>
        <g className="ch4-shard ch-clip"><g transform="translate(-6 62)"><path d="M-60 560 64 612 40 700-60 690Z" fill="var(--ch4-shard)" opacity=".5" /><path d="M30 604 152 634 100 770-20 700Z" fill="var(--ch4-shard)" opacity=".82" /><path d="M30 604 70 676-20 700Z" fill="#fff" opacity=".13" /><path d="M-80 660 76 742 60 900H-80Z" fill="var(--ch4-shard)" opacity=".9" /><path d="M70 760 190 734 226 900H40Z" fill="var(--ch4-shard)" opacity=".7" /><path d="M70 760 120 826 40 900Z" fill="#fff" opacity=".1" /></g></g>
        <g><Star4 x={330} y={132} r={13} c="#fff" /><Star4 x={48} y={236} r={9} c="#fff" d={2} /><Star4 x={352} y={410} r={8} c="#fff" d={1} /></g>
      </svg>
      <div className="ch4-cards">
        <Card cls="ch4-ca">{!card && <g className="ch4-suit"><Emblem kind={emblem} pin={pin} className="ch4-emb" /></g>}</Card>
        {card ? <><span aria-hidden className="ch4-seal">{card.seal}</span><div className="ch4-cb" data-card="">{card.face(146)}</div></> : <Card cls="ch4-cb"><g><circle cx="60" cy="84" r="43" fill="var(--ch4-sun)" /><g fill="var(--ch4-sun)">{Array.from({ length: 16 }, (_, i) => <path key={i} d="M55 36 60 22 65 36Z" transform={`rotate(${i * 22.5} 60 84)`} />)}</g><Telly x="21" y="44" width="79" height="88" ears={[-36, 30]} /></g></Card>}
        <span aria-hidden className="ch4-shine"><i /></span>
      </div>
      <div className="ch4-ti">
        <p aria-hidden className="ch4-big" style={{ fontSize: fitPx(shout.split(' ')[0], 300, 76, 0.62) }}>{cap(shout.split(' ')[0])}</p>
        <p className="ch4-bar" style={{ fontSize: fitPx(name, 270, 23) }}><span>{name}</span></p>
        <p className="ch4-ob"><b>{heading}</b>{lines?.map((l, i) => <span key={i}>{l}</span>)}</p>
        {meter && <p className="ch4-mt" style={{ '--p': `${meter.pct}%` } as CSSProperties}><b>{meter.value}</b><i />{meter.label && <small>{meter.label}</small>}</p>}
      </div>
      <p aria-hidden className="ch4-draw"><i>Get</i><b>1</b></p>
      <Hint />
    </div>
  );
};

/** 三层描边的字：外圈深、中间白、里面橙；后面跟两道黄的重影。字不挪地方：先是横着的几条黄，补满了变橙，再勾白边，最后重影滑出去；late = 晚几毫秒，edge = 描边和重影的粗细（字小就收细） */
export const Hot = ({ children, id, late = 0, edge = 1, ...at }: { children: string; id: string; late?: number; edge?: number; x: number; y: number; fontSize: number; className: string }) => {
  const own = `${id}${Math.round(at.x)}-${Math.round(at.y)}`, ms = (a: number, d?: number) => ({ '--a': `${a + late}ms`, ...(d && { '--d': `${d}ms` }) } as CSSProperties);
  const bars = (rows: number[][]) => rows.map(([lo, hi]) => `M${at.x - 200} ${at.y - lo * at.fontSize}H${at.x + 900}V${at.y - hi * at.fontSize}H${at.x - 200}Z`).join('');
  return (
    <>
      <defs><clipPath id={`p${own}`}><path d={bars([[-0.1, 0.2], [0.36, 0.52], [0.68, 0.72]])} /></clipPath><clipPath id={`q${own}`}><path d={bars([[-0.1, 0.27], [0.3, 0.55], [0.585, 1.2]])} /></clipPath></defs>
      <g className="ch-win" style={ms(67, 34)} clipPath={`url(#p${own})`}><text {...at} fill="var(--ch4-pipe-2)">{children}</text></g>
      <g className="ch-win" style={ms(100, 34)} clipPath={`url(#q${own})`}><text {...at} fill="var(--ch4-pipe-2)">{children}</text></g>
      <g className="ch-win" style={ms(133, 34)} clipPath={`url(#q${own})`}><text {...at} fill="var(--ch4-hot-1)">{children}</text></g>
      <g className="ch-at" style={ms(167)}>
        <g className="ch4-ec" style={ms(200)} opacity=".5"><text {...at} dx={20 * edge} dy={15 * edge} className={`${at.className} ch4-echo`}>{children}</text></g>
        <g className="ch4-ec" style={ms(200)}><text {...at} dx={10 * edge} dy={8 * edge} className={`${at.className} ch4-echo`}>{children}</text></g>
        <text {...at} stroke="var(--ch4-hot-edge)" strokeWidth={13 * edge}>{children}</text><text {...at} stroke="#fff" strokeWidth={8 * edge}>{children}</text><text {...at} fill={`url(#${id})`}>{children}</text>
      </g>
    </>
  );
};
const CHIPS: [x: number, y: number, r: number, c: string][] = [[44, 250, 20, '--ch4-cy'], [330, 232, -30, '--ch4-lime'], [366, 420, 12, '--ch4-cy'], [28, 470, 40, '--ch4-lime'], [250, 236, 16, '--ch4-pk'], [120, 196, -20, '--ch4-lime'], [300, 506, 34, '--ch4-pk'], [176, 556, -14, '--ch4-cy']];

export const DoneP4 = ({ shout, heading, name, points = 0, lines, meter, wish }: SceneProps) => {
  const id = `h${useId().replace(/[^a-z0-9]/gi, '')}`, word = shout.replace(/!$/, ''), n = points > 0 ? String(points) : '';
  const left = n ? 26 + n.length * 62 : wish ? 118 : 30, size = fitPx(word, 372 - left, 76, 0.76);
  return (
    <div className="ch4 ch4-dn">
      <Pop4 x={n ? 92 : wish ? 78 : 196} y={n || wish ? 452 : 412} />
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs><linearGradient id={id} x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stopColor="var(--ch4-hot-0)" /><stop offset="1" stopColor="var(--ch4-hot-1)" /></linearGradient></defs>
        <g transform="rotate(-19 195 400)" style={{ '--t0': '110ms' } as CSSProperties}><g className="ch4-ride">
          <Band4 x={74} y={410} h={80} />
          <path className="ch4-gloss" d="M0 372h34l-22 76h-34ZM48 372h12l-22 76H26Z" fill="#fff" />
          <g className="ch4-hot">
            {n && <g className="ch4-hop"><Hot id={id} className="ch4-n" late={33} x={18} y={432} fontSize={138}>{n}</Hot></g>}
            <g className="ch4-hop" style={{ '--i': n ? 1 : 0 } as CSSProperties}><Hot id={id} className="ch4-w" x={left} y={428} fontSize={size}>{word}</Hot></g>
          </g>
        </g></g>
        <g className="ch4-chips">{CHIPS.map(([x, y, r, c], i) => <g key={i} className="ch4-bob" style={{ '--i': i } as CSSProperties}><rect x={x} y={y} width="11" height="11" fill={`var(${c})`} transform={`rotate(${r} ${x} ${y}) skewX(-14)`} /></g>)}</g>
        <Star4 x={326} y={300} r={24} c="var(--ch4-pipe-2)" /><Star4 x={62} y={536} r={15} c="var(--ch4-pipe-0)" d={2} /><Star4 x={352} y={350} r={11} c="#fff" d={1} /><Star4 x={86} y={330} r={9} c="var(--ch4-pipe-0)" d={3} />
      </svg>
      <div className="ch4-sup"><i aria-hidden>SUPPORT</i><p style={{ fontFamily: SERIF, fontSize: fitPx(heading, 196, 24) }}>{heading}！</p><span aria-hidden className="ch4-tv"><HeroFace skin="p4" className="ch4-who" /><i className="ch4-beam" /></span></div>
      {wish && <CrossStar skin="p4" both={wish === 'both'} className="ch4-wish" />}
      <p className="ch4-lab" style={{ fontSize: fitPx(name, 470, 21) }}><span>{name}</span></p>
      {(meter || !!lines?.length) && (
        <div className="ch4-ft">
          {meter && <p className="ch4-mt" style={{ '--p': `${meter.pct}%` } as CSSProperties}><b>{meter.value}</b><i />{meter.label && <small>{meter.label}</small>}</p>}
          {lines?.map((l, i) => <p key={i} className="ch4-ln">{l}</p>)}
        </div>
      )}
    </div>
  );
};
