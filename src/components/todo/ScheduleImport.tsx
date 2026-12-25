/**
 * 拍一张课表 / 日程表，一次建一批任务（走看图的模型，没配就没有这一项）。
 * 读出来的先列给人勾，勾完再建：带星期的按周重复，没有星期的每天一次。
 */
import { useRef, useState } from 'react';
import { CameraIcon } from '@/components/settingsIcons';
import { SheetModal } from '@/components/SheetModal';
import { copyTable, copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { AltButton, CheckRow, Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { getVisionAIConfig } from '@/utils/aiClient';
import { triggerSuccessFeedback } from '@/utils/feedback';
import { downscaleDataUrl, readAsDataUrl } from '@/utils/imageCrop';
import { extractScheduleFromImage } from '@/utils/visionIntake';
import type { ScheduleIntakeItem } from '@/utils/visionIntake';

const WEEKDAYS = copyTable(['周日', '周一', '周二', '周三', '周四', '周五', '周六']);

/** 表单最上面那颗：选图 → 读 → 交出去 */
export const ScheduleShot = ({ onItems }: { onItems: (items: ScheduleIntakeItem[]) => void }) => {
  const settings = useAppStore((s) => s.settings), file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  if (!getVisionAIConfig(settings)) return null;
  const read = async (f: File) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const items = await extractScheduleFromImage(await downscaleDataUrl(await readAsDataUrl(f)), settings);
      if (items.length) onItems(items); else setError('这张图里没读出可导入的条目——换一张更清晰/更正的试试');
    } catch (e) {
      setError(e instanceof Error ? e.message : '解析失败，稍后再试');
    } finally { setBusy(false); }
  };
  return (
    <div>
      <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />
      <AltButton className="w-full" disabled={busy} onClick={() => file.current?.click()}><CameraIcon className="h-5 w-5" /><span>{busy ? '正在读取课表…' : '拍一张课表 / 日程表，一次导入一批'}</span></AltButton>
      <FormError>{error}</FormError>
    </div>
  );
};

/** 读出来的逐条勾选，统一归到一个属性 */
export const ScheduleSheet = ({ items, onClose }: { items: ScheduleIntakeItem[] | null; onClose: () => void }) => {
  const names = useAppStore((s) => s.settings.attributeNames), addTodo = useAppStore((s) => s.addTodo);
  const [seen, setSeen] = useState(items), [off, setOff] = useState<Set<number>>(new Set()), [attr, setAttr] = useState<AttributeId>('knowledge'), [busy, setBusy] = useState(false);
  // 关上以后还要放完退场，内容先留着；换了一批就从全选开始
  if (items && items !== seen) { setSeen(items); setOff(new Set()); }
  const list = seen ?? [], picked = list.filter((_, i) => !off.has(i));
  const save = async () => {
    if (busy) return;
    setBusy(true);
    try {
      for (const it of picked) {
        await addTodo({ title: (it.time ? `${it.time} ${it.title}` : it.title).slice(0, 30), attribute: attr, points: 1, frequency: 'single', repeatDaily: it.weekdays.length === 0, weekdays: it.weekdays, isActive: true });
      }
      triggerSuccessFeedback(); onClose();
    } finally { setBusy(false); }
  };
  return (
    <SheetModal isOpen={!!items} onClose={onClose} busy={busy} title="课表导入 · 确认" footer={<SheetActions ok={`导入 ${picked.length} 项`} disabled={!picked.length} busy={busy} onOk={() => void save()} onCancel={onClose} />}>
      <div className="space-y-5">
        <Field label="统一归入" group><Chips cols={5} label="属性" value={attr} onPick={setAttr} items={(Object.keys(names) as AttributeId[]).map((k) => ({ value: k, label: names[k] }))} /></Field>
        <Field label="读出来的条目" hint="带星期的条目会建成按周重复的任务，没有星期信息的建成每日任务；点数默认 +1，导入后可逐条编辑。" group>
          <div className="space-y-2">
            {list.map((it, i) => (
              <CheckRow key={i} checked={!off.has(i)} title={it.title} hint={[it.weekdays.length ? it.weekdays.map((d) => copyText(WEEKDAYS[d])).join(' ') : copyText('每日'), it.time].filter(Boolean).join(' · ')}
                onChange={(on) => setOff((v) => { const next = new Set(v); if (on) next.delete(i); else next.add(i); return next; })} />
            ))}
          </div>
        </Field>
      </div>
    </SheetModal>
  );
};
