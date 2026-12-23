/**
 * 「行动」两个子页右下角那颗「加一条」。蓝是写着字的斜条，黄是蓝色四角星，红是五角星，自定义是圆钮。
 * mark 给了就写字不画加号（补录过去某一天），颜色也换一种，免得以为是记今天的。
 * 外壳用 useFabDodge 给行尾的小钮让位；定位放外壳上，按钮自己的按压动画不受影响。
 */
import { motion } from 'motion/react';
import { P5R, P5StarFab } from '@/components/p5r/kit';
import { SlantButton } from '@/components/p3r/kit';
import { P4Sparkle } from '@/ui/p4Kit';
import { useFabDodge } from '@/ui/useFabDodge';
import { useUiChannel } from '@/ui/useUiChannel';
import { TAP } from '@/utils/motion';

export const AddFab = ({ label, word, mark, onTap }: { label: string; /** 蓝频道写在斜条上的字 */ word: string; mark?: string; onTap: () => void }) => {
  const channel = useUiChannel(), dodge = useFabDodge(), hot = !!mark;
  const big = channel === 'p4' || channel === 'p5';
  return (
    <div ref={dodge.ref} style={dodge.style} className="fixed bottom-[calc(6rem+var(--trial-strip-h,0px))] right-5 z-40 wide:bottom-[calc(2rem+var(--trial-float-h,0px))] wide:right-8">
      {channel === 'p3' ? (
        <SlantButton tone={hot ? 'danger' : 'primary'} ariaLabel={label} className="text-[20px]" onClick={onTap}
          style={{ padding: '14px 34px', boxShadow: '0 14px 28px rgba(var(--p3r-blue-rgb,27,87,255),0.32)' }}>{word}</SlantButton>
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
