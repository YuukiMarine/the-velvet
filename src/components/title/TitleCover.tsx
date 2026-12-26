/**
 * 第一次打开的第一屏：各频道自己的标题画面（12-26 作者选的），选完往下沉进水里，后面就是 WelcomeModal 那几步。
 * 蓝 / 黄 / 红照三部原作的标题画面；自定义用蓝的那间教室，颜色跟主题色走。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { animate, motion, useMotionValue, usePresence, useTransform } from 'motion/react';
import { useBoldness } from '@/utils/boldness';
import { useUiChannel } from '@/ui/useUiChannel';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { TitleP3 } from './TitleP3';
import { TitleP4 } from './TitleP4';
import { TitleP5 } from './TitleP5';
import type { TitleEntry, TitleProps } from './types';
import { useStage } from './useStage';
import './title-cover.css';

const FORMS = { p3: TitleP3, p4: TitleP4, p5: TitleP5, neutral: TitleP3 };

/** first = 先选中哪一行 */
export const TitleCover = ({ first, watching, ...p }: Omit<TitleProps, 'at' | 'live'> & { first: number; /** 正在挑频道：上面盖着抽屉也照常动，要看的就是它 */ watching: boolean }) => {
  const live = useBoldness(), covered = useAnyOverlayOpen(), Form = FORMS[useUiChannel()], [at, setAt] = useState(first);
  // 手指按下去（或者键盘走到）先选中，松手才进；按住划开就只是换了选中项
  const pick = (el: EventTarget) => { const i = p.entries.findIndex((e: TitleEntry) => e.key === (el as HTMLElement).closest('[data-menu-key]')?.getAttribute('data-menu-key')); if (i >= 0) setAt(i); };
  return (
    <div className="tc-cover" data-paused={(covered && !watching) || undefined} onPointerDown={(e) => pick(e.target)} onFocus={(e) => pick(e.target)}>
      <Form {...p} at={Math.min(at, p.entries.length - 1)} live={live} />
    </div>
  );
};

/** 沉下去 / 浮上来：水面从下往上漫过标题画面，过去的地方就是水下。back = 从水下回来（反着放）。水边和裁掉的边走同一个数，不会错开 */
const WAVE = 240;
export const TitleDive = ({ still, back, onDry, children }: { still: boolean; back: boolean; /** 标题画面整个露出来了，底下的水可以先收起来 */ onDry: () => void; children: ReactNode }) => {
  const { h } = useStage(), [here, gone] = usePresence(), act = useRef({ onDry, gone }); act.current = { onDry, gone };
  const deep = useMotionValue(back && !still ? 1 : 0);
  const y = useTransform(deep, (t) => h - t * (h + WAVE)), clipPath = useTransform(y, (v) => `inset(0px 0px ${(h - v - WAVE / 2).toFixed(1)}px 0px)`);
  useEffect(() => {
    const done = () => { if (here) act.current.onDry(); else act.current.gone?.(); };
    if (still) { done(); return; }
    const run = animate(deep, here ? 0 : 1, { duration: 0.72, ease: [0.45, 0.05, 0.3, 1], onComplete: done });
    return () => run.stop();
  }, [here, still, deep]);
  return (
    <div className="tc-dive">
      <motion.div className="tc-clip" style={{ clipPath }}>{children}</motion.div>
      {!still && (
        <motion.svg aria-hidden className="tc-wave" viewBox="0 0 1200 240" preserveAspectRatio="none" height={WAVE} style={{ y }}>
          <path className="w1" d="M0 70C120 20 220 96 360 60 500 24 600 104 760 64 900 28 1010 92 1200 48V180C1040 220 900 150 740 186 580 220 470 146 320 182 190 212 90 160 0 190Z" />
          <path className="w2" d="M0 104C130 60 240 124 380 94 520 62 640 132 790 98 930 66 1040 120 1200 84V164C1050 198 900 136 750 168 590 198 460 132 310 164 190 188 90 142 0 170Z" />
          <path className="w3" d="M0 104C130 60 240 124 380 94 520 62 640 132 790 98 930 66 1040 120 1200 84V92C1040 130 930 78 790 110 640 144 520 74 380 106 240 136 130 72 0 116ZM60 150C150 138 210 160 300 146 210 168 140 164 60 150ZM520 138C620 122 700 158 820 142 720 166 620 158 520 138ZM960 132C1040 124 1100 144 1170 132 1100 154 1030 150 960 132Z" />
        </motion.svg>
      )}
    </div>
  );
};
