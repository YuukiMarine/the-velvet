/**
 * 账号页的三格存档：No.1 这台设备、No.2 云端、No.3 备份文件。照三作自己的读档画面排：
 *   蓝 —— P3R 的「倒带」：靛蓝格子一条条往下，光标那格往左探出来、长高一截，左半蓝、右半白，错开一道粉边
 *   黄 —— P4G 的 SAVE（P4R 还没公开这一屏）：一串圆盘叠着往右错，光标是横贯整屏的黑带；颜色和线条用 P4R 的
 *   红 —— P5R 的 SAVE / LOAD：胶片条扇形摊开，越往下抬得越陡，光标那条是红的，和标题后面的胶片连成一片
 *   自定义 —— 三张卡
 * 三格加起来的高度不变，换一格只是重新分：下面的内容不会跳。
 */
import type { ButtonHTMLAttributes, CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { fitPx } from '@/components/cheer/fit';
import { getLocale, t, useCopyVersion } from '@/i18n/core';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { daySlotOf } from '@/utils/dayTime';
import { triggerNavFeedback } from '@/utils/feedback';
import { moonLitPath, moonPhaseOf } from '@/utils/moonPhase';
import type { SaveId } from './saves';
import './save.css';

export interface SaveFace {
  id: SaveId;
  /** 这台设备 / 云端 / 备份文件 */
  place: string;
  /** 存的是哪一刻；null = 这格空着 */
  at: Date | null;
  /** 空着的时候说为什么 */
  none: string;
  lv?: number;
  name?: string;
  /** 角上那排大数字：第几天、几点同步的、几张图；say 是读屏念的 */
  foot?: { cap: string; num: string; pad?: number; say: string };
  /** 角上的小签：难度，或者同步到哪一步 */
  tag?: string;
  tone?: 'ok' | 'busy' | 'bad';
}

interface Stamp { md: string; /** SUN */ en: string; /** 日 / Su */ wk: string; tone: 'sun' | 'sat' | 'day'; slot: string; phase: number }
const EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const stampOf = (at: Date | null): Stamp | null => {
  if (!at) return null;
  const d = at.getDay();
  return {
    md: `${at.getMonth() + 1}/${at.getDate()}`, en: EN[d], wk: getLocale() === 'zh-CN' ? at.toLocaleDateString('zh-CN', { weekday: 'narrow' }) : EN[d][0] + EN[d][1].toLowerCase(),
    tone: d === 0 ? 'sun' : d === 6 ? 'sat' : 'day', slot: t(`home.slot.${daySlotOf(at.getHours())}`), phase: moonPhaseOf(at).phase,
  };
};
const sayOf = (f: SaveFace, i: number): string => {
  const zh = getLocale() === 'zh-CN';
  const when = f.at ? `${f.at.toLocaleDateString(zh ? 'zh-CN' : 'en-US', { month: 'long', day: 'numeric', weekday: 'long' })} ${t(`home.slot.${daySlotOf(f.at.getHours())}`)}` : f.none;
  return [`No.${i + 1} ${f.place}`, when, f.lv && `Lv ${f.lv}`, f.name, f.at && f.foot?.say, f.tag].filter(Boolean).join(zh ? '，' : ', ');
};

type Tab = ButtonHTMLAttributes<HTMLButtonElement> & Record<`data-${string}`, string | boolean | undefined>;
interface SkinProps { faces: SaveFace[]; at: number; tab: (f: SaveFace, i: number) => Tab }

/** 每一格从多高开始：光标那格 tall，别的 low */
const stack = (at: number, low: number, tall: number, gap: number) => [0, 1, 2].map((i) => i * (low + gap) + (i > at ? tall - low : 0));
const vars = (o: Record<`--${string}`, string | number>) => o as CSSProperties;
/** 一段字在 room 里排得下的最大字号（样稿像素） */
const px = (text: string, room: number, max: number, latin = 0.56) => `calc(var(--u) * ${fitPx(text, room, max, latin).toFixed(1)})`;

/** 前面补的零是淡的，像原作的游玩时间 */
const Num = ({ foot, className }: { foot: NonNullable<SaveFace['foot']>; className: string }) => <b className={className}><i>{'0'.repeat(Math.max(0, (foot.pad ?? 0) - foot.num.length))}</i>{foot.num}</b>;
const Moon = ({ phase, className }: { phase: number; className: string }) => <svg className={className} viewBox="0 0 36 36" aria-hidden><circle cx="18" cy="18" r="18" /><path d={moonLitPath(phase, 18, 18)} /></svg>;

// ── 蓝：倒带 ────────────────────────────────────────────────────────────────

const P3 = ({ faces, at, tab }: SkinProps) => {
  const top = stack(at, 54, 124, 6);
  return (
    <div className="sv3" role="presentation">
      <span aria-hidden className="sv3-word"><i>SAVE</i><b>SAVE</b></span>
      {faces.map((f, i) => {
        const s = stampOf(f.at), no = <><i className="sv3-tri" /><b className="sv3-no">{i + 1}</b></>;
        return (
          <button key={f.id} {...tab(f, i)} className="sv3-row" style={vars({ '--y': top[i], '--i': i })}>
            <span className="sv3-low" aria-hidden>
              {no}
              {s ? <><b className="sv3-date">{s.md}</b><i className="sv3-flag" data-tone={s.tone}>{s.en}</i><em>{s.slot}</em><Moon phase={s.phase} className="sv3-moon" /></> : <b className="sv3-nil">NO DATA</b>}
              <span className="sv3-place">{f.place}</span>
              {s && f.lv ? <span className="sv3-lv"><small>Lv</small>{f.lv}</span> : <span className="sv3-tail">{s ? f.tag : f.none}</span>}
            </span>
            <span className="sv3-tall" aria-hidden>
              <i className="sv3-pink" /><i className="sv3-paper" /><i className="sv3-corner" /><i className="sv3-blue" />
              {no}
              {s ? <><b className="sv3-date">{s.md}</b><i className="sv3-flag" data-tone={s.tone}>{s.en}</i><em>{s.slot}</em><Moon phase={s.phase} className="sv3-moon" /></> : <b className="sv3-nil">NO<br />DATA</b>}
              <span className="sv3-bar">{f.place}</span>
              {s ? <span className="sv3-who">{f.lv ? <><small>Lv</small><i>{f.lv}</i></> : null}<b style={{ fontSize: px(f.name ?? '', f.lv ? 122 : 176, 18) }}>{f.name}</b></span> : <span className="sv3-who"><b>{f.none}</b></span>}
              {s && f.foot && <span className="sv3-foot"><small>{f.foot.cap}</small><Num foot={f.foot} className="sv3-num" /></span>}
              {s && f.tag && <span className="sv3-tag" data-tone={f.tone}>{f.tag}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
};

// ── 黄：圆盘 ────────────────────────────────────────────────────────────────

const STAR = 'M0-10C.9-2.700 2.700-.9 10 0 2.700.9.9 2.700 0 10-.9 2.700-2.700.9-10 0-2.700-.9-.9-2.700 0-10Z';
const GLINTS: Array<[x: number, y: number, k: number]> = [[150, 96, 1.3], [214, 30, 2.4], [262, 92, 1.1], [306, 66, 2.8], [352, 24, 1.5], [372, 100, 2]];
const P4 = ({ faces, at, tab }: SkinProps) => {
  const top = stack(at, 86, 128, 0);
  return (
    <div className="sv4" role="presentation">
      {faces.map((f, i) => {
        const s = stampOf(f.at);
        return (
          <button key={f.id} {...tab(f, i)} className="sv4-row" style={vars({ '--y': top[i], '--i': i })}>
            <i className="sv4-band" aria-hidden><svg viewBox="0 0 390 128" preserveAspectRatio="xMaxYMid slice">{GLINTS.map(([x, y, k]) => <path key={x} d={STAR} transform={`translate(${x} ${y}) scale(${k})`} />)}</svg></i>
            <span className="sv4-disc" aria-hidden>
              <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" className="a" /><circle cx="45" cy="55" r="42" className="b" /><ellipse cx="60" cy="19" rx="17" ry="9" transform="rotate(18 60 19)" className="c" /></svg>
              <small>DATA</small><b>{i + 1}</b>
            </span>
            <span className="sv4-text" aria-hidden>
              {s ? (
                <>
                  <span className="sv4-when"><b>{s.md.split('/')[0]}<i>/</i>{s.md.split('/')[1]}</b><small data-tone={s.tone}>{s.en}</small></span>
                  <span className="sv4-where">{f.place}<i>:</i>{s.slot}</span>
                  <span className="sv4-who">{f.lv ? <><small>PLV</small><i>{f.lv}</i></> : null}<b style={{ fontSize: px(f.name ?? '', f.lv ? 146 : 214, 17) }}>{f.name}</b></span>
                  <span className="sv4-foot">{f.tag && <em data-tone={f.tone}>{f.tag}</em>}{f.foot && <><small>{f.foot.cap}</small><b>{f.foot.num}</b></>}</span>
                </>
              ) : (
                <>
                  <span className="sv4-where">{f.place}</span>
                  <b className="sv4-nil">NO DATA</b>
                  <span className="sv4-why">{f.none}</span>
                </>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
};

// ── 红：胶片 ────────────────────────────────────────────────────────────────

const tan = (deg: number) => Math.tan((deg * Math.PI) / 180);
/** 条子往右拉到多远：到这里几条边快收成一点了，屏幕再宽也看不见断口 */
const FAR = 800;
/** 画布从 y = -UP 开始；胶片从标题后面斜着下来，每往下 1 就往右 LEAN */
const UP = 24, LEAN = 0.17, FILM_L = -14, FILM_R = 34;
type Edge = (x: number) => number;
const poly = (pts: Array<[number, number]>) => `polygon(${pts.map(([x, y]) => `calc(var(--u) * ${x.toFixed(1)}) calc(var(--u) * ${(y + UP).toFixed(1)})`).join(', ')})`;
/** 条子的上下边和胶片边沿碰在哪儿 */
const meet = (line: Edge, from: number): [number, number] => {
  let x = 60;
  for (let k = 0; k < 5; k++) x = from + (line(x) + UP) * LEAN;
  return [x, line(x)];
};
interface Strip { clip: string; /** 条子正中间那根线在 x = 60 处的高度、抬多少度 */ mid: number; tilt: number; /** 左下角，编号贴在那儿 */ foot: [number, number]; low: number; /** 左上角，齿孔从那儿数 */ head: [number, number] }
const FANS: Strip[][] = [0, 1, 2].map((at) => {
  let y = 40, a = 3;
  return [0, 1, 2].map((i) => {
    const on = i === at, h = on ? 130 : 52, open = on ? 9 : 3.8, y0 = y, a0 = a;
    y += h + 5; a += open + 0.6;
    const top: Edge = (x) => y0 - (x - 60) * tan(a0), low: Edge = (x) => y0 + h - (x - 60) * tan(a0 + open);
    const head = meet(top, on ? FILM_R : FILM_R + 6), foot = meet(low, on ? FILM_L : FILM_R + 6), far: Array<[number, number]> = [[FAR, top(FAR)], [FAR, low(FAR)]];
    // 两种形状都是六个角：换光标时一个角对一个角地变过去
    const clip = on ? poly([[FILM_L, -UP], [FILM_R, -UP], head, ...far, foot]) : poly([head, head, head, ...far, foot]);
    return { clip, mid: y0 + h / 2, tilt: a0 + open / 2, foot, low: a0 + open, head };
  });
});
/** 三条底下露出来的那几张空白条 */
const SPARE = [[285, 21, 14, 2.200], [304, 23.8, 3, 0.4], [311, 24.8, 3, 0.4], [318, 25.8, 3, 0.4]].map(([y, a, h, open]) => {
  const top: Edge = (x) => y - (x - 60) * tan(a), low: Edge = (x) => y + h - (x - 60) * tan(a + open);
  return poly([meet(top, FILM_R + 6), [FAR, top(FAR)], [FAR, low(FAR)], meet(low, FILM_R + 6)]);
});
/** 胶片从标题后面过来的那一截：另画一层，压在标题底下；两边和 on 那条的边沿是同一根斜线 */
const reelX = (from: number, y: number) => from + (y + UP) * LEAN;
const REEL = `polygon(${[[reelX(FILM_L, -180), 0], [reelX(FILM_R, -180), 0], [reelX(FILM_R, 1 - UP), 181 - UP], [reelX(FILM_L, 1 - UP), 181 - UP]].map(([x, y]) => `calc(var(--u) * ${x.toFixed(1)}) calc(var(--u) * ${y})`).join(', ')})`;
const at2 = (x: number, y: number, r: number) => vars({ '--x': x.toFixed(1), '--y': (y + UP).toFixed(1), '--r': `${(-r).toFixed(1)}deg` });

const P5 = ({ faces, at, tab }: SkinProps) => (
  <>
    <i aria-hidden className="sv5-film" style={{ clipPath: REEL, WebkitClipPath: REEL }}>{[0, 1, 2, 3].map((k) => <b key={k} className="sv5-hole" style={vars({ '--x': (reelX(FILM_L, k * 38 - 178) + 14).toFixed(1), '--y': k * 38 + 2 })} />)}</i>
    <div className="sv5" role="presentation">
      {SPARE.map((clip, i) => <i key={i} aria-hidden className="sv5-spare" style={{ clipPath: clip, WebkitClipPath: clip }} />)}
      {faces.map((f, i) => {
        const s = stampOf(f.at), g = FANS[at][i], on = i === at;
        return (
          <button key={f.id} {...tab(f, i)} className="sv5-strip" data-none={!s || undefined} style={{ ...vars({ '--k': i }), clipPath: g.clip, WebkitClipPath: g.clip, zIndex: on ? 1 : 2 }}>
            {/* 齿孔：红的那条从标题后面一路数下来，白的只有两个 */}
            {(on ? [0, 1, 2, 3, 4, 5, 6, 7, 8] : [0, 1]).map((k) => <i key={k} aria-hidden className="sv5-hole" style={on ? at2(FILM_L + 14 + (k * 38 + 6) * LEAN, k * 38 - 34, 0) : at2(g.head[0] + 7 + k * 5, g.head[1] + 3 + k * 26, 0)} />)}
            <span aria-hidden className="sv5-no" style={at2(g.foot[0] + (on ? 24 : 9), g.foot[1] - (on ? 7 : 4), g.low)}><small>No.</small>{i + 1}</span>
            <span aria-hidden className="sv5-rail" style={at2(60, g.mid, g.tilt)}>
              {on ? (
                <span className="sv5-big">
                  {s ? <span className="sv5-when"><b className="sv5-date" style={{ fontSize: px(s.md, 128, 58, 0.66) }}>{s.md}</b><span className="sv5-wk"><i>{s.wk}</i><small>{s.slot}</small></span></span> : <b className="sv5-nil"><i>N</i><i>o</i><i>N</i><i>E</i></b>}
                  <span className="sv5-side">
                    <span className="sv5-place">{f.place}</span>
                    {s ? <span className="sv5-who">{f.lv ? <b><small>Lv</small>{f.lv}</b> : null}<em style={{ fontSize: px(f.name ?? '', f.lv ? 66 : 130, 15) }}>{f.name}</em></span> : <span className="sv5-why">{f.none}</span>}
                    {s && f.foot && <span className="sv5-foot"><small>{f.foot.cap}</small><Num foot={f.foot} className="sv5-num" /></span>}
                  </span>
                  {s && f.tag && <span className="sv5-tag" data-tone={f.tone}>{f.tag}</span>}
                </span>
              ) : (
                <span className="sv5-low">
                  {s ? <span className="sv5-when"><b className="sv5-date" style={{ fontSize: px(s.md, 70, 27, 0.66) }}>{s.md}</b><span className="sv5-wk"><i>{s.wk}</i><small>{s.slot}</small></span></span> : <b className="sv5-nil"><i>N</i><i>o</i><i>N</i><i>E</i></b>}
                  <span className="sv5-place">{f.place}</span>
                  {s && f.lv ? <span className="sv5-lv"><small>Lv</small>{f.lv}</span> : <span className="sv5-tail">{s ? f.tag : f.none}</span>}
                </span>
              )}
            </span>
          </button>
        );
      })}
      <svg aria-hidden className="sv5-bar" viewBox="0 0 40 96"><path d="M6 4 34 90l-7 3L-1 8Z" /></svg>
    </div>
  </>
);

// ── 自定义：卡片 ────────────────────────────────────────────────────────────

const P0 = ({ faces, at, tab }: SkinProps) => {
  const top = stack(at, 62, 116, 8);
  return (
    <div className="sv0" role="presentation">
      {faces.map((f, i) => {
        const s = stampOf(f.at);
        return (
          <button key={f.id} {...tab(f, i)} className="sv0-row" style={vars({ '--y': top[i], '--i': i })}>
            <i className="sv0-no" aria-hidden>{i + 1}</i>
            <span className="sv0-head" aria-hidden>
              <b>{f.place}</b>
              <small>{s ? <>{s.md} <i data-tone={s.tone}>{s.wk}</i> {s.slot}</> : f.none}</small>
            </span>
            <span className="sv0-end" aria-hidden data-tone={f.tone}>{s && f.lv ? <><small>Lv</small>{f.lv}</> : s ? f.tag : null}</span>
            <span className="sv0-more" aria-hidden>
              <b>{f.name}</b>
              {s && f.foot && <span><small>{f.foot.cap}</small>{f.foot.num}</span>}
              {s && f.tag && f.lv ? <em data-tone={f.tone}>{f.tag}</em> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
};

const SKIN = { p3: P3, p4: P4, p5: P5, neutral: P0 } as const;

export const SaveSlots = ({ faces, value, onPick, ask }: { faces: SaveFace[]; value: SaveId; onPick: (id: SaveId) => void; /** 原作标题旁边那句问话 */ ask: ReactNode }) => {
  const channel = useUiChannel(), bold = useBoldness(), at = faces.findIndex((f) => f.id === value), Skin = SKIN[channel];
  useCopyVersion();
  const tab = (f: SaveFace, i: number): Tab => ({
    type: 'button', role: 'tab', id: `save-tab-${f.id}`, 'aria-selected': i === at, 'aria-controls': `save-panel-${f.id}`, 'aria-label': sayOf(f, i), 'data-on': i === at || undefined, 'data-save': f.id,
    onClick: () => { if (i !== at) { triggerNavFeedback(); onPick(f.id); } },
  });
  const onKeyDown = (e: KeyboardEvent) => {
    const way = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!way) return;
    e.preventDefault();
    const { id } = faces[(at + way + faces.length) % faces.length];
    onPick(id);
    document.getElementById(`save-tab-${id}`)?.focus();
  };
  return (
    <div className={`sv sv-p${channel === 'neutral' ? 0 : channel.slice(1)}`} data-still={!bold || undefined}>
      <div role="tablist" aria-label="哪一份存档" aria-orientation="vertical" onKeyDown={onKeyDown}><Skin faces={faces} at={at} tab={tab} /></div>
      <p className="sv-ask"><span>{ask}</span></p>
    </div>
  );
};
