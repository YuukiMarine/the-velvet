/**
 * 整屏的底座（第 38 批 v）：入夜 / 通过 / 歇，三屏共用。
 *
 * 一定要 portal 到 body：页面切换时外壳上有 clip-path，会把里面的 fixed 元素一起裁掉、一起拖走。
 * 层级在底栏之上、一切弹层之下（助手窗、收工那张面板都开在它上面）。
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useOverlayPresence } from '@/ui/overlayPause';
import { zClass } from '@/utils/zIndex';
import { cx } from '@/components/ledger/ui/parts';
import '@/components/ledger/ui/ledger-ui.css';
import './trial-ui.css';
import './stage.css';
import { useStageChrome } from './hooks';
import { skinClass, type Skin } from './shared';

export type Scene = 'focus' | 'pass' | 'rest';
/** full = 刚发生的那一下，整套入场；quick = 回到这一屏，淡进来就好；none = 用户关了动效 */
export type Enter = 'full' | 'quick' | 'none';

/** 状态栏 / 浏览器地址栏跟着这一屏走的颜色 */
const CHROME: Record<Scene, (skin: Skin, night: boolean) => [string, boolean]> = {
  focus: (s, night) => (s === 'p4' ? ['#fff200', false] : [s === 'p5' ? '#070707' : s === 'p3' && night ? '#010b08' : '#030d19', true]),
  pass: (s, night) => (s === 'p4' ? ['#1f8fee', false] : s === 'p5' ? ['#d40010', true] : [s === 'p3' && night ? '#010b08' : '#030d19', true]),
  rest: (s, night) => (night && s !== 'p5' ? ['#13274c', true] : s === 'p3' ? [document.documentElement.dataset.theme === 'pink' ? '#e23a8a' : '#1c6be8', true] : [s === 'p4' ? '#ffd900' : s === 'p5' ? '#f0e9df' : '#eef5f9', false]),
};

export function TrialStage({ scene, skin, enter, idle, paused, label, children }: {
  /** 现在该是哪一屏；null = 收着 */
  scene: Scene | null;
  skin: Skin;
  enter: Enter;
  /** 没人碰：按钮退到暗处 */
  idle?: boolean;
  /** 暂停：画面褪色、停住 */
  paused?: boolean;
  label: string;
  children: ReactNode;
}) {
  useOverlayPresence(!!scene);
  const night = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const [color, dark] = scene ? CHROME[scene](skin, night) : [null, false];
  useStageChrome(color, dark);
  // 底下那一页别跟着滚；收起来的时候放开
  const open = !!scene;
  useEffect(() => {
    if (!open) return;
    const was = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => { document.documentElement.style.overflow = was; };
  }, [open]);
  // 入场档位只在这一屏刚出现时定一次：走着走着不该因为过了 1.5 秒把动画类名摘掉、画面跟着跳
  const held = useRef<{ scene: Scene | null; enter: Enter }>({ scene: null, enter: 'none' });
  if (held.current.scene !== scene) held.current = { scene, enter };

  return createPortal(
    <AnimatePresence>
      {scene && (
        <motion.section
          key={scene} className={cx('trs', scene, skinClass(skin), zClass.trial)} aria-label={label} data-testid="trial-stage" data-scene={scene}
          data-enter={held.current.enter} data-idle={idle ? '1' : '0'} data-paused={paused ? '1' : '0'} data-still={paused || held.current.enter === 'none' ? '1' : '0'}
          initial={held.current.enter === 'quick' ? { opacity: 0 } : false} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: enter === 'none' ? 0 : 0.24 }}
        >
          {children}
        </motion.section>
      )}
    </AnimatePresence>,
    document.body,
  );
}
