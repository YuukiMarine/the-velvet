/**
 * 回归补记日历（PRD_V2.6 §12，仅 recent 档 7–14 天）。
 *
 * 【为什么不是一排空输入框】
 * 让人凭空写出 10 天的日记是不可能完成的任务——**回忆很难，认出来很容易**。
 * 所以每天点开给的是一排 chip：从用户自己近 60 天的记录里按频次挑出来的常做的事。
 * 「跑步」「读书」「加班」，一点即记。自由输入留着，但不是主路径。
 *
 * 【别把日子画成空的】
 * 每一格都带上 App 已知的信息（周几、是不是周末）。给每天一点纹理，
 * 它才是记忆的抓手；十个一模一样的空格子只是一堵洞。
 *
 * 【「那天在休息」】
 * 一键把某天标成休息。不加点、不算数，但那一格从"空"变成了"我选择的"。
 * 这一下的心理差别很大：从"我没做到"变成"我在休息"。
 */
import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useAppStore } from '@/store';
import type { BackfillEntry } from '@/types';
import { BufferedTextInput } from '@/components/ui/BufferedTextInput';
import { AltButton } from '@/ui/dialog/parts';
import { triggerLightHaptic } from '@/utils/feedback';
import { copyText } from '@/i18n/core';

const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
const resting = () => copyText('那几天在休息');
/** 一行七天，上下两行的周几对得齐；屏幕太窄、一格不到 36px 时自动少排几列（每格自己写着周几，不靠对齐也认得出） */
const DAY_GRID = { display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fill, minmax(max(36px, calc((100% - 37px) / 7)), 1fr))' } as const;

/** 一排小号的格子：常做的事能有八条，用标准大小要多占两行，输入框就被挤到屏幕外面去了 */
const Tags = ({ label, items, on = false, onPick }: { label: string; items: string[]; on?: boolean; onPick: (text: string) => void }) => (
  <div role="group" aria-label={label} className="vf-chips !gap-1.5">
    {items.map(t => (
      <button key={t} type="button" className="vf-chip !min-h-9 !px-3 !py-1 !text-[13px]" aria-pressed={on} onClick={() => onPick(t)}>
        {on ? `${t} ×` : `＋ ${t}`}
      </button>
    ))}
  </div>
);

export function ReturnBackfillCalendar({
  days, entries, onChange, onBack,
}: {
  days: string[];
  entries: BackfillEntry[];
  onChange: (next: BackfillEntry[]) => void;
  onBack: () => void;
}) {
  const getBackfillSuggestions = useAppStore(s => s.getBackfillSuggestions);
  const suggestions = useMemo(() => getBackfillSuggestions(8), [getBackfillSuggestions]);
  const [openDay, setOpenDay] = useState<string | null>(days[days.length - 1] ?? null);
  const [draft, setDraft] = useState('');

  const countOf = (k: string) => entries.filter(e => e.dateKey === k).length;
  const add = (dateKey: string, text: string) => {
    if (!text.trim()) return;
    if (entries.some(e => e.dateKey === dateKey && e.text === text)) return;
    onChange([...entries, { dateKey, text }]);
    triggerLightHaptic();
  };
  const removeAt = (dateKey: string, text: string) =>
    onChange(entries.filter(e => !(e.dateKey === dateKey && e.text === text)));

  const recorded = entries.filter(e => e.dateKey === openDay).map(e => e.text);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-bold">补记 · 已记 {entries.length} 条</span>
        {/* 带回箭头：这是一步「返回」，不带箭头看起来像不可逆的放弃 */}
        <AltButton className="vf-sm" onClick={onBack}><span aria-hidden>←</span>算了</AltButton>
      </div>

      {/* 日期格 */}
      <div role="group" aria-label="挑一天" className="vf-chips" style={DAY_GRID}>
        {days.map(k => {
          const d = new Date(k + 'T00:00:00');
          const n = countOf(k);
          const weekend = d.getDay() === 0 || d.getDay() === 6;
          return (
            <button
              key={k} type="button" className="vf-chip" aria-pressed={openDay === k}
              aria-label={`${d.getMonth() + 1}月${d.getDate()}日 周${WEEK[d.getDay()]}${n ? `，记了 ${n} 条` : ''}`}
              onClick={() => { setOpenDay(openDay === k ? null : k); setDraft(''); }}
            >
              <span className="flex flex-col items-center gap-1 leading-none">
                <span className={`text-xs leading-none ${weekend ? 'font-black' : 'font-medium opacity-70'}`}>{WEEK[d.getDay()]}</span>
                <span className="text-[15px] leading-none tabular-nums">{d.getDate()}</span>
                {/* 有几条就画几个点——不用数字，格子太小 */}
                <span className="flex h-1 items-center gap-[3px]">
                  {Array.from({ length: Math.min(3, n) }).map((_, i) => <span key={i} className="h-1 w-1 rounded-full bg-current" />)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* 展开的那一天 */}
      <AnimatePresence mode="wait">
        {openDay && (
          <motion.div
            key={openDay}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            <div className="vf-group space-y-3">
              {recorded.length > 0 && <Tags on label="已记下的，点一下拿掉" items={recorded} onPick={t => removeAt(openDay, t)} />}
              {/* 常做的事 —— 靠识别不靠回忆 */}
              {suggestions.length > 0 && (
                <Tags label="常做的事，点一下记上" items={suggestions.map(s => s.text).filter(t => !recorded.includes(t))} onPick={t => add(openDay, t)} />
              )}

              <div className="flex items-stretch gap-2">
                <BufferedTextInput
                  value={draft}
                  onCommit={setDraft}
                  debounceMs={150}
                  placeholder="那天还做了什么…"
                  className="min-w-0 flex-1 px-3 py-2"
                  aria-label={`${openDay} 的记录`}
                />
                <AltButton className="shrink-0" onClick={() => { add(openDay, draft); setDraft(''); }} disabled={!draft.trim()}>记下</AltButton>
              </div>

              {/* 把"空"变成"我选择的" */}
              <AltButton className="vf-sm w-full" onClick={() => add(openDay, resting())} disabled={recorded.includes(resting())}>那天在休息</AltButton>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
