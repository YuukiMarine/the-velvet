/**
 * 蓝频道的庆祝画面，对照 P3R 的三幅：
 *   升级  人格升级那一屏：左上藏青角里青色的名字，细红线，斜着的白带（灰色斜体大字垫底、黑字等级），
 *         底下深蓝，一句超大的黄色斜体横穿过去，右下空着的那块飞进一只玻璃蝶，左下是五维
 *   解锁  卡片到手那一屏：亮蓝的大切面，一大一小两张牌，白色衬线大字压一条细白线，青色名牌，■ 开头的说明，右下半明半暗的太阳面具
 *   完成  升级那一屏的中段横过来：白带 + 深蓝带 + 黄字，上下露出页面
 */
import type { CSSProperties } from 'react';
import { Butterfly } from '@/components/hero/Butterfly';
import { FlyHero } from '@/components/hero/Hero';
import type { SceneProps } from './Cheer';
import { Ripple3 } from './beats';
import { CrossStar } from './CrossStar';
import { Emblem } from './emblems';
import { fitPx, tailAt, twoDigits } from './fit';

const Lv = ({ n, star }: { n: number; star?: boolean }) => {
  const [pad, num] = twoDigits(n);
  return <>{star ? <u>★</u> : <u>Lv</u>}{!star && pad && <s>{pad}</s>}<b>{num}</b></>;
};
/** 黄字：一个词一行，越长的词字号压得越小 */
const Shout = ({ text, max, size }: { text: string; max: number; size: number }) => (
  <p aria-hidden className="ch3-word">
    {text.split(' ').map((w, i) => <b key={i} style={{ fontSize: fitPx(w, max, size, 0.74), '--i': i } as CSSProperties}>{w}</b>)}
  </p>
);
const Hint = () => <p className="ch-hint"><svg aria-hidden viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" /><circle cx="10" cy="10" r="3.2" /></svg>点任意处继续</p>;

/** 名字从灰色大字的最后一个字母上起笔，往右伸出去 */
const Tail = ({ word, at, size, name, max }: { word: string; at: number; size: number; name: string; max: number }) => {
  const px = fitPx(name, 230, max);
  return <p className="ch3-nm" style={{ fontSize: px, left: tailAt(word, at, size, name, px, '378px') }}>{name}</p>;
};

export const LevelP3 = ({ shout, heading, name, from = 1, to = 2, star, next, stats, lines }: SceneProps) => (
  <div className="ch3 ch3-lv">
    <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
      <defs><linearGradient id="ch3-deep" x1="0" y1="0" x2=".5" y2="1"><stop offset="0" stopColor="var(--ch3-lit)" /><stop offset=".45" stopColor="var(--ch3-deep)" /><stop offset="1" stopColor="var(--ch3-floor)" /></linearGradient></defs>
      <rect x="-1500" y="-900" width="3400" height="2700" fill="url(#ch3-deep)" />
      <path d="M-1500 760 390 470l1510-150v1500h-3400Z" fill="var(--ch3-navy)" opacity=".34" />
      <path d="M230 430 520 720 230 1010-60 720Z" fill="none" stroke="var(--ch3-navy)" strokeWidth="1.5" opacity=".5" />
      <path d="M-1500 900 120 610l110 210-1730 420Z" fill="var(--ch3-lit)" opacity=".5" />
      <g className="ch3-tilt">
        <rect x="-1500" y="-1500" width="3400" height="1652" fill="var(--ch3-navy)" />
        <g className="ch3-slide ch-clip" data-tilt=""><path d="M-1500 156h3400v132H176l-12 30H-1500Z" fill="var(--ch3-band)" /><rect x="-1500" y="151" width="3400" height="5" fill="var(--ch3-line)" /></g>
      </g>
    </svg>
    <div className="ch3-tilt ch3-info">
      <p className="ch3-who">{heading}</p>
      <p aria-hidden className="ch3-gh"><small>SOCIAL</small>{star ? 'MASTERY' : 'STATUS'}</p>
      <Tail word={star ? 'MASTERY' : 'STATUS'} at={26} size={60} name={name} max={40} />
      <p className="ch3-lvl"><span><Lv n={to} star={star} /></span><em><i>{next ? 'NEXT' : 'LAST'}</i>{next ? <>EXP <b>{next}</b></> : <Lv n={from} star={star} />}</em></p>
    </div>
    <Shout text={shout} max={440} size={138} />
    <span aria-hidden className="ch3-fly"><FlyHero slot="hero.bust" pic="ch3-bust" className="ch3-wing" open={[0.62, 1]} data-flap="" /></span>
    {stats && (
      <ul className="ch3-st">
        {stats.map((s, i) => (
          <li key={s.id} data-up={s.up || undefined} style={{ '--i': i, '--p': `${Math.round((s.toward ?? 0) * 100)}%` } as CSSProperties}>
            <b>{s.name}</b><span><s>{twoDigits(s.lv)[0]}</s>{s.lv}</span><i />{s.up && <em>UP</em>}
          </li>
        ))}
      </ul>
    )}
    <p className="ch3-say">{lines?.[0]}</p>
    <Hint />
  </div>
);

/** 太阳面具：左亮右暗，刻在底上，淡淡的一枚 */
const SunMask = () => (
  <svg aria-hidden className="ch3-sun" viewBox="-160 -160 320 320">
    <g className="ch3-sunray" fill="var(--ch3-sun-b)">{Array.from({ length: 24 }, (_, i) => <path key={i} d="M-11 -112 0 -156 11 -112Z" transform={`rotate(${i * 15})`} />)}<circle r="112" /></g>
    <path d="M0 -112a112 112 0 0 0 0 224Z" fill="var(--ch3-sun-a)" />
    {['var(--ch3-sun-b)', 'var(--ch3-sun-a)'].map((c, i) => <path key={c} fill={c} transform={i ? 'scale(-1 1)' : undefined} d="M-74-20C-58-42-34-46-14-20-24 2-58 6-74-20ZM-72-48C-56-64-34-66-16-54-34-56-54-54-72-48ZM0-22-9 22C-12 32-22 34-24 42-16 47-8 47 0 45ZM0 62C-12 74-26 74-38 62-28 82-12 88 0 84Z" />)}
  </svg>
);
const Spark = ({ x, y, r, d = 0 }: { x: number; y: number; r: number; d?: number }) => <path className="ch-tw" d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z`} style={{ '--i': d } as CSSProperties} />;

export const UnlockP3 = ({ shout, heading, name, lines, emblem = 'trophy', pin, meter, card }: SceneProps) => (
  <div className="ch3 ch3-un">
    <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
      <defs><linearGradient id="ch3-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ch3-sky-0)" /><stop offset=".42" stopColor="var(--ch3-sky-1)" /><stop offset="1" stopColor="var(--ch3-sky-2)" /></linearGradient></defs>
      <rect x="-1500" y="-900" width="3400" height="2700" fill="url(#ch3-sky)" />
      <g className="ch3-facet ch-clip">
        <path d="M-1500 120 160 -60 420 300-1500 430Z" fill="var(--ch3-lit)" opacity=".55" /><path d="M60 300 230 130 430 300 230 470Z" fill="var(--ch3-sky-1)" /><path d="M-40 330 90 230 260 400 90 560Z" fill="var(--ch3-cyan)" opacity=".28" />
        <path d="M-1500 640 80 430 250 620-1500 900Z" fill="var(--ch3-sky-1)" opacity=".7" /><path d="M120 700 390 440l1510-120v560Z" fill="var(--ch3-floor)" opacity=".5" /><path d="M-1500 720 40 610 300 860v900h-1800Z" fill="var(--ch3-navy)" opacity=".62" />
      </g>
    </svg>
    <SunMask />
    <div className="ch3-cards">
      <svg aria-hidden className="ch3-ca" viewBox="0 0 100 144"><rect width="100" height="144" rx="3" fill="var(--ch3-card)" /><rect x="5" y="5" width="90" height="134" fill="var(--ch3-check-a)" /><path d="M5 5h22L5 27ZM49 5h22L49 27 27 5ZM95 5v22L71 5ZM27 49 5 71V27ZM71 49 49 71 27 49 49 27ZM95 71 71 49l24-22ZM5 71l22 22L5 115ZM49 71l22 22-22 22-22-22ZM95 71v44L71 93ZM27 137 5 115v24h22ZM71 137l-22-22-22 22v2h44ZM95 115v24H71v-2Z" fill="var(--ch3-check-b)" /><rect x="5" y="5" width="90" height="134" fill="none" stroke="var(--ch3-card-ln)" strokeWidth="2.5" /><path d="M50 38 72 72 50 106 28 72Z" fill="var(--ch3-line)" /><path d="M50 52 63 72 50 92 37 72Z" fill="var(--ch3-check-a)" /></svg>
      {card && <span aria-hidden className="ch3-seal">{card.seal}</span>}
      {card ? <div className="ch3-cb" data-card="">{card.face(134)}</div> : <div className="ch3-cb"><i /><Butterfly className="ch3-pin" data-flap="" /><Emblem kind={emblem} pin={pin} /></div>}
      <svg aria-hidden className="ch3-tws" viewBox="0 0 300 260"><g fill="#fff"><Spark x={250} y={18} r={13} /><Spark x={136} y={96} r={8} d={2} /><Spark x={284} y={190} r={9} d={1} /><Spark x={20} y={60} r={6} d={3} /></g></svg>
    </div>
    <div className="ch3-ti">
      <p aria-hidden className="ch3-big" style={{ fontSize: fitPx(shout.split(' ')[0], 350, 68, 0.8) }}>{shout.split(' ')[0]}</p>
      <i className="ch3-rule"><svg aria-hidden viewBox="-14 -14 28 28"><path d="M0 -13Q0 0 13 0Q0 0 0 13Q0 0 -13 0Q0 0 0 -13Z" fill="#fff" /></svg></i>
      <p className="ch3-chip" style={{ fontSize: fitPx(name, 330, 19) }}>{name}</p>
      <p className="ch3-ob"><b>{heading}</b>{lines?.map((l, i) => <span key={i}>{l}</span>)}</p>
      {meter && <p className="ch3-mt" style={{ '--p': `${meter.pct}%` } as CSSProperties}><b>{meter.value}</b><i />{meter.label && <small>{meter.label}</small>}</p>}
    </div>
    <Hint />
  </div>
);

export const DoneP3 = ({ shout, heading, name, points = 0, lines, meter, wish }: SceneProps) => (
  <div className="ch3 ch3-dn" data-more={meter || lines?.length ? '' : undefined}>
    {!wish && <Ripple3 x={322} y={meter || lines?.length ? 604 : 560} />}
    <div className="ch3-tilt ch3-lane">
      <i className="ch3-l0" /><i className="ch3-l1" /><i className="ch3-l2" /><i className="ch3-shaft" /><i className="ch3-shaft" /><i className="ch3-run" />
      <p aria-hidden className="ch3-gh"><small>MISSION</small>TODAY</p>
      <Tail word="TODAY" at={18} size={62} name={heading} max={44} />
      <p aria-hidden className="ch3-word">{points > 0 && <em>+{points}</em>}<b style={{ fontSize: fitPx(shout, points > 0 ? 330 : 420, 104, 0.74) }}>{shout}</b></p>
      <div className="ch3-ft">
        <p className="ch3-ta" style={{ fontSize: fitPx(name, 520, 21) }}>{name}</p>
        {meter && <p className="ch3-mt" style={{ '--p': `${meter.pct}%` } as CSSProperties}><b>{meter.value}</b><i />{meter.label && <small>{meter.label}</small>}</p>}
        {lines?.map((l, i) => <p key={i} className="ch3-ln">{l}</p>)}
      </div>
    </div>
    {wish ? <CrossStar skin="p3" both={wish === 'both'} className="ch3-wish" />
      : <span aria-hidden className="ch3-visit"><span><Butterfly open={[0.55, 1]} data-flap="" /></span></span>}
  </div>
);
