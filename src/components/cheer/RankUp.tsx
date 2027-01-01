/**
 * 羁绊升级：同伴升了一级，整屏放一遍。画法在 rankScenes.tsx。
 *
 * 和 Cheer 用同一块画板（390×844，--k 缩到屏幕里）、同一套进出场。不同的是这里有两个去处要选，
 * 所以不会自己关，点画面也不关；关它有四条路：两颗键、右上角的叉、ESC、安卓返回键。
 */
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ModalPortal } from '@/components/ModalPortal';
import { copyText, t } from '@/i18n/core';
import { inSlot } from '@/themepack/SlotScope';
import { useDialogBase } from '@/ui/dialog/base';
import { SheetActions } from '@/ui/dialog/parts';
import { CloseKey } from '@/ui/dialog/sheetSkins';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { triggerLevelFeedback } from '@/utils/feedback';
import { useFeedbackOnce } from '@/utils/useFeedbackOnce';
import { zClass } from '@/utils/zIndex';
import { useBoardScale } from './Cheer';
import { Leaving } from './leave';
import { RankP3, RankP4, RankP5, RankPlain } from './rankScenes';
import { showIn } from './showIn';
import './cheer.css';
import './rank-up.css';
import './motion.css';

export interface RankGift { /** 上面那句拉丁大字 */ word: string; title: string; text: string }
export interface RankUpShow {
  /** 同伴的名字（用户写的字，原样放） */
  name: string;
  /** 牌名：太阳 / Sun */
  arcana: string; latin: string;
  /** 这一级的叫法：友人、挚友…… */
  tag: string;
  from: number; rank: number; max: number;
  /** 牌面，按给的宽度画，高是宽的 1.6 倍 */
  face: (width: number) => ReactNode;
  /** 同伴自己的照片。黄频道照 P4R，站出来的是本人不是牌：有照片就用照片，染成金色 */
  photo?: string;
  /** 到手的东西，能力在前，星移在后 */
  gifts: RankGift[];
}

const SCENES = { p3: RankP3, p4: RankP4, p5: RankP5, neutral: RankPlain } as const;

const RankUpInner = ({ isOpen, onClose, onShift, ...show }: RankUpShow & {
  isOpen: boolean;
  onClose: () => void;
  /** 现在就用星移；手里没有次数就不给 */
  onShift?: () => void;
}) => {
  const skin = useUiChannel(), k = useBoardScale(isOpen), bold = useBoldness();
  const { ref } = useDialogBase(isOpen, onClose);
  useFeedbackOnce(isOpen, triggerLevelFeedback);
  const Scene = SCENES[skin];
  return (
    <ModalPortal>
      <AnimatePresence>
        {isOpen && (
          <Leaving>{({ out, quick, sweep }) => (
            <motion.div
              ref={ref} role="dialog" aria-modal="true" aria-label={`${t('mate.rank.title')}：${show.name} RANK ${show.rank}`}
              data-form={formAttr(skin)} data-scene="rank" data-still={!bold || undefined} data-out={out || undefined}
              className={`ch-root ru fixed inset-0 ${zClass.celebration} overflow-hidden outline-none`}
              initial={{ opacity: 0 }} animate={showIn(skin, 0.12)} exit={quick ? { opacity: 0 } : undefined} transition={{ duration: 0.12 }}
            >
              <div className="ch-b" style={{ '--k': k } as CSSProperties}>
                <Scene {...show}>
                  <div className="ru-go vs-foot !p-0">
                    {onShift
                      ? <SheetActions ok={copyText('使用星移')} onOk={onShift} cancel={copyText('稍后再说')} onCancel={onClose} />
                      : <SheetActions ok={copyText('欣然接受')} onOk={onClose} />}
                  </div>
                </Scene>
              </div>
              <div className={`ch-x vs-${skin}`}><CloseKey onClose={onClose} /></div>
              {sweep}
            </motion.div>
          )}</Leaving>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
};

/** 主题包给庆祝画面指定的那套形制，这里也跟着 */
export const RankUp = inSlot('celebrate', RankUpInner);
