/** 写下一个愿望。刻意只要一个标题：愿望是远处的灯，这时候多填几格只会让人写不出来，细节等它真的动起来再补。 */
import { useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { useAppStore } from '@/store';
import { Field, SheetActions } from '@/ui/dialog/parts';
import { triggerSuccessFeedback } from '@/utils/feedback';

export const WishAddSheet = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const [title, setTitle] = useState(''), [busy, setBusy] = useState(false), [was, setWas] = useState(open);
  if (open !== was) { setWas(open); if (open) setTitle(''); }
  const save = async () => {
    const x = title.trim();
    if (!x || busy) return;
    setBusy(true);
    try { await useAppStore.getState().addWish({ title: x, source: 'manual' }); triggerSuccessFeedback(); onClose(); } finally { setBusy(false); }
  };
  return (
    <SheetModal isOpen={open} onClose={onClose} busy={busy} title="写下一个愿望" footer={<SheetActions ok="记下" disabled={!title.trim()} busy={busy} onOk={() => void save()} onCancel={onClose} />}>
      <Field hint="愿望不会出现在今日任务里。以后记录时把事挂上去，这里会显示进度。">
        <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="想实现的事…" aria-label="愿望标题" className="w-full px-3.5 py-3 text-[16px] font-semibold" />
      </Field>
    </SheetModal>
  );
};
