import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useBoardScale } from '@/components/cheer/Cheer';
import { fitPx } from '@/components/cheer/fit';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { SHADOW_ACCENT_BY_WEAKNESS } from '@/constants';
import { useT } from '@/i18n/core';
import { inSlot } from '@/themepack/SlotScope';
import type { AttributeId } from '@/types';
import { useDialogBase } from '@/ui/dialog/base';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { showIn } from '@/components/cheer/showIn';
import { WarnP3, WarnP4, WarnP5, WarnPlain } from './shows/WarnScenes';
import '@/components/cheer/cheer.css';
import './shows/warn.css';

/**
 * Shadow 识破完成时播放的 WARNING 动画：警告大字闪三下，影子现身，报上名字 / 等级 / 弱点。
 * 四个频道四张底图（shows/WarnScenes.tsx），节拍是同一份，总时长 3.55 秒（名字和弱点停 2.25 秒）。
 * 两处用它的显形仪式都已经把它放进 ModalPortal，这里不再单独挂 body
 */

const stay = () => { /* 自己会放完，不给退 */ };
const SCENES = { p3: WarnP3, p4: WarnP4, p5: WarnP5, neutral: WarnPlain } as const;

interface Props {
  isOpen: boolean;
  shadowName: string;
  level: number;
  weakAttribute?: AttributeId;
  weakAttributeName?: string;
  /** 终局的伪神：整屏镀金 */
  gold?: boolean;
  onDone: () => void;
  /** 返回键 / ESC 怎么走；不给 = 只能等它放完 */
  onBack?: () => void;
}

const WarningInner = ({ isOpen, shadowName, level, weakAttribute, weakAttributeName, gold, onDone, onBack }: Props) => {
  const t = useT(), channel = useUiChannel(), bold = useBoldness(), k = useBoardScale(isOpen);
  const [phase, setPhase] = useState<'warn' | 'reveal' | 'out'>('warn');
  // 回调走 ref（第 17 批）：以前 onDone 进依赖，调用方每次渲染都给新的，一重渲染就从头计时，这层全屏迟迟不退
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const { ref } = useDialogBase(isOpen, onBack ?? stay, !onBack);

  useEffect(() => {
    if (!isOpen) return;
    setPhase('warn');
    const t1 = setTimeout(() => setPhase('reveal'), 900);
    const t2 = setTimeout(() => setPhase('out'), 3150); // reveal 停留延长 0.75s
    const t3 = setTimeout(() => onDoneRef.current(), 3550);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); };
  }, [isOpen]);

  const Scene = SCENES[channel], word = t('battle.warning');
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          ref={ref} role="dialog" aria-modal="true" aria-label={`${shadowName} 显形`}
          data-form={formAttr(channel)} data-phase={phase} data-still={!bold || undefined} data-gold={gold || undefined}
          initial={{ opacity: 0 }} animate={showIn(channel, 0.16)} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          className={`ch-root wr wr-${channel === 'neutral' ? 'p0' : channel} fixed inset-0 ${zClass.celebration} cursor-default select-none overflow-hidden outline-none`}
          style={{ '--wr-weak': weakAttribute ? SHADOW_ACCENT_BY_WEAKNESS[weakAttribute].eye : '#ef4444' } as CSSProperties}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="ch-b" style={{ '--k': k } as CSSProperties}>
            <Scene level={level} weak={weakAttribute} />
            <p aria-hidden className="wr-w" style={{ '--n': [...word].length } as CSSProperties}>{[...word].map((c, i) => <b key={i} style={{ '--i': i } as CSSProperties}>{c}</b>)}</p>
            {phase !== 'warn' && (
              <div className="wr-who">
                <p className="wr-lv">Lv.{level} <i>{t('battle.shadow')}</i></p>
                <h2 style={{ fontSize: fitPx(shadowName, 318, 42) }}>{shadowName}</h2>
                {weakAttributeName && <p className="wr-weak"><small>弱点</small>{weakAttribute && <P5AttrGlyph id={weakAttribute} size={17} color="currentColor" />}{weakAttributeName}</p>}
                <p className="wr-line">已具现于你的内心，准备好战斗。</p>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
export const ShadowWarningOverlay = inSlot('battle', WarningInner);
