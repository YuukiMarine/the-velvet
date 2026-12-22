/**
 * ActionSheet — 长按上下文菜单的统一承载（UI_AUDIT_V2.5.md §4.6 交互协议：
 * 「长按一律=唤出上下文菜单，菜单内再分编辑/删除」）。
 *
 * 协议约束（调用方无须重复实现）：
 *   - danger 动作恒红、恒在列表最末（组件内部排序兜底）；
 *   - 点任意动作后自动关闭；取消常驻最底部。
 */
import type { ReactNode } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { PickList } from '@/ui/dialog/PickList';
import { t } from '@/i18n/core';

export interface ActionSheetAction {
  label: string;
  icon?: ReactNode;
  /** danger 恒红且恒排最末 */
  tone?: 'default' | 'danger';
  onClick: () => void;
}

interface ActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** 顶部小标题（如被长按对象的名称），可省 */
  title?: string;
  actions: ActionSheetAction[];
}

export const ActionSheet = ({ isOpen, onClose, title, actions }: ActionSheetProps) => {
  // danger 兜底排到最末：协议要求危险操作离手指起点最远
  const sorted = [...actions].sort((a, b) => Number(a.tone === 'danger') - Number(b.tone === 'danger'));
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title={title} closable={false} list>
      <PickList items={[
        ...sorted.map((a) => ({ label: a.label, icon: a.icon, kind: a.tone === 'danger' ? 'danger' as const : 'plain' as const, onClick: () => { onClose(); a.onClick(); } })),
        { label: t('dialog.cancel'), kind: 'cancel', onClick: onClose },
      ]} />
    </SheetModal>
  );
};
