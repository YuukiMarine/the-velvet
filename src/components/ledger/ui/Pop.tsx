/**
 * Pop — 从表单里再升起来的一张选择面板（第 38 批 s）：选日期、选账户、选类别。
 *
 * 替掉原来直接塞进表单的系统日期框和一整排账户药丸：选完就收，表单本身保持一屏。
 * 层级在 SheetModal 之上、确认框之下；返回键 / ESC / 点外面都只关这一层（各自的栈管着）。
 */
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { springSoft } from '@/utils/motion';
import { useBackHandler } from '@/utils/useBackHandler';
import { useKeyboardInset } from '@/utils/useKeyboardInset';
import { useModalA11y } from '@/utils/useModalA11y';
import { useOverlayPresence } from '@/ui/overlayPause';
import { useDialogSkin } from '@/ui/dialog/base';
import { zClass } from '@/utils/zIndex';
import { LkIcon } from './icons';
import './ledger-ui.css';

export function LkPop({ open, onClose, title, side, children, foot, testId }: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** 标题右边；不传就是一个关闭叉 */
  side?: ReactNode;
  children: ReactNode;
  /** 不跟着滚的底部按钮 */
  foot?: ReactNode;
  testId?: string;
}) {
  const skin = useDialogSkin();
  useOverlayPresence(open);
  const ref = useModalA11y(open, onClose);
  useBackHandler(open, onClose);
  const kb = useKeyboardInset(open);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          className={`lk lk-popback ${skin === 'p3' ? 'p3-sea dark' : ''} fixed inset-0 flex items-end justify-center ${zClass.pop}`}
          data-form={skin === 'neutral' ? 'plain' : skin}
          style={kb ? { top: kb.top, paddingBottom: kb.inset } : undefined}
          onClick={onClose}
        >
          <motion.div
            ref={ref} role="dialog" aria-modal="true" aria-label={title} data-testid={testId} className="lk-pop"
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={springSoft}
            style={kb ? { maxHeight: kb.height, paddingBottom: 0 } : undefined}
            onClick={e => e.stopPropagation()}
          >
            <div className="lk-pophead">
              <b>{title}</b>
              {side ?? <button type="button" className="lk-iconbtn" aria-label="关闭" onClick={onClose}><LkIcon name="x" size={21} /></button>}
            </div>
            <div className="lk-popbody">{children}</div>
            {foot && <div className="lk-popfoot">{foot}</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
