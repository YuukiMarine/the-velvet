/**
 * pickers.tsx — 记账表单里的两个小选择器（第 38 批 k 从 pages/Ledger 拆出来，单笔表单和批量卡共用）。
 */
import { useState } from 'react';
import { toLocalDateKey } from '@/store';

// ── 标签选择器（收入来源 / 细分类目共用；账户另有 AccountPicker） ─────────────
/** chips 单选 + ＋自定义(持久化) + 可折叠；clearable=再点选中项可取消。 */
export function TagPicker({
  options, value, onChange, onAdd, addPlaceholder = '新类型', accent = 'primary',
  collapsedCount, expanded, onToggleExpand, clearable = true,
}: {
  options: string[]; value: string; onChange: (v: string) => void;
  onAdd?: (v: string) => void; addPlaceholder?: string; accent?: 'primary' | 'emerald';
  collapsedCount?: number; expanded?: boolean; onToggleExpand?: () => void; clearable?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const overflow = collapsedCount != null && options.length > collapsedCount;
  const collapsed = overflow && !expanded;
  const shown = collapsed ? options.slice(0, collapsedCount) : options;
  const sel = accent === 'emerald'
    ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
    : 'bg-primary/10 border-primary/40 text-primary';
  const idle = 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400';
  const dashed = 'border-dashed border-gray-300 dark:border-gray-600 text-gray-400';
  const commit = () => { const v = text.trim(); if (v) { onAdd?.(v); onChange(v); } setText(''); setAdding(false); };
  return (
    <div className="flex flex-wrap gap-2">
      {shown.map(o => (
        <button key={o} type="button" onClick={() => onChange(clearable && value === o ? '' : o)}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${value === o ? sel : idle}`}>
          {o}
        </button>
      ))}
      {overflow && (
        <button type="button" onClick={onToggleExpand} className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${dashed}`}>
          {collapsed ? `更多 ${options.length - collapsedCount!}` : '收起'}
        </button>
      )}
      {onAdd && (adding ? (
        <input autoFocus value={text} onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') { setText(''); setAdding(false); } }}
          onBlur={commit} placeholder={addPlaceholder} maxLength={8}
          className="px-3 py-1.5 w-24 rounded-full text-xs bg-white dark:bg-gray-800 border border-primary/50 text-gray-800 dark:text-white outline-none" />
      ) : (
        <button type="button" onClick={() => setAdding(true)}
          className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${dashed} hover:text-primary hover:border-primary/40 transition-colors`}>
          ＋自定义
        </button>
      ))}
    </div>
  );
}

// ── 日期快捷选择（今天/昨天/前天 + 选择器；单笔卡 / 批量卡共用） ──
export function DateQuickPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const ago = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return toLocalDateKey(d); };
  return (
    <div className="flex flex-wrap items-center gap-2">
      {([['今天', 0], ['昨天', 1]] as const).map(([lbl, n]) => {
        const dk = ago(n);
        return (
          <button
            key={lbl} type="button" onClick={() => onChange(dk)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
              value === dk
                ? 'bg-primary/10 border-primary/40 text-primary'
                : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400'
            }`}
          >
            {lbl}
          </button>
        );
      })}
      <input
        type="date" value={value}
        onChange={e => onChange(e.target.value || toLocalDateKey())}
        className="px-3 py-1.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-700 dark:text-gray-200 tabular-nums outline-none focus:border-primary"
      />
    </div>
  );
}
