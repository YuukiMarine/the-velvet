/**
 * 首页上那张「放到主屏幕上用」的小卡（第 39 批 g）：手机上停在底栏上沿，宽屏在右下角。
 * 不挡操作、不抢焦点；点「怎么放」开步骤，点叉收起。左边那个图标就是加完以后桌面上的那个。
 * 底板和页面上的提示（PageNote）是同一块，按频道换。
 */
import { useLayoutEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { useBoldness } from '@/utils/boldness';
import { boardProps, useUiChannel } from '@/ui/useUiChannel';
import { zClass } from '@/utils/zIndex';
import { CrossIcon } from '@/components/icons';
import { AltButton } from '@/ui/dialog/parts';
import './install.css';

export interface InstallCardProps { title: string; body: string; action: string; onAction: () => void; onClose: () => void }

export const InstallCard = ({ title, body, action, onAction, onClose }: InstallCardProps) => {
  const anim = useBoldness(), skin = useUiChannel(), ref = useRef<HTMLDivElement>(null);
  // 让「有新版本」「已同步」那两条浮标往上挪，别压在一起
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--install-nudge-h', `${(ref.current?.offsetHeight ?? 120) + 10}px`);
    return () => { root.style.removeProperty('--install-nudge-h'); };
  }, []);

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
    >
      <div {...boardProps(skin, 'vf-pn ins-card')}>
        <div className="vf-msg">
          <img src="/apple-touch-icon.png" alt="" width={46} height={46} draggable={false} />
          <div>
            <b>{title}</b>
            <p>{body}</p>
            <AltButton onClick={onAction}>{action}</AltButton>
          </div>
          <button type="button" data-plain className="ins-x" onClick={onClose} aria-label="先不用"><CrossIcon /></button>
        </div>
      </div>
    </motion.div>
  );
};
