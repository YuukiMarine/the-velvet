/**
 * 统计页上半截那块人物牌：看的是「你自己」或者某一项属性，左右换（点箭头，或者直接划）。数从 useStatus 来，
 * 四个频道各照各的 Status 画面画（status.css）：
 *   蓝 —— P3R「STATS」：一条往右上斜的宽白带压着粉线，左头一个顶天立地的黑色窄体大数，右边两条黑横条写名字、等级和两根细条，
 *         橙色的刀光划过第二条，最底下几个数前面垫着灰色的 0；人像在右上，红黑小签写身份
 *   黄 —— P4R「Stats」：一圈套一圈的橙黄圆环，英文大字沿着环走，环里一块斜着的黑牌和半边奶油纸
 *   红 —— P5 看人格的那一屏：黑带子底下托一道白弧，白名牌、柠檬黄的 LV、灰字 NEXT，白边黑框一层叠一层
 *   自定义 —— 圆角卡
 */
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { MyFace } from '@/components/hero/MyFace';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { t, useCopyVersion } from '@/i18n/core';
import { P4Flower } from '@/ui/p4Kit';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { useFlick } from '@/utils/useFlick';
import type { Gauge, Member } from './useStatus';
import './status.css';

const vars = (o: Record<string, string | number>) => o as CSSProperties;
/** 048：前面补的 0 印淡 */
export const Pad = ({ n, len = 3 }: { n: number; len?: number }) => {
  const s = String(Math.max(0, n)), pad = '0'.repeat(Math.max(0, len - s.length));
  return <>{pad && <s aria-hidden>{pad}</s>}{s}</>;
};
/** 字太长就按宽度压小（u = 稿子上的像素） */
export const fit = (text: string, max: number, size: number, latin = 0.58): CSSProperties => {
  const em = Array.from(text).reduce((w, c) => w + (c.codePointAt(0)! > 0x2e7f ? 1 : latin), 0);
  return { fontSize: `calc(var(--u) * ${Math.min(size, max / Math.max(1, em)).toFixed(2)})` };
};
const Face = ({ m, size }: { m: Member; size: number }) => (m.id === 'all' ? <MyFace className="zt-face" /> : <span className="zt-face" data-attr><P5AttrGlyph id={m.id} size={size} color="currentColor" /></span>);
/** 9/26、14% 拆成大字和小字两截 */
const cut = (g: Gauge): [string, string] => (g.pct ? [String(Math.round(g.ratio * 100)), '%'] : [String(g.now), g.max > 0 ? `/${g.max}` : '']);
const over = (g: Gauge) => cut(g).join('');

interface Skin { m: Member; pager: ReactNode; act: ReactNode }

const P3 = ({ m, pager, act }: Skin) => {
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
const P4 = ({ m, pager, act }: Skin) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), word = t('menu.statistics.word');
  return (
    <div className="zt-in">
      <svg aria-hidden className="zt4-art" viewBox="0 0 390 420">
        <defs><clipPath id={`c${id}`}><circle cx="195" cy="266" r="161" /></clipPath><path id={`a${id}`} d="M-14 266A209 209 0 0 1 404 266" /></defs>
        <g className="zt4-rings">{RINGS.map(([r, c]) => <circle key={r} cx="195" cy="266" r={r} fill={`var(${c})`} />)}</g>
        <g className="zt4-word"><text fontSize={Math.min(88, 420 / Math.max(2.4, word.length * 0.52))}><textPath href={`#a${id}`} startOffset="50%" textAnchor="middle">{word}</textPath></text></g>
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
          <span className="zt4-next" aria-label={m.nextSay}><small>{m.next === null ? t('stat.max') : t('stat.next')}{m.nextName && <> {m.nextName}</>}</small>{m.next}</span>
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

const P5 = ({ m, pager, act }: Skin) => {
  const n = String(m.points);
  return (
    <div className="zt-in">
      <svg aria-hidden className="zt5-art" viewBox="0 0 390 356" preserveAspectRatio="none">
        <path d="M-900 212 1290 -114V373L430 166C320 140 150 164 -40 222L-900 484Z" fill="var(--zt-paper)" /><path className="zt5-strap" d="M-900 190 1290 -136V355L430 148C320 124 150 148 -40 206L-900 468Z" fill="var(--zt-ink)" />
      </svg>
      <div key={`f${m.id}`} aria-hidden className="zt5-face"><i /><Face m={m} size={92} /></div>
      {pager}
      <div key={m.id} className="zt5-body">
        <p className="zt5-role"><b>{m.role}</b></p>
        <b className="zt5-name" style={fit(m.name, 118, 20)}>{m.name}</b>
        <span className="zt5-lv"><small>LV</small>{m.lv}</span>
        <span className="zt5-next" aria-label={m.nextSay}><small>{m.next === null ? t('stat.max') : t('stat.next')}{m.nextName && <> {m.nextName}</>}</small>{m.next}</span>
        <p className="zt5-pts" aria-label={`${t('stat.points')} ${n}`}><Ransom text={n} seed="pts" even tiles={1} style={fit(n, 178, 82, 0.7)} /><i aria-hidden>{t('stat.points')}</i></p>
        <p className="zt5-lead"><small>{m.lead.tag}</small><b style={fit(m.lead.name, 74, 19)}>{m.lead.name}</b>{m.lead.lv !== undefined && <em>Lv{m.lead.lv}</em>}</p>
        <div className="zt5-box">{m.gauges.map((g, i) => <span key={g.label} className="zt5-g" data-k={i} style={vars({ '--p': g.ratio })}><small>{g.label}</small><b>{cut(g)[0]}</b><em>{cut(g)[1]}</em><i aria-hidden /></span>)}</div>
        <p className="zt5-nums">{m.nums.map((x) => <span key={x.label}><small>{x.label}</small><b><Pad n={x.n} /></b><i aria-hidden /></span>)}</p>
        <p className="zt5-say"><span><b>{m.flash.tag} {m.flash.text}</b>{m.flash.note && <small>{m.flash.note}</small>}</span></p>
      </div>
      {act}
    </div>
  );
};

const P0 = ({ m, pager, act }: Skin) => (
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
  const Body = { p3: P3, p4: P4, p5: P5, neutral: P0 }[channel], m = members[at];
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
