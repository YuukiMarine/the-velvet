/**
 * 表单弹窗里到处要用的小件。样子按频道换（parts.css），写表单的人只管内容。
 *   Field 字段（标签 + 控件 + 说明）  Chips 单选 / 多选的小格子  CheckRow 勾选行  FormError 报错条
 *   SheetActions 底部那排按钮  AltButton 正文里的次要按钮  DangerButton 删除这一条  .vf-group 把几项归成一组的底板
 *   WhenInput 日子和几点  Lines 能增减的几行字  AddLine 写一句就加进去  Fold 收起来的一段（更多设置）  Meter 做到哪了的大字牌
 *   PageNote 直接摆在页面上的一条提示
 *   Shots 一排小图（点开看、拿掉、再添一张）
 *   Entry 一条记录（小章 + 一句话 + 小字 + 右边的小按键）  Ladder 一级一级的梯子（走过的、现在、还没到）
 */
import { useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { CrossIcon } from '@/components/icons';
import { useHint } from '@/components/settings/InfoHint';
import { t, copyText } from '@/i18n/core';
import { Mark } from '@/ui/Mark';
import { boardProps, useUiChannel } from '@/ui/useUiChannel';
import './parts.css';

/** 一个字段。控件放在 children 里；不止一个控件（步进器、一排选项）时传 group，外层就不用 <label> 包，免得点空白处误触第一个；row = 标签在左、控件在右 */
export const Field = ({ label, info, hint, group = false, row = false, className = '', children }: { /** 占位字已经说清楚的就不写，控件自己带 aria-label */ label?: ReactNode; /** 收在标题旁的「!」里，点开才看得见 */ info?: ReactNode; hint?: ReactNode; group?: boolean; row?: boolean; className?: string; children: ReactNode }) => {
  // 带「!」的不能用 <label> 包：浏览器会把里面第一个按钮当成它管的控件。控件自己写 aria-label
  const { mark, said } = useHint(info, label), plain = group || !!info, Tag = plain ? 'div' : 'label';
  return (
    <Tag className={`vf ${row ? 'vf-row' : ''} ${className}`} role={plain ? 'group' : undefined} aria-label={plain && typeof label === 'string' ? label : undefined}>
      {label && <span className="vf-l">{label}{mark}</span>}
      {said}
      {children}
      {hint && <small className="vf-h">{hint}</small>}
    </Tag>
  );
};

/** 一排小图：点开看，右上角拿掉，最后一格是「再添一张」。big = 三张占满一行 */
export const Shots = ({ pics, big = false, onOpen, onDrop, add, attrs }: {
  pics: Array<{ id: string; src: string }>; big?: boolean; onOpen?: (index: number) => void; onDrop?: (index: number) => void;
  add?: { label: ReactNode; aria?: string; busy?: boolean; onTap: () => void }; attrs?: Record<string, string>;
}) => (
  <ul className="vf-shots" data-big={big || undefined} {...attrs}>
    {pics.map((x, i) => (
      <li key={x.id}>
        {onOpen
          ? <button type="button" data-plain className="vf-shot" onClick={() => onOpen(i)} aria-label={t('dialog.shot', { n: i + 1 })}><img src={x.src} alt="" draggable={false} loading="lazy" /></button>
          : <span className="vf-shot"><img src={x.src} alt="" draggable={false} loading="lazy" /></span>}
        {onDrop && <button type="button" data-plain className="vf-shot-x" aria-label="移除这张图" onClick={() => onDrop(i)}><i><CrossIcon /></i></button>}
      </li>
    ))}
    {add && <li><button type="button" data-plain className="vf-shot vf-shot-add" disabled={add.busy} aria-label={add.aria} onClick={add.onTap}><svg viewBox="0 0 24 24" aria-hidden><path d="M12 4v16M4 12h16" /></svg><small>{add.label}</small></button></li>}
  </ul>
);

/** 底部按钮一直看得见，结果却写在正文末尾：表单长的时候自己滚进来，不然像点了没反应 */
const useReveal = (children: ReactNode) => {
  const ref = useRef<HTMLParagraphElement>(null);
  const text = typeof children === 'string' ? children : !!children;
  useEffect(() => { if (text) ref.current?.scrollIntoView({ block: 'nearest' }); }, [text]);
  return ref;
};
/** 一段的开头：段名、可选的小标、右边一句小字 */
export const PartHead = ({ label, note, children }: { label: ReactNode; note?: ReactNode; children?: ReactNode }) => (
  <header className="vf-part"><h4 className="vf-l">{label}</h4>{children}{note != null && <small>{note}</small>}</header>
);

/** 没成：报错条 */
export const FormError = ({ children }: { children?: ReactNode }) => {
  const ref = useReveal(children);
  return children ? <p ref={ref} role="alert" className="vf-err">{typeof children === 'string' ? copyText(children) : children}</p> : null;
};
/** 一句回话，不抢眼：成了打勾，只是说明一下的（info）打叹号 */
export const FormNote = ({ info = false, children }: { info?: boolean; children?: ReactNode }) => {
  const ref = useReveal(children);
  return children ? <p ref={ref} role="status" className="vf-note" data-info={info || undefined}>{typeof children === 'string' ? copyText(children) : children}</p> : null;
};
/** 同一个地方会说三种话：成了、说明一下、没成。别拿一个字符串全塞进 FormNote，报错前面会打出一个勾 */
export interface Told { kind: 'ok' | 'info' | 'bad'; text: string }
export const FormTold = ({ told }: { told: Told | null }) => (!told ? null : told.kind === 'bad' ? <FormError>{told.text}</FormError> : <FormNote info={told.kind === 'info'}>{told.text}</FormNote>);

/** 放进 SheetModal 的 footer：左取消、右主操作 */
export const SheetActions = ({ ok, onOk, onCancel, cancel, busy = false, disabled = false, danger = false }: {
  ok: ReactNode; onOk: () => void; onCancel?: () => void; cancel?: ReactNode; busy?: boolean; disabled?: boolean; danger?: boolean;
}) => (
  <div className="vf-acts flex gap-3">
    {onCancel && <button type="button" onClick={onCancel} disabled={busy} className="flex-1 rounded-xl bg-gray-100 disabled:opacity-50 dark:bg-gray-800">{cancel ?? t('dialog.cancel')}</button>}
    <button type="button" onClick={onOk} disabled={busy || disabled} aria-busy={busy || undefined} className={`flex-1 rounded-xl text-white disabled:opacity-50 ${danger ? 'bg-red-500' : 'bg-primary'}`}>{ok}</button>
  </div>
);

/** 勾选行：一个勾 + 一句话 + 一行说明，整行都能点 */
export const CheckRow = ({ checked, onChange, title, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: ReactNode; hint?: ReactNode; disabled?: boolean }) => (
  <label className="vf-check" data-on={checked || undefined}>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <span><b>{title}</b>{hint && <small>{hint}</small>}</span>
  </label>
);

export interface ChipItem<T> { value: T; label: ReactNode; /** label 是图形时给读屏的名字 */ aria?: string; disabled?: boolean; /** 测试钩子之类的 data-* */ attrs?: Record<`data-${string}`, string> }
/** 一排小格子：单选传一个值，多选传数组。cols = 平分成几列；big = 每格里有好几行字（模式卡）；pics = 每格是一张小图，名字写在底下 */
export const Chips = <T extends string | number>({ items, value, onPick, label, cols, big = false, pics = false, className = '' }: {
  items: ChipItem<T>[]; value: T | T[]; onPick: (v: T) => void; label: string; cols?: number; big?: boolean; pics?: boolean; className?: string;
}) => (
  <div role="group" aria-label={label} className={`vf-chips ${big ? 'vf-big' : ''} ${pics ? 'vf-pics' : ''} ${className}`} style={cols ? { display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}>
    {items.map((it) => (
      <button key={it.value} type="button" className="vf-chip" {...it.attrs} disabled={it.disabled} aria-label={it.aria} aria-pressed={Array.isArray(value) ? value.includes(it.value) : value === it.value} onClick={() => onPick(it.value)}>{it.label}</button>
    ))}
  </div>
);

/** 正文里的次要按钮（主按钮直接写 .bg-primary） */
export const AltButton = ({ className = '', type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) => <button type={type} {...rest} className={`vf-alt ${className}`} />;

/** 表单末尾的「删除这一条」 */
export const DangerButton = ({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="vf-del">{children}</button>
);

/** 日子（可以再加几点）：空着就是没定，后面的叉清掉 */
export const WhenInput = ({ date, onDate, time, onTime, min, max, id, label }: {
  date: string; onDate: (v: string) => void; time?: string; /** 给了才能填几点 */ onTime?: (v: string) => void; min?: string; max?: string; id?: string; /** 读屏用；外面套了 Field 就不用给 */ label?: string;
}) => (
  <div className="vf-when" data-n={!date ? 1 : onTime ? 3 : 2}>
    <input id={id} type="date" aria-label={label} value={date} min={min} max={max} onChange={(e) => onDate(e.target.value)} />
    {date && onTime && <input type="time" aria-label="几点" value={time ?? ''} onChange={(e) => onTime(e.target.value)} />}
    {date && <button type="button" data-plain className="vf-x" aria-label="清掉日期" onClick={() => onDate('')}><CrossIcon /></button>}
  </div>
);

export interface LineItem { key: string | number; text: string; /** 做完了：画勾，不能再改 */ done?: boolean; /** 名字后面的小字（AI 拆的） */ mark?: string }
/** 能增减的几行字（拆好的小步）：前面写着第几步 */
export const Lines = ({ items, onText, onRemove, placeholder, name }: { items: LineItem[]; onText: (i: number, v: string) => void; onRemove: (i: number) => void; placeholder?: string; /** 每行叫什么，读屏用：小步 */ name: string }) => (
  <ol className="vf-lines">
    {items.map((it, i) => (
      <li key={it.key} data-done={it.done || undefined}>
        <i aria-hidden>{it.done ? <svg viewBox="0 0 14 12"><path d="M1 6.400 5 10.400 13 1.600" fill="none" stroke="currentColor" strokeWidth="2.800" /></svg> : i + 1}</i>
        {it.done ? <span>{it.text}</span> : <input value={it.text} aria-label={`${name} ${i + 1}`} onChange={(e) => onText(i, e.target.value)} placeholder={placeholder} className="w-full" />}
        {it.mark && <small>{it.mark}</small>}
        {!it.done && <button type="button" data-plain className="vf-x" aria-label={`删掉${name} ${i + 1}`} onClick={() => onRemove(i)}><CrossIcon /></button>}
      </li>
    ))}
  </ol>
);

/** 收起来的一段（更多设置）。note = 收着的时候也看得到的一句，比如「已改 3 项」 */
export const Fold = ({ title, note, open, onToggle, children }: { title: ReactNode; note?: ReactNode; open: boolean; onToggle: () => void; children: ReactNode }) => (
  <div className="vf-fold" data-open={open || undefined}>
    <button type="button" aria-expanded={open} onClick={onToggle}><b>{title}</b>{note && <small>{note}</small>}<i aria-hidden /></button>
    {open && <div>{children}</div>}
  </div>
);

/** 写一句，点一下就加进上面的清单；回车也算 */
export const AddLine = ({ label, placeholder, ok, onAdd }: { /** 读屏用 */ label: string; placeholder?: string; ok: ReactNode; onAdd: (text: string) => void }) => {
  const [text, setText] = useState('');
  const add = () => { const x = text.trim(); if (x) { setText(''); onAdd(x); } };
  return (
    <div className="vf-add">
      <input value={text} aria-label={label} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) add(); }} className="w-full" />
      <button type="button" onClick={add} disabled={!text.trim()} className="rounded-xl bg-primary font-bold text-white disabled:opacity-50">{ok}</button>
    </div>
  );
};

/** 做到哪了：左边大数字，右边几行说明，底下一条进度。ratio 0～1；数字写不出来（还没评过）就给问号 */
export const Meter = ({ big, small, ratio, tags, children }: { big: ReactNode; small?: ReactNode; ratio: number; tags?: ReactNode; children?: ReactNode }) => (
  <div className="vf-meter" style={{ '--p': Math.max(0, Math.min(1, ratio)) } as CSSProperties}>
    <span className="vf-num"><b>{big}</b>{small && <i>{small}</i>}</span>
    <div className="vf-say">{tags && <p className="vf-tags">{tags}</p>}{children}</div>
    <span aria-hidden className="vf-bar"><i /></span>
  </div>
);
/** 大字牌、条目上的小标 */
export const MiniTag = ({ hot = false, children }: { hot?: boolean; children: ReactNode }) => <span className="vf-tag" data-hot={hot || undefined}>{children}</span>;

/**
 * 一条记录：左边一枚小章，中间一句话、小字和别的，右边小按键。gone = 作废了，划掉变淡。
 * 给了 onTap 整条就是一颗键（几选一的单子：on = 现在是这个），给了 href 就是一条外链；这两种右边只放字和图形，不能再放键
 */
export const Entry = ({ face, wide = false, text, note, side, gone = false, fresh = false, on, onTap, href, attrs, children }: {
  face?: ReactNode; /** 小章里有两行字（日子） */ wide?: boolean; text?: ReactNode; note?: ReactNode; side?: ReactNode; gone?: boolean; fresh?: boolean; on?: boolean; onTap?: () => void; href?: string; attrs?: Record<`data-${string}`, string | undefined>; children?: ReactNode;
}) => {
  const shared = { className: 'vf-msg vf-entry', 'data-gone': gone || undefined, 'data-new': fresh || undefined, 'data-on': on || undefined, ...attrs };
  const body = (
    <>
      {face && <span className="vf-face" data-wide={wide || undefined}>{face}</span>}
      <div>{text && <p>{text}</p>}{note && <small>{note}</small>}{children}</div>
      {side && <div>{side}</div>}
    </>
  );
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" {...shared}>{body}</a>;
  return onTap ? <button type="button" aria-pressed={on} onClick={onTap} {...shared}>{body}</button> : <div {...shared}>{body}</div>;
};
/** 一级一级的梯子：no 是第几级，side 写「现在」或者还差多少 */
export interface Rung { key: string | number; no: ReactNode; text: ReactNode; side?: ReactNode; state: 'past' | 'now' | 'next' }
export const Ladder = ({ rungs }: { rungs: Rung[] }) => (
  <ol className="vf-rungs">{rungs.map((r) => <li key={r.key} data-s={r.state} aria-current={r.state === 'now' ? 'step' : undefined}><i>{r.no}</i><b>{r.text}</b>{r.side && <small>{r.side}</small>}</li>)}</ol>
);
/** 条目、字段右边的小图标键 */
export const TinyKey = ({ label, on, onTap, children }: { label: string; on?: boolean; onTap: () => void; children: ReactNode }) => <button type="button" data-plain className="vf-x vf-tiny" aria-label={label} title={label} aria-pressed={on} onClick={onTap}>{children}</button>;

/** 不在弹层里、直接摆在页面上的一条提示：一句话，下面可以有一行小字（<small>），右边可以有一颗键 */
export const PageNote = ({ children, action }: { children: ReactNode; action?: ReactNode }) => (
  <div role="status" {...boardProps(useUiChannel(), 'vf-pn')}>
    <div className="vf-msg"><span className="vf-face"><Mark name="warn" size={20} /></span><p>{children}</p>{action}</div>
  </div>
);
