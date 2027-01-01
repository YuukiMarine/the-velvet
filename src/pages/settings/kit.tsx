/**
 * 设置页的一套件：旧版竖排（pages/Settings.tsx）和设置中心（SettingsHub.tsx）共用。
 * 这里只有结构和行为，长相全在 kit.css——每个频道一套颜色和形状，照着 P3R / P5R 的 CONFIG 画面还原。
 *
 *   SettingsBoard  整页的底板：给颜色，管光标（最后动过的那一行亮着）
 *   Section        竖排里的一个分区：点条子开合，最后有「收起」
 *   Card / Row     一组 / 一行；行的右边是值：开关、LinkValue、Select、Btn，下面能接整宽的内容
 */
import { Fragment, createContext, useCallback, useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, InputHTMLAttributes, MouseEvent, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { boardProps, useUiChannel } from '@/ui/useUiChannel';
import { Range } from '@/ui/components/Range';
import { Mark } from '@/ui/Mark';
import { byClause } from '@/ui/byClause';
import { useBoldness } from '@/utils/boldness';
import { Toggle } from '@/components/Toggle';
import { copyText } from '@/i18n/core';
import { emOf, wordEm } from '@/components/cheer/fit';
import { useHint } from '@/components/settings/InfoHint';
import { Glyph } from './glyph';
import type { GlyphName } from './glyph';
import './kit.css';
import './pieces.css';
import { pageScroller } from '@/ui/pageScroll';

export { Glyph, Toggle };
export type { GlyphName };

const BOARD = { p3: 'cg3', p4: 'cg4', p5: 'cg5', neutral: 'cg0' } as const;

/** 光标落到哪一行。直接改 DOM：点一下只动两个属性，不值得让整页重画 */
export const pointAt = (el: Element | null | undefined) => {
  const row = el?.closest('.cg-row'), board = row?.closest('.cg');
  if (!row || !board || row.hasAttribute('data-cur')) return;
  board.querySelectorAll('.cg-row[data-cur]').forEach((x) => x.removeAttribute('data-cur'));
  row.setAttribute('data-cur', '');
};

export const SettingsBoard = ({ children, className = '' }: { children: ReactNode; className?: string }) => {
  const channel = useUiChannel(), bold = useBoldness();
  const point = (e: MouseEvent | FocusEvent) => { if (e.currentTarget.contains(e.target as Node)) pointAt(e.target as Element); };
  /** 点一行的字，等于点它右边的开关：原作里整行就是一个控件，手指也好按 */
  const relay = (e: MouseEvent) => {
    const el = e.target as Element, say = el.closest('.cg-say');
    if (!say || el.closest('a, button, input, select, textarea, label')) return;
    const knob = say.nextElementSibling?.firstElementChild;
    if (knob instanceof HTMLButtonElement && knob.getAttribute('role') === 'switch') knob.click();
  };
  // 颜色写在里层：外层带着 .p3-sea / data-form，那边的规则比这里的优先
  return (
    <div {...boardProps(channel, 'vf-page')}>
      <div className={`cg-root ${BOARD[channel]} ${className}`} data-still={!bold || undefined} onClickCapture={point} onFocusCapture={point} onClick={relay}>{children}</div>
    </div>
  );
};

interface HeadProps { label: ReactNode; note?: ReactNode; icon: ReactNode }
const HeadFace = ({ label, note, icon }: HeadProps) => (
  <>
    <i aria-hidden className="cg-bg" />
    <span aria-hidden className="cg-ico">{icon}</span>
    <span className="cg-name"><b>{label}</b>{note && <small>{note}</small>}</span>
  </>
);

/** 分区条，两种用处：账号那一行（去别的页）、设置中心子页的页头（整条就是返回） */
export const HeadBar = ({ back = false, tile = 'account', onTap, ...face }: HeadProps & { back?: boolean; /** 测试和引导认它 */ tile?: string; onTap: () => void }) => (
  <button type="button" className="cg-head" data-on={back || undefined} data-settings-back={back ? 'sub' : undefined} data-settings-tile={back ? undefined : tile} aria-label={back ? '返回设置' : undefined} onClick={onTap}>
    {back && <i aria-hidden className="cg-tip" data-go="back" />}
    <HeadFace {...face} />
    {!back && <i aria-hidden className="cg-tip" data-go="next" />}
  </button>
);

/** 一屏设置的底：石板蓝斜面 / 黑底 / 奶油卡，最后那条「收起」 */
export const Panel = ({ children, foot }: { children: ReactNode; foot?: { label: string; back?: boolean; onTap: () => void } }) => {
  const channel = useUiChannel();
  return (
    <div className="cg-body">
      <div className="cg-panel">{children}</div>
      {foot && (
        <button type="button" className="cg-foot" data-back={foot.back || undefined} data-word={channel === 'p3' ? 'CONFIG' : channel === 'p5' ? 'OK' : undefined} onClick={foot.onTap}>
          <span><kbd aria-hidden><i /></kbd>{foot.label}</span>
        </button>
      )}
    </div>
  );
};

export const Section = ({ id, at, open, onToggle, children, ...face }: HeadProps & { id: string; /** 第几个（红频道一条比一条往右错） */ at: number; open: boolean; onToggle: () => void; children: ReactNode }) => {
  const head = useRef<HTMLButtonElement>(null), keep = useRef<number | null>(null), body = useId();
  // 开合之后上面那一区会变矮：刚点的这一条留在手指底下，不往上飞
  useLayoutEffect(() => {
    const at = keep.current, root = pageScroller(head.current);
    keep.current = null;
    if (at === null || !head.current || !root) return;
    const off = head.current.getBoundingClientRect().top - at;
    if (Math.abs(off) > 1) root.scrollTop += off;
  }, [open]);
  const flip = (top?: number) => { keep.current = top ?? head.current!.getBoundingClientRect().top; onToggle(); };
  /** 从最底下收起：条子回到屏幕上方 */
  const fold = () => flip(Math.max(head.current!.getBoundingClientRect().top, 76));
  return (
    <section className="cg-sec" data-settings-section={id} data-open={open || undefined} style={{ '--at': at } as CSSProperties}>
      <h2><button ref={head} type="button" className="cg-head" data-on={open || undefined} aria-expanded={open} aria-controls={open ? body : undefined} onClick={() => flip()}><HeadFace {...face} /><i aria-hidden className="cg-tip" /></button></h2>
      {open && <div id={body}><Panel foot={{ label: '收起', onTap: fold }}>{children}</Panel></div>}
    </section>
  );
};

/** 一组。meta = 标题右边写的当前状态，info = 整张卡的说明（收在「!」里） */
export const Card = ({ title, meta, info, children, index = 0 }: { title?: ReactNode; meta?: ReactNode; info?: ReactNode; children: ReactNode; index?: number }) => {
  const { mark, said } = useHint(info, title);
  return (
    <section className="cg-card" style={{ '--i': index } as CSSProperties}>
      {title && <header className="cg-cap"><h3>{title}</h3>{mark}{meta && <span>{meta}</span>}</header>}
      {said}
      {children}
    </section>
  );
};

/** 说明有多长：中文算一个字，拉丁字母算半个 */
const wordy = (x: ReactNode) => typeof x === 'string' && emOf(x) > 44;

export const Row = ({ id, label, info, desc, control, free, onClick, open, attrs, children }: {
  /** 搜索、跳转认它（data-setting-row） */ id?: string;
  label?: ReactNode;
  /** 这一项做什么、花什么、有什么限制：收在标题旁的「!」里，文字放 components/settings/settingInfo */ info?: ReactNode;
  /** 一直露着的小字：只写当前状态、为什么用不了。标题自己说得清的不写 */ desc?: ReactNode;
  /** 右边的值：开关 / LinkValue / Select / Btn，撑满那一栏 */ control?: ReactNode;
  /** 右边的东西多宽就多宽，不对齐那一栏 */ free?: boolean;
  onClick?: () => void;
  /** 给了就是能收起来的一行：点一下开合，内容只在开着时画 */ open?: boolean;
  /** 测试钩子之类的 data-* */ attrs?: Record<`data-${string}`, string | undefined>;
  /** 下面整宽的内容 */ children?: ReactNode;
}) => {
  const { mark, said } = useHint(info, label);
  const line = label !== undefined && (
    <>
      <span className="cg-say"><b>{label}{mark}</b>{desc && <small>{wordy(desc) ? desc : byClause(desc)}</small>}</span>
      {control && <span className="cg-ctl">{control}</span>}
    </>
  );
  const look = { className: 'cg-line', 'data-solo': !control || undefined, 'data-free': (free && !!control) || undefined, 'data-long': (!!control && !free && wordy(desc)) || undefined };
  return (
    <div className="cg-row" data-setting-row={id} {...attrs}>
      {line && (!onClick ? <div {...look}>{line}</div>
        // 按钮里不能再套「!」这个按钮：整行铺一层看不见的键，「!」浮在它上面
        : mark ? <div {...look} data-tap><button type="button" className="cg-hit" aria-expanded={open} aria-label={typeof label === 'string' ? label : undefined} onClick={onClick} />{line}</div>
          : <button type="button" {...look} aria-expanded={open} onClick={onClick}>{line}</button>)}
      {said}
      {children && open !== false && <div className="cg-more">{children}</div>}
    </div>
  );
};

const NEXT = <svg aria-hidden viewBox="0 0 9 14"><path d="M1.500 1.500 7.500 7l-6 5.500" fill="none" stroke="currentColor" strokeWidth={2} /></svg>;
/** 右边那一格里写着现在是什么；点整行去别处改 */
export const LinkValue = ({ children, go = true, lamp }: { children?: ReactNode; go?: boolean; /** 前面一盏灯：绿 / 橙 / 灰 */ lamp?: 'ok' | 'warn' | 'idle' }) => (
  <span className="cg-val" data-go={go || undefined}><span data-lamp={lamp}>{lamp && <i aria-hidden className="cg-lamp" data-ok={lamp === 'ok' || undefined} data-warn={lamp === 'warn' || undefined} />}{children}</span>{go && NEXT}</span>
);

/** 几选一，都看得见的那种 */
export const Segmented = <V extends string>({ value, options, onChange, ariaLabel, size }: {
  value: V; options: Array<{ value: V; label: ReactNode; hint?: string; testId?: string }>; onChange: (v: V) => void; ariaLabel: string; size?: 'sm';
}) => {
  const at = options.findIndex((o) => o.value === value);
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="cg-seg" data-size={size} style={{ '--n': options.length, '--at': Math.max(at, 0) } as CSSProperties}>
      {at >= 0 && <i aria-hidden />}
      {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={o.value === value} title={o.hint} data-testid={o.testId} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
};

/** 一排格子，挑一个或几个；选中的那格就是光标的样子 */
export const PickGrid = ({ cols = 2, label, children }: { cols?: number; label: string; children: ReactNode }) => <div className="cg-picks" role="group" aria-label={label} style={{ '--n': cols } as CSSProperties}>{children}</div>;
/** 格子里的英文长词放不下就缩字，不从词中间断开。--n 是一行几格 */
const wholeWord = (label: ReactNode): CSSProperties | undefined => {
  const em = typeof label === 'string' ? Math.max(0, ...(label.match(/[A-Za-z0-9.'’&-]{4,}/g) ?? []).map((w) => wordEm(w))) * 1.06 : 0;
  return em > 0 ? { fontSize: `min(1em, calc(((100vw - 72px - (var(--n) - 1) * 8px) / var(--n) - 16px) / ${em.toFixed(2)}))` } : undefined;
};
export const Pick = ({ on, onPick, label, sub, pic, art, badge, hue, ariaLabel, hint, testId, wide }: {
  on: boolean; onPick: () => void; label?: ReactNode; sub?: ReactNode;
  /** 小图（kit.css 里的 data-pic），art 画在图上；只给 art 就是一个图标 */ pic?: string; art?: ReactNode;
  badge?: ReactNode; hue?: string; ariaLabel?: string; hint?: string; testId?: string; /** 占满一行 */ wide?: boolean;
}) => (
  <button type="button" className="cg-pick" aria-pressed={on} aria-label={ariaLabel} title={hint} data-testid={testId} data-text={(!pic && !art) || undefined} data-wide={wide || undefined} style={hue ? { '--hue': hue } as CSSProperties : undefined} onClick={onPick}>
    {(pic || art) && <i aria-hidden className={pic ? 'cg-pic' : 'cg-art'} data-pic={pic}>{art}</i>}
    {label && <b><span style={wholeWord(label)}>{label}</span></b>}{sub && <small>{sub}</small>}{badge}
  </button>
);

/** 一条条往下排的单选（人格、口吻、风格）：选中的那条是光标的样子，右边可以挂几个小按钮 */
export const ChoiceList = ({ label, children }: { label: string; children: ReactNode }) => <div role="radiogroup" aria-label={label} className="cg-opts">{children}</div>;
export const Choice = ({ id, on, onPick, label, tag, info, desc, art, side, aria, attrs }: {
  id?: string; on: boolean; onPick: () => void; label: ReactNode; tag?: ReactNode; /** 点「!」只看说明，不顺手把它选上 */ info?: ReactNode; desc?: ReactNode; art?: ReactNode; side?: ReactNode; aria?: string; attrs?: Record<`data-${string}`, string | undefined>;
}) => {
  const { mark, said } = useHint(info, label);
  return (
    <>
      <div className="cg-opt" data-setting-row={id} data-on={on || undefined} {...attrs}>
        <i aria-hidden className="cg-bg" />
        <button type="button" role="radio" aria-checked={on} aria-label={aria} onClick={onPick}>{art && <i aria-hidden className="cg-opt-i">{art}</i>}<span><b>{label}{tag && <em>{tag}</em>}</b>{desc && <small>{desc}</small>}</span></button>
        {(side || mark) && <div>{mark}{side}</div>}
      </div>
      {said}
    </>
  );
};
/** 挂在 Choice 右边的小图标键 */
export const IconKey = ({ name, label, onTap }: { name: GlyphName; label: string; onTap: () => void }) => <button type="button" className="cg-key" aria-label={label} title={label} onClick={onTap}><Glyph name={name} size={18} /></button>;

/** 值是一个数：右边那格直接打字 */
export const NumberBox = ({ unit, ...rest }: { unit?: string } & InputHTMLAttributes<HTMLInputElement>) => <span className="cg-num"><input type="number" inputMode="numeric" {...rest} />{unit && <i aria-hidden>{unit}</i>}</span>;

/** 滑条；lo / hi 是红频道两头竖着贴的那两张字条 */
export const Slide = ({ lo = '低', hi = '高', ...rest }: { lo?: string; hi?: string } & Parameters<typeof Range>[0]) => <div className="cg-slide"><em aria-hidden>{lo}</em><Range {...rest} /><em aria-hidden>{hi}</em></div>;

export const Chip = ({ on, onClick, children, ariaLabel, title, glyph, testId }: { on: boolean; onClick: () => void; children: ReactNode; ariaLabel?: string; title?: string; glyph?: GlyphName; testId?: string }) => (
  <button type="button" className="vf-chip vf-sm" aria-pressed={on} aria-label={ariaLabel} title={title} data-testid={testId} onClick={onClick}>
    {glyph ? <span className="inline-flex items-center gap-1.5"><Glyph name={glyph} size={15} />{children}</span> : children}
  </button>
);
export const ChipRow = ({ children, label }: { children: ReactNode; label?: string }) => <div className="vf-chips" role={label ? 'group' : undefined} aria-label={label}>{children}</div>;

/** 一句提醒；warn = 有事要处理。word 换掉前面那个小签 */
export const Note = ({ tone = 'info', word, children, action, testId }: { tone?: 'info' | 'warn'; word?: string; children: ReactNode; action?: ReactNode; testId?: string }) => (
  <div className="cg-note" data-warn={tone === 'warn' || undefined} data-act={!!action || undefined} data-word={copyText(word ?? (tone === 'warn' ? '注意' : '说明'))} data-testid={testId}><span>{wordy(children) ? children : byClause(children)}</span>{action && <div>{action}</div>}</div>
);

/** 一段小字说明 */
export const Say = ({ children, testId }: { children: ReactNode; testId?: string }) => <p className="cg-word" data-testid={testId}>{children}</p>;

export const Btn = ({ children, tone = 'primary', onClick, href, disabled, className = '', ariaLabel, small, testId }: {
  children: ReactNode; tone?: 'primary' | 'soft' | 'danger'; onClick?: () => void; /** 去外面的网页 */ href?: string; disabled?: boolean; className?: string; ariaLabel?: string; small?: boolean; testId?: string;
}) => {
  const look = tone === 'primary' ? `rounded-xl bg-primary font-bold text-white disabled:opacity-50 ${small ? 'min-h-[36px] px-4 py-1.5 text-[13px]' : 'min-h-[44px] px-5 py-2 text-[15px]'}`
    : tone === 'danger' ? `vf-del !mt-0 ${small ? '!min-h-[36px] !w-auto px-4 !text-[13px]' : ''}` : `vf-alt ${small ? 'vf-sm' : ''}`;
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} aria-label={ariaLabel} data-testid={testId} className={`inline-flex items-center justify-center ${look} ${className}`}>{children}</a>;
  return <button type="button" onClick={onClick} disabled={disabled} aria-label={ariaLabel} data-testid={testId} className={`${look} ${className}`}>{children}</button>;
};

/** 输入框 / 下拉的样子在 ui/forms.css，这里只管排版 */
export const inputClass = (extra = '') => `w-full px-4 py-2 text-[15px] ${extra}`;
export const Input = (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} className={inputClass(props.className)} />;
export const Textarea = (props: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea {...props} className={inputClass(`resize-none ${props.className ?? ''}`)} />;
export const Select = (props: SelectHTMLAttributes<HTMLSelectElement>) => <select {...props} />;

// ── 设置中心：宫格、搜索、跳行 ────────────────────────────────────────────────
export interface SectionMeta { id: string; title: string; glyph: GlyphName; desc: string }

/** 方块标题：一行放不下就按比例缩到放得下（窄屏上五个字的标题），最小 14px。只量一次，跟着宽度变 */
const TILE_TITLE_PX = 20;
const FitTitle = ({ children }: { children: ReactNode }) => {
  const ref = useRef<HTMLElement>(null);
  const [px, setPx] = useState(TILE_TITLE_PX);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.fontSize = `${TILE_TITLE_PX}px`;
      const need = el.scrollWidth, room = el.clientWidth;
      // 留 3% 余量：scrollWidth 取整、斜体最后一个字的出头都会多吃一点
      const next = need > room + 0.5 && need > 0 ? Math.max(14, Math.floor(((TILE_TITLE_PX * room) / need) * 0.97 * 10) / 10) : TILE_TITLE_PX;
      el.style.fontSize = `${next}px`;
      setPx(next);
    };
    fit();
    // 展示字体晚到会改字宽：到了再量一次
    let alive = true;
    void document.fonts?.ready.then(() => { if (alive) fit(); });
    if (typeof ResizeObserver === 'undefined') return () => { alive = false; };
    const ro = new ResizeObserver(fit);
    ro.observe(el.parentElement ?? el);
    return () => { alive = false; ro.disconnect(); };
  }, [children]);
  return <b ref={ref} data-tile-title className="block min-w-0 flex-1 overflow-hidden whitespace-nowrap leading-tight" style={{ fontSize: px }}>{children}</b>;
};

/** 一行小字按「·」断开：一句要么整句在这一行，要么整句到下一行，不从中间拆 */
const Phrases = ({ text }: { text: string }) => { const at = text.split(' · '); return <>{at.map((x, i) => <Fragment key={i}>{i > 0 && ' '}<span>{x}{i < at.length - 1 && ' ·'}</span></Fragment>)}</>; };
export const HubTile = ({ section, summary, status, index, onOpen }: { section: SectionMeta; summary: string; status?: 'ok' | 'warn' | 'off'; index: number; onOpen: () => void }) => (
  <button type="button" className="cg-tile" data-settings-tile={section.id} style={{ '--i': index } as CSSProperties} onClick={onOpen}>
    <i aria-hidden className="cg-bg" />
    <span><i aria-hidden className="cg-ico"><Glyph name={section.glyph} /></i><FitTitle>{section.title}</FitTitle></span>
    <small><Phrases text={summary} /></small>
    {status && status !== 'off' && <i aria-hidden className="cg-dot" data-ok={status === 'ok' || undefined} data-warn={status === 'warn' || undefined} />}
  </button>
);

export interface SearchHit { sectionId: string; rowId?: string; label: string; sectionTitle: string }
export const SearchBox = ({ value, onChange, hits, onPick, placeholder = '搜索设置项，比如「夜间」「音量」「人格」' }: {
  value: string; onChange: (v: string) => void; hits: SearchHit[]; onPick: (h: SearchHit) => void; placeholder?: string;
}) => {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="cg-find">
      <label>
        <Glyph name="search" size={19} />
        <input ref={ref} type="search" data-plain="1" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label="搜索设置项" />
        {value && <button type="button" aria-label="清空搜索" onClick={() => { onChange(''); ref.current?.focus(); }}><Mark name="cross" size={12} /></button>}
      </label>
      {value.trim() && (
        <ul className="cg-hits" data-settings-search-results>
          {hits.length === 0 && <li data-none>没有这一项</li>}
          {hits.map((h) => (
            <li key={`${h.sectionId}:${h.rowId ?? ''}:${h.label}`}><button type="button" onClick={() => onPick(h)}><b>{h.label}</b><small>{h.sectionTitle}</small></button></li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** 滚到那一行、光标落上去。自己画的组件没有行 id，就按 aria-label 找 */
export const useJumpToRow = () => useCallback((id: string | undefined, delay = 420) => {
  if (!id) return;
  window.setTimeout(() => {
    const el = document.querySelector<HTMLElement>(`[data-setting-row="${id}"]`) ?? document.querySelector<HTMLElement>(`[aria-label="${id}"]`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    pointAt(el);
  }, delay);
}, []);

/** 现在在哪一版设置里：竖排的分区自己有「收起」，设置中心的有「返回」 */
export const HubContext = createContext(false);
export const useInHub = () => useContext(HubContext);
