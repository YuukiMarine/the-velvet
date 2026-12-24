/**
 * parts — 记账零件（第 38 批 s）：分段 / 类别 / 小标签 / 小块 / 按钮 / 字段 / 提示 / 勾选行。
 *
 * 只管结构和可访问性；颜色和形状在 ledger-ui.css 里按皮肤换（那张变量表），组件里不写「这是哪张皮」。
 * 用它们的地方外面要套一层 .lk（变量挂在那一层上）。
 */
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { narrow } from '@/components/cheer/fit';
import './ledger-ui.css';
import './rows.css';
import './stats.css';
import { CATEGORY_KEYS, catMeta, fitSize, fmtMoney, fmtSigned, roundMoney } from '@/utils/ledgerFormat';
import type { LedgerExpenseType } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { LkIcon, categoryIcon, type LkIconName } from './icons';

export const cx = (...c: Array<string | false | null | undefined>): string => c.filter(Boolean).join(' ');

// ── 分段切换 ─────────────────────────────────────────────────
export function LkSeg<K extends string>({ items, value, onChange, label, wide, className }: {
  items: ReadonlyArray<{ key: K; label: string; icon?: LkIconName }>;
  value: K;
  onChange: (key: K) => void;
  /** 读屏用：这一组在选什么 */
  label: string;
  /** 平分一整行 */
  wide?: boolean;
  className?: string;
}) {
  return (
    <div className={cx('lk-seg', wide && 'wide', className)} role="group" aria-label={label}>
      {items.map(it => (
        <button key={it.key} type="button" className="lk-s" aria-pressed={it.key === value} onClick={() => onChange(it.key)}>{it.icon && <LkIcon name={it.icon} size={17} />}{it.label}</button>
      ))}
    </div>
  );
}

// ── 类别：七个线条图标一行 ───────────────────────────────────
export function LkCategories({ value, onChange }: { value: LedgerExpenseType; onChange: (t: LedgerExpenseType) => void }) {
  return (
    <div className="lk-cats" role="group" aria-label="类别">
      {CATEGORY_KEYS.map(t => (
        <button key={t} type="button" className="lk-cat" aria-pressed={t === value} onClick={() => onChange(t)}>
          <span className="lk-tile lk-s"><LkIcon name={categoryIcon(t)} size={22} /><i aria-hidden /></span>
          {catMeta(t).label}
        </button>
      ))}
    </div>
  );
}

// ── 小标签一排：单选，再点一下选中的那个 = 不选；最后可以现加一个 ──
export function LkChips({ options, value, onChange, onAdd, addLabel = '自定义', addPlaceholder = '名字', addMax = 8, onTyping, label, scroll, big, required }: {
  options: readonly string[];
  value: string;
  onChange: (v: string) => void;
  /** 有它才出现「＋」；新加的会直接选中 */
  onAdd?: (v: string) => void;
  addLabel?: string;
  addPlaceholder?: string;
  addMax?: number;
  /** 正在「＋」里打、还没点对勾的字：表单直接保存时也算数（不然用户以为写进去了） */
  onTyping?: (text: string) => void;
  label: string;
  /** 排不下时横着滑，不折行 */
  scroll?: boolean;
  big?: boolean;
  /** 不许取消选中 */
  required?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const row = useRef<HTMLDivElement>(null);
  const type = (v: string) => { setText(v); onTyping?.(v.trim()); };
  const close = () => { setAdding(false); type(''); };
  const commit = () => {
    const v = text.trim();
    if (v) { if (!options.includes(v)) onAdd?.(v); onChange(v); }
    close();
  };
  // 横滑的那排：选中的如果在屏幕外，挪进来（改旧账时常见）
  useEffect(() => {
    const box = row.current;
    if (!scroll || !box || !value) return;
    const el = box.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!el) return;
    const left = el.offsetLeft - box.offsetLeft;
    if (left < box.scrollLeft || left + el.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = Math.max(0, left - 24);
  }, [scroll, value]);

  return (
    <div ref={row} className={cx('lk-chips', scroll && 'scroll')} role="group" aria-label={label}>
      {options.map(o => (
        <button key={o} type="button" className={cx('lk-chip lk-s', big && 'big')} aria-pressed={o === value} onClick={() => onChange(o === value && !required ? '' : o)}>{o}</button>
      ))}
      {onAdd && (adding ? (
        <span className="lk-chip lk-s typing">
          <input
            data-plain autoFocus value={text} maxLength={addMax} placeholder={addPlaceholder} aria-label={addLabel} enterKeyHint="done"
            onChange={e => type(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); commit(); }
              if (e.key === 'Escape') { e.stopPropagation(); close(); }
            }}
            onBlur={() => { if (!text.trim()) close(); }}
          />
          <button type="button" aria-label={`加上「${text.trim() || addPlaceholder}」`} onClick={commit}><LkIcon name="check" size={18} sw={2.4} /></button>
        </span>
      ) : (
        <button type="button" className={cx('lk-chip lk-s add', big && 'big')} onClick={() => setAdding(true)}><LkIcon name="plus" size={14} sw={2.2} />{addLabel}</button>
      ))}
    </div>
  );
}

// ── 账户 / 日期 / 退款 那种带图标的小块 ───────────────────────
export function LkMeta({ icon, text, dim, chevron = true, pressed, need, ...rest }: {
  icon: LkIconName;
  text: string;
  /** 跟在后面的浅色字（尾号、12/21） */
  dim?: string;
  /** 点开一张面板的带小箭头；开关型的不带 */
  chevron?: boolean;
  /** 开关型：现在是不是开着 */
  pressed?: boolean;
  /** 还没填、但必须填 */
  need?: boolean;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return (
    <button type="button" className={cx('lk-meta lk-s', need && 'need')} aria-pressed={pressed} aria-haspopup={chevron ? 'dialog' : undefined} {...rest}>
      <LkIcon name={icon} size={18} />
      <span className="lk-cut">{text}</span>
      {dim && <span className="dim lk-tn">{dim}</span>}
      {chevron && <LkIcon name="down" size={14} sw={2.2} className="chev" />}
    </button>
  );
}

// ── 按钮 ─────────────────────────────────────────────────────
export function LkBtn({ tone = 'sec', size, main, icon, children, className, ...rest }: {
  tone?: 'pri' | 'sec' | 'dng';
  size?: 'sm' | 'xs';
  /** 在 .lk-btns 里占大头 */
  main?: boolean;
  icon?: LkIconName;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={cx('lk-btn lk-s', tone !== 'sec' && tone, size, main && 'main', className)} {...rest}>
      {icon && <LkIcon name={icon} size={18} sw={2} />}
      {children}
    </button>
  );
}

// ── 字段：上面一行小字，下面一个输入块 ────────────────────────
export function LkField({ label, pre, suf, size, num, hint, on, className, children, ...input }: {
  label?: ReactNode;
  pre?: ReactNode;
  suf?: ReactNode;
  size?: 'sm' | 'big';
  /** 数字：等宽 + 数字键盘 */
  num?: boolean;
  hint?: ReactNode;
  on?: boolean;
  className?: string;
  /** 自己放内容（选择类的字段）；不传就是一个输入框 */
  children?: ReactNode;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'children'>) {
  const body = (
    <span className={cx('lk-field lk-s', size, num && 'num', on && 'on')}>
      {pre != null && <span className="pre">{pre}</span>}
      {children ?? <input data-plain {...(num ? { inputMode: 'decimal' as const, autoComplete: 'off' } : {})} {...input} />}
      {suf != null && <span className="suf">{suf}</span>}
    </span>
  );
  return (
    <div className={cx('lk-fld', className)}>
      {children != null || label == null ? <>{label != null && <span className="lk-lbl">{label}</span>}{body}</> : <label className="lk-fld"><span className="lk-lbl">{label}</span>{body}</label>}
      {hint != null && <span className="lk-fine">{hint}</span>}
    </div>
  );
}

/** 点开再选的字段：一个输入块的样子，右边带小箭头 */
export function LkPick({ text, empty, icon, ...rest }: {
  text: string;
  /** 还没选时写什么 */
  empty: string;
  icon?: LkIconName;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return (
    <button type="button" className="lk-field lk-s lk-pick" aria-haspopup="dialog" {...rest}>
      {icon && <LkIcon name={icon} size={18} />}
      <span className={cx('lk-cut grow', !text && 'empty')}>{text || empty}</span>
      <LkIcon name="down" size={15} sw={2.2} />
    </button>
  );
}

// ── 浅底提示 ─────────────────────────────────────────────────
const HINT_ICON = { info: 'info', good: 'okc', warn: 'alert', bad: 'alert' } as const;
export function LkHint({ tone = 'info', icon, children, className, ...rest }: {
  tone?: 'info' | 'good' | 'warn' | 'bad';
  icon?: LkIconName;
  children: ReactNode;
  className?: string;
  role?: string;
  'data-testid'?: string;
}) {
  return (
    <div className={cx('lk-hint lk-s', tone !== 'info' && tone, className)} {...rest}>
      <LkIcon name={icon ?? HINT_ICON[tone]} size={17} />
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}

// ── 图标小方块（流水 / 账户） ─────────────────────────────────
export function LkIc({ name, tone, sm, on, className }: { name: LkIconName; tone?: string; sm?: boolean; on?: boolean; className?: string }) {
  return <span className={cx('lk-ic lk-s', sm && 'sm', on && 'on', tone && `lk-k-${tone}`, className)}><LkIcon name={name} size={sm ? 18 : 21} /></span>;
}

// ── 一组行：抬头（名字、小字）+ 单子 + 小计 ─────────────────
export function LkGroup({ name, note, sums, i = 0, label, className, children }: {
  name?: ReactNode; note?: ReactNode;
  /** 小计：红频道写在单子最底下，别的在抬头右边 */
  sums?: ReactNode;
  /** 第几组：前几组依次进场 */
  i?: number; label?: string; className?: string; children: ReactNode;
}) {
  return (
    <motion.section
      aria-label={label} className={cx('lk-group', className)}
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.03 + Math.min(i, 5) * 0.045, type: 'spring', stiffness: 380, damping: 30 }}
    >
      {name && <div className="lk-dayhead"><b className="lk-tn">{name}</b>{note && <span>{note}</span>}</div>}
      <div className="lk-rows">{children}</div>
      {sums && <p className="lk-sums lk-tn">{sums}</p>}
    </motion.section>
  );
}

/** 一期的三个数：支出 / 收入 / 结余 */
export function LkSums({ $, spent, earned }: { $: string; spent: number; earned: number }) {
  const left = roundMoney(earned - spent), cell = (label: ReactNode, text: string, bad = false) => (
    <div><dt>{label}</dt><dd className={cx('lk-tn', bad && 'bad')} style={{ fontSize: narrow(fitSize(text, 104, 20)) }}>{text}</dd></div>
  );
  return (
    <dl className="lst-sums">
      {cell(<>支出</>, `${$}${fmtMoney(spent)}`)}{cell(<>收入</>, `${$}${fmtMoney(earned)}`)}{cell(<>结余</>, fmtSigned(left, $), left < 0)}
    </dl>
  );
}

// ── 勾选行 / 开关行 ──────────────────────────────────────────
export function LkCheckRow({ checked, onChange, label, sub, className }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <button type="button" className={cx('lk-row', className)} aria-pressed={checked} onClick={() => onChange(!checked)}>
      <span className="lk-check lk-s"><LkIcon name="check" size={15} sw={3} /></span>
      <span className="grow">
        <span className="block text-[13.5px] font-bold">{label}</span>
        {sub && <span className="lk-fine block">{sub}</span>}
      </span>
    </button>
  );
}
export function LkSwitchRow({ checked, onChange, label, sub, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; sub?: ReactNode; disabled?: boolean }) {
  return (
    <div className="lk-row">
      <span className="grow">
        <span className="block text-[14px] font-bold">{label}</span>
        {sub && <span className="lk-fine block">{sub}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} className="lk-switch lk-s" onClick={() => onChange(!checked)}><i aria-hidden /></button>
    </div>
  );
}

/** 进度条：0–1（超过 1 画满） */
export function LkBar({ value, tone, className }: { value: number; tone?: 'warn' | 'bad'; className?: string }) {
  const v = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return <div className={cx('lk-bar', tone, className)}><i style={{ transform: `scaleX(${v})` }} /></div>;
}
/** 翻月、翻期的那颗键。黄频道照 P4R 物品栏两头换类的箭头画：黑的压着橙的，里头再点一颗小三角 */
export function LkTurn({ way, label, onTap, disabled }: { way: -1 | 1; label: string; onTap: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="nav lk-s" data-way={way} aria-label={label} disabled={disabled} onClick={onTap}>
      {useUiChannel() === 'p4'
        ? <svg aria-hidden className="lk-arrow" viewBox="0 0 30 42"><path d="M7 0L30 19L11 42L10 33L20 20.5L8 11Z" /><path d="M2 2L24 20L7 41L7 31L14 21L2 11.5Z" /><path d="M0 14L8 21L1 28Z" /></svg>
        : <LkIcon name={way < 0 ? 'left' : 'right'} size={19} sw={2.2} />}
    </button>
  );
}

