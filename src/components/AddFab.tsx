/**
 * 「行动」两个子页右下角那颗「加一条」。蓝是写着字的斜条，黄是蓝色四角星，红是五角星，自定义是圆钮。
 * mark 给了就写字不画加号（补录过去某一天），颜色也换一种，免得以为是记今天的。
 * 外壳用 useFabDodge 给行尾的小钮让位；定位放外壳上，按钮自己的按压动画不受影响。
 */
import { motion } from 'motion/react';
import { P5R, P5StarFab } from '@/components/p5r/kit';
import { SlantButton } from '@/components/p3r/kit';
import { P4Sparkle } from '@/ui/p4Kit';
import type { UIChannel } from '@/ui/channel';
import { useFabDodge, type FabShape } from '@/ui/useFabDodge';
import { useShellChannel } from '@/ui/useUiChannel';
import { TAP } from '@/utils/motion';

/** 每个频道这颗键的轮廓（量自下面的图形，红的连影子一起算）：蓝的斜条当方的算 */
const SHAPE: Record<UIChannel, FabShape | undefined> = {
  p3: undefined,
  p4: [[0, 0], [0.19, 0.06], [0.34, 0.16], [0.44, 0.31], [0.5, 0.5], [0.56, 0.31], [0.66, 0.16], [0.81, 0.06], [1, 0]],
  p5: [[0.08, 0], [0.34, 0.15], [0.4, 0.46], [0.62, 0.27], [0.95, 0.31], [0.96, 0]],
  neutral: [[0, 0], [0.07, 0.25], [0.25, 0.43], [0.5, 0.5], [0.75, 0.43], [0.93, 0.25], [1, 0]],
};

export const AddFab = ({ label, word, mark, onTap }: { label: string; /** 蓝频道写在斜条上的字 */ word: string; mark?: string; onTap: () => void }) => {
  const channel = useShellChannel(), dodge = useFabDodge(SHAPE[channel]), hot = !!mark;
  const big = channel === 'p4' || channel === 'p5';
  return (
    <div ref={dodge.ref} data-coach="add" style={dodge.style} className="fixed bottom-[calc(6rem+var(--bottom-nav-safe-height,0px)+var(--trial-strip-h,0px))] right-5 z-40 wide:bottom-[calc(2rem+var(--app-safe-bottom,0px)+var(--trial-float-h,0px))] wide:right-8">
      {channel === 'p3' ? (
        <SlantButton tone={hot ? 'danger' : 'primary'} ariaLabel={label} className="text-[17px]" onClick={onTap}
          style={{ minHeight: 44, padding: '10px 26px', boxShadow: '0 10px 20px rgba(var(--p3r-blue-rgb,27,87,255),0.3)' }}>{word}</SlantButton>
      ) : (
        <motion.button type="button" whileTap={TAP} onClick={onTap} aria-label={label}
          className={`relative flex items-center justify-center text-white ${big ? 'h-16 w-16' : `h-14 w-14 rounded-full shadow-lg ${hot ? 'bg-amber-500 shadow-amber-500/30' : 'bg-primary shadow-primary/30'}`}`}>
          {channel === 'p4' && <P4Sparkle size={64} color={hot ? 'var(--p4-ink, #131313)' : 'var(--ui-accent)'} className="absolute inset-0" style={{ filter: 'drop-shadow(0 3px 0 rgba(19,19,19,0.3))' }} />}
          {channel === 'p5' && <P5StarFab seed={hot ? 6 : 11} face={hot ? P5R.ink : P5R.red} />}
          {mark ? <span className="relative text-xl font-black leading-none">{mark}</span> : (
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={big ? 2.6 : 2} strokeLinecap="round" className={`relative ${channel === 'p4' ? 'h-5 w-5' : 'h-6 w-6'}`} aria-hidden><path d="M12 4.500v15m7.500-7.500h-15" /></svg>
          )}
        </motion.button>
      )}
    </div>
  );
};
