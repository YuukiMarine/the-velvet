/**
 * 技能页上半截：这项属性叫什么、几级、离下一级多远、五项属性怎么换。四个频道各一种画法（skills.css）：
 *   蓝 —— P3R「NEW SKILL」：斜白带上写名字和等级，五枚黑椭圆挂在带子下沿，有能学的就喊一声黄色大字
 *   黄 —— P4R「LEVEL UP!」的电视墙：主屏上半黄、下半暗，灰色衬线 LV 压着发光的数字；五台小电视就是五个频道
 *   红 —— P5「LEVEL UP!!」：白名牌、黄数字、斜着排开的五块黑方片，黄黑拼字
 *   自定义 —— 一张卡和一排圆片
 */
import { useId } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { fitPx, narrow, tailAt, trim, twoDigits, twoLines } from '@/components/cheer/fit';
import { TellyHero } from '@/components/hero/Hero';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { t } from '@/i18n/core';
import type { AttributeId } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';

/** 两位数的等级，十位的 0 印得很淡 */
export const Digits = ({ n }: { n: number }) => { const [pad, num] = twoDigits(n); return <b>{pad && <s>{pad}</s>}{num}</b>; };

export interface SkillHeadProps {
  name: string; /** 这一级的称号 */ title: string; level: number; /** 离下一级还差几点；满级是 null */ next: number | null;
  /** 有能学的 */ ready: boolean; /** 学会的加起来乘几倍（封顶以后的） */ mult: number; capped: boolean; learned: number; total: number;
  attrs: { id: AttributeId; name: string; hot: boolean }[]; value: AttributeId; onPick: (id: AttributeId) => void;
}

/** 学会的加起来乘几倍；一个都没学会就说学会了几个 */
const multText = (p: SkillHeadProps) => (p.mult > 1 ? t(p.capped ? 'skill.mult.top' : 'skill.mult', { n: Number(p.mult.toFixed(2)) }) : t('skill.count', { n: p.learned, total: p.total }));
/** 小格子里的属性名：长的折成两行，再长就截断——按钮的念法里有全名，选中后大牌上也写全名 */
export const Short = ({ name, width, size, two }: { name: string; width: number; size: number; two: number }) => {
  const f = twoLines(name, { width, size, min: 9, two }) ?? { px: 9, rows: [trim(name, width / 9, 0.6)] };
  return <b className="sk-short" data-two={f.rows.length > 1 || undefined} style={{ fontSize: f.px }}>{f.rows.map((row) => <span key={row}>{row}</span>)}</b>;
};
/** 蓝频道斜带上的名字：从灰色大字的最后一个字母上起笔，往右伸出去（P3R 的 LEVEL UP / NEW SKILL 就这么压）。
 *  gh = 灰字的左边和字号；--nm-r = 右边要空出多少（那儿挂着面具的话就多空一点） */
export const BandName = ({ word, name, size, gh = [48, 47] }: { word: string; name: string; size: number; gh?: [number, number] }) => {
  const px = fitPx(name, 150, size);
  return <p className="aw3-nm" style={{ fontSize: px, left: tailAt(word, gh[0], gh[1], name, px, '100% - var(--nm-r, 42px)') }}>{name}</p>;
};
const Tabs = ({ attrs, value, onPick, size, label = false }: Pick<SkillHeadProps, 'attrs' | 'value' | 'onPick'> & { size: number; label?: boolean }) => (
  <div role="tablist" aria-label="看哪项属性" className="sk-attrs">
    {attrs.map((a, i) => (
      <button key={a.id} type="button" role="tab" aria-selected={a.id === value} aria-label={a.hot ? `${a.name}，有能解锁的` : a.name} data-hot={a.hot || undefined} style={{ '--i': i } as CSSProperties} onClick={() => onPick(a.id)}>
        <i aria-hidden><P5AttrGlyph id={a.id} size={size} color="currentColor" /></i>{label && <Short name={a.name} width={46} size={12} two={10.5} />}
      </button>
    ))}
  </div>
);

const P3 = (p: SkillHeadProps) => (
  <div className="aw-p3 sk3">
    <div className="aw3-tilt">
      <p className="aw3-who">{p.title}</p>
      <div className="aw3-band">
        <p aria-hidden className="aw3-gh"><small>SOCIAL</small>STATUS</p>
        <BandName word="STATUS" name={p.name} size={23} />
        <p className="aw3-lv"><span><i>{t('skill.lv')}</i><Digits n={p.level} /></span>{p.next == null ? <span><b>{t('skill.top')}</b></span> : <span><i>NEXT</i><b>{p.next}</b></span>}</p>
      </div>
      <Tabs {...p} size={21} />
      {p.ready ? <p aria-hidden className="aw3-word" style={{ fontSize: narrow(fitPx(t('skill.shout'), 372, 66, 0.62)) }}>{t('skill.shout')}</p>
        : <p className="sk3-mult"><i aria-hidden style={{ '--p': (p.mult - 1) / 2 } as CSSProperties} /><span>{multText(p)}</span></p>}
    </div>
  </div>
);

const CONCAVE = 'M0-22Q4-4 22 0 4 4 0 22-4 4-22 0-4-4 0-22Z';
const P4 = (p: SkillHeadProps) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), word = p.ready ? t('skill.shout') : t('skill.word');
  return (
    <div className="sk4">
      <div className="sk4-tv">
        {/* 宽屏上电视拉宽：画面不放大，底和斜带往两边一直铺出去 */}
        <svg aria-hidden viewBox="0 0 370 176" preserveAspectRatio="xMidYMid meet">
          <defs>
            <pattern id={`d${id}`} width="46" height="46" patternUnits="userSpaceOnUse"><path d={CONCAVE} transform="translate(12 12)" fill="var(--sk-panel2)" /><path d={CONCAVE} transform="translate(35 35)" fill="var(--sk-panel2)" /></pattern>
            <pattern id={`l${id}`} width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0h4v1.200H0Z" fill="#000" opacity=".15" /></pattern>
          </defs>
          <rect x="-900" y="-60" width="2170" height="300" fill="var(--sk-sun)" />
          <circle cx="60" cy="190" r="196" fill="none" stroke="var(--sk-sun2)" strokeWidth="30" /><circle cx="60" cy="190" r="158" fill="none" stroke="var(--sk-sun2)" strokeWidth="7" />
          {['var(--sk-panel)', `url(#d${id})`].map((fill) => <path key={fill} d="M-900 133 1270-43V94L-900 258Z" fill={fill} />)}
          <g className="sk4-set"><TellyHero slot="hero.bust" box={{ x: -30, y: 26, width: 166, height: 197 }} x="9" y="64" width="100" height="112" ears={[-62, 54]} /></g>
          <path d="M-900 235 1270 83V240H-900Z" fill="var(--sk-sun)" />
          <text className="sk4-word" transform="translate(16 59) rotate(-4.600) skewX(-14)" fontSize={fitPx(word, 330, p.ready ? 50 : 56, 0.68)}>{word}</text>
          <text className="sk4-lv" x="118" y="112">LV</text>
          <text className="sk4-num" x="243" y="124" textAnchor="end" fontSize={p.level > 9 ? 72 : 86}>{p.level}</text>
          <rect x="-900" y="-60" width="2170" height="300" fill={`url(#l${id})`} />
          <path d="M-900 74V-60H1270V20H370Q150 12 0 74Z" fill="#fff" opacity=".12" />
        </svg>
        <div className="sk4-tx"><b style={{ fontSize: fitPx(p.name, 78, 17) }}>{p.name}</b><p>• {p.title}</p><p>{p.next == null ? t('skill.next.top') : t('skill.next.level', { n: p.next })}</p></div>
        <p className="sk4-mult">{multText(p)}</p>
      </div>
      <Tabs {...p} size={22} label />
    </div>
  );
};

const Shout = ({ text }: { text: string }) => (
  <p aria-hidden className="sk5-shout">{text.split(' ').map((w, k) => <span key={k}>{Array.from(w).map((c, i) => <b key={i} style={{ '--i': i + k * 3, '--r': `${[-7, 5, -3, 8, -5, 3][i % 6]}deg`, '--y': `${[0, 3, -2, 2, -3, 1][i % 6]}px` } as CSSProperties}>{c}</b>)}</span>)}</p>
);
const P5 = (p: SkillHeadProps) => (
  <div className="sk5">
    <svg aria-hidden className="sk5-art" viewBox="0 0 390 206" preserveAspectRatio="none">
      <path d="M0 74 390 0v92L0 178Z" fill="#fff" /><path d="M0 0h390v14L0 118Z" fill="#000" /><path d="M0 128 390 52v22c-120 16-260 40-390 92Z" fill="var(--sk-red)" /><path d="M0 166c130-52 270-76 390-92v132H0Z" fill="#000" />
    </svg>
    <div className="sk5-hd">
      <span className="sk5-name" style={{ fontSize: fitPx(p.name, 92, 31) }}>{p.name}</span>
      <p className="sk5-who">{p.title}</p>
      <p className="sk5-lv"><i>LV</i><b>{p.level}</b><em>{p.next == null ? 'MAX' : <>NEXT LEVEL<u>{p.next}</u></>}</em></p>
    </div>
    <Tabs {...p} size={23} />
    {p.ready ? <Shout text={t('skill.shout')} /> : <p className="sk5-mult">{multText(p)}</p>}
  </div>
);

const P0 = (p: SkillHeadProps): ReactNode => (
  <div className="sk0">
    <Tabs {...p} size={20} label />
    <div className="sk0-hd"><p><b>{p.name}</b><span>{p.title}</span></p><p>{t('skill.lv')} <b>{p.level}</b><span>{p.next == null ? t('skill.next.top') : t('skill.next.level', { n: p.next })}</span></p><p>{t('skill.count', { n: p.learned, total: p.total })}{p.mult > 1 && <span>{multText(p)}</span>}</p></div>
  </div>
);

export const SkillHead = (props: SkillHeadProps) => {
  const channel = useUiChannel(), Scene = channel === 'p3' ? P3 : channel === 'p4' ? P4 : channel === 'p5' ? P5 : P0;
  return <Scene {...props} />;
};
