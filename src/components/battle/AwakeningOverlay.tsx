import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type MutableRefObject, type RefObject } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useBoardScale } from '@/components/cheer/Cheer';
import { ModalPortal } from '@/components/ModalPortal';
import { TalkDots } from '@/components/talk/Talk';
import { copyTable, copyText } from '@/i18n/core';
import { SlotScope } from '@/themepack/SlotScope';
import { useDialogBase } from '@/ui/dialog/base';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { WakeP3, WakeP4, WakeP5, WakePlain } from './shows/WakeScenes';
import { showIn } from '@/components/cheer/showIn';
import { StreamPreview, type StreamPreviewHandle } from './StreamPreview';
import '@/components/cheer/cheer.css';
import './shows/wake.css';

/**
 * Persona 觉醒全屏动画 —— 覆盖在 PersonaCreateModal 之上，防止 AI 生成期间误触背景关闭
 * 6 句文案逐句出现（自动 + 点击可加速），四个频道四张底图（shows/WakeScenes.tsx），画面跟着念到第几句往前走
 * 通过 forwardRef 暴露 setStreamText，父组件可直接命令式更新底部流式预览——避免 prop 变化引起全 overlay 重渲染
 */

export interface AwakeningOverlayHandle {
  setStreamText: (t: string) => void;
}

const LINES = copyTable([
  '吾即是汝，汝即是吾。',
  '挣脱虚伪的牢笼吧。',
  '那囚禁灵魂的谎言，已无需再忍。',
  '此刻，燃起逆鳞的火焰——',
  '取回你真实的面具，',
  '以此咆哮，宣告世界的败北。',
]);
const AUTO_ADVANCE_MS = 2800;
const SCENES = { p3: WakeP3, p4: WakeP4, p5: WakeP5, neutral: WakePlain } as const;

interface Props {
  isOpen: boolean;
}

export const AwakeningOverlay = forwardRef<AwakeningOverlayHandle, Props>(({ isOpen }, ref) => {
  const previewRef = useRef<StreamPreviewHandle>(null);
  // 最近一次流式全文的缓冲：StreamPreview 还没挂上来时先存这儿，
  // 它一挂载就把这段补播出去（否则开头那几段 chunk 会被静默丢掉）
  const bufRef = useRef('');
  useImperativeHandle(ref, () => ({
    setStreamText: (t: string) => {
      bufRef.current = t;
      previewRef.current?.setText(t);
    },
  }), []);
  return <SlotScope slot="battle"><AwakeningInner isOpen={isOpen} previewRef={previewRef} bufRef={bufRef} /></SlotScope>;
});
AwakeningOverlay.displayName = 'AwakeningOverlay';

const AwakeningInner = ({ isOpen, previewRef, bufRef }: { isOpen: boolean; previewRef: RefObject<StreamPreviewHandle>; bufRef: MutableRefObject<string> }) => {
  const channel = useUiChannel(), bold = useBoldness(), k = useBoardScale(isOpen);
  /** 念到第几句 */
  const [n, setN] = useState(0);
  useEffect(() => { if (isOpen) setN(0); }, [isOpen]);
  useEffect(() => {
    if (!isOpen || n >= LINES.length) return;
    // 第一句不用等一整拍，屏一亮就开口
    const timer = setTimeout(() => setN((v) => v + 1), n ? AUTO_ADVANCE_MS : 900);
    return () => clearTimeout(timer);
  }, [n, isOpen]);

  // 生成完由父级收起，中途不给退：返回键 / ESC 只是吃掉
  const { ref } = useDialogBase(isOpen, () => { /* no-op */ }, true);
  const Scene = SCENES[channel], done = n >= LINES.length;

  return (
    <ModalPortal>
      <AnimatePresence>
        {isOpen && (
          <motion.div
            ref={ref} role="dialog" aria-modal="true" aria-label="人格觉醒"
            data-form={formAttr(channel)} data-n={n} data-still={!bold || undefined}
            initial={{ opacity: 0 }} animate={showIn(channel, 0.35)} exit={{ opacity: 0 }} transition={{ duration: 0.35 }}
            className={`ch-root wk wk-${channel === 'neutral' ? 'p0' : channel} fixed inset-0 ${zClass.confirm} cursor-pointer select-none overflow-hidden outline-none`}
            onClick={() => setN((v) => Math.min(v + 1, LINES.length))}
          >
            <div className="ch-b" style={{ '--k': k } as CSSProperties}>
              <Scene />
              <i aria-hidden className="wk-lit" />
              <div className="wk-lines">{LINES.slice(0, n).map((line, i) => <p key={line} style={{ '--i': i } as CSSProperties}><span>{copyText(line)}</span></p>)}</div>
              {/* AI 流式输出预览（两行小字，慢慢往上滚） */}
              <StreamPreview ref={previewRef} initial={() => bufRef.current} />
              <p className="wk-tap">{done ? <>Persona 正在觉醒<TalkDots /></> : <>点一下，往下念</>}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
};
