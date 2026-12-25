/**
 * 加一枚成就，或者改一枚。自己加的什么都能改、能删；自带的只改名字、说明和图标，条件是定死的。
 */
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { Stepper } from '@/components/Stepper';
import { t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { Achievement, AttributeId } from '@/types';
import { ICON_FIRST } from '@/ui/dialog/iconSet';
import { IconPick } from '@/ui/dialog/IconPick';
import { Chips, DangerButton, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { isCustomAward, wordsOf } from './awards';
import { awardTitleOf, awardWhyOf } from '@/utils/builtinText';

/** 自己加的能用这五种条件；其余的只有自带成就在用 */
const KINDS = ['total_points', 'consecutive_days', 'todo_completions', 'attribute_level', 'keyword_match'] as const;
type Kind = (typeof KINDS)[number];

interface Draft { title: string; why: string; icon: string; kind: Kind; /** 数字照原样留着字：清空了重新打的时候不会跳回 1 */ value: string; attribute: AttributeId; words: string }
const EMPTY: Draft = { title: '', why: '', icon: ICON_FIRST, kind: 'total_points', value: '10', attribute: 'knowledge', words: '' };
const from = (a: Achievement, names: Record<string, string>): Draft => {
  const c = a.condition, kind = (KINDS as readonly string[]).includes(c.type) ? (c.type as Kind) : 'total_points';
  return { title: awardTitleOf(a), why: awardWhyOf(a, names), icon: a.icon, kind, value: String(c.value), attribute: c.attribute ?? 'knowledge', words: (c.keywords ?? []).join('，') };
};

export const AwardForm = ({ open, award, onClose }: { open: boolean; /** 不给就是新加一枚 */ award: Achievement | null; onClose: () => void }) => {
  const names = useAppStore((s) => s.settings.attributeNames), top = useAppStore((s) => s.settings.levelThresholds.length);
  const add = useAppStore((s) => s.addCustomAchievement), update = useAppStore((s) => s.updateCustomAchievement), remove = useAppStore((s) => s.deleteCustomAchievement);
  const [d, setD] = useState<Draft>(EMPTY), [error, setError] = useState<string | null>(null), [asking, setAsking] = useState(false);
  // 打开的那一刻装进来；关着的时候不动，退场时字还在。was 记的是「现在开着的是哪一枚」
  const now = open ? award?.id ?? 'new' : null, [was, setWas] = useState<string | null>(null), [target, setTarget] = useState<Achievement | null>(null);
  if (now !== was) { setWas(now); if (now) { setTarget(award); setD(award ? from(award, names) : EMPTY); setError(null); setAsking(false); } }
  const set = (patch: Partial<Draft>) => { setD((x) => ({ ...x, ...patch })); setError(null); };

  const own = !target || isCustomAward(target), value = Math.floor(Number(d.value)) || 0;
  const save = async () => {
    const title = d.title.trim(), description = d.why.trim(), icon = d.icon.trim(), words = wordsOf(d.words);
    if (!title || !description || !icon) return setError('请填写完整的成就信息');
    if (own && value <= 0) return setError('成就条件值必须大于0');
    if (own && d.kind === 'keyword_match' && !words.length) return setError('填至少一个关键字');
    // 没动过的字照原句存回去：填进框里的是主题包换过的说法，存下来换个包就改不回来了
    const face = {
      title: target && title === awardTitleOf(target) ? target.title : title,
      description: target && description === awardWhyOf(target, names) ? target.description : description, icon,
    };
    if (!own) await update(target.id, face);
    else {
      // 条件换了种类，旧的计数就不算数了；同一种就接着数
      const kept = target?.condition.type === d.kind ? target.condition.currentProgress ?? 0 : 0;
      const condition: Achievement['condition'] = { type: d.kind, value, attribute: d.attribute, keywords: words, currentProgress: kept };
      if (target) await update(target.id, { ...face, condition }); else await add({ id: `custom_${Date.now()}`, ...face, condition });
    }
    onClose();
  };

  return (
    <>
      <SheetModal
        isOpen={open} onClose={onClose} title={target ? t('award.edit') : t('award.add.title')}
        footer={<SheetActions ok={target ? '保存' : '添加'} onOk={() => void save()} onCancel={onClose} />}
      >
        <div className="space-y-4">
          <Field label="成就标题"><input type="text" value={d.title} onChange={(e) => set({ title: e.target.value })} className="w-full px-3 py-2" /></Field>
          <Field label="成就描述"><textarea value={d.why} onChange={(e) => set({ why: e.target.value })} rows={2} className="w-full resize-none px-3 py-2" /></Field>
          <Field label="图标" group><IconPick key={was ?? 'shut'} value={d.icon} onChange={(icon) => set({ icon })} /></Field>
          {own && (
            <>
              <Field label="怎样算达成" group>
                <Chips label="怎样算达成" value={d.kind} onPick={(kind) => set({ kind, value: kind === 'attribute_level' ? String(Math.max(2, Math.min(value || 2, top))) : d.value })}
                  items={[{ value: 'total_points', label: '总点数' }, { value: 'consecutive_days', label: '连续天数' }, { value: 'todo_completions', label: '完成任务次数' }, { value: 'attribute_level', label: '属性等级' }, { value: 'keyword_match', label: '关键字匹配' }]} />
              </Field>
              {d.kind === 'attribute_level' ? (
                <>
                  <Field label="选择属性" group><Chips label="选择属性" cols={5} value={d.attribute} onPick={(attribute) => set({ attribute })} items={(Object.keys(names) as AttributeId[]).map((id) => ({ value: id, label: names[id] }))} /></Field>
                  <Field label="达到几级" row group><Stepper value={Math.min(top, Math.max(1, value))} min={1} max={top} onChange={(v) => set({ value: String(v) })} aria-label="达到几级" /></Field>
                </>
              ) : (
                <>
                  {d.kind === 'keyword_match' && <Field label="关键字（用逗号分隔）"><input type="text" value={d.words} onChange={(e) => set({ words: e.target.value })} placeholder="例如：阅读,学习,看书" className="w-full px-3 py-2" /></Field>}
                  <Field label={d.kind === 'total_points' ? '到多少点' : d.kind === 'consecutive_days' ? '连着多少天' : '多少次'}><input type="number" inputMode="numeric" min={1} value={d.value} onChange={(e) => set({ value: e.target.value })} className="w-full px-3 py-2" /></Field>
                </>
              )}
            </>
          )}
          <FormError>{error}</FormError>
          {target && own && <DangerButton onClick={() => setAsking(true)}>删除成就</DangerButton>}
        </div>
      </SheetModal>
      <ConfirmDialog
        isOpen={asking} tone="danger" title="确认删除" description="确定要删除这个成就吗？此操作不可恢复。" confirmText="删除" onCancel={() => setAsking(false)}
        onConfirm={async () => { if (target) await remove(target.id); setAsking(false); onClose(); }}
      />
    </>
  );
};
