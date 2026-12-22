/**
 * 首页上那张「放到主屏幕上用」的小卡（第 39 批 g）：手机上停在底栏上沿，宽屏在右下角。
 * 不挡操作、不抢焦点；点「怎么放」开步骤，点叉收起。左边那个图标就是加完以后桌面上的那个。
 */
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useBoldness } from '@/utils/boldness';
import { useUiChannel } from '@/ui/useUiChannel';
import { zClass } from '@/utils/zIndex';
import { slantClip } from '@/components/p3r/kit';
import { P5R, P5Rough, P5_TITLE_FONT } from '@/components/p5r/kit';
import { Btn, skinTokens } from '@/pages/settings/kit';

export interface InstallCardProps { title: string; body: string; action: string; onAction: () => void; onClose: () => void }

export const InstallCard = ({ title, body, action, onAction, onClose }: InstallCardProps) => {
  const skin = useUiChannel();
  const anim = useBoldness();
  const t = skinTokens(skin);
  const ref = useRef<HTMLDivElement>(null);

  // 让「有新版本」「已同步」那两条浮标往上挪，别压在一起
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--install-nudge-h', `${(ref.current?.offsetHeight ?? 120) + 10}px`);
    return () => { root.style.removeProperty('--install-nudge-h'); };
  }, []);

  const face: CSSProperties = skin === 'p3' ? { background: 'var(--p3r-panel, #ffffff)', clipPath: slantClip(12) }
    : skin === 'p4' ? { background: t.panel, borderRadius: 18, boxShadow: '0 0 0 2.5px #131313, 0 6px 0 rgba(19,19,19,0.2)' }
      : skin === 'p5' ? {}
        : { background: 'var(--ui-paper, #ffffff)', borderRadius: 18, boxShadow: '0 0 0 1px rgba(107,122,153,0.18), 0 14px 34px -10px rgba(17,24,39,0.4)' };
  const icon: ReactNode = (
    <img src="/apple-touch-icon.png" alt="" width={44} height={44} draggable={false} className="h-11 w-11 shrink-0"
      style={skin === 'p5' ? { border: `2.5px solid ${P5R.ink}`, transform: 'rotate(-3deg)' } : { borderRadius: 11, boxShadow: skin === 'p4' ? '0 0 0 2px #131313' : undefined }} />
  );
  return (
    <motion.div
      ref={ref}
      role="region"
      aria-label={title}
      data-install-nudge
      initial={anim ? { opacity: 0, y: 22 } : { opacity: 0 }}
      animate={{ opacity: 1, y: 0 }}
      exit={anim ? { opacity: 0, y: 14 } : { opacity: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className={`fixed inset-x-3 mx-auto max-w-[420px] wide:inset-x-auto wide:right-7 wide:w-[352px] ${zClass.nav} bottom-[calc(5.1rem+var(--bottom-nav-safe-height,0px)+var(--trial-strip-h,0px))] wide:bottom-[calc(1.5rem+var(--app-safe-bottom,0px)+var(--trial-float-h,0px))]`}
      style={skin === 'p3' ? { filter: 'drop-shadow(0 10px 18px rgba(5,12,30,0.28))' } : undefined}
    >
      <div className={`relative ${skin === 'p3' ? 'py-3.5 pl-6 pr-5' : 'p-3.5'}`} style={{ ...face, color: t.ink }}>
        {skin === 'p5' && <P5Rough seed={733} jag={6} frame={3} face={P5R.paper} shadow={{ x: 4, y: 5 }} />}
        <div className="relative flex items-start gap-3">
          {icon}
          <div className="min-w-0 flex-1">
            <p className="pr-7 text-[16px] font-black leading-tight" style={{ fontFamily: skin === 'p5' ? P5_TITLE_FONT : skin === 'p4' ? 'var(--p4-display-font, serif)' : undefined }}>{title}</p>
            <div className="mt-1 flex items-end gap-3">
              <p className="min-w-0 flex-1 text-[12.5px] font-semibold leading-snug" style={{ opacity: 0.8 }}>{body}</p>
              <span className="shrink-0"><Btn small onClick={onAction}>{action}</Btn></span>
            </div>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="先不用" className="absolute right-1.5 top-1.5 flex h-8 w-8 items-center justify-center" style={{ color: t.ink }}>
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden><path d="M3 3l10 10M13 3 3 13" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" /></svg>
        </button>
      </div>
    </motion.div>
  );
};
