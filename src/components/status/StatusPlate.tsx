/**
 * 统计页上半截那块人物牌：看的是「你自己」或者某一项属性，左右换（点箭头，或者直接划）。数从 useStatus 来，
 * 四个频道各照各的 Status 画面画（status.css）：
 *   蓝 —— P3R「STATS」：一条往右上斜的宽白带压着粉线，左头一个顶天立地的黑色窄体大数，右边两条黑横条写名字、等级和两根细条，
 *         橙色的刀光划过第二条，最底下几个数前面垫着灰色的 0；人像在右上，红黑小签写身份
 *   黄 —— P4R「Stats」：一圈套一圈的橙黄圆环，英文大字沿着环走，环里一块斜着的黑牌和半边奶油纸
 *   红 —— P5R 队伍的「STATS」：撕开的黑纸和星纹拼贴，薄荷白的一行底下错着青红两片（PlateP5.tsx）
 *   自定义 —— 圆角卡
 */
import { useId, useState } from 'react';
import { t, useCopyVersion } from '@/i18n/core';
import { useWordEm } from '@/themepack/wordWidth';
import { P4Flower } from '@/ui/p4Kit';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { useFlick } from '@/utils/useFlick';
import { trim } from '@/components/cheer/fit';
import { cut, emOf, Face, fit, over, Pad, vars, type PlateSkin } from './plateKit';
import { PlateP5 } from './PlateP5';
import type { Member } from './useStatus';
import './status.css';

const P3 = ({ m, pager, act }: PlateSkin) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), n = String(m.points), size = [160, 160, 160, 156, 134, 114][Math.min(5, n.length)];
  return (
    <>
      <svg aria-hidden className="zt3-sea" viewBox="0 0 390 344" preserveAspectRatio="xMidYMid slice">
        <defs><linearGradient id={`g${id}`} x1="0" y1="0" x2=".3" y2="1"><stop offset="0" stopColor="var(--zt-sea0)" /><stop offset=".55" stopColor="var(--zt-sea1)" /><stop offset="1" stopColor="var(--zt-sea2)" /></linearGradient></defs>
        <rect width="390" height="344" fill={`url(#g${id})`} /><circle cx="284" cy="96" r="172" fill="var(--zt-ring)" /><circle cx="284" cy="96" r="146" fill="var(--zt-deep)" />
        <path d="M0 344 150 262 390 214V344Z" fill="var(--zt-slate)" /><path d="M236 300 390 232V262Z" fill="var(--zt-slate2)" />
      </svg>
      <div className="zt-in">
        <div key={m.id} aria-hidden className="zt3-face"><Face m={m} size={150} /></div>
        {pager}
        <div className="zt3-band">
          <div key={m.id} className="zt3-body">
            <p className="zt3-big" aria-label={`${t('stat.points')} ${n}`}><b aria-hidden style={{ fontSize: `calc(var(--u) * ${size})`, transform: `scaleX(${Math.min(1, 143 / (n.length * 0.49 * size)).toFixed(3)})` }}>{n}</b></p>
            <div className="zt3-head">
              <b className="zt3-name" style={fit(m.name, 152, 14)}>{m.name}</b><i aria-hidden />
              <span className="zt3-lv"><small>Lv</small>{m.lv}</span>
              {m.next !== null && <span className="zt3-next" aria-label={m.nextSay}><small>{t('stat.next')}{m.nextName && <> {m.nextName}</>}</small>{m.next}</span>}
              {m.gauges.map((g, i) => <span key={g.label} className="zt3-g" data-k={i} style={vars({ '--p': g.ratio })}><span>{cut(g)[0]}<small>{cut(g)[1]}</small></span><i aria-hidden /><small>{g.label}</small></span>)}
            </div>
            <p className="zt3-lead">
              <svg aria-hidden viewBox="0 0 30 34"><path d="M9 1 28 9 21 33 2 25Z" fill="var(--zt-gem)" /><path d="M9 1 28 9 12 15ZM2 25 12 15 14 30Z" fill="var(--zt-gem2)" /></svg>
              <b style={fit(m.lead.name, 96, 21)}>{m.lead.name}</b>{m.lead.lv !== undefined && <span><small>Lv</small>{m.lead.lv}</span>}<em style={fit(m.lead.text || m.lead.tag, 74, 13)}>{m.lead.text || m.lead.tag}</em>
            </p>
            <p className="zt3-cut"><svg aria-hidden viewBox="0 0 120 64"><path d="M0 54 62 2 56 24 112 11 50 42 57 33Z" /></svg><small>{m.flash.tag}</small><b>{m.flash.text}</b><em>{m.flash.note}</em></p>
            <p className="zt3-nums">{m.nums.map((x) => <span key={x.label}>{x.label}<i aria-hidden /><b><Pad n={x.n} /></b></span>)}</p>
          </div>
        </div>
        <p key={`r${m.id}`} aria-hidden className="zt3-role"><i /><b>{m.role}</b></p>
        {act}
      </div>
    </>
  );
};

/** 环里那几圈：从外往里，半径和颜色都照画面量的 */
const RINGS: [number, string][] = [[276, '--zt-or'], [204, '--zt-pale'], [199, '--zt-gold'], [188, '--zt-hair'], [182, '--zt-or'], [171, '--zt-sun'], [165, '--zt-lemon']];
const P4 = ({ m, pager, act }: PlateSkin) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), word = t('menu.statistics.word'), em = useWordEm('400 100px "Velvet Yellow Display"');
  // 环上的大字：左边到屏幕边、右边到那朵花为止。词长了就缩，再往左让一点
  const arc = Math.min(88, 312 / em(word));
  // 「累计点数 11740」和「NEXT 灵巧 120」挤在同一行：名字长了就把 NEXT 摞到名字上面，再不够才缩字
  const room = 174 - emOf(t('stat.points')) * 11 - 13.4 * String(m.points).length - 11.6 * String(m.next ?? '').length, two = !!m.nextName && emOf(`${t('stat.next')} ${m.nextName}`, 0.72) * 10.5 > room, who = two ? trim(m.nextName!, room / 7.5, 0.72) : m.nextName;
  return (
    <div className="zt-in">
      <svg aria-hidden className="zt4-art" viewBox="0 0 390 420">
        <defs><clipPath id={`c${id}`}><circle cx="195" cy="266" r="161" /></clipPath><path id={`a${id}`} d="M-14 266A209 209 0 0 1 404 266" /></defs>
        <g className="zt4-rings">{RINGS.map(([r, c]) => <circle key={r} cx="195" cy="266" r={r} fill={`var(${c})`} />)}</g>
        <g className="zt4-word"><text fontSize={arc}><textPath href={`#a${id}`} startOffset={arc < 88 ? '47.5%' : '50%'} textAnchor="middle">{word}</textPath></text></g>
        <g clipPath={`url(#c${id})`}><g transform="rotate(-8 195 266)" className="zt4-slab">
          <rect x="24" y="184" width="342" height="116" fill="var(--zt-dark)" /><path d="M366 184V300H300C332 270 344 226 336 184Z" fill="var(--zt-dark2)" /><path d="M24 184h52C46 212 36 256 44 300H24Z" fill="var(--zt-dark2)" />
          <rect x="24" y="312" width="342" height="130" fill="var(--zt-cream)" />
        </g></g>
      </svg>
      <P4Flower size={58} color="var(--zt-ink)" className="zt4-fl" /><P4Flower size={40} color="var(--zt-ink)" className="zt4-fl2" />
      <div className="zt4-tilt">
        {pager}
        <div key={m.id} className="zt4-body">
          <i aria-hidden className="zt4-role">{m.role}</i><b className="zt4-name" style={fit(m.name, 168, 21)}>{m.name}</b>
          <span className="zt4-pts"><small>{t('stat.points')}</small>{m.points}</span>
          <span className="zt4-next" aria-label={m.nextSay}><small style={two ? fit(who!, room, 10.5, 0.72) : undefined}>{m.next === null ? t('stat.max') : t('stat.next')}{two && <br />}{who && <> {who}</>}</small>{m.next}</span>
          <span className="zt4-lv" data-long={m.lv > 99 || undefined}><small>LV</small>{m.lv}</span>
          {m.gauges.map((g, i) => <span key={g.label} className="zt4-g" data-k={i} style={vars({ '--p': g.ratio })}><small>{g.label}</small><b>{over(g)}</b><i aria-hidden /></span>)}
          <p className="zt4-lead"><i>{m.lead.tag}</i>{m.lead.lv !== undefined && <span>Lv<b>{m.lead.lv}</b></span>}<b style={fit(m.lead.name, 112, 18)}>{m.lead.name}</b></p>
          <p className="zt4-nums">{m.nums.map((x) => <span key={x.label}>{x.label}<b><Pad n={x.n} /></b></span>)}</p>
          <p className="zt4-flash">{m.flash.tag}<b>{m.flash.text}</b>{m.flash.note && <small>{m.flash.note}</small>}</p>
        </div>
        {act}
      </div>
    </div>
  );
};

const P0 = ({ m, pager, act }: PlateSkin) => (
  <div key={m.id} className="zt0-card">
    <div className="zt0-top">
      <Face m={m} size={30} />
      <div className="zt0-who"><b>{m.name}</b><small>Lv.{m.lv} · {m.nextSay}</small></div>
      {pager}
    </div>
    <p className="zt0-big">{m.points}<small>{t('stat.points')}</small></p>
    {m.gauges.map((g) => <p key={g.label} className="zt0-g" style={vars({ '--p': g.ratio })}><span>{g.label}</span><i aria-hidden /><b>{over(g)}</b></p>)}
    <p className="zt0-lead"><small>{m.lead.tag}</small><b>{m.lead.name}</b>{m.lead.text && <em>{m.lead.text}</em>}<span>{m.flash.tag} {m.flash.text}{m.flash.note && <small>{m.flash.note}</small>}</span></p>
    <p className="zt0-nums">{m.nums.map((x) => <span key={x.label}><b>{x.n}</b><small>{x.label}</small></span>)}</p>
    {act}
  </div>
);

export const StatusPlate = ({ members, at, onStep, act }: { members: Member[]; at: number; onStep: (way: 1 | -1) => void; act: { label: string; onTap: () => void } }) => {
  useCopyVersion();
  const channel = useUiChannel(), bold = useBoldness(), flick = useFlick(onStep), k = channel === 'neutral' ? '0' : channel[1];
  const Body = { p3: P3, p4: P4, p5: PlateP5, neutral: P0 }[channel], m = members[at];
  // 第一次进场底子先到、字后到；之后左右换人只换字，不等
  const [seen, setSeen] = useState(at), [swap, setSwap] = useState(false);
  if (seen !== at) { setSeen(at); setSwap(true); }
  const pager = (
    <div className="zt-pg" role="group" aria-label={t('stat.who')}>
      <button type="button" onClick={() => onStep(-1)} aria-label={t('stat.prev')}><i aria-hidden /></button>
      <span aria-hidden>{members.map((x, i) => <i key={x.id} data-on={i === at || undefined} />)}</span>
      <button type="button" onClick={() => onStep(1)} aria-label={t('stat.follow')}><i aria-hidden /></button>
    </div>
  );
  return (
    <section className={`zt zt-p${k} zt-plate`} data-still={!bold || undefined} data-swap={swap || undefined} aria-label={m.name} {...flick}>
      <Body m={m} pager={pager} act={<button type="button" className="zt-act" onClick={act.onTap}><span>{act.label}</span></button>} />
    </section>
  );
};
