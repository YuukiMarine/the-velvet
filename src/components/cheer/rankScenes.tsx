/**
 * 羁绊升级的三套画面（对照的都是静态图，动起来的先后按三作一贯的做法推）：
 *
 *   P3R  RANK 那一屏——夜色里竖着一道蓝紫带、横着一道青带，塔罗带着银框斜斜地悬着，十颗白星绕它一圈（没到的只有灰边），
 *        白色大数字压在牌脚，右边 RANK、牌名，底下一条黑带写是谁，满级时背后一个大大的 MAX
 *   P4R  社群升级那一屏——深棕的圆格底，斜着一块金色面板，顶上半截黑色大数字，发光的 RANK 和十颗星，深色圆带写名字；
 *        同伴整个是金色的，右边 ✦GET ABILITY，亮黄的能力名
 *   P5R  协力者升级那一屏——红带从右上劈到左下，断开的锁链，白框的牌；白边黑条写名字，灰边黑条写 ARCANA 和牌名，
 *        一排越来越大的星，亮黄大数字，NEW ABILITY 的剪报字，最底下一块说明
 *
 * 最后一颗星落下的那一刻，旧数字换成新的（--flip）。关了动效就直接是落定的样子。
 */
import { useId, type CSSProperties, type ReactNode } from 'react';
import { Links, MaxStar, bar, ring } from '@/components/cooperation/chains';
import { RankStars } from '@/components/cooperation/RankPlate';
import { starPts } from '@/components/p5r/kit';
import { t } from '@/i18n/core';
import { P4Sparkle } from '@/ui/p4Kit';
import { fitPx, wordEm } from './fit';
import { quad, type Quad } from './quad';
import type { RankGift, RankUpShow } from './RankUp';

type Props = RankUpShow & { children: ReactNode };
const v = (o: Record<string, string | number>) => o as CSSProperties;
/** 铺满整屏的底：画板外面也要有 */
const ALL = { x: -1500, y: -900, width: 3400, height: 2700 } as const;
const GLINT = 'M0-10 1.300-1.300 10 0 1.300 1.300 0 10-1.300 1.300-10 0-1.300-1.300Z';

/**
 * 到手的东西。一次只升一级时最多两样（一个能力、一次星移），正好放下。
 * 攒了好几级一起放的时候会多出来：能力有两个，星移就只留一句；三个以上只报名字，说明在详情页的「能力」里。
 * line = 说明排成一行能用的宽度：略长一点就压小字号，不为一两个字另起一行
 */
type Pile = 'few' | 'many' | 'brief';
const pileOf = (gifts: RankGift[]): Pile => (gifts.length > 3 ? 'brief' : gifts.length > 2 ? 'many' : 'few');
const Gifts = ({ gifts, line }: { gifts: RankGift[]; line?: number }) => {
  const pile = pileOf(gifts);
  return (
    <ul className="ru-gf" data-pile={pile}>
      {gifts.map((g, i) => (
        <li key={i} data-again={gifts[i - 1]?.word === g.word || undefined} data-last={i === gifts.length - 1 || undefined} style={v({ '--i': i })}>
          <em aria-hidden>{g.word}</em><b>{g.title}</b>
          {(pile === 'few' || (pile === 'many' && i < gifts.length - 1)) && <p style={line ? { fontSize: Math.max(12, fitPx(g.text, line, 13)) } : undefined}>{g.text}</p>}
          {pile === 'brief' && i === gifts.length - 1 && <p>{t('mate.rank.more')}</p>}
        </li>
      ))}
    </ul>
  );
};

/* ── 蓝 ──────────────────────────────────────────────── */
const RING3: [x: number, y: number, r: number][] = [[226, 402, 44], [122, 358, 34], [64, 287, 26], [52, 205, 24], [75, 138, 20], [135, 99, 20], [208, 89, 19], [279, 115, 19], [329, 165, 20], [356, 221, 21]];
const CARD3: Quad = [[85, 142], [241, 127], [344, 352], [194, 410]];
const GLINTS3: [x: number, y: number, k: number][] = [[150, 62, .8], [312, 74, 1.3], [336, 128, .7], [24, 246, .8], [40, 330, 1.2], [150, 236, 1.3], [262, 392, 1.1], [352, 300, .9], [96, 420, .7], [186, 172, .8]];

export const RankP3 = ({ name, latin, tag, from, rank, max, face, gifts, children }: Props) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), [first = '', ...rest] = Array.from(name), wide = rank > 9;
  return (
    <div className="ru3" style={v({ '--em': wordEm(latin).toFixed(2) })} data-wide={wide || undefined}>
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs>
          <linearGradient id={`a${id}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="-60" y2="900"><stop offset="0" stopColor="var(--ru3-0)" /><stop offset=".55" stopColor="var(--ru3-1)" /><stop offset="1" stopColor="var(--ru3-0)" /></linearGradient>
          <linearGradient id={`b${id}`} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2="844"><stop offset="0" stopColor="var(--ru3-band)" /><stop offset=".39" stopColor="var(--ru3-band)" /><stop offset=".39" stopColor="var(--ru3-teal)" /><stop offset="1" stopColor="var(--ru3-teal-2)" /></linearGradient>
        </defs>
        <rect {...ALL} fill={`url(#a${id})`} />
        <g className="ru3-far" fill="var(--ru3-far)"><path d="M300-60h54l-10 330h-48zM372-60h200v380H362z" /><path d="M-1500-900H36L20 300h-1520zM-20 470 92 452v300l-112 40z" /></g>
        <rect className="ru3-teal" x="-1500" y="329" width="3400" height="84" fill="var(--ru3-teal)" opacity=".8" />
        <rect className="ru3-band" x="95" y="-900" width="192" height="2700" fill={`url(#b${id})`} />
        <path className="ru3-sh" style={v({ '--i': 0 })} d="m316 262 58 12-14 84-56-14Z" fill="var(--ru3-navy)" />
        <path className="ru3-sh" style={v({ '--i': 1 })} d="m176 470 120-58 132 22-24 176-190-14Z" fill="var(--ru3-lit)" />
        <path className="ru3-sh" style={v({ '--i': 2 })} d="m296 412 132 22-10 74-96 104-52-40Z" fill="var(--ru3-navy)" />
        <path className="ru3-sh" style={v({ '--i': 3 })} d="M-20 560 118 520l66 88-60 40-144-24Z" fill="var(--ru3-lit)" />
        <path className="ru3-sh" style={v({ '--i': 2 })} d="m-20 440 52 14 40 66-92 40Z" fill="var(--ru3-navy)" />
        {rank >= max && <text className="ru3-max" x="152" y="560" fill="var(--ru3-ghost)">{t('mate.max')}</text>}
        <path className="ru3-card" d="m99 170 156-15 103 225-150 58Z" opacity=".5" />
      </svg>
      <div className="ru3-card"><div className="ru3-fr" style={{ transform: quad(200, 308, CARD3) }}>{face(180)}</div></div>
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        {RING3.slice(0, max).map(([x, y, r], i) => {
          const lit = i < rank, fresh = lit && i >= from;
          return (
            <g key={i} transform={`translate(${x} ${y})`}>
              <g className="ru3-st" data-new={fresh || undefined} style={v({ '--i': i, '--n': i - from })}>
                {lit ? <>{i < 4 && <polygon points={starPts(r * .05, r * .04, r * 1.42, -104)} fill="var(--ru3-halo)" />}<polygon points={starPts(0, 0, r, -104)} fill="#ffffff" /></>
                  : <polygon points={starPts(0, 0, r * .76, -104)} fill="none" stroke="var(--ru3-off)" strokeWidth={r * .2} />}
              </g>
            </g>
          );
        })}
        <g fill="var(--ru3-cyan)">{GLINTS3.map(([x, y, k], i) => <g key={i} transform={`translate(${x} ${y}) scale(${k})`}><path className="ch-tw" d={GLINT} style={v({ '--i': i })} /></g>)}</g>
      </svg>
      <div className="ru3-row">
        <p className="ru3-no"><b aria-hidden className="ru-was">{from}</b><b className="ru-now">{rank}</b></p>
        <div className="ru3-tx">
          <small aria-hidden>RANK</small>
          <strong aria-hidden>{latin}</strong>
          <p><span><i>{first}</i>{rest.join('')}</span><u>{tag}</u></p>
        </div>
      </div>
      <Gifts gifts={gifts} line={344} />
      {children}
    </div>
  );
};

/* ── 黄 ──────────────────────────────────────────────── */
export const RankP4 = ({ name, latin, tag, from, rank, max, face, photo, gifts, children }: Props) => {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  return (
    <div className="ru4" style={v({ '--em': wordEm(latin).toFixed(2) })} data-wide={rank > 9 || undefined}>
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs>
          <pattern id={`c${id}`} width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="translate(8 6)"><rect width="44" height="44" fill="var(--ru4-gap)" /><circle cx="22" cy="22" r="22" fill="var(--ru4-dot)" /></pattern>
          <linearGradient id={`p${id}`} gradientUnits="userSpaceOnUse" x1="60" y1="380" x2="420" y2="20"><stop offset="0" stopColor="var(--ru4-gold-2)" /><stop offset=".6" stopColor="var(--ru4-gold)" /><stop offset="1" stopColor="var(--ru4-gold-2)" /></linearGradient>
          <radialGradient id={`g${id}`} gradientUnits="userSpaceOnUse" cx="312" cy="190" r="170"><stop offset="0" stopColor="var(--ru4-hot)" /><stop offset="1" stopColor="var(--ru4-hot)" stopOpacity="0" /></radialGradient>
          <radialGradient id={`f${id}`} gradientUnits="userSpaceOnUse" cx="100" cy="520" r="230"><stop offset=".25" stopColor="var(--ru4-fire)" /><stop offset=".6" stopColor="var(--ru4-fire)" stopOpacity=".55" /><stop offset="1" stopColor="var(--ru4-fire)" stopOpacity="0" /></radialGradient>
        </defs>
        <rect {...ALL} fill="var(--ru4-0)" /><rect {...ALL} fill={`url(#c${id})`} />
        <path d="M-1500-900H60L24 250-60 470-1500 520Z" fill="var(--ru4-dusk)" />
        <g className="ru4-pn">
          <path d="M66-900H1900V96L396 330 388 478 338 352 128 384 40 300Z" fill={`url(#p${id})`} />
          <path d="M66-900H200L90 330 40 300Z" fill="var(--ru4-gold-2)" opacity=".6" /><path d="M232-900 420 210 640-900ZM250 366 388 140v212l-50 0Z" fill="#ffffff" opacity=".1" />
          <rect x="60" y="-60" width="460" height="440" fill={`url(#g${id})`} clipPath={`url(#k${id})`} /><clipPath id={`k${id}`}><path d="M66-900H1900V96L396 330 388 478 338 352 128 384 40 300Z" /></clipPath>
        </g>
        <circle className="ru4-fi" cx="100" cy="520" r="230" fill={`url(#f${id})`} />
      </svg>
      <div className="ru4-tag"><b aria-hidden>{latin}</b><small aria-hidden>Arcana</small></div>
      <p className="ru4-no"><b aria-hidden className="ru-was">{from}</b><b className="ru-now">{rank}</b></p>
      <strong aria-hidden className="ru4-rank">RANK</strong>
      <svg aria-hidden className="ru4-st" viewBox="0 0 340 40">{Array.from({ length: max }, (_, i) => (
        <g key={i} transform={`translate(${17 + i * 34} 20)`}><polygon className="ru4-s" data-lit={i < rank || undefined} data-new={(i < rank && i >= from) || undefined} style={v({ '--i': i })} points={starPts(0, 0, 16, -90, .46)} /></g>
      ))}</svg>
      <p className="ru4-who"><i aria-hidden>Community</i><span>{name}</span><u>{tag}</u></p>
      <div className="ru4-me" data-photo={!!photo || undefined}><div>{photo ? <img src={photo} alt="" draggable={false} /> : face(148)}</div></div>
      <div className="ru4-gf"><P4Sparkle size={16} color="var(--ru4-get)" /><Gifts gifts={gifts} /></div>
      {children}
      <i aria-hidden className="ru4-tv" />
    </div>
  );
};

/* ── 红 ──────────────────────────────────────────────── */
const CARD5: Quad = [[18, 112], [180, 88], [268, 348], [106, 412]];
const LINK = [ring(0, 0, 30, 0, 0, 22, 11, 3), bar(0, 0, 34, 0, 9, 5), ring(0, 0, 31, 0, 0, 20, 11, 8), bar(0, 0, 32, 0, 9, 2)];
/** 绷直时一节一节从右上排到左下，压在牌前面；断了以后各飞各的 */
const REST: [x: number, y: number, r: number, k: number][] = [[252, 26, 28, 1.500], [310, 66, 34, 1.350], [388, 128, 58, 1.350], [196, 2, -30, .9], [40, 74, -40, .8], [14, 330, 30, .75], [22, 392, -52, .7], [58, 452, 12, .66]];
const SNAP = REST.map(([x, y, r, k], i) => ({ d: LINK[i % 4], to: `translate(${x}px, ${y}px) rotate(${r}deg) scale(${k})`, at: `translate(${(330 - i * 48).toFixed(0)}px, ${(66 + i * 50).toFixed(0)}px) rotate(-46deg) scale(1)` }));
const FONTS5 = ['"Velvet Red Slab"', '"Velvet Red Narrow"', '"Velvet Red Fat"'], HEAVY5 = (i: number) => `${FONTS5[i]}, "Velvet Heavy SC", sans-serif`;

export const RankP5 = ({ name, latin, tag, from, rank, max, face, gifts, children }: Props) => {
  const word = t('mate.word.p5'), wide = rank > 9, many = pileOf(gifts) === 'many';
  const digits = (n: number, cls: string) => (
    <g className={cls}>{[0, 1, 2].map((k) => <text key={k} x="0" y="0" textAnchor="end" fontSize={n > 9 ? 152 : 196} className={`ru5-n${k}`}>{n}</text>)}</g>
  );
  return (
    <div className="ru5" style={v({ '--em': wordEm(latin).toFixed(2) })} data-wide={wide || undefined} data-many={many || undefined}>
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <rect {...ALL} fill="#000000" />
        <g fill="#1d1d1d">{[[352, 268, 9], [372, 330, 6], [330, 300, 5], [40, 180, 5], [366, 690, 8], [312, 786, 10], [250, 800, 6]].map(([x, y, r]) => <polygon key={`${x}${y}`} points={starPts(x, y, r, -80)} />)}</g>
        <path className="ru5-red" d="M262-140 640-155 390 190 20 700-200 1003V640L-40 500Z" fill="var(--ru5-red)" />
        <path className="ru5-red2" d="M-1500 420-60 540 150 900-1500 1800Z" fill="var(--ru5-red)" />
        <g className="ru5-low"><path className="ru5-card" d="m44 140 162-24 88 260-162 64Z" opacity=".55" /></g>
      </svg>
      <div className="ru5-card"><div className="ru5-fr" style={{ transform: quad(200, 308, CARD5) }}>{face(180)}</div></div>
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <g className="ru5-tie">{SNAP.map(({ d, to, at }, i) => <g key={i} className="ru5-ir" style={v({ '--to': to, '--at': at })}><Links links={[d]} edge={9} /></g>)}</g>
        <g className="ru5-low"><g className="ru5-s1">
          <path d="m170 232 36-26 176-92 10 72-176 78-26 2Z" fill="#ffffff" /><path d="m184 230 28-16 164-86 7 52-168 74-14 1Z" fill="#000000" />
          <g transform="translate(166 212) rotate(-27) skewX(-10)">{[1, 0].map((k) => <text key={k} fontSize={Math.min(25, 190 / wordEm(word))} fill={k ? '#ffffff' : '#000000'} stroke={k ? '#ffffff' : 'none'} strokeWidth="7" strokeLinejoin="round" fontFamily={HEAVY5(0)}>{word}</text>)}</g>
        </g></g>
      </svg>
      <p className="ru5-who"><span>{name}</span><u>{tag}</u></p>
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <g className="ru5-s2">
          <path d="m-40 450 186-34-2-13 132-24 124-22v128l-104 18 2 13-198 34-2-12-138 24Z" fill="var(--ru5-iron)" /><path d="m-40 456 192-35-2-13 126-23 124-22v116l-110 19 2 13-186 32-2-12-144 25Z" fill="#000000" />
          <g transform="translate(24 466) rotate(-10)" fill="#ffffff"><text fontSize="15" fontFamily={HEAVY5(0)} transform="skewX(-12)">ARCANA</text><text x="0" y="50" fontSize={Math.min(54, (wide ? 176 : 214) / wordEm(latin) * 1.250)} fill="var(--ru5-lit)" fontFamily={HEAVY5(1)}>{latin}</text></g>
          <g transform="translate(24 543) rotate(-10)">{Array.from({ length: max }, (_, i) => {
            const r = i < max - 3 ? 9 : 10 + (i - max + 4) * 1.700, x = 8 + i * (wide ? 18 : 20.500) + Math.max(0, i - max + 3) * 2;
            return <g key={i} transform={`translate(${x.toFixed(1)} 0)`}><polygon className="ru5-st" data-new={(i < rank && i >= from) || undefined} style={v({ '--i': i })} points={starPts(0, 0, r, -82, .48)} fill={i < rank ? 'var(--ru5-lit)' : 'var(--ru5-off)'} /></g>;
          })}</g>
          <text transform={`translate(${wide ? 158 : 212} ${wide ? 445 : 436}) rotate(-10) skewX(-12)`} fontSize="16" fill="#ffffff" fontFamily={HEAVY5(0)}>RANK</text>
          <g transform={`translate(378 ${wide ? 486 : 512}) rotate(-8) skewX(-6) scale(.74 1)`}>{digits(from, 'ru-was')}{digits(rank, 'ru-now')}</g>
        </g>
        <g className="ru5-s3">
          <g transform={many ? 'matrix(1 0 0 1.14 0 -84)' : undefined}><path d="m4 594 246-14 2-10 142-8-6 118-56 4-2 14-318 6Z" fill="var(--ru5-iron)" /><path d="m11 600 244-14 2-10 130-7-6 105-56 4-2 14-306 5Z" fill="#000000" /></g>
          <g transform={wide ? 'translate(-6 7)' : undefined}><path d="m192 548 196-28-3 40-46 6 4 18-20-15-125 16Z" fill="var(--ru5-iron)" />
          <text transform="translate(202 574) rotate(-8)" fill="#ffffff">{Array.from(gifts[0].word).map((c, i) => {
            const f = i % 3, y = (k: number) => (k < 0 ? 0 : ((k * 7) % 5) - 3);
            return <tspan key={i} dy={y(i) - y(i - 1)} fontSize={[20, 28, 20][f] * (i % 5 === 2 ? 1.150 : 1)} fontFamily={HEAVY5(f)}>{c}</tspan>;
          })}</text></g>
        </g>
      </svg>
      <span className="sr-only">RANK {rank}</span>
      {rank >= max && <MaxStar className="ru5-max" />}
      <Gifts gifts={gifts} line={340} />
      {children}
    </div>
  );
};

/* ── 自定义主题 ──────────────────────────────────────────── */
export const RankPlain = ({ name, arcana, tag, from, rank, max, face, gifts, children }: Props) => (
  <div className="ch0">
    <div className="ch0-c ru0">
      <div className="ch0-top" data-card>{<div>{face(112)}</div>}</div>
      <p className="ch0-hd">{t('mate.rank.title')}</p>
      <p className="ch0-nm">{name}</p>
      <p className="ru0-mt">《{arcana}》 · {tag}</p>
      <p className="ch0-lv"><span>RANK {from}</span><svg aria-hidden viewBox="0 0 24 24"><path d="M4 12h15m-6-6 6 6-6 6" /></svg><b>{rank}</b></p>
      <RankStars rank={rank} max={max} className="ru0-st" />
      <Gifts gifts={gifts} />
      {children}
    </div>
  </div>
);
