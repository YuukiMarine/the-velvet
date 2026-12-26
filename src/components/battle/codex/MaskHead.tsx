/**
 * 「Persona」页上半截：五张面具怎么挑、现在看的是哪一张。四个频道各照各的「人格」那一屏：
 *   蓝 —— P3R「NEW SKILL」：斜白带上写名字和等级，黑椭圆挂在带子下沿，黄色大字从面具背后穿过去；没戴着的时候大字是暗的
 *   黄 —— P4R「LEVEL UP!」的电视墙：发光的数字、黄名签，主角的位置换成面具；五台小电视挑人
 *   红 —— P5「Persona → Result」：黑色锯齿的一列，白签写属性，选中的一条红杠戳出去，戴着的那张是青色、旁边挂着面具
 *   自定义 —— 一排圆片和一张卡
 */
import { useId } from 'react';
import type { CSSProperties } from 'react';
import { BandName, Digits, Short } from '@/components/awards/SkillHead';
import { fitPx, narrow } from '@/components/cheer/fit';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { copyText, t } from '@/i18n/core';
import type { AttributeId, MaskId } from '@/types';
import { Mark } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import { MaskArt, type MaskLook } from './MaskArt';
import '@/components/awards/awards.css';
import '@/components/awards/skills.css';
import './codex.css';

export interface MaskTab { id: AttributeId; /** 戴的是哪张面具 */ mask: MaskId; /** 属性叫什么 */ attr: string; /** 这张面具的人格叫什么 */ name: string; level: number; /** 羁绊到第几档；别人的面具没有这一栏，给 null */ tier: number | null; worn: boolean; /** 今晚燃起 */ hot: boolean }
export interface MaskHeadProps { /** 整副人格的名字 */ whole: string; tabs: MaskTab[]; value: AttributeId; onPick: (id: AttributeId) => void; /** 刚戴上的那一下 */ flash: boolean; /** 戴着的那张写什么（同调来的写「同调中」） */ wornText?: string; /** 点那张大面具 = 换个样子；别人的面具换不了，不给 */ onMask?: () => void }

export const Pips = ({ n }: { n: number | null }) => n === null ? null : <span aria-hidden className="cz-pips">{[0, 1, 2].map((k) => <i key={k} data-on={k < n || undefined} />)}</span>;
const spoken = (m: MaskTab) => [m.attr, m.name, `Lv.${m.level}`, m.tier !== null && `${copyText('羁绊')} ${m.tier}/3`, m.worn && copyText('佩戴中'), m.hot && copyText('今晚燃起')].filter(Boolean).join('，');
const Hang = ({ m }: { m: MaskTab }) => <>{m.worn && <em aria-hidden className="cz-worn"><Mark name="mask" size={17} /></em>}{m.hot && <em aria-hidden className="cz-hot"><Mark name="flame" size={15} /></em>}</>;
const tabProps = (m: MaskTab, p: MaskHeadProps, i: number) => ({ type: 'button' as const, role: 'tab', 'aria-selected': m.id === p.value, 'aria-label': spoken(m), 'data-worn': m.worn || undefined, style: { '--i': i } as CSSProperties, onClick: () => p.onPick(m.id) });
const Tabs = ({ size, label = false, ...p }: MaskHeadProps & { size: number; label?: boolean }) => (
  <div role="tablist" aria-label="面具切换" className="sk-attrs">
    {p.tabs.map((m, i) => (
      <button key={m.id} {...tabProps(m, p, i)}>
        <i aria-hidden><P5AttrGlyph id={m.id} size={size} color="currentColor" /></i>{label && <Short name={m.attr} width={46} size={12} two={10.5} />}<Pips n={m.tier} /><Hang m={m} />
      </button>
    ))}
  </div>
);
/** 正中那张大面具。自己的点一下能换样子 */
const Big = ({ p, look }: { p: MaskHeadProps & { cur: MaskTab }; look: MaskLook }) => (p.onMask
  ? <button type="button" key={p.cur.id + p.cur.mask} className="cz-mask cz-mkey" aria-label="换个样子" onClick={p.onMask}><MaskArt id={p.cur.mask} look={look} /></button>
  : <MaskArt key={p.cur.id + p.cur.mask} id={p.cur.mask} look={look} className="cz-mask" />);
const On = ({ show }: { show: boolean }) => <p role="status" className="cz-on">{show && <b>Persona 已佩戴</b>}</p>;

const P3 = (p: MaskHeadProps & { cur: MaskTab }) => (
  <div className="aw-p3 cz3" data-worn={p.cur.worn || undefined}>
    <div className="aw3-tilt">
      <p className="aw3-who">{p.whole}</p>
      <div className="aw3-band">
        <p aria-hidden className="aw3-gh"><small>{t('battle.persona')}</small>{t('battle.mask')}</p>
        <BandName word={t('battle.mask')} name={p.cur.name} size={25} gh={[46, 54]} />
        <p className="aw3-lv"><span><i>{t('skill.lv')}</i><Digits n={p.cur.level} /></span><span><i>{p.cur.attr}</i></span></p>
      </div>
      <p aria-hidden className="aw3-word" style={{ fontSize: narrow(fitPx(t('battle.persona'), 366, 78, 0.62)) }}>{t('battle.persona')}</p>
    </div>
    <Big p={p} look="p3" />
    <div className="cz3-tabs"><Tabs {...p} size={21} /></div>
    {p.cur.worn && !p.wornText && <p className="cz-tag3">{t('battle.equip')}</p>}
    <On show={p.flash} />
  </div>
);

const CONCAVE = 'M0-22Q4-4 22 0 4 4 0 22-4 4-22 0-4-4 0-22Z';
const P4 = (p: MaskHeadProps & { cur: MaskTab }) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), word = t('battle.persona');
  return (
    <div className="sk4 cz4" data-worn={p.cur.worn || undefined}>
      <div className="sk4-tv cz4-tv">
        <svg aria-hidden viewBox="0 0 358 206" preserveAspectRatio="xMidYMid slice">
          <defs>
            <pattern id={`d${id}`} width="46" height="46" patternUnits="userSpaceOnUse"><path d={CONCAVE} transform="translate(12 12)" fill="var(--sk-panel2)" /><path d={CONCAVE} transform="translate(35 35)" fill="var(--sk-panel2)" /></pattern>
            <pattern id={`l${id}`} width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0h4v1.200H0Z" fill="#000" opacity=".15" /></pattern>
          </defs>
          <rect width="358" height="206" fill="var(--sk-sun)" />
          <circle cx="300" cy="214" r="196" fill="none" stroke="var(--sk-sun2)" strokeWidth="30" /><circle cx="300" cy="214" r="158" fill="none" stroke="var(--sk-sun2)" strokeWidth="7" />
          <path d="M0 64 358 34v138L0 200Z" fill="var(--sk-panel)" /><path d="M0 64 358 34v138L0 200Z" fill={`url(#d${id})`} />
          <text className="sk4-word" transform="translate(15 61) rotate(-4.700) skewX(-14)" fontSize={fitPx(word, 316, 56, 0.68)}>{word}</text>
          <text className="sk4-lv" x="146" y="110">LV</text>
          <text key={p.cur.id} className="sk4-num" x="256" y="115" textAnchor="end" fontSize={p.cur.level > 9 ? 62 : 80}>{p.cur.level}</text>
        </svg>
        <Big p={p} look="p4" />
        <div className="cz4-tx"><b style={{ fontSize: fitPx(p.cur.attr, 74, 16) }}>{p.cur.attr}</b><p style={{ fontSize: fitPx(p.cur.name, 176, 25) }}>{p.cur.name}</p></div>
        <svg aria-hidden className="cz4-scan" viewBox="0 0 358 206" preserveAspectRatio="none"><rect width="358" height="206" fill={`url(#l${id})`} /><path d="M0 84V0h358v22Q146 14 0 84Z" fill="#fff" opacity=".12" /></svg>
        {p.cur.worn && <p className="cz4-worn"><Mark name="mask" size={14} />{p.wornText ?? '佩戴中'}</p>}
        <On show={p.flash} />
      </div>
      <Tabs {...p} size={22} label />
    </div>
  );
};

/** 白字、粗黑沿、外面再一圈白：同一个词印三遍 */
export const Cut5 = ({ text, size, w, className = '' }: { text: string; size: number; w: number; className?: string }) => (
  <svg aria-hidden className={`cz-cut ${className}`} viewBox={`0 0 ${w} ${size * 1.5}`} style={{ width: w }}>{['rim', 'edge', 'face'].map((k) => <text key={k} className={`cz-${k}`} x={size * 0.24} y={size * 1.08} fontSize={size}>{text}</text>)}</svg>
);
const cased = (s: string) => (/^[A-Z]+$/.test(s) ? s[0] + s.slice(1).toLowerCase() : s);
const P5 = (p: MaskHeadProps & { cur: MaskTab }) => (
  <div className="cz5" data-worn={p.cur.worn || undefined}>
    <svg aria-hidden className="cz5-art" viewBox="0 0 390 268" preserveAspectRatio="none">
      <path className="cz5-shard" d="M390 0v268H226l48-92-30-58 66-34 12-84Z" /><path className="cz5-shard2" d="M390 86 286 116l22 44-52 108h134Z" />
      <path className="cz5-col" d="M30 40 252 33l-2 45 8-1-6 41 7 0-9 40 5 1-8 40 5 0-9 41 4 1-5 24-232 3 5-26-6-1 8-40-5-1 7-40-5-1 7-40-6-1 9-40-5-1Z" />
    </svg>
    <Cut5 text={cased(t('battle.persona'))} size={38} w={212} className="cz5-title" />
    <svg aria-hidden className="cz5-bolt" viewBox="0 0 96 40"><path d="M2 12 46 9 38 18l22-3-4-12 38 17-40 17 3-11-34 5 8-12Z" /></svg>
    <p className="cz5-lv"><i>LV</i><b>{p.cur.level}</b></p><p className="cz5-who" style={{ fontSize: fitPx(p.whole, 92, 15) }}>{p.whole}</p>
    <div role="tablist" aria-label="面具切换" aria-orientation="vertical" className="cz5-list">
      {p.tabs.map((m, i) => (
        <button key={m.id} {...tabProps(m, p, i)}>
          <em aria-hidden className="cz5-chip"><Short name={m.attr} width={43} size={16} two={12} /></em><b aria-hidden>{m.level}</b><u aria-hidden style={{ fontSize: fitPx(m.name, 90, 16) }}>{m.name}</u><Pips n={m.tier} /><Hang m={m} />
        </button>
      ))}
    </div>
    <Big p={p} look="p5" />
    <On show={p.flash} />
  </div>
);

const P0 = (p: MaskHeadProps & { cur: MaskTab }) => (
  <div className="sk0 cz0" data-worn={p.cur.worn || undefined}>
    <Tabs {...p} size={20} label />
    <div className="cz0-hd"><Big p={p} look="p0" /><div><small>{p.whole}</small><b style={{ fontSize: fitPx(p.cur.name, 190, 24) }}>{p.cur.name}</b><p>{p.cur.attr} {t('skill.lv')} <b>{p.cur.level}</b>{p.cur.worn && <span>{p.wornText ?? '佩戴中'}</span>}</p></div></div>
    <On show={p.flash} />
  </div>
);

export const MaskHead = (props: MaskHeadProps) => {
  const channel = useUiChannel(), Scene = channel === 'p3' ? P3 : channel === 'p4' ? P4 : channel === 'p5' ? P5 : P0;
  return <Scene {...props} cur={props.tabs.find((m) => m.id === props.value) ?? props.tabs[0]} />;
};
