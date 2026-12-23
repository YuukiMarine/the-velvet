/**
 * 「挂到某个愿望」（PRD_V2.6 §1.3）。记一件事、助手的记录卡共用。愿望进度（「已完成相关任务 N 次」）
 * 唯一的数据来源就是这里挂上去的 wishId，不挂就永远是 0；没有在途愿望时整个不渲染，不抢主输入的戏。
 */
import { useAppStore } from '@/store';
import { Chips, Field } from '@/ui/dialog/parts';

export function WishMountPicker({ value, onChange, compact = false }: { value?: string; onChange: (wishId: string | undefined) => void; /** 助手那张卡上地方小，去掉说明 */ compact?: boolean }) {
  const wishes = useAppStore((s) => s.wishes), active = wishes.filter((w) => w.status === 'active' && !w.parentId);
  if (!active.length) return null;
  return (
    <Field label="挂到愿望" hint={compact ? undefined : '可不选。挂上以后会计入那个愿望的进度'} group>
      <Chips label="愿望" items={active.map((w) => ({ value: w.id, label: w.title.length > 12 ? `${w.title.slice(0, 12)}…` : w.title }))} value={value ?? ''} onPick={(id) => onChange(id === value ? undefined : id)} />
    </Field>
  );
}
