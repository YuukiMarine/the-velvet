/**
 * 确认窗的四种画法。行为全在 ConfirmDialog 里，这里只管长相和动作。
 *
 * 对照的画面（形状、颜色、时序都是照着重画的，没有用原作素材）：
 *   P3R  选择窗：海军蓝五边形，左后方错出一块亮蓝；斜着进来、一拍放平，白条最后才亮
 *   P4R  确认窗：黄色铺在一个大圆洞外面，圆边是黄 / 红 / 白三道；深灰斜签，橙色大字垫底，白斜字黑描边
 *   P5   对话框：黑四边形粗白框、闪电尾巴、斜贴的名牌；选项是切角黑条，点中的那条变红
 * 竖屏上的排法：说明在上、选项在下，整块压在拇指够得到的下半屏；每条选项整行都能点。
 */
import { useEffect, useRef, type ReactNode, type MutableRefObject, type RefObject } from 'react';
import { motion, useIsPresent } from 'motion/react';
import { TAP, springSoft } from '@/utils/motion';
import { useBoldness } from '@/utils/boldness';
import type { KeyboardInset } from '@/utils/useKeyboardInset';
import { useUiChannel } from '@/ui/useUiChannel';
import { P4Sparkle } from '@/ui/p4Kit';
import { t } from '@/i18n/core';
import { useChoice, type DialogOption } from './choice';
import { drawRing } from './ring';
import { Mark, type MarkName } from '@/ui/Mark';
import { Plate } from './Plate';
import './confirm.css';

export interface ConfirmViewProps {
  boxRef: MutableRefObject<HTMLDivElement | null>;
  titleId: string;
  descId: string;
  title: string;
  description?: string;
  children?: ReactNode;
  icon?: MarkName;
  tone: 'default' | 'danger' | 'warning';
  options: DialogOption[];
  busy: boolean;
  kb: KeyboardInset | null;
  onDismiss: () => void;
  className: string;
}

const Busy = () => <span aria-hidden className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent opacity-80" />;

/** 遮罩 + 可读屏的外框：四种画法共用 */
const Frame = ({ v, name, children, boxClass, behind }: { v: ConfirmViewProps; name: string; children: ReactNode; boxClass: string; behind?: ReactNode }) => {
  const here = useIsPresent();
  const bold = useBoldness();
  return (
    <motion.div
      // 三个频道的窗都是整块实着出来的，只有底下的遮罩淡入（confirm.css 的 vd-veil）
      initial={{ opacity: bold && name !== 'c0' ? 1 : 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { delay: bold ? 0.1 : 0, duration: 0.12 } }} transition={{ duration: 0.1 }}
      className={`vd ${name} ${name === 'c3' ? 'p3-sea dark' : ''} ${v.className}`} data-form={name === 'c0' ? 'plain' : `p${name[1]}`} data-tone={v.tone}
      data-out={here ? undefined : ''} data-still={bold ? undefined : ''}
      onClick={() => { if (!v.busy) v.onDismiss(); }}
      style={v.kb ? { top: v.kb.top, paddingBottom: v.kb.inset + 12 } : undefined}
    >
      {behind}
      <div
        ref={v.boxRef} role="alertdialog" aria-modal="true" aria-labelledby={v.titleId} aria-describedby={v.description ? v.descId : undefined} aria-busy={v.busy || undefined}
        className={boxClass} onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </motion.div>
  );
};

/* ── P3R ─────────────────────────────────────────────────── */
/** 选项那一块单独成件：确认窗里用，聊天里让人选一句（Choices）也用 */
type OptsProps = Pick<ConfirmViewProps, 'options'> & { busy?: boolean; /** 一开始亮哪条，不给就亮主操作 */ first?: number };
const OptsP3 = ({ options, busy = false, first }: OptsProps) => {
  const c = useChoice(options, first);
  return (
    <div className="c3-pick" onKeyDown={c.onKeyDown}>
      <i className="c3-back" /><i className="c3-face" />
      {options.map((o, i) => (
        <button key={i} {...c.bind(i)} disabled={busy} className="c3-opt">{busy && o.kind !== 'cancel' && <Busy />}<span>{o.label}</span></button>
      ))}
    </div>
  );
};
export const ConfirmP3 = (v: ConfirmViewProps) => {
  return (
    <Frame v={v} name="c3" boxClass="c3-box">
      <div className="c3-msg">
        <i className="c3-back" /><i className="c3-face" />
        <h2 id={v.titleId} className="c3-title">{v.icon && <Mark inline name={v.icon} className="c3-icon" />}{v.title}</h2>
        <small aria-hidden className="c3-tag">{t(v.tone === 'default' ? 'dialog.check' : 'dialog.caution')}</small>
        {v.description && <p id={v.descId} className="c3-text">{v.description}</p>}
        {v.children && <div className="c3-extra">{v.children}</div>}
      </div>
      <OptsP3 options={v.options} busy={v.busy} />
    </Frame>
  );
};

/* ── P4R ─────────────────────────────────────────────────── */
const Ring = ({ box, still }: { box: RefObject<HTMLDivElement | null>; still: boolean }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  // 用 useEffect：画布排在内容块前面，layout 阶段内容块的 ref 还没挂上
  useEffect(() => {
    const cv = ref.current, el = box.current, ctx = cv?.getContext('2d');
    if (!cv || !el || !ctx) return;
    let raf = 0, k = still ? 1 : 0;
    const paint = () => {
      const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(window.devicePixelRatio || 1, 2);
      if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      drawRing(ctx, w, h, el.offsetTop, k, getComputedStyle(cv));
    };
    paint();
    if (!still) {
      const t0 = performance.now();
      const step = (now: number) => { k = Math.min(1, (now - t0) / 360); paint(); if (k < 1) raf = requestAnimationFrame(step); };
      raf = requestAnimationFrame(step);
    }
    const ro = new ResizeObserver(() => { if (k === 1) paint(); });
    ro.observe(el); ro.observe(cv);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [box, still]);
  return <canvas ref={ref} aria-hidden className="c4-ring" />;
};
const KEY: Record<DialogOption['kind'], string> = { cancel: 'M7 7 17 17M17 7 7 17', plain: 'M12 6.6a5.4 5.4 0 1 0 0 10.8 5.4 5.4 0 1 0 0-10.8', primary: 'M6.4 12.6 10.4 16.6 17.8 8', danger: 'M12 6v7.4M12 17.2v.2' };
const OptsP4 = ({ options, busy = false, first }: OptsProps) => {
  const c = useChoice(options, first);
  return (
    <div className="c4-opts" onKeyDown={c.onKeyDown}>
      {options.map((o, i) => (
        <button key={i} {...c.bind(i)} disabled={busy} className="c4-opt">
          <svg aria-hidden viewBox="0 0 24 24" className="c4-key"><circle cx="12" cy="12" r="11.4" className="c4-key0" /><circle cx="12" cy="12" r="9.6" className="c4-key1" /><path d={KEY[o.kind]} /></svg>
          <span data-t={o.label}>{o.label}</span>{busy && o.kind !== 'cancel' && <Busy />}
        </button>
      ))}
    </div>
  );
};
export const ConfirmP4 = (v: ConfirmViewProps) => {
  const bold = useBoldness();
  return (
    <Frame v={v} name="c4" boxClass="c4-wrap" behind={<Ring box={v.boxRef} still={!bold} />}>
      <div className="c4-box">
        <div aria-hidden className="c4-ghost">{t(v.tone === 'default' ? 'dialog.ghost' : 'dialog.ghost.danger').split('\n').map((x) => <span key={x}>{x}</span>)}</div>
        <h2 id={v.titleId} className="c4-tab"><P4Sparkle size={17} color="var(--c4-star)" className="shrink-0" /><span>{v.title}</span></h2>
        {v.description && <p id={v.descId} className="c4-text">{v.description}</p>}
        {v.children && <div className="c4-extra">{v.children}</div>}
        <OptsP4 options={v.options} busy={v.busy} />
      </div>
    </Frame>
  );
};

/* ── P5 ──────────────────────────────────────────────────── */
/** 选项里的字：大小略有高低，像一个个剪下来的 */
const Cut = ({ text }: { text: string }) => <>{Array.from(text).map((ch, i) => <span key={i} style={{ fontSize: `${[1.06, 0.92, 1, 1.1, 0.95][(ch.charCodeAt(0) + i) % 5]}em` }}>{ch}</span>)}</>;
const OptsP5 = ({ options, busy = false, first }: OptsProps) => {
  const c = useChoice(options, first);
  return (
    <div className="c5-opts" onKeyDown={c.onKeyDown}>
      {options.map((o, i) => (
        <button key={i} {...c.bind(i)} disabled={busy} aria-label={o.label} className="c5-opt" style={{ ['--i' as string]: i }}>
          <i className="c5-tape" /><i className="c5-o1" /><i className="c5-o2" /><i className="c5-o3" />
          <span aria-hidden className="c5-word">{busy && o.kind !== 'cancel' && <Busy />}<Cut text={o.label} /></span>
        </button>
      ))}
    </div>
  );
};
export const ConfirmP5 = (v: ConfirmViewProps) => {
  // 只有一句话：不另挂名牌，直接写进黑板（原作的提问就是这样）
  const bare = !v.description && !v.children;
  return (
    <Frame v={v} name="c5" boxClass="c5-box">
      <i className="c5-shard" />
      <div className="c5-bubble p5-onink">
        <i className="c5-l1" /><i className="c5-l2" /><i className="c5-l3" />
        <svg aria-hidden viewBox="0 0 120 84" className="c5-bolt"><path d="M120 6 62 0l10 22-30-8 10 24L0 78l74-22-8-16 26 10 28-8z" className="c5-bolt0" /><path d="M120 13 72 9l8 20-28-7 9 21-34 24 40-13-7-15 30 11 30-9z" className="c5-bolt1" /></svg>
        {bare ? <h2 id={v.titleId} className="c5-text c5-only">{v.title}</h2> : <h2 id={v.titleId} className="c5-plate"><span>{v.icon && <Mark inline name={v.icon} className="c5-ic" />}<Plate text={v.title} /></span></h2>}
        {v.description && <p id={v.descId} className="c5-text">{v.description}</p>}
        {v.children && <div className="c5-extra">{v.children}</div>}
      </div>
      <OptsP5 options={v.options} busy={v.busy} />
    </Frame>
  );
};

/* ── 素的（自定义主题 / 嵌在演出里）──────────────────────────── */
const PLAIN: Record<DialogOption['kind'], string> = {
  cancel: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200', plain: 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-200',
  primary: 'bg-primary text-white', danger: 'bg-red-500 text-white',
};
const OptsPlain = ({ options, tone, busy = false, first }: OptsProps & { tone?: ConfirmViewProps['tone'] }) => {
  const c = useChoice(options, first);
  const stack = options.length > 2 || options.some((o) => o.label.length > 7);
  return (
    <div className={`mt-6 flex gap-3 ${!stack ? '' : first === undefined ? 'flex-col-reverse' : 'flex-col'}`} onKeyDown={c.onKeyDown}>
      {options.map((o, i) => (
        <motion.button key={i} {...c.bind(i)} whileTap={TAP} disabled={busy} className={`flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold disabled:opacity-50 ${o.kind === 'danger' && tone === 'warning' ? 'bg-amber-500 text-white' : PLAIN[o.kind]}`}>
          {busy && o.kind !== 'cancel' && <Busy />}{o.label}
        </motion.button>
      ))}
    </div>
  );
};
export const ConfirmPlain = (v: ConfirmViewProps) => {
  return (
    <Frame v={v} name="c0" boxClass="w-full max-w-sm">
      <motion.div
        initial={{ opacity: 0, scale: 0.92, x: -12, y: 12 }} animate={{ opacity: 1, scale: 1, x: 0, y: 0 }} exit={{ opacity: 0, scale: 0.92, x: -12, y: 12 }} transition={springSoft}
        className="rounded-2xl bg-white p-6 text-center shadow-2xl dark:bg-gray-900"
      >
        <Mark name={v.icon ?? (v.tone === 'default' ? 'ask' : 'warn')} size={38} className={`mx-auto mb-3 ${v.tone === 'danger' ? 'text-red-500' : v.tone === 'warning' ? 'text-amber-500' : 'text-primary'}`} />
        <h2 id={v.titleId} className="mb-2 text-lg font-bold text-gray-800 dark:text-white">{v.title}</h2>
        {v.description && <p id={v.descId} className="whitespace-pre-line text-sm text-gray-600 dark:text-gray-400">{v.description}</p>}
        {v.children && <div className="mt-3 text-left">{v.children}</div>}
        <OptsPlain options={v.options} tone={v.tone} busy={v.busy} />
      </motion.div>
    </Frame>
  );
};

/** 不弹窗，直接在正文里让人选一句（聊天、引导）。样子和确认窗里的选项一模一样 */
export const Choices = ({ options, busy, first }: { options: DialogOption[]; busy?: boolean; /** 一开始亮哪条（几条不分主次时给 0） */ first?: number }) => {
  const ch = useUiChannel(), bold = useBoldness();
  const Opts = { p3: OptsP3, p4: OptsP4, p5: OptsP5, neutral: OptsPlain }[ch];
  // 换了一组选项就重新来过：不带 key 的话，亮着的那条会留在上一组的位置
  return <div className={`cx ${ch === 'neutral' ? '' : `c${ch[1]}`}`} data-still={bold ? undefined : ''}><Opts key={options.map((o) => o.label).join('|')} options={options} busy={busy} first={first} /></div>;
};
