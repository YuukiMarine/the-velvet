/**
 * 潜入战场 · 入场演出（批2 验收反馈 #4）
 *
 * 三个频道各有自己的画（shows/EnterScenes.tsx）：蓝是影时间，黄是午夜电视，红是进宫殿；粉和自定义用蓝的构图、自己的颜色。
 * 这里只管壳子：节拍、声音、什么时候收场。
 * 1.9 秒时画面停住、字还摆着，这时才叫外面去搭塔（onDone）；塔画好了外面把它撤下，才放收场那三分之一秒。
 * 所以手机慢的时候多停的是那张标题，不是一片黑（以前收场放完才搭塔，慢的手机上要黑将近一秒，看着就是闪）。
 * D0（useBoldness=false / reduce-motion）只留最后那一张，0.5s 后直接进入。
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
/** 画面停住的那一刻；收场多长（enter.css 里的 [data-out]） */
const REST_MS = 1900, OUT_S = 0.32;

const InfiltrationInner = ({ onCover, onDone }: Props) => {
  const bold = useBoldness(), channel = useUiChannel(), k = useBoardScale(true);
  // 自己会放完，中途不给退。收场一开始就撒手，焦点好让给紧接着出来的塔屏
  const here = useIsPresent();
  const { ref } = useDialogBase(here, () => { /* no-op */ }, true);

  useEffect(() => {
    playSound('/battle-start.mp3', 0.85);
    const cover = setTimeout(() => onCover?.(), COVER_MS), timer = setTimeout(onDone, bold ? REST_MS : 500);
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
        data-form={formAttr(channel)} data-still={!bold || undefined} data-out={!here || undefined}
        initial={{ opacity: 0 }} animate={showIn(channel, 0.16)} exit={{ opacity: 0, transition: { duration: 0.16, delay: bold ? OUT_S : 0 } }} transition={{ duration: 0.16 }}
        className={`nf nf-${channel === 'neutral' ? 'p0' : channel} fixed inset-0 ${zClass.pop} overflow-hidden select-none outline-none`}
      >
        <div className="ch-b" style={{ '--k': k } as CSSProperties}><Scene /></div>
      </motion.div>
    </ModalPortal>
  );
};
export const InfiltrationOverlay = inSlot('battle', InfiltrationInner);
