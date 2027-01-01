/**
 * 庆祝画面怎么走：不再是到点淡掉。done 那种横条是零件各自飞走；整屏的是一道频道色的斜带扫过去，扫到正中时底下已经换回原来那页。
 * 动作全在 motion.css 里，认 data-out；这里只管三件事：告诉画面该走了、数够时间再拆、给整屏的递上那道带子。
 * 退场和样式里的动画从同一刻数起，所以不用 motion 的 exit（它自己有一套时钟，机器一忙就没演完先被收掉）。
 */
import { useEffect, type ReactNode } from 'react';
import { usePresence } from 'motion/react';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';

/** 毫秒，和 motion.css 里的时间对着改 */
const LEAVE = { done: 250, full: 420 };

/** 包在 AnimatePresence 里。out = 该走了；quick = 不演（自定义主题、关了动效），照旧淡掉就行；sweep 放在画面最后 */
export const Leaving = ({ full = true, children }: { full?: boolean; children: (to: { out: boolean; quick: boolean; sweep: ReactNode }) => ReactNode }) => {
  const skin = useUiChannel(), ms = useBoldness() && skin !== 'neutral' ? LEAVE[full ? 'full' : 'done'] : 0, [here, gone] = usePresence();
  useEffect(() => {
    if (here) return;
    if (!ms) { gone?.(); return; }
    const t = window.setTimeout(() => gone?.(), ms + 30);
    return () => window.clearTimeout(t);
  }, [here, gone, ms]);
  return children({ out: !here, quick: !ms, sweep: !here && full && ms > 0 ? <i aria-hidden className="ch-go" /> : null });
};
