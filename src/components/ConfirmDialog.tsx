/**
 * ConfirmDialog —— 确认窗：一句话加两三个选项（UI_AUDIT_V2.5.md §5：收口全仓手写确认弹窗）。
 *
 * 约束：
 *   - 选项从上到下（素的那套从左到右）的顺序：取消在前、危险 / 主操作在后。actions 模式下排序权在调用方，守同一约定。
 *   - z 用 zClass.confirm（60）：可叠在 SheetModal（50）之上做二段确认。
 *   - AnimatePresence 在组件内部包条件渲染，exit 才真正播放（审计 B14 根治模式——
 *     绝不允许 if(!isOpen) return null 写在它外侧）。
 *   - busy=true 时三条关闭通道（backdrop / ESC / Android back）与全部按钮一并锁死，防止提交中误关导致状态分叉。
 * 三个频道的画法在 ui/dialog/confirmViews.tsx。
 */
import { useId, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import { zClass } from '@/utils/zIndex';
import type { MarkName } from '@/ui/Mark';
import { ChannelScope } from '@/ui/useUiChannel';
import { useDialogBase, useDialogSkin } from '@/ui/dialog/base';
import { usePageDialog } from '@/ui/pageLive';
import type { DialogOption } from '@/ui/dialog/choice';
import { ConfirmP3, ConfirmP4, ConfirmP5, ConfirmPlain } from '@/ui/dialog/confirmViews';

type ConfirmTone = 'default' | 'danger' | 'warning';

export interface ConfirmAction {
  label: string;
  onClick: () => void;
  /** cancel = 什么都不做就走的那条：三套皮都给它画叉 */
  tone?: 'default' | 'cancel' | 'danger' | 'primary';
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  title?: string;
  description?: string;
  /** 富内容槽：渲染在描述下方（输入框 / 列表 / 进度等） */
  children?: ReactNode;
  icon?: MarkName;
  tone?: ConfirmTone;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** 提供时取代「取消 / 确认」两条（最多 3 个，多余裁掉）；排序须守「取消在前、危险 / 主操作在后」 */
  actions?: ConfirmAction[];
  busy?: boolean;
  /** 强制暗色语境：portal 根加 `dark` 类，使弹窗按 dark: 变体渲染（嵌入暗色场景用） */
  forceDark?: boolean;
}

const VIEW = { p3: ConfirmP3, p4: ConfirmP4, p5: ConfirmP5, neutral: ConfirmPlain };
const KIND: Record<NonNullable<ConfirmAction['tone']>, DialogOption['kind']> = { default: 'plain', cancel: 'cancel', primary: 'primary', danger: 'danger' };

export const ConfirmDialog = ({
  isOpen: wanted, title = '确认操作', description, children, icon, tone = 'default', confirmText = '确认', cancelText = '取消', onConfirm, onCancel, actions, busy = false, forceDark = false,
}: ConfirmDialogProps) => {
  const titleId = useId(), descId = useId(), isOpen = usePageDialog(wanted);
  const { ref, kb } = useDialogBase(isOpen, onCancel, busy);
  const skin = useDialogSkin(forceDark), View = VIEW[skin];
  const options: DialogOption[] = actions
    ? actions.slice(0, 3).map((a) => ({ label: a.label, kind: KIND[a.tone ?? 'default'], onClick: a.onClick }))
    : [{ label: cancelText, kind: 'cancel', onClick: onCancel }, { label: confirmText, kind: tone === 'default' ? 'primary' : 'danger', onClick: onConfirm }];

  return createPortal(
    <ChannelScope.Provider value={skin}>
      <AnimatePresence>
        {isOpen && (
          <View
            key="confirm" boxRef={ref} titleId={titleId} descId={descId} title={title} description={description} icon={icon} tone={tone}
            options={options} busy={busy} kb={kb} onDismiss={onCancel} className={`${zClass.confirm} ${forceDark ? 'dark' : ''}`}
          >
            {children}
          </View>
        )}
      </AnimatePresence>
    </ChannelScope.Provider>,
    document.body,
  );
};
