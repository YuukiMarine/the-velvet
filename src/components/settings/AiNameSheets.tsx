/**
 * 设置里「让 AI 起名」的两张确认单：等级称号、成就 / 技能名称。新旧两版设置页共用。
 * 勾选和写库由页面管（两页的保存流程各自接着撤销 / 提示语），这里只负责看和勾。
 */
import { useEffect, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { CheckRow, Chips, SheetActions } from '@/ui/dialog/parts';
import { useAppStore } from '@/store';
import { ATTRIBUTE_META } from '@/pages/settings/pickers';
import type { AttributeId, AttributeLevelTitles } from '@/types';
import { normalizeAttributeLevelTitles, titleShown } from '@/utils/attributeLevelTitles';
import type { PresetNameMatchResult } from '@/utils/presetNameMatcher';
import { awardTitleOf, awardWhyOf, skillEffectOf, skillNameOf } from '@/utils/builtinText';

export type LevelTitleSelection = Record<AttributeId, boolean>;
export type PresetNameSelection = { achievements: Record<string, boolean>; skills: Record<string, boolean> };

const useAttrView = (isOpen: boolean, start: AttributeId) => {
  const names = useAppStore((s) => s.settings.attributeNames);
  const [view, setView] = useState(start);
  // 每次打开从指定的那一维看起
  useEffect(() => { if (isOpen) setView(start); }, [isOpen, start]);
  const nameOf = (id: AttributeId) => names[id] || ATTRIBUTE_META.find((m) => m.id === id)!.defaultLabel;
  return { view, setView, nameOf };
};

export const LevelTitleSheet = ({ isOpen, start, suggestions, selection, busy, onToggle, onClose, onApply }: {
  isOpen: boolean; start: AttributeId; suggestions: AttributeLevelTitles | null; selection: LevelTitleSelection; busy: boolean;
  onToggle: (id: AttributeId) => void; onClose: () => void; onApply: () => void;
}) => {
  const settings = useAppStore((s) => s.settings);
  const { view, setView, nameOf } = useAttrView(isOpen, start);
  const levels = settings.levelThresholds.length;
  const now = normalizeAttributeLevelTitles(settings.attributeLevelTitles, levels)[view];
  const next = suggestions ? normalizeAttributeLevelTitles(suggestions, levels)[view] : now;
  const count = ATTRIBUTE_META.filter((m) => selection[m.id]).length;
  return (
    <SheetModal isOpen={isOpen && !!suggestions} onClose={onClose} busy={busy} title="确认等级称号"
      footer={<SheetActions ok={busy ? '应用中' : `应用 ${count} 个`} onOk={onApply} onCancel={onClose} busy={busy} disabled={count === 0} />}>
      <div className="space-y-4">
        <Chips label="看哪个属性" value={view} onPick={setView} items={ATTRIBUTE_META.map((m) => ({ value: m.id, label: nameOf(m.id) }))} />
        <CheckRow checked={selection[view]} onChange={() => onToggle(view)} title="换成新的称号" hint={`${nameOf(view)} · LV1–LV${levels}`} />
        <ol className="vf-group space-y-2.5">
          {now.map((old, i) => (
            <li key={i} className="flex items-baseline gap-3">
              <span className="w-9 shrink-0 text-[12px] font-black tabular-nums text-gray-500 dark:text-gray-400">LV{i + 1}</span>
              <span className="min-w-0 flex-1 truncate text-[13px] text-gray-500 dark:text-gray-400">{titleShown(old)}</span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-black text-gray-900 dark:text-white">{titleShown(next[i])}</span>
            </li>
          ))}
        </ol>
      </div>
    </SheetModal>
  );
};

export const PresetNameSheet = ({ isOpen, suggestions, selection, busy, onToggle, onClose, onApply }: {
  isOpen: boolean; suggestions: PresetNameMatchResult | null; selection: PresetNameSelection; busy: boolean;
  onToggle: (kind: keyof PresetNameSelection, id: string) => void; onClose: () => void; onApply: () => void;
}) => {
  const achievements = useAppStore((s) => s.achievements), skills = useAppStore((s) => s.skills);
  const { view, setView, nameOf } = useAttrView(isOpen, ATTRIBUTE_META[0].id), names = useAppStore((s) => s.settings.attributeNames);
  const count = [...Object.values(selection.achievements), ...Object.values(selection.skills)].filter(Boolean).length;
  const groups: Array<{ kind: keyof PresetNameSelection; title: string; rows: Array<{ id: string; old: string; next: string; what: string }> }> = [
    {
      kind: 'achievements', title: '成就',
      rows: achievements.filter((a) => a.condition.type === 'attribute_level' && a.condition.attribute === view && suggestions?.achievements[a.id])
        .map((a) => ({ id: a.id, old: awardTitleOf(a), next: suggestions!.achievements[a.id], what: awardWhyOf(a, names) })),
    },
    {
      kind: 'skills', title: '技能',
      rows: skills.filter((s) => s.requiredAttribute === view && suggestions?.skills[s.id])
        .map((s) => ({ id: s.id, old: skillNameOf(s), next: suggestions!.skills[s.id], what: `Lv.${s.requiredLevel} · ${skillEffectOf(s, nameOf(view))}` })),
    },
  ];
  const shown = groups.filter((g) => g.rows.length > 0);
  return (
    <SheetModal isOpen={isOpen && !!suggestions} onClose={onClose} busy={busy} title="确认新名称"
      footer={<SheetActions ok={busy ? '应用中' : `应用 ${count} 项`} onOk={onApply} onCancel={onClose} busy={busy} disabled={count === 0} />}>
      <div className="space-y-4">
        <Chips label="看哪个属性" value={view} onPick={setView} items={ATTRIBUTE_META.map((m) => ({ value: m.id, label: nameOf(m.id) }))} />
        {shown.map((g) => (
          <section key={g.kind} role="group" aria-label={g.title}>
            <span className="vf-l">{g.title}</span>
            <div className="space-y-2">
              {g.rows.map((r) => (
                <CheckRow key={r.id} checked={!!selection[g.kind][r.id]} onChange={() => onToggle(g.kind, r.id)}
                  title={r.next} hint={<>现在叫「{r.old}」<br />{r.what}</>} />
              ))}
            </div>
          </section>
        ))}
        {shown.length === 0 && <p className="py-8 text-center text-[13px] text-gray-500 dark:text-gray-400">这一维没有可覆写的建议。</p>}
      </div>
    </SheetModal>
  );
};
