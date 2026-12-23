/**
 * 一项收集做到哪了的总览。成就页顶上那块、图鉴的两本册子都用它。数一样，四个频道各一种画法（awards.css）：
 *   蓝 —— P3R「NEW SKILL」那一屏的上半截：深蓝底上一条斜白带压着红线，灰色大字垫着名目，本来写 Lv 的地方写收了几个，
 *         最近到手的几枚挂在白带下沿；有能领的就喊一声黄色大字
 *   黄 —— P4R「RANK」那一屏：金底圆斑，斜着的黑牌，黑色衬线大数，下面十颗星，深色圆头条写名目
 *   红 —— P5 换日画面右下角那条投票：大写的 Q、剪报字、白框红条、红色百分比，底下一句匿名留言
 *   自定义 —— 圆角卡和一圈进度
 */
import { useId } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { fitPx, narrow } from '@/components/cheer/fit';
import { TellyHero } from '@/components/hero/Hero';
import { Ransom } from '@/components/p5r/Ransom';
import { useCopyVersion } from '@/i18n/core';
import { Mark, type MarkName } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import './awards.css';

export interface PlateChip { key: string; icon: ReactNode; /** 能领了：外面套个白圈，底下一个感叹号 */ hot?: boolean }
export interface PlateProps {
  /** 印在底下的英文大字 */ word: string; /** 这是什么（成就、大阿卡纳……） */ title: string;
  done: number; total: number; /** 有能领的时候喊的那句 */ shout?: string;
  /** 「已达成」「共」 */ names: [string, string]; mark: MarkName; chips?: PlateChip[];
  /** 下面那句话 */ say: string; /** 红频道的问句（中间那截是红字）和匿名留言，不给就用 say */ ask?: [string, string, string]; anon?: string;
}

const two = (n: number): [string, string] => (n < 10 ? ['0', String(n)] : ['', String(n)]);
const Dig = ({ n }: { n: number }) => { const [pad, num] = two(n); return <b>{pad && <s>{pad}</s>}{num}</b>; };

const P3 = ({ word, title, done, total, shout, names, chips = [], say, share }: PlateProps & { share: number }) => (
  <>
    <span aria-hidden className="aw3-bg" />
    <div className="aw3-tilt">
      <p className="aw3-who">{say}</p>
      <div className="aw3-band">
        <p aria-hidden className="aw3-gh"><small>ARCHIVE</small>{word}</p>
        <p className="aw3-nm" style={{ fontSize: fitPx(title, 150, 21) }}>{title}</p>
        <p className="aw3-lv"><span><i>{names[0]}</i><Dig n={done} /></span><span><i>{names[1]}</i><Dig n={total} /></span></p>
      </div>
      {chips.length > 0 && <p aria-hidden className="aw3-chips">{chips.map((c, i) => <span key={c.key} data-hot={c.hot || undefined} style={{ '--i': i } as CSSProperties}><i>{c.icon}</i></span>)}</p>}
      {shout ? <p aria-hidden className="aw3-word" style={{ fontSize: narrow(fitPx(shout, 372, 66, 0.655)) }}>{shout}</p>
        : <p aria-hidden className="aw3-rate"><i style={{ '--p': share } as CSSProperties} /><b>{Math.round(share * 100)}<small>%</small></b></p>}
    </div>
  </>
);

/** 四角收腰的菱形：P4R 到处拿它当暗纹 */
const CONCAVE = 'M0-22Q4-4 22 0 4 4 0 22-4 4-22 0-4-4 0-22Z';
const STAR = 'M12 0l3 8.400 9 .3-7.100 5.400 2.600 8.600L12 17.500l-7.500 5.200 2.600-8.600L0 8.700l9-.3Z';
const P4 = ({ word, title, done, total, names, mark, say, share }: PlateProps & { share: number }) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), lit = Math.floor(share * 10 + 1e-6);
  return (
    <>
      <svg aria-hidden className="aw4-art" viewBox="0 0 390 172" preserveAspectRatio="xMidYMid slice">
        <defs>
          <pattern id={`d${id}`} width="64" height="64" patternUnits="userSpaceOnUse"><circle cx="16" cy="16" r="21" fill="var(--aw-spot)" /><circle cx="48" cy="48" r="21" fill="var(--aw-spot)" /><path d={CONCAVE} transform="translate(48 16)" fill="var(--aw-spot2)" /><path d={CONCAVE} transform="translate(16 48)" fill="var(--aw-spot2)" /></pattern>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2=".5"><stop offset="0" stopColor="var(--aw-deep)" /><stop offset=".5" stopColor="var(--aw-mid)" /><stop offset="1" stopColor="var(--aw-gold)" /></linearGradient>
          <linearGradient id={`r${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--aw-rank0)" /><stop offset="1" stopColor="var(--aw-rank1)" /></linearGradient>
        </defs>
        <rect width="390" height="172" fill={`url(#g${id})`} /><rect width="390" height="172" fill={`url(#d${id})`} opacity=".55" />
        <circle cx="330" cy="196" r="176" fill="none" stroke="var(--aw-sun)" strokeWidth="34" opacity=".5" /><circle cx="330" cy="196" r="134" fill="none" stroke="var(--aw-sun)" strokeWidth="8" opacity=".5" />
        <path d="M0 0h128L74 172H0Z" fill="var(--aw-deep)" opacity=".62" />
        <g className="aw4-set"><TellyHero slot="hero.bust" box={{ x: -46, y: 22, width: 190, height: 226 }} x="16" y="56" width="108" height="121" ears={[-64, 58]} /></g>
        <g className="aw4-card"><path d="M176 26 222 12 238 66 192 80Z" fill="var(--aw-ink)" /><path d="M171 31 176 26 192 80 187 85Z" fill="var(--aw-edge)" /></g>
        <text className="aw4-rank" x="136" y="110" fontSize={fitPx(word, done > 99 ? 96 : done > 9 ? 116 : 146, 43, 0.74)} fill={`url(#r${id})`}>{word}</text>
        {[[158, 28, 6], [246, 40, 4], [140, 132, 5], [372, 26, 5]].map(([x, y, r], i) => <path key={i} className="aw4-tw" style={{ '--i': i } as CSSProperties} d={`M${x} ${y - r}Q${x} ${y} ${x + r} ${y} ${x} ${y} ${x} ${y + r} ${x} ${y} ${x - r} ${y} ${x} ${y} ${x} ${y - r}Z`} fill="#fff" />)}
      </svg>
      <span aria-hidden className="aw4-mark"><Mark name={mark} size={26} /></span>
      <p aria-hidden className="aw4-num" data-long={String(done).length > 2 || undefined}>{done}</p>
      <p aria-hidden className="aw4-stars">{Array.from({ length: 10 }, (_, i) => <svg key={i} viewBox="0 0 24 24" data-on={i < lit || undefined} style={{ '--i': i } as CSSProperties}><path d={STAR} /></svg>)}</p>
      <p className="aw4-pill"><b style={{ fontSize: fitPx(title, 74, 16) }}>{title}</b><span>{names[0]} {done} / {total}</span></p>
      <p className="aw4-say">{say}</p>
    </>
  );
};

const P5 = ({ word, title, done, total, names, say, ask, anon, shout, share }: PlateProps & { share: number }) => {
  const [int, dec] = share === 1 ? ['100'] : (share * 100).toFixed(1).split('.');
  return (
    <>
      <svg aria-hidden className="aw5-art" viewBox="0 0 390 176" preserveAspectRatio="none">
        <path className="aw5-rim" d="M10 34 150 18l4-10 98 4 6 8 124-12 4 150-66 6-4 10-130-4-6-8-164 10Z" />
        <path className="aw5-ink" d="M15 39 153 23l4-9 91 3 6 8 122-12 3 141-65 6-4 9-122-3-6-8-162 9Z" />
      </svg>
      <svg aria-hidden className="aw5-q" viewBox="0 0 64 64"><path fillRule="evenodd" d="M31 2C13 2 2 15 2 31s12 29 29 29c5 0 9-1 13-3l12 6 5-11-7-4c4-5 6-11 6-17C60 14 48 2 31 2Zm0 13c10 0 15 7 15 16 0 3-1 6-2 8l-8-5-5 10 5 3-5 1c-10 0-15-8-15-17s5-16 15-16Z" /></svg>
      {!shout && <svg aria-hidden className="aw5-bolt" viewBox="0 0 60 60"><path d="M30 0 14 26l12-2L10 60 44 20l-13 3L46 4Z" /></svg>}
      {shout ? <p aria-hidden className="aw5-shout" style={{ fontSize: narrow(fitPx(shout, 236, 31, 0.8)) }}>{Array.from(shout).map((c, i) => c === ' ' ? <span key={i} /> : <b key={i} style={{ '--i': i, '--r': `${[-7, 5, -3, 8, -5, 3][i % 6]}deg`, '--y': `${[0, 3, -2, 2, -3, 1][i % 6]}px` } as CSSProperties}>{c}</b>)}</p>
        : <p aria-hidden className="aw5-word" style={{ fontSize: narrow(32) }}><Ransom text={word} seed="award" tiles={0.55} /></p>}
      <p className="aw5-ask">{ask ? <>{ask[0]}<b>{ask[1]}</b>{ask[2]}</> : title}</p>
      <span aria-hidden className="aw5-bar"><i style={{ '--p': share } as CSSProperties} /></span>
      <span aria-hidden className="aw5-yes">YES</span>
      <p aria-hidden className="aw5-pct">{int}<small>{dec && `.${dec}`}%</small></p>
      <p className="aw5-foot"><span>{anon ?? say}</span><small>{names[0]}<b>{done}</b>/{total}</small></p>
    </>
  );
};

const P0 = ({ title, done, total, names, mark, say, share }: PlateProps & { share: number }) => (
  <>
    <svg aria-hidden className="aw0-ring" viewBox="0 0 72 72"><circle cx="36" cy="36" r="31" /><circle cx="36" cy="36" r="31" pathLength={100} style={{ '--p': share * 100 } as CSSProperties} /></svg>
    <span aria-hidden className="aw0-mark"><Mark name={mark} size={24} /></span>
    <div className="aw0-tx"><p>{title}<span>{names[0]}</span></p><p><b>{done}</b> / {total}</p><p>{say}</p></div>
  </>
);

export const Plate = (props: PlateProps) => {
  const channel = useUiChannel(), bold = useBoldness(), share = props.total ? Math.min(1, props.done / props.total) : 0;
  useCopyVersion();
  const Scene = channel === 'p3' ? P3 : channel === 'p4' ? P4 : channel === 'p5' ? P5 : P0;
  return <section className={`aw aw-${channel === 'neutral' ? 'p0' : channel}`} data-still={bold ? undefined : ''}><Scene {...props} share={share} /></section>;
};
