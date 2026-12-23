/**
 * 「添加到桌面」的步骤（第 39 批 g）：编号 + 一句话 + 照着找的小图标，第一步配一条示意（按钮在哪一带）。
 * 抽屉（四套皮肤）和欢迎页（水下深蓝）共用，颜色由 tone 决定。字在 installGuide。
 */
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useBoldness } from '@/utils/boldness';
import { P3R, slantClip } from '@/components/p3r/kit';
import { P5R } from '@/components/p5r/kit';
import type { UIChannel } from '@/ui/channel';
import type { GuideStep, SketchKind, StepIcon, StepPart } from './installGuide';

export type GuideTone = UIChannel | 'welcome';

/** tile：小图标的底；'tint' = 正文色铺 14% */
interface Palette { ink: string; accent: string; onAccent: string; tile: string; tileInk: string }

const paletteOf = (tone: GuideTone): Palette => {
  switch (tone) {
    case 'p3': return { ink: P3R.ink, accent: P3R.blue, onAccent: '#fff', tile: 'var(--p3r-chip, #ddeef7)', tileInk: P3R.blue };
    // 黄皮夜间纸面和奶油卡同色，拿正文色淡淡铺一层，两头都看得见
    case 'p4': return { ink: 'var(--ui-ink, #131313)', accent: '#131313', onAccent: '#ffd900', tile: 'tint', tileInk: 'var(--ui-ink, #131313)' };
    case 'p5': return { ink: P5R.ink, accent: P5R.red, onAccent: P5R.white, tile: '#ffffff', tileInk: P5R.ink };
    // 欢迎页是水下的深蓝底（第 39 批 k）：青色牌子、深色字
    case 'welcome': return { ink: '#ffffff', accent: '#35d1e8', onAccent: '#0a1230', tile: 'rgba(191,238,248,0.16)', tileInk: '#bfeef8' };
    default: return { ink: 'var(--ui-ink, #111827)', accent: 'var(--color-primary, #1b57ff)', onAccent: '#fff', tile: 'rgba(107,122,153,0.14)', tileInk: 'var(--color-primary, #1b57ff)' };
  }
};

/** 浏览器上那几个按钮的样子（线条图，跟着 currentColor） */
export const StepGlyph = ({ name, size = 17 }: { name: StepIcon; size?: number }) => {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden>
      {name === 'share' && <g {...line}><path d="M12 14.5V3M8 6.6 12 2.8l4 3.8" /><path d="M8.5 9.5H7a2 2 0 0 0-2 2V19a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7.5a2 2 0 0 0-2-2h-1.5" /></g>}
      {name === 'dots' && <g fill="currentColor"><circle cx="5" cy="12" r="2.1" /><circle cx="12" cy="12" r="2.1" /><circle cx="19" cy="12" r="2.1" /></g>}
      {name === 'kebab' && <g fill="currentColor"><circle cx="12" cy="5" r="2.1" /><circle cx="12" cy="12" r="2.1" /><circle cx="12" cy="19" r="2.1" /></g>}
      {name === 'add' && <g {...line}><rect x="3.5" y="3.5" width="17" height="17" rx="4.5" /><path d="M12 8v8M8 12h8" /></g>}
      {name === 'install' && <g {...line}><path d="M12 3.5V13M8.3 9.6 12 13.3l3.7-3.7" /><path d="M8 5H5.5a2 2 0 0 0-2 2v8.5a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H16M9 20.5h6" /></g>}
    </svg>
  );
};

/** 步骤外面的字（抽屉里别的几行）用同一个正文色 */
export const guideInk = (tone: GuideTone): string => paletteOf(tone).ink;

const Line = ({ parts, p, small }: { parts: StepPart[]; p: Palette; small?: boolean }) => (
  <>
    {parts.map((part, i) => (typeof part === 'string'
      ? <Fragment key={i}>{part}</Fragment>
      : (
        <span key={i} className="relative mx-[3px] inline-flex items-center justify-center overflow-hidden align-middle"
          style={{ width: small ? 20 : 26, height: small ? 20 : 26, borderRadius: small ? 5 : 7, background: p.tile === 'tint' ? undefined : p.tile, color: p.tileInk, marginTop: -3 }}>
          {p.tile === 'tint' && <span className="absolute inset-0" style={{ background: 'currentColor', opacity: 0.14 }} />}
          <span className="relative inline-flex"><StepGlyph name={part.icon} size={small ? 13 : 17} /></span>
        </span>
      )))}
  </>
);

/** 编号牌 */
const Badge = ({ n, tone, p }: { n: number; tone: GuideTone; p: Palette }) => {
  const face: CSSProperties = tone === 'p3' || tone === 'welcome' ? { clipPath: slantClip(5), fontStyle: 'italic' }
    : tone === 'p5' ? { clipPath: 'polygon(6% 0, 100% 8%, 94% 100%, 0 92%)' }
      : { borderRadius: 999 };
  return (
    <span className="flex h-[24px] w-[24px] shrink-0 items-center justify-center text-[13px] font-black leading-none" style={{ background: p.accent, color: p.onAccent, ...face }}>{n}</span>
  );
};

// ── 示意条：只画按钮在哪一带，不仿真界面 ────────────────────────────────────

/** 要点的那个：亮色 + 一圈慢慢散开的光 */
const Hot = ({ p, children, wide }: { p: Palette; children: ReactNode; wide?: boolean }) => {
  const anim = useBoldness();
  return (
    <span className="relative inline-flex shrink-0 items-center justify-center text-[11px] font-black" style={{ height: 26, minWidth: 26, padding: wide ? '0 8px' : 0, borderRadius: 999, background: p.accent, color: p.onAccent }}>
      {anim && (
        <motion.span className="absolute inset-0" style={{ borderRadius: 999, boxShadow: `0 0 0 2px ${p.accent}` }}
          initial={{ opacity: 0.75, scale: 1 }} animate={{ opacity: 0, scale: wide ? 1.35 : 1.7 }} transition={{ duration: 1.5, repeat: Infinity, ease: 'easeOut', repeatDelay: 0.5 }} />
      )}
      <span className="relative inline-flex">{children}</span>
    </span>
  );
};

const Dim = ({ w = 16, h = 3 }: { w?: number; h?: number }) => <span className="inline-block shrink-0 rounded-full" style={{ width: w, height: h, background: 'currentColor', opacity: 0.32 }} />;

const Address = ({ children }: { children?: ReactNode }) => (
  <span className="relative flex h-[26px] min-w-0 flex-1 items-center justify-center overflow-hidden rounded-full px-3 text-[11px] font-bold">
    <span className="absolute inset-0" style={{ background: 'currentColor', opacity: 0.09 }} />
    <span className="relative min-w-0 flex-1 truncate text-center" style={{ opacity: 0.62 }}>{typeof location === 'undefined' ? '' : location.hostname}</span>
    {children && <span className="relative -mr-3">{children}</span>}
  </span>
);

const Sketch = ({ kind, p }: { kind: SketchKind; p: Palette }) => {
  const share = <Hot p={p}><StepGlyph name="share" size={15} /></Hot>;
  const dots = <Hot p={p}><StepGlyph name="dots" size={14} /></Hot>;
  return (
    <span aria-hidden className={`relative mt-2 flex h-[42px] items-center gap-2.5 ${kind === 'safari-old' ? 'justify-between px-[18px]' : 'px-2.5'}`} style={{ color: p.ink }} data-install-sketch={kind}>
      <span className="pointer-events-none absolute inset-0" style={{ borderRadius: 12, boxShadow: 'inset 0 0 0 1.5px currentColor', opacity: 0.24 }} />
      {kind === 'safari' && <><Dim w={9} h={9} /><Address />{dots}</>}
      {kind === 'safari-old' && <><Dim w={12} /><Dim w={12} />{share}<Dim w={14} h={10} /><Dim w={11} h={11} /></>}
      {kind === 'ipad' && <><Dim w={9} h={9} /><Dim w={12} /><Address />{share}<Dim w={11} h={11} /></>}
      {kind === 'chrome-ios' && <Address>{share}</Address>}
      {kind === 'inapp' && <><Dim w={10} h={10} /><span className="min-w-0 flex-1 truncate text-center text-[12px] font-bold" style={{ opacity: 0.62 }}>靛蓝色房间</span>{dots}</>}
      {kind === 'mac' && <><Dim w={10} h={10} /><span className="text-[11.5px] font-bold" style={{ opacity: 0.62 }}>Safari 浏览器</span><Hot p={p} wide>文件</Hot><span className="truncate text-[11.5px] font-bold" style={{ opacity: 0.62 }}>编辑　显示　历史记录</span></>}
    </span>
  );
};

export const InstallSteps = ({ steps, tone, renderAction }: {
  steps: GuideStep[];
  tone: GuideTone;
  /** 「先导出备份」那一步的按钮（欢迎页还没有档案，不会有） */
  renderAction?: (step: GuideStep) => ReactNode;
}) => {
  const p = paletteOf(tone);
  return (
    <ol className="space-y-3.5" data-install-steps style={{ color: p.ink }}>
      {steps.map((s, i) => (
        <li key={s.id} className="flex gap-3" data-install-step={s.id}>
          <Badge n={i + 1} tone={tone} p={p} />
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-bold leading-[26px]" style={{ marginTop: -1 }}><Line parts={s.parts} p={p} /></div>
            {s.note && <div className="mt-0.5 text-[12.5px] font-medium leading-relaxed" style={{ opacity: 0.74 }}><Line parts={s.note} p={p} small /></div>}
            {s.sketch && <Sketch kind={s.sketch} p={p} />}
            {s.action && renderAction?.(s)}
          </div>
        </li>
      ))}
    </ol>
  );
};
