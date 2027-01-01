/**
 * 红频道的庆祝画面，对照 P5R 的三幅：
 *   升级  人格升级那一屏：靛蓝底，黑色斜带压着白色大弧，白名牌、柠檬绿 LV 和灰色 NEXT，一排黑方块图标，
 *         剪报体的 LEVEL UP!! 一个字一块黑底往上爬，一把短刀斜着扎进去，左下白粗边黑框，右下黑墨团说话
 *   解锁  「STEAL BACK YOUR FUTURE」：黑白网点里一只红眼睛，放射的白线，一字一张白纸片；
 *         拿到成就时底下是游戏里「获得AWARD」那一条：白条从左边伸出来，左头压着金奖章，右边两行黑字
 *   完成  「1 MORE」：撕下来的白色大数字拖一片黑影，后面跟着剪报字；左上白边黑条写着是什么事
 */
import { useId, type CSSProperties } from 'react';
import { Trophy } from '@/components/awards/Trophy';
import { P5AttrGlyph, starPts } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { Crack } from '@/components/hero/Dagger';
import { DaggerHero } from '@/components/hero/Hero';
import type { SceneProps } from './Cheer';
import { Rip5 } from './beats';
import { CrossStar } from './CrossStar';
import { fitPx } from './fit';

const Hint = () => <p className="ch-hint"><svg aria-hidden viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" /><circle cx="10" cy="10" r="3.2" /></svg>点任意处继续</p>;
/** 由字本身定的歪斜和大小：同一个词每次一个样 */
const wob = (i: number, k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);
export const Tiles = ({ text, cls, size }: { text: string; cls: string; size: number }) => (
  <span className={cls} style={{ '--fs': `${size}px` } as CSSProperties}>
    {Array.from(text).map((c, i) => c === ' ' ? <s key={i} aria-hidden> </s> : <b key={i} style={{ '--r': `${(wob(i, 1) * 7).toFixed(1)}deg`, '--y': `${(wob(i, 2) * 5).toFixed(1)}px`, '--z': (i === 0 ? 1.2 : 0.94 + Math.abs(wob(i, 3)) * 0.16).toFixed(2), '--i': i } as CSSProperties}>{c}</b>)}
  </span>
);
export const Dots = ({ id, r = 1.5, s = 5 }: { id: string; r?: number; s?: number }) => <pattern id={id} width={s} height={s} patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx={s / 2} cy={s / 2} r={r} /></pattern>;

export const LevelP5 = ({ shout, heading, name, from = 1, to = 2, star, next, stats, lines }: SceneProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), [a = '', b = ''] = shout.split(' ');
  return (
    <div className="ch5 ch5-lv">
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2=".4" y2="1"><stop offset="0" stopColor="var(--ch5-blue-0)" /><stop offset="1" stopColor="var(--ch5-blue-1)" /></linearGradient>
          <linearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--ch5-blue-1)" /><stop offset=".6" stopColor="var(--ch5-blue-2)" /><stop offset="1" stopColor="var(--ch5-blue-0)" /></linearGradient>
          <Dots id={`d${id}`} />
        </defs>
        <rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#g${id})`} /><rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#d${id})`} opacity=".16" />
        <g className="ch5-sweep ch-clip">
          <path d="M-1500 560-20 300 420 210 1900 -80V1800H-1500Z" fill="#fff" />
          <path d="M-1500 640-20 372C130 330 280 316 344 352c74 42 70 190 44 290-30 112-96 180-230 192-70 6-130 2-178-10l-1480-60Z" fill={`url(#h${id})`} />
          <path d="M-20 520c60-40 40-90 90-120s120 10 170-30M-20 640c90-10 90-70 160-90s130 20 200-40M-20 770c100 0 140-60 200-70s110 0 150-30" fill="none" stroke="#000" strokeWidth="14" opacity=".16" />
        </g>
        <g className="ch5-band ch-clip"><path d="M-1500 420-20 124 420 36 1900 -260V-60L420 208-20 312-1500 600Z" fill="#000" /></g>
      </svg>
      <div className="ch5-hd">
        <span className="ch5-pl" style={{ fontSize: fitPx(name, 132, 38) }}>{name}</span>
        <p className="ch5-who">{heading}！</p>
        <p className="ch5-lvl"><i>{star ? '★' : 'LV'}</i><b>{to}</b><em>{next ? 'NEXT LEVEL' : star ? 'LAST ★' : 'LAST LV'} <u>{next ?? from}</u></em></p>
      </div>
      {stats && <ul aria-hidden className="ch5-ic">{stats.map((s, i) => <li key={s.id} data-up={s.up || undefined} style={{ '--i': i, '--c': `var(--at-${s.id})` } as CSSProperties}><P5AttrGlyph id={s.id} size={24} color="var(--c)" />{s.up && <em>Up</em>}</li>)}</ul>}
      <span aria-hidden className="ch5-knife"><svg className="ch5-hole" viewBox="-110 -110 220 220"><Crack fill="#fff" /></svg><DaggerHero slot="hero.bust" pic="ch5-bust" /></span>
      <p aria-hidden className="ch5-word"><Tiles text={b ? a : `${a}!`} cls="ch5-lime" size={fitPx(b ? a : `${a}!`, 276, 58, 0.78)} />{b && <Tiles text={`${b}!`} cls="ch5-lime ch5-lime2" size={fitPx(`${b}!`, 200, 58, 0.78)} />}</p>
      {stats && (
        <div className="ch5-box">
          <ul>{stats.map((s) => <li key={s.id} data-up={s.up || undefined}><b>{s.name}</b><span>{s.lv}</span></li>)}<li aria-hidden><s /></li></ul>
        </div>
      )}
      <p className="ch5-blob"><svg aria-hidden viewBox="0 0 300 96" preserveAspectRatio="none"><path d="M10 50C0 38 16 26 34 25 50 8 84 14 104 8c24-7 50 0 70-3 26-4 46 7 70 7 20 0 28 12 40 18 14 8 10 24-2 30 4 14-22 20-40 21-22 10-50 5-74 11-24 5-46-3-68-1-26 2-46-7-66-8C16 81 2 66 10 50Z" fill="#000" stroke="#fff" strokeWidth="4" vectorEffect="non-scaling-stroke" /></svg><i /><span>{lines?.[0]}</span></p>
      <Hint />
    </div>
  );
};

/** 放射线：中间留空，长短粗细由序号定 */
const RAYS = Array.from({ length: 64 }, (_, i) => {
  const a = (i / 64) * Math.PI * 2 + wob(i, 4) * 0.05, r0 = 176 + Math.abs(wob(i, 5)) * 150, r1 = r0 + 90 + Math.abs(wob(i, 6)) * 420, w = 0.004 + Math.abs(wob(i, 7)) * 0.007;
  const p = (r: number, t: number) => `${(195 + Math.cos(t) * r).toFixed(1)} ${(352 + Math.sin(t) * r * 0.94).toFixed(1)}`;
  return `M${p(r0, a)}L${p(r1, a - w)}L${p(r1, a + w)}Z`;
}).join('');

export const UnlockP5 = ({ shout, heading, name, lines, meter, card, pin }: SceneProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), words = shout.split(' ');
  return (
    <div className="ch5 ch5-un" data-card={card ? '' : undefined}>
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs>
          <Dots id={`a${id}`} r={1.7} s={5} /><Dots id={`b${id}`} r={3.1} s={7} /><Dots id={`c${id}`} r={1.3} s={4.4} />
          <radialGradient id={`m${id}`} gradientUnits="userSpaceOnUse" cx="195" cy="352" r="520"><stop offset=".2" stopColor="#000" /><stop offset=".62" stopColor="#fff" /></radialGradient>
          <radialGradient id={`w${id}`} gradientUnits="userSpaceOnUse" cx="195" cy="352" r="430"><stop offset=".1" stopColor="#fff" /><stop offset=".7" stopColor="#8d8d8d" /><stop offset="1" stopColor="#1c1c1c" /></radialGradient>
          <mask id={`k${id}`}><rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#m${id})`} /></mask>
          <clipPath id={`e${id}`}><path d="M-190 372C-60 190 60 128 195 128s260 66 390 244C470 520 330 580 195 580S-70 520-190 372Z" /></clipPath>
        </defs>
        <rect x="-1500" y="-900" width="3400" height="2700" fill="#1b1b1b" /><rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#b${id})`} />
        {card && <g className="ch5-disc"><circle cx="195" cy="296" r="196" fill="#000" /><circle cx="195" cy="296" r="182" fill="var(--p5-red, #c00008)" /><circle cx="195" cy="296" r="182" fill={`url(#c${id})`} opacity=".6" /><polygon points={starPts(195, 296, 176, -98, 0.46)} fill="#000" /></g>}
        {!card && <g className="ch5-eye">
          <g clipPath={`url(#e${id})`}>
            <rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#w${id})`} /><rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#a${id})`} opacity=".42" />
            <g className="ch5-look"><circle cx="195" cy="352" r="172" fill="var(--p5-red, #c00008)" /><circle cx="195" cy="352" r="172" fill={`url(#c${id})`} opacity=".6" /><circle cx="195" cy="352" r="172" fill="none" stroke="#000" strokeWidth="15" /><circle cx="195" cy="352" r="118" fill="none" stroke="var(--p5-red-lit, #e4001b)" strokeWidth="16" strokeDasharray="5 9" />
            <circle className="ch5-slit" cx="195" cy="352" r="76" fill="#000" /><path d="M88.500 249A148 148 0 0 1 164 207.500C169 209 170 216 165 220A134 134 0 0 0 99 257C93 259 87 255 88.500 249Z" fill="#fff" /><circle cx="186" cy="212" r="7" fill="#fff" /></g>
          </g>
          <path d="M-190 372C-60 190 60 128 195 128s260 66 390 244" fill="none" stroke="#000" strokeWidth="30" /><path d="M-190 372C-70 520 60 580 195 580S470 520 585 372" fill="none" stroke="#000" strokeWidth="14" />
        </g>}
        <g transform={card ? 'translate(0 -56)' : undefined}><path className="ch5-rays ch-clip" d={RAYS} fill="#fff" /></g>
        <rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#b${id})`} mask={`url(#k${id})`} opacity=".85" />
      </svg>
      {card && (
        <div className="ch5-dealt">
          <span>{card.face(150)}</span>
          <i aria-hidden>{card.seal}</i>
        </div>
      )}
      <p aria-hidden className="ch5-paper">{words.map((w, i) => <Tiles key={i} text={w} cls="ch5-row" size={fitPx(w, 344, 58, 0.98)} />)}</p>
      {pin
        ? <p className="ch5-get"><i aria-hidden className="aw-p5"><Trophy icon={pin} seed={2} /></i><small>{heading}</small><b style={{ fontSize: Math.max(18, fitPx(name, 214, 28)) }}>{name}</b></p>
        : <p className="ch5-strip ch5-strip-un" style={{ fontSize: fitPx(name, 250, 25) }}><i>{heading}</i><span>{name}</span></p>}
      <div className="ch5-note">
        {lines?.map((l, i) => <p key={i}>{l}</p>)}
        {meter && <p className="ch5-mt" style={{ '--p': `${meter.pct}%` } as CSSProperties}><b>{meter.value}</b><i />{meter.label && <small>{meter.label}</small>}</p>}
      </div>
      <Hint />
    </div>
  );
};

export const DoneP5 = ({ shout, heading, name, points = 0, lines, meter, wish }: SceneProps) => {
  const word = shout.replace(/!$/, ''), n = points > 0 ? String(points) : '';
  return (
    <div className="ch5 ch5-dn">
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <g className="ch5-shards ch-clip"><g className="ch5-boil"><path d="M96 470-420 250l470 250ZM150 500-300 830 170 540ZM210 520 330 1100 250 510ZM230 440 900 330 240 480ZM180 380 60 -200 210 390Z" fill="var(--p5-red-lit, #e4001b)" /><path d="M130 420-260 160 160 400ZM250 500 760 700 230 520Z" fill="#000" /></g></g>
      </svg>
      <Rip5 stamp={!wish} />
      <p className="ch5-strip" style={{ fontSize: fitPx(name, 460, 21) }}><i>{heading}</i><span>{name}</span></p>
      <div aria-hidden className="ch5-more" data-n={n ? '' : undefined}>
        {n ? <b className="ch5-n" data-t={n}>{n}</b> : wish ? <CrossStar skin="p5" both={wish === 'both'} className="ch5-wish" /> : <svg className="ch5-ok" viewBox="0 0 150 150"><path d="M4 78 34 52l30 34L128 6l18 22L70 142Z" /></svg>}
        <span className="ch5-w"><Ransom text={word} tiles={0.5} style={{ fontSize: fitPx(word, 252, 82, 0.92) }} /></span>
      </div>
      {!wish && <svg aria-hidden className="ch5-stamp" viewBox="-70 -70 140 140"><polygon points={starPts(0, 0, 64, -100, 0.46)} fill="#fff" stroke="#000" strokeWidth="5" /><polygon points={starPts(0, 0, 50, -100, 0.46)} fill="#000" /><polygon points={starPts(0, 0, 32, -100, 0.46)} fill="var(--p5-red-lit, #e4001b)" /></svg>}
      {(meter || !!lines?.length) && (
        <div className="ch5-box ch5-ft">
          {meter && <p className="ch5-mt" style={{ '--p': `${meter.pct}%` } as CSSProperties}><b>{meter.value}</b><i />{meter.label && <small>{meter.label}</small>}</p>}
          {lines?.map((l, i) => <p key={i}>{l}</p>)}
        </div>
      )}
    </div>
  );
};
