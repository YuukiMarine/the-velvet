/** 「记录」页的筛选：改一项列表就跟着变，底部按钮上写着现在能看到几条 */
import { SheetModal } from '@/components/SheetModal';
import { copyTable, copyText, t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { CheckRow, Chips, Field } from '@/ui/dialog/parts';
import { filterCount, NO_FILTER } from './filter';
import type { RecordFilter, RecordSource } from './filter';

const SOURCES = copyTable({ all: '全部', local: '手动记录', todo: '任务完成', battle: '战斗奖励' });
export const sourceName = (s: RecordSource): string => copyText(SOURCES[s]);

export const FilterSheet = ({ open, onClose, value, onChange, found, years, months }: {
  open: boolean; onClose: () => void; value: RecordFilter; onChange: (f: RecordFilter) => void; /** 现在能看到几条 */ found: number;
  /** 有记录的年份，新的在前 */ years: number[]; /** 选中那年里有记录的月份 */ months: number[];
}) => {
  const names = useAppStore((s) => s.settings.attributeNames), set = (x: Partial<RecordFilter>) => onChange({ ...value, ...x });
  return (
    <SheetModal
      isOpen={open} onClose={onClose} title="筛选记录"
      footer={(
        <div className="flex gap-3">
          <button type="button" className="flex-1 rounded-xl bg-gray-100 disabled:opacity-50 dark:bg-gray-800" disabled={!filterCount(value)} onClick={() => onChange({ ...NO_FILTER, q: value.q })}>清除</button>
          <button type="button" className="flex-1 rounded-xl bg-primary text-white" onClick={onClose}>{`看这 ${found} 条`}</button>
        </div>
      )}
    >
      <div className="space-y-5">
        <Field label="加了哪项属性（可多选）" group>
          <Chips label="属性" items={(Object.keys(names) as AttributeId[]).map((k) => ({ value: k, label: names[k] }))} value={value.attrs} onPick={(k) => set({ attrs: value.attrs.includes(k) ? value.attrs.filter((x) => x !== k) : [...value.attrs, k] })} />
        </Field>
        <Field label="怎么来的" group><Chips label="来源" items={(Object.keys(SOURCES) as RecordSource[]).map((k) => ({ value: k, label: sourceName(k) }))} value={value.source} onPick={(source) => set({ source })} /></Field>
        <Field label="哪一年" group><Chips label="年份" items={[{ value: 0, label: '不限' }, ...years.map((y) => ({ value: y, label: String(y) }))]} value={value.year ?? 0} onPick={(y) => set({ year: y || null, month: null })} /></Field>
        {value.year != null && (
          <Field label="哪个月" group><Chips cols={4} label="月份" items={[{ value: 0, label: '不限' }, ...months.map((m) => ({ value: m, label: t('record.month', { m }) }))]} value={value.month ?? 0} onPick={(m) => set({ month: m || null })} /></Field>
        )}
        <CheckRow checked={value.key} onChange={(key) => set({ key })} title="只看重要的" hint="打了星的、升级、解锁成就和技能" />
      </div>
    </SheetModal>
  );
};
