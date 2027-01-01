/**
 * 欢迎页的零件（第 39 批 k）：按钮、纸板、馆长的话、可选的一行、来客卡。
 * 形状沿用蓝皮那套（斜边平行四边形、黑斜体大字、洋红细线），底色换成水下的深蓝。
 * 字一律横平：斜的只有容器和装饰。
 */
import type { CSSProperties, ReactNode } from 'react';
import { motion } from 'motion/react';
import type { AttributeId, AttributeNames } from '@/types';
import { slantClip, TitlePeriod } from '@/components/p3r/kit';
import { SEA, TITLE_FONT } from './sea';

export const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

const pad = (n: number) => String(n).padStart(2, '0');

/** 键盘聚焦时的那圈：外框会被斜边裁掉，所以画在里面 */
const FOCUS = 'focus-visible:outline-none focus-visible:[box-shadow:inset_0_0_0_3px_#35d1e8]';

/** 小三角（朝右 / 朝左 / 朝下） */
export const Tri = ({ dir = 'right', size = 10, color = 'currentColor', className, style }: { dir?: 'right' | 'left' | 'down'; size?: number; color?: string; className?: string; style?: CSSProperties }) => (
  <span
    aria-hidden
    className={`inline-block shrink-0 ${className ?? ''}`}
    style={{
      width: dir === 'down' ? size * 1.15 : size,
      height: dir === 'down' ? size : size * 1.15,
      background: color,
      clipPath: dir === 'right' ? 'polygon(0 0, 100% 50%, 0 100%)' : dir === 'left' ? 'polygon(100% 0, 100% 100%, 0 50%)' : 'polygon(0 0, 100% 0, 50% 100%)',
      ...style,
    }}
  />
);

/** 英文小标：跟在中文旁边的那行小字 */
export const Cap = ({ children, color = SEA.cyanPale, className }: { children: ReactNode; color?: string; className?: string }) => (
  <span aria-hidden className={`text-[10px] font-black uppercase leading-none tracking-[0.22em] ${className ?? ''}`} style={{ color }}>{children}</span>
);

/** 主按钮：白板黑字、顶上一道洋红；line = 深色板青字（次要的） */
export const SeaButton = ({ children, onClick, disabled, tone = 'solid', className, testId }: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  tone?: 'solid' | 'line';
  className?: string;
  testId?: string;
}) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    data-testid={testId}
    className={`relative inline-flex h-[52px] select-none items-center justify-center gap-2.5 px-7 text-[17px] font-black tracking-wide transition-[filter,opacity] active:brightness-90 disabled:cursor-not-allowed disabled:opacity-35 ${FOCUS} ${className ?? ''}`}
    style={{ clipPath: slantClip(12), background: tone === 'solid' ? '#fff' : SEA.glass, color: tone === 'solid' ? SEA.ink : SEA.cyanPale }}
  >
    {tone === 'solid'
      ? <span aria-hidden className="absolute inset-x-0 top-0 h-[3px]" style={{ background: SEA.magenta }} />
      : <span aria-hidden className="absolute inset-y-0 left-0 w-[5px]" style={{ background: SEA.cyan }} />}
    {children}
  </button>
);

export const BackButton = ({ onClick }: { onClick: () => void }) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex h-11 items-center gap-2 pr-3 text-[13px] font-black tracking-[0.2em] ${FOCUS}`}
    style={{ color: SEA.cyanPale }}
  >
    <Tri dir="left" size={11} color="#fff" />
    返回
  </button>
);

/** 右上角的步数：贴着屏幕右边的一块蓝斜板 */
export const StepHud = ({ n, total, word }: { n: number; total: number; word: string }) => (
  <div className="relative flex h-11 items-center gap-2.5 pl-7 pr-5" role="img" aria-label={`第 ${n} 步，共 ${total} 步`}>
    <span aria-hidden className="absolute inset-0" style={{ background: SEA.blue, clipPath: 'polygon(16px 0, 100% 0, 100% 100%, 0 100%)' }} />
    <Cap className="relative">{word}</Cap>
    <span aria-hidden className="relative font-black italic leading-none" style={{ fontFamily: TITLE_FONT }}>
      <span className="text-[28px] text-white">{pad(n)}</span>
      <span className="text-[14px]" style={{ color: SEA.cyanPale }}>/{pad(total)}</span>
    </span>
  </div>
);

/** 每一步的大标题 */
/**
 * fitChars：标题有几个字、想让它在窄屏上也排成一行时传。
 * 八个字的标题在 360 宽的手机上会把句尾那个小标记单独挤到第二行，这时候字号跟着屏宽缩一点（最大还是 36）。
 * 48 是两边的留白，46 是小标记加一点余量，0.975 是 tracking-tight 收掉的字距。
 */
export const StepTitle = ({ title, sub, className = 'mb-6', fitChars }: { title: ReactNode; sub?: ReactNode; className?: string; fitChars?: number }) => (
  <div className={className}>
    <h1
      className="break-words text-[length:min(36px,var(--st-fit,36px))] font-black italic leading-[1.08] tracking-tight text-white wide:text-[44px]"
      style={{ fontFamily: TITLE_FONT, ...(fitChars ? { ['--st-fit' as string]: `calc((100vw - 94px) / ${(fitChars * 0.975).toFixed(2)})` } : null) }}
    >
      {title}
      <TitlePeriod className="ml-2" />
    </h1>
    {sub && <p className="mt-2.5 text-[14px] font-medium leading-relaxed" style={{ color: SEA.dim }}>{sub}</p>}
  </div>
);

/** 白纸板：后面错开垫一块蓝的 */
export const Paper = ({ children, className, cut = 14 }: { children: ReactNode; className?: string; cut?: number }) => (
  <div className={`relative ${className ?? ''}`}>
    <span aria-hidden className="absolute inset-0" style={{ background: SEA.blue, clipPath: slantClip(cut), transform: 'translate(7px, 7px)' }} />
    <div className="relative" style={{ background: '#fff', color: SEA.ink, clipPath: slantClip(cut) }}>{children}</div>
  </div>
);

/** 馆长说的话：深色板 + 垫在后面的蓝板 + 名牌 */
export const TalkBox = ({ who, cap, children, className }: { who: string; cap: string; children: ReactNode; className?: string }) => (
  <div className={`relative ${className ?? ''}`}>
    <span aria-hidden className="absolute inset-0" style={{ background: SEA.blue, clipPath: slantClip(12, 'tail'), transform: 'translate(-6px, 6px)' }} />
    <div className="relative px-6 pb-4 pt-3.5" style={{ background: SEA.navy, clipPath: slantClip(12, 'tail') }}>
      <div className="mb-1.5 flex items-baseline gap-2">
        <span className="text-[14px] font-black" style={{ color: SEA.cyan }}>{who}</span>
        <Cap color={SEA.faint}>{cap}</Cap>
      </div>
      <p className="text-[15px] font-medium leading-[1.7] text-white">{children}</p>
    </div>
  </div>
);

/**
 * 可选的一行：没选是透明底青字，选中是白板黑字、顶上一道洋红。
 * 命中区是整行矩形，斜的只是选中那块板。
 */
export const PickRow = ({ index, label, cap, meta, selected, onClick, role, ariaExpanded, testId }: {
  index: number;
  label: ReactNode;
  cap?: string;
  meta?: ReactNode;
  selected: boolean;
  onClick: () => void;
  role?: 'radio';
  ariaExpanded?: boolean;
  testId?: string;
}) => (
  <button
    type="button"
    onClick={onClick}
    role={role}
    aria-checked={role === 'radio' ? selected : undefined}
    aria-expanded={ariaExpanded}
    data-testid={testId}
    className={`relative flex w-full items-center gap-3 px-3.5 text-left ${cap ? 'h-[50px]' : 'h-[46px]'} ${FOCUS}`}
    style={{ color: selected ? SEA.ink : '#fff' }}
  >
    {selected
      ? (
        <motion.span aria-hidden className="absolute inset-0" style={{ background: '#fff', clipPath: slantClip(8) }} initial={{ opacity: 0.4, scaleX: 0.94 }} animate={{ opacity: 1, scaleX: 1 }} transition={{ duration: 0.16, ease: 'easeOut' }}>
          <span className="absolute inset-x-0 top-0 h-[3px]" style={{ background: SEA.magenta }} />
        </motion.span>
      )
      : <span aria-hidden className="absolute inset-x-0 bottom-0 h-px" style={{ background: SEA.line }} />}
    <span aria-hidden className="relative w-[26px] shrink-0 text-[17px] font-black italic leading-none" style={{ fontFamily: TITLE_FONT, color: selected ? SEA.blue : SEA.cyan }}>{pad(index)}</span>
    <span className="relative flex shrink-0 flex-col gap-[4px]">
      <span className="text-[17px] font-black leading-none">{label}</span>
      {cap && <Cap className="!text-[8.5px]" color={selected ? SEA.inkSoft : SEA.faint}>{cap}</Cap>}
    </span>
    <span className="relative ml-auto flex min-w-0 items-center gap-2.5 text-[13px] font-bold" style={{ color: selected ? SEA.inkSoft : SEA.dim }}>{meta}</span>
  </button>
);

/** 推荐设置里的一行：整行是个开关，右边写着现在是什么样 */
export const SetupRow = ({ index, label, cap, now, on, onFlip, testId }: { index: number; label: string; cap: string; now: string; on: boolean; onFlip: () => void; testId: string }) => (
  <button type="button" role="switch" aria-checked={on} data-testid={testId} onClick={onFlip} className={`relative flex h-[60px] w-full items-center gap-3 pl-3 pr-1.5 text-left text-white max-[379px]:gap-2 max-[379px]:pl-1 ${FOCUS}`}>
    <span aria-hidden className="absolute inset-x-0 bottom-0 h-px" style={{ background: SEA.line }} />
    <span aria-hidden className="w-[26px] shrink-0 text-[17px] font-black italic leading-none" style={{ fontFamily: TITLE_FONT, color: SEA.cyan }}>{pad(index)}</span>
    <span className="flex shrink-0 flex-col gap-[4px]"><span className="whitespace-nowrap text-[17px] font-black leading-none">{label}</span><Cap className="!text-[8.5px]" color={SEA.faint}>{cap}</Cap></span>
    <span className="ml-auto min-w-0 text-right text-[13px] font-bold leading-snug max-[379px]:text-[12px]" style={{ color: SEA.dim }}>{now}</span>
    <span aria-hidden className="relative h-[26px] w-[50px] shrink-0 -skew-x-[14deg]" style={{ background: on ? SEA.cyan : 'rgba(214,234,255,.2)', boxShadow: on ? undefined : `inset 0 0 0 1.5px ${SEA.faint}`, transition: 'background .16s' }}>
      <i className="absolute left-[3px] top-[3px] h-5 w-[21px]" style={{ background: on ? SEA.navy : '#fff', transform: `translateX(${on ? 23 : 0}px)`, transition: 'transform .2s cubic-bezier(.2,1.2,.4,1), background .16s' }} />
    </span>
  </button>
);

/**
 * 来客卡：名字、五项属性、赐福，填到哪显示到哪。
 * 只有宽屏有，一直在左边；手机上地方留给要填的东西。
 */
export const GuestCard = ({ name, attrNames, blessing, reached }: {
  name: string;
  attrNames: AttributeNames;
  blessing: AttributeId | null;
  /** 走到哪一步了：没到的部分先淡着 */
  reached: { attrs: boolean; blessing: boolean };
}) => (
  <Paper>
    <div className="px-8 pb-7 pt-5">
      <Cap color={SEA.blue}>GUEST</Cap>
      <div
        className="mt-2 min-h-[1.2em] break-words text-[34px] font-black italic leading-[1.15] tracking-tight"
        style={{ fontFamily: TITLE_FONT }}
        data-testid="guest-name"
      >
        {name.trim() || <span aria-hidden className="inline-block h-[0.34em] w-[4.2em] align-middle" style={{ background: '#d5dfe8', clipPath: slantClip(4) }} />}
      </div>
      <ul className="mt-4 border-t-[3px] pt-1 transition-opacity duration-300" style={{ borderColor: SEA.ink, opacity: reached.attrs ? 1 : 0.32 }}>
        {ATTR_IDS.map((id, i) => {
          const blessed = reached.blessing && blessing === id;
          return (
            <li key={id} className="flex h-[38px] items-center gap-3 border-b" style={{ borderColor: '#dbe6ee' }}>
              <span aria-hidden className="w-[24px] text-[15px] font-black italic leading-none" style={{ fontFamily: TITLE_FONT, color: SEA.blue }}>{pad(i + 1)}</span>
              <span className="min-w-0 flex-1 truncate text-[16px] font-black">{attrNames[id].trim() || '　'}</span>
              {blessed && <span className="px-1.5 text-[12px] font-black leading-[18px] text-white" style={{ background: SEA.magenta, clipPath: slantClip(4) }}>+1</span>}
              <span className="text-[13px] font-bold" style={{ color: SEA.inkSoft }}>Lv.1</span>
            </li>
          );
        })}
      </ul>
    </div>
  </Paper>
);
