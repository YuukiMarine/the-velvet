/**
 * 任务条：四套首页的「今日任务」和「行动」页共用的一行。结构一样，四个频道各穿各的（quest.css）：
 *   蓝 —— P3R 的歌单和技能表：深蓝底、青字、双环徽记；轮到的那条是压着粉线的白条，徽记换成黑方块
 *   黄 —— P4R 的队伍表：左边橙块写大数字，右边奶黄写名字；轮到的那条是上绿下红的深灰条
 *   红 —— P5 的人格名单：黑底错边，白块写属性、大数字、圆点、名字；轮到的那条是往左伸出去的红条
 * 手指按住的那条直接穿「轮到的那条」的样子——手机上没有光标，手指就是光标。
 *
 * 用户自己写的（记录、任务、小步、愿望）是拿来读的，不是拿来看的：列表给 own，名字就当正文排——大一号、从左边起头、
 * 对比拉满，属性、点数、时间收到下面一行，做没做完看行首那个框（own.css，12-27 作者定的）。
 */
import { Children, createContext, useContext, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { Mark } from '@/ui/Mark';
import { fitPx, twoLines, wordEm } from '@/components/cheer/fit';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { copyText, t, useCopyVersion } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import type { AttributeId } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { useLongPress } from '@/utils/useLongPress';
import './quest.css';
import './own.css';

/** open 还没做 · next 轮到它了 · done 做完了 · off 没在用（归档、日期没到） · got 到手了（奖章：比没到手的更亮） */
export type QuestState = 'open' | 'next' | 'done' | 'off' | 'got';

const digit = (c: string) => c.slice(1);
const Tick = () => <svg className="qr-tick" viewBox="0 0 16 16" aria-hidden><path d="M1.500 8.600 5 6.300l2.200 2.900L13.200 2.500l1.800 1.700L7.500 14Z" /></svg>;
/** 白条里外两种颜色的一个词：条子里是黑字，伸出条子的部分是白字 */
const Strip = ({ text }: { text: string }) => <span className="q5-strip"><i aria-hidden>{text}</i><b>{text}</b></span>;

const Own = createContext(false);

/** 一组任务条。ghost 是垫在底下的大字（只有蓝频道画）；ratio 是整组做完了几成（红：底下一条） */
export const QuestList = ({ children, own = false, ghost, ratio, slots = 0, className = '' }: { children: ReactNode; /** 用户自己写的：当正文排 */ own?: boolean; ghost?: string; ratio?: number; /** 红频道：不满这么多行就用虚线补齐 */ slots?: number; className?: string }) => {
  const channel = useUiChannel(), bold = useBoldness(), rows = Children.toArray(children).length;
  return (
    <Own.Provider value={own}><div className={`ql q${channel === 'neutral' ? 0 : digit(channel)} ${className}`} data-own={own || undefined} data-still={bold ? undefined : ''}>
      {channel === 'p3' && !own && <span aria-hidden className="q3-panel">{ghost && <b>{ghost}</b>}</span>}
      {channel === 'p5' && <span aria-hidden className="q5-slab" />}
      {children}
      {channel === 'p5' && Array.from({ length: Math.max(0, slots - rows) }, (_, k) => <span key={k} aria-hidden className="q5-slot" style={jag(rows + k)} />)}
      {channel === 'p5' && ratio != null && <span aria-hidden className="q5-roll"><i style={{ '--p': ratio } as CSSProperties} /></span>}
    </div></Own.Provider>
  );
};

/** 红频道每条的左右边各错开一点，整列往左下斜 */
const jag = (i: number) => ({ '--i': i, '--l': `${18 - Math.min(i, 9) * 1.6 + [0, 5, -3, 4, -2][i % 5]}px`, '--r': `${[4, 0, 9, 3, 7][i % 5]}px`, '--tilt': `${[0.5, -0.4, 0.3, -0.6][i % 4]}deg` }) as CSSProperties;

/** 行尾的小按钮（归档、删除……）。点它不算按住这一行 */
export const QuestAct = ({ label, danger = false, testId, onClick, children }: { label: string; danger?: boolean; testId?: string; onClick: () => void; children: ReactNode }) => (
  <button type="button" className="qr-act" data-danger={danger || undefined} data-testid={testId} title={label} aria-label={label} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onClick(); }}>
    <span>{children}</span>
  </button>
);

export interface QuestRowProps {
  attr?: AttributeId; /** 属性叫什么（用户能改名） */ name?: string; points?: number; title: ReactNode;
  /** 不是任务的条目（离场的愿望）：没有属性和点数，行首画这个 */ glyph?: ReactNode;
  state?: QuestState;
  count?: number; target?: number;
  /** 行尾不是「做了几次」而是别的数（倒计时还剩几天） */ tail?: { big: ReactNode; small?: ReactNode; /** act = 是让人点的，不是告急 */ hot?: boolean | 'act' };
  /** 做到几成（0～1）。不给就按 count / target 算 */ fill?: number;
  /** 轮到的那条盖什么字，默认 NEXT */ stamp?: string; /** 铺在底上的纹理 */ skin?: ReactNode;
  /** 重要 */ star?: boolean; /** 今天抽签抽中的 */ drawn?: boolean;
  /** 名字后面的标记（截止、约定……） */ tags?: ReactNode;
  /** 第二行：别的属性加成、频次……。黄和红的属性写在行首，这里只剩后面那些 */ notes?: ReactNode[];
  /** 名字上面的小标（哪天启用、哪天做完的） */ lead?: ReactNode;
  side?: ReactNode;
  /** 名字一个字也不省（记录是写给自己看的） */ full?: boolean; /** 名字和行尾底下再垫一层：照片、大事的步骤 */ foot?: ReactNode;
  /** 第几条：错边和进场的先后 */ i?: number;
  onTap?: () => void; onHold?: () => void;
  /** 点一下打勾、再点一下取消（大事的小步）：做完了也点得动 */ check?: boolean;
  /** 行首的框单独能点（整条点下去是开菜单的时候） */ onCheck?: () => void;
  /** 几点记的 */ when?: string; /** App 自己写的那种（解锁、升级）：只占一行小字，比用户写的弱一档 */ quiet?: boolean;
  testId?: string;
}

/** 行首的框：勾 = 做完了，一横 = 没在用。给了 onCheck 就是一颗按钮，不然只是画的（点哪儿都算点这一条） */
const Box = ({ state, title, onCheck }: { state: QuestState; title: ReactNode; onCheck?: () => void }) => {
  const face = <i>{state === 'done' ? <svg viewBox="0 0 16 16" aria-hidden><path d="M2 8.600 6.200 13 14 3.400" fill="none" stroke="currentColor" strokeWidth="3" /></svg> : state === 'off' ? <u /> : null}</i>;
  if (!onCheck || state === 'done') return <span aria-hidden className="qr-box">{face}</span>;
  return <button type="button" className="qr-box" data-coach="todo-box" aria-label={typeof title === 'string' ? copyFill('做完了：{0}', title) : copyText('做完了')} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); onCheck(); }}>{face}</button>;
};

export const QuestRow = ({ attr = 'knowledge', name = '', points, title, glyph, state = 'open', count, target = 1, tail, fill, stamp, skin, star, drawn, tags, notes = [], lead, side, full = false, foot, i = 0, onTap, onHold, check = false, onCheck, when, quiet = false, testId }: QuestRowProps) => {
  const channel = useUiChannel(), own = useContext(Own), done = state === 'done', next = state === 'next';
  useCopyVersion();
  const held = useRef(false);
  const { pressing, bindings } = useLongPress(() => { if (onHold) { held.current = true; onHold(); } });
  const [drops, setDrops] = useState<{ id: number; x: number; y: number }[]>([]);
  // 状态是刚刚变的（不是一打开页面就这样）：蓝频道让光标离开的那条闪一下粉
  const [was, setWas] = useState(state), [turned, setTurned] = useState(false);
  if (was !== state) { setWas(state); setTurned(true); }

  // 做完的条目在首页点不动；「行动」页的还能点开菜单（给了 onHold）
  const dead = done && !onHold && !check, live = (!!onTap || !!onHold) && !dead;
  const press = live ? { ...bindings, onPointerDown: (e: ReactPointerEvent) => { held.current = false; bindings.onPointerDown(e); } } : {};
  const tap = (e: React.MouseEvent<HTMLElement>) => {
    if (held.current) { held.current = false; return; }
    if (channel === 'neutral') {
      const box = e.currentTarget.getBoundingClientRect(), id = Date.now();
      setDrops((list) => [...list, { id, x: e.clientX - box.left, y: e.clientY - box.top }]);
    }
    onTap?.();
  };

  const gain = points == null ? '' : `+${points}`;
  // 黄、红把主属性写在行首的大块里，第二行就不再重复。名字太长、那一格写不清楚：画图标，全名写到第二行
  const inMark = channel === 'p4' || channel === 'p5';
  const tag = channel === 'p4' ? twoLines(name, { width: 33, size: 12.5, min: 9.5, two: 11, latin: 0.66 }) : channel === 'p5' ? twoLines(name, { width: 41, size: 16, min: 9.5, two: 12, latin: 0.5 }) : null;
  const label = tag ? <b style={{ fontSize: tag.px }}>{tag.rows.map((row) => <span key={row}>{row}</span>)}</b> : channel === 'p4' && points == null ? null : glyph ?? <P5AttrGlyph id={attr} size={channel === 'p4' ? 15 : 20} color="currentColor" />;
  const line = points == null ? notes : inMark ? (tag ? notes : [name, ...notes]) : [`${name} ${gain}`, ...notes];
  const share = fill ?? (count == null ? undefined : Math.min(1, count / target)), word = stamp ?? t('quest.next');
  const lit = next || (pressing && !dead);
  const icon = glyph ?? <P5AttrGlyph id={attr} size={15} color="currentColor" />;
  // 没有点数的条目（周目标、倒计时）：黄、红那块大数字的位置放图标
  const lead0 = points == null ? glyph ?? <P5AttrGlyph id={attr} size={channel === 'p4' ? 25 : 19} color="currentColor" /> : null;
  const mark = own ? quiet && <span className="qr-dot" aria-hidden>{icon}</span> : channel === 'p3' ? (
    <span className="q3-mark" aria-hidden>
      <span className="q3-ring">{done ? <Tick /> : icon}</span>
      {next && <span className="q3-stamp">{word}</span>}
    </span>
  ) : channel === 'p4' ? (
    <span className="q4-mark">
      <span className="q4-num" style={{ fontSize: fitPx(gain, 46, 31, 0.62) }}>{done ? <Tick /> : lead0 ?? gain}</span>
      <span className="q4-attr">{label}</span>
    </span>
  ) : channel === 'p5' ? (
    <span className="q5-mark">
      {next && <span className="q5-turn" aria-hidden>{word}</span>}
      <span className="q5-chip">{label}</span>
      <span className="q5-num">{done ? <Tick /> : lead0 ? tag && lead0 : points}</span>
    </span>
  ) : <span className="q0-ring" data-icon={(glyph || full || points == null) && !done ? '' : undefined} aria-hidden>{done ? <Tick /> : glyph || full || points == null ? icon : null}</span>;

  // 用户自己写的：主属性和点数是一小块，时间跟在后面，再是别的。目标就一次的不写「0/1」，框已经说了
  // （一行小字的把时间放最后，靠右对齐成一列）
  const clock = when && <time className="qr-when">{when}</time>;
  const meta = own && <>{points != null && !!name && <b className="qr-chip">{name} {gain}</b>}{!quiet && clock}{lead && <span>{lead}</span>}{notes.map((x, k) => <span key={k}>{x}</span>)}{quiet && clock}</>;
  const hasMeta = own ? points != null || !!when || !!lead || notes.length > 0 : line.length > 0;
  const boxed = own && !quiet && (count != null || check || ((done || state === 'off') && !when));
  const showCount = own ? !!tail || (count != null && target > 1) : !!tail || count != null;

  const body = (
    <>
      {mark}
      <span className="qr-text">
        {lead && !own && <span className="qr-lead">{lead}</span>}
        <span className="qr-line">
          <span className="qr-name">
            {star && <><i className="qr-star" aria-hidden /><span className="sr-only">重要</span></>}
            {drawn && <i className="qr-drawn" title="今日抽签选中"><Mark inline name="gleam" /></i>}
            {title}
          </span>
          {tags}
        </span>
        {hasMeta && <span className="qr-note">{meta || line.map((x, k) => <span key={k}>{x}</span>)}</span>}
      </span>
      {showCount ? (done && channel === 'p5' && !tail && !own ? <Strip text={t('quest.clear')} /> : (
        <span className="qr-count" data-fab-shy data-hot={tail?.hot || undefined} data-word={(tail && !tail.small && !(typeof tail.big === 'string' && /^[\d:/]+$/.test(tail.big))) || undefined}>
          <span className="qr-figs"><b>{tail ? tail.big : count}</b>{tail ? tail.small && <i>{tail.small}</i> : <i>/{target}</i>}</span>
          {channel === 'p4' && share != null && <span aria-hidden className="q4-gauge"><em style={{ '--p': share } as CSSProperties} /></span>}
        </span>
      )) : null}
      {own && next && <span aria-hidden className="qr-word" data-fab-shy>{word}</span>}
    </>
  );
  return (
    <div className="qr" data-box={boxed || undefined} data-quiet={(own && quiet) || undefined} data-state={state} data-lit={lit || undefined} data-press={(pressing && !dead) || undefined} data-turned={turned || undefined} data-side={side ? '' : undefined} data-full={full || own ? (typeof title === 'string' && title.length > (own ? 60 : 44) ? 'long' : '') : undefined} data-foot={foot ? '' : undefined} data-testid={testId} style={jag(i)} {...press}>
      <span aria-hidden className="qr-bg">{skin}</span>
      {onTap ? <button type="button" className="qr-main" disabled={dead} aria-pressed={check ? done : undefined} onClick={tap}>{body}</button> : <div className="qr-main">{body}</div>}
      {boxed && <Box state={state} title={title} onCheck={onCheck} />}
      {side && <span className="qr-side" data-fab-avoid>{side}</span>}
      {foot && <div className="qr-foot" onPointerDown={(e) => e.stopPropagation()}>{foot}</div>}
      {(fill != null || target > 1) && share != null && channel !== 'p4' && <span aria-hidden className="qr-fill"><i style={{ '--p': share } as CSSProperties} /></span>}
      {drops.map((d) => <span key={d.id} aria-hidden className="qr-drop" style={{ left: d.x, top: d.y }} onAnimationEnd={() => setDrops((list) => list.filter((x) => x.id !== d.id))} />)}
    </div>
  );
};

/** 一条都没有的时候：整行就是「去添加」，样子和轮到的那条一样；没有能点的（归档区空着）就只是淡淡一行 */
export const QuestEmpty = ({ text, action, undo = false, onTap }: { text: string; action?: string; /** 点下去是清掉条件，不是新增：加号转成叉 */ undo?: boolean; onTap?: () => void }) => {
  const channel = useUiChannel(), own = useContext(Own);
  useCopyVersion();
  const plus = <span aria-hidden className={onTap ? 'qr-plus' : 'qr-dash'} style={undo ? { transform: 'rotate(45deg)' } : undefined} />;
  const body = (
    <>
      {own ? <span className="qr-dot">{plus}</span> : channel === 'p3' ? <span className="q3-mark"><span className="q3-ring">{plus}</span></span> : channel === 'p4' ? <span className="q4-mark"><span className="q4-num" style={{ fontSize: 26 }}>{plus}</span></span> : channel === 'p5' ? <span className="q5-mark"><span className="q5-chip">{plus}</span></span> : <span className="q0-ring">{plus}</span>}
      <span className="qr-text"><span className="qr-name">{text}</span>{action && <span className="qr-note"><span>{action}</span></span>}</span>
    </>
  );
  return (
    <div className="qr" data-state={onTap ? 'next' : 'off'} data-lit={onTap ? '' : undefined} data-empty="" style={jag(0)}>
      <span aria-hidden className="qr-bg" />
      {onTap ? <button type="button" className="qr-main" onClick={onTap}>{body}</button> : <div className="qr-main">{body}</div>}
    </div>
  );
};

/** 列表里的分组小标（未到日期 / 未启用 / 已完成）；给了 onTap 就是一颗按钮（展开全部、新建） */
export const QuestCap = ({ children, onTap, plus = false, open }: { children: ReactNode; onTap?: () => void; /** 前面带个加号 */ plus?: boolean; /** 能展开的：现在开着没有 */ open?: boolean }) => {
  const body = <span>{plus && <i aria-hidden className="qr-plus" />}{children}{open != null && <i aria-hidden className="qr-fold" />}</span>;
  return onTap ? <button type="button" className="qr-cap" aria-expanded={open} onClick={onTap}>{body}</button> : <p className="qr-cap">{body}</p>;
};

/** 没有属性的条目，行首那颗星 */
export const QuestStar = () => <svg className="qr-mark-icon" viewBox="0 0 16 16" fill="currentColor" aria-hidden><path d="M8 0c.7 4.900 3.100 7.300 8 8-4.900.7-7.300 3.100-8 8-.7-4.900-3.100-7.300-8-8 4.900-.7 7.300-3.100 8-8Z" /></svg>;

/** 列表上面那排入口：抽签、委托板 */
export const QuestEntries = ({ children, tight = false }: { children: ReactNode; /** 一排三个 */ tight?: boolean }) => {
  const channel = useUiChannel();
  return <div className={`qe-row q${channel === 'neutral' ? 0 : digit(channel)}`} data-tight={tight || undefined}>{children}</div>;
};

/** 一个入口。count = 角上的数字，dot = 只亮一个红点（有新的、还没看过） */
export const QuestEntry = ({ icon, label, wide = false, tight = false, on, busy = false, count = 0, dot = false, aria, coach, onTap }: { icon: ReactNode; label: string; wide?: boolean; /** 一排挤三个的时候 */ tight?: boolean; /** 开关：现在开着没有 */ on?: boolean; /** 后台正在忙它的事 */ busy?: boolean; count?: number; dot?: boolean; aria?: string; /** 高亮引导认的名字（data-coach） */ coach?: string; onTap: () => void }) => (
  <button type="button" className="qe" data-fab-avoid={wide ? undefined : ''} data-wide={wide || undefined} data-tight={tight || undefined} data-busy={busy || undefined} data-coach={coach} aria-pressed={on} aria-label={aria} onClick={onTap}>
    <span aria-hidden className="qe-bg" />
    <span aria-hidden className="qe-icon">{icon}</span>
    <span className="qe-label"><b style={{ fontSize: fitPx(label, wide ? 168 : 60, tight ? 13.5 : 14.5, 0.6), '--em': wordEm(label) } as CSSProperties}>{label}</b></span>
    {count > 0 ? <span aria-hidden className="qe-badge">{count}</span> : dot ? <span aria-hidden className="qe-badge" data-dot="" data-testid="quest-new-dot" /> : null}
  </button>
);
