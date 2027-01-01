/**
 * 结算的幕布（12-31 作者：结算画面会闪）。打完的大字 → 战利品 → 领奖是三张各管各的整屏画，前一张收了、后一张还没开的那一会儿，
 * 底下的塔和大厅会露出来一闪。这块不透明的底从头垫到尾，颜色和打完那张大字的底一样，接得上。
 * 在塔和战斗上面、几张结算画面下面。
 */
import { motion, useIsPresent } from 'motion/react';
import { ModalPortal } from '@/components/ModalPortal';
import { useCoverPage } from '@/ui/coverPage';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { zClass } from '@/utils/zIndex';
import '@/components/cheer/cheer.css';
import '@/components/cheer/shout.css';

export const ResultCurtain = () => {
  const skin = useUiChannel(), here = useIsPresent();
  useCoverPage(here, 0);
  return <ModalPortal><motion.div aria-hidden data-form={formAttr(skin)} className={`sh-over fixed inset-0 ${zClass.curtain}`} initial={false} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} /></ModalPortal>;
};

/** 刚挂上的东西真的画出来了：等两帧。切到后台时没有帧，最多等 0.3 秒 */
export const painted = (): Promise<void> => new Promise((done) => {
  const late = window.setTimeout(done, 300);
  requestAnimationFrame(() => requestAnimationFrame(() => { window.clearTimeout(late); done(); }));
});
