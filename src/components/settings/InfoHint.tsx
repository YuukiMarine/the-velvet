/**
 * 设置项的说明（第 39 批 f）：标题旁一个小「!」，点开才在这一行下面展开。
 * 新旧两版设置页、以及 AI 服务 / 天气 / 音乐这些两边共用的块都用它；说明文字在 ./settingInfo。
 *
 * 什么进「!」：这一项做什么、花什么、有什么限制。
 * 什么不进：标题自己说得清的（干脆不写）；当前状态、警告、缺 Key、缺权限（照常露在外面）。
 *
 * 展开是把下面的内容往下推，不是飘在上面的气泡：蓝频道的卡片用 clip-path 切角，气泡会被切掉；手机上也没有悬停。
 * 按钮不能放进另一个 <button> 里——整行能点的行，把「!」放在那个按钮外面。
 */
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import { useBoldness } from '@/utils/boldness';
import { P3R, slantClip } from '@/components/p3r/kit';
import { P5R } from '@/components/p5r/kit';

/** 「!」的底：合着 = 淡，展开 = 实心 */
const markFace = (skin: UIChannel, open: boolean): CSSProperties => {
  switch (skin) {
    case 'p3': return { clipPath: slantClip(4), background: open ? P3R.blue : 'var(--p3r-chip, #ddeef7)', color: open ? '#fff' : P3R.blue };
    case 'p4': return { borderRadius: 999, boxShadow: 'inset 0 0 0 1.8px var(--ui-ink, #131313)', background: open ? 'var(--ui-ink, #131313)' : 'transparent', color: open ? 'var(--ui-paper, #fff6d0)' : 'var(--ui-ink, #131313)' };
    case 'p5': return { clipPath: 'polygon(8% 0, 100% 6%, 92% 100%, 0 92%)', background: open ? P5R.red : P5R.ink, color: P5R.white };
    default: return { borderRadius: 999, background: open ? 'var(--color-primary, #1b57ff)' : 'rgba(107,122,153,0.18)', color: open ? '#fff' : 'var(--ui-muted, #6b7280)' };
  }
};

export const InfoMark = ({ label, open, onToggle, controls }: { label: string; open: boolean; onToggle: () => void; controls?: string }) => {
  const skin = useUiChannel();
  return (
    <button
      type="button"
      data-info-hint
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      aria-label={`说明：${label}`}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      // 图形 18px，点按范围往外放大到 38px（伪元素不占位置）
      className="relative inline-flex h-[18px] w-[18px] shrink-0 cursor-pointer items-center justify-center rounded-sm align-middle before:absolute before:-inset-2.5 before:content-[''] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span aria-hidden className="flex h-full w-full items-center justify-center transition-colors" style={markFace(skin, open)}>
        <svg viewBox="0 0 16 16" className="h-[12px] w-[12px]">
          <path d="M8 3v5.8" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
          <circle cx="8" cy="12.4" r="1.45" fill="currentColor" />
        </svg>
      </span>
    </button>
  );
};

/** 展开的说明：左边一道细线 + 正文色的小字（要读的字，不再用浅灰） */
export const InfoPanel = ({ open, children, id, className = '' }: { open: boolean; children: ReactNode; id?: string; className?: string }) => {
  const skin = useUiChannel();
  const anim = useBoldness();
  const face: CSSProperties = skin === 'p3'
    ? { borderLeft: `3px solid ${P3R.blue}`, color: P3R.ink }
    : skin === 'p4'
      ? { borderLeft: '3px solid var(--ui-ink, #131313)', color: 'var(--ui-ink, #131313)' }
      : skin === 'p5'
        ? { borderLeft: `4px solid ${P5R.red}`, color: P5R.ink }
        : { borderLeft: '3px solid var(--color-primary, #1b57ff)', color: 'var(--ui-ink, #111827)' };
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          key="info"
          id={id}
          data-info-panel
          initial={anim ? { height: 0, opacity: 0 } : false}
          animate={{ height: 'auto', opacity: 1 }}
          exit={anim ? { height: 0, opacity: 0 } : { opacity: 0, transition: { duration: 0 } }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
          className={`overflow-hidden ${className}`}
        >
          <div className="mb-1 mt-2 pl-2.5 text-[12.5px] font-medium leading-relaxed" style={face}>{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/** 几档里挑一个的设置：把每一档是什么意思列出来（以前只写当前这一档，想比一比得挨个点过去） */
export const InfoOptions = ({ lead, items, tail }: { lead?: ReactNode; items: ReadonlyArray<readonly [string, ReactNode]>; tail?: ReactNode }) => (
  <>
    {lead && <span className="mb-1 block">{lead}</span>}
    {items.map(([name, text]) => (
      <span key={name} className="mt-0.5 flex gap-2">
        <b className="shrink-0 font-black">{name}</b>
        <span className="min-w-0">{text}</span>
      </span>
    ))}
    {tail && <span className="mt-1 block">{tail}</span>}
  </>
);

/** 一行设置：标题（+「!」）靠左、控件靠右，说明展开在整行下面。外框和字号由调用方给，旧版设置页和共用块都用它 */
export const InfoLine = ({ title, label, info, lead, badge, control, children, className, titleClassName, titleStyle, testId, settingRow, as: Tag = 'div' }: {
  title: ReactNode;
  /** 读屏用的名字；title 是纯文字时不用给 */
  label?: string;
  info?: ReactNode;
  /** 标题前面的图标 */
  lead?: ReactNode;
  /** 标题后面的小签（实验性 / 新） */
  badge?: ReactNode;
  control?: ReactNode;
  children?: ReactNode;
  className?: string;
  titleClassName?: string;
  titleStyle?: CSSProperties;
  testId?: string;
  settingRow?: string;
  as?: 'div' | 'h4' | 'h5' | 'p' | 'span';
}) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={className} data-testid={testId} data-setting-row={settingRow}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {lead}
          <Tag className={titleClassName} style={titleStyle}>{title}</Tag>
          {badge}
          {info && <InfoMark label={label ?? (typeof title === 'string' ? title : '')} open={open} onToggle={() => setOpen(v => !v)} controls={id} />}
        </div>
        {control && <div className="flex shrink-0 items-center">{control}</div>}
      </div>
      {info && <InfoPanel open={open} id={id}>{info}</InfoPanel>}
      {children}
    </div>
  );
};
