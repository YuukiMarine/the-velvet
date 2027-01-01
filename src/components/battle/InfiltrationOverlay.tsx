/**
 * 潜入战场 · 入场演出（批2 验收反馈 #4）
 *
 * 三个频道各有自己的画（shows/EnterScenes.tsx）：蓝是影时间，黄是午夜电视，红是进宫殿；粉和自定义用蓝的构图、自己的颜色。
 * 这里只管壳子：节拍、声音、放完了叫一声。
 * 时长 ~2.3s；D0（useBoldness=false / reduce-motion）只留最后那一张，0.5s 后直接进入。
 */
import { useEffect, type CSSProperties } from 'react';
import { motion, useIsPresent } from 'motion/react';
import { useBoardScale } from '@/components/cheer/Cheer';
import { ModalPortal } from '@/components/ModalPortal';
import { inSlot } from '@/themepack/SlotScope';
import { useDialogBase } from '@/ui/dialog/base';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { playSound } from '@/utils/feedback';
import { zClass } from '@/utils/zIndex';
import { showIn } from '@/components/cheer/showIn';
import { EnterP3, EnterP4, EnterP5 } from './shows/EnterScenes';
import '@/components/cheer/cheer.css';
import './shows/enter.css';

interface Props {
  /** 已经盖严了：底下可以开始准备塔里的东西，放完就不用再等 */
  onCover?: () => void;
  onDone: () => void;
}
/** 淡进来要 0.16 秒，再宽一点 */
const COVER_MS = 260;

const InfiltrationInner = ({ onCover, onDone }: Props) => {
  const bold = useBoldness(), channel = useUiChannel(), k = useBoardScale(true);
  // 自己会放完，中途不给退。淡出一开始就撒手，焦点好让给紧接着出来的塔屏
  const here = useIsPresent();
  const { ref } = useDialogBase(here, () => { /* no-op */ }, true);

  useEffect(() => {
    playSound('/battle-start.mp3', 0.85);
    const cover = setTimeout(() => onCover?.(), COVER_MS), timer = setTimeout(onDone, bold ? 2300 : 500);
    return () => { clearTimeout(cover); clearTimeout(timer); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const Scene = channel === 'p4' ? EnterP4 : channel === 'p5' ? EnterP5 : EnterP3;
  // portal 到 body：战场页在 PageShell 的 stacking context 内，页内浮层对外只等效
  // z=1，底部导航（z-40）会盖在潜入演出上（见 components/ModalPortal.tsx）。
  return (
    <ModalPortal>
      <motion.div
        ref={ref} role="dialog" aria-modal="true" aria-label="潜入 · 影时间"
        data-form={formAttr(channel)} data-still={!bold || undefined}
        initial={{ opacity: 0 }} animate={showIn(channel, 0.16)} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
        className={`nf nf-${channel === 'neutral' ? 'p0' : channel} fixed inset-0 ${zClass.pop} overflow-hidden select-none outline-none`}
      >
        <div className="ch-b" style={{ '--k': k } as CSSProperties}><Scene /></div>
      </motion.div>
    </ModalPortal>
  );
};
export const InfiltrationOverlay = inSlot('battle', InfiltrationInner);
