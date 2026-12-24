/**
 * 一项收集做到哪了的总览。成就页顶上那块、图鉴的两本册子都用它。数一样，四个频道各一种画法（awards.css）：
 *   蓝 —— P3R「NEW SKILL」那一屏的上半截：深蓝底上一条斜白带压着红线，灰色大字垫着名目，本来写 Lv 的地方写收了几个，
 *         最近到手的几枚挂在白带下沿；有能领的就喊一声黄色大字
 *   黄 —— P4R「RANK」那一屏：金底圆斑，斜着的黑牌，黑色衬线大数，下面十颗星，深色圆头条写名目
 *   红 —— 不用这块牌，换成 AwardWall.tsx 的奖章墙
 *   自定义 —— 圆角卡和一圈进度
 */
import { useId } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { fitPx, narrow } from '@/components/cheer/fit';
import { TellyHero } from '@/components/hero/Hero';
import { useCopyVersion } from '@/i18n/core';
import { Mark, type MarkName } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { BandName } from './SkillHead';
import './awards.css';

export interface PlateChip { key: string; icon: ReactNode; /** 能领了：外面套个白圈，底下一个感叹号 */ hot?: boolean }
export interface PlateProps {
  /** 印在底下的英文大字 */ word: string; /** 这是什么（成就、大阿卡纳……） */ title: string;
  done: number; total: number; /** 有能领的时候喊的那句 */ shout?: string;
  /** 「已达成」「共」 */ names: [string, string]; mark: MarkName; chips?: PlateChip[];
  /** 下面那句话 */ say: string;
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
        <BandName word={word} name={title} size={21} />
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
          <linearGradient id={`g${id}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="390" y2="120"><stop offset="0" stopColor="var(--aw-deep)" /><stop offset=".5" stopColor="var(--aw-mid)" /><stop offset="1" stopColor="var(--aw-gold)" /></linearGradient>
          <linearGradient id={`r${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--aw-rank0)" /><stop offset="1" stopColor="var(--aw-rank1)" /></linearGradient>
        </defs>
        <rect width="1900" height="172" fill={`url(#g${id})`} /><rect width="1900" height="172" fill={`url(#d${id})`} opacity=".55" />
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
  const Scene = channel === 'p3' ? P3 : channel === 'p4' ? P4 : P0;
  return <section className={`aw aw-${channel === 'neutral' ? 'p0' : channel}`} data-still={bold ? undefined : ''}><Scene {...props} share={share} /></section>;
};
