/** AI 总结：路标（Key 在 AI 服务）、沟通风格（熟悉的人 / 助手的口吻 / 内置和自定义）、自动撰写上一期 */
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Mark } from '@/ui/Mark';
import { useAppStore, DEFAULT_SUMMARY_PROMPT_PRESETS, FAMILIAR_FACE_PRESETS } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { NAVIGATOR_VOICE_ID, isNavigatorVoice, summaryVoiceName, voiceNameOf } from '@/utils/summaryAI';
import type { SummaryPromptPreset } from '@/types';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { Field, SheetActions } from '@/ui/dialog/parts';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { copyText } from '@/i18n/core';
import { Btn, Card, Choice, ChoiceList, IconKey, Input, LinkValue, Pick, PickGrid, Row, Textarea, Toggle } from '../kit';
import { useSettingsNav } from '../nav';
import { FAMILIAR_FACES } from '@/constants/summaryFaces';

/** 自己写的风格：名字 + system prompt */
const PresetSheet = ({ preset, onClose, onSave }: { preset: SummaryPromptPreset | null; onClose: () => void; onSave: (p: SummaryPromptPreset) => void }) => {
  // 关上时内容留着，好让退场的画面里还有字
  const [draft, setDraft] = useState(preset), [seen, setSeen] = useState(preset);
  if (preset && preset !== seen) { setSeen(preset); setDraft(preset); }
  return (
    <SheetModal isOpen={!!preset} onClose={onClose} title={draft?.isBuiltin ? '改一改这个风格' : '自定义风格'} footer={<SheetActions ok="保存" disabled={!draft?.name.trim()} onOk={() => draft && onSave({ ...draft, name: draft.name.trim() })} onCancel={onClose} />}>
      {draft && (
        <div className="space-y-4">
          <Field label="风格名称"><Input type="text" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="风格名称" /></Field>
          <Field label="写给 AI 的要求（system prompt）"><Textarea value={draft.systemPrompt} rows={8} onChange={(e) => setDraft({ ...draft, systemPrompt: e.target.value })} placeholder="它是谁、用什么口气写、要写哪些内容……" /></Field>
        </div>
      )}
    </SheetModal>
  );
};

export const SummarySection = () => {
  const { settings, updateSettings } = useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings }))), nav = useSettingsNav();
  const [editing, setEditing] = useState<SummaryPromptPreset | null>(null), [doomed, setDoomed] = useState<SummaryPromptPreset | null>(null);
  const presets = settings.summaryPromptPresets?.length ? settings.summaryPromptPresets : DEFAULT_SUMMARY_PROMPT_PRESETS;
  const now = settings.summaryActivePresetId ?? 'igor', face = FAMILIAR_FACES.find((f) => f.id === now), familiar = FAMILIAR_FACE_PRESETS.find((p) => p.id === now);
  const navigator = useNavigatorStore((s) => s.activePreset().name), byNavigator = isNavigatorVoice(now);
  const use = (id: string) => updateSettings({ summaryActivePresetId: id });

  const save = (p: SummaryPromptPreset) => {
    updateSettings({ summaryPromptPresets: presets.some((x) => x.id === p.id) ? presets.map((x) => (x.id === p.id ? p : x)) : [...presets, p] });
    setEditing(null);
  };
  const drop = () => {
    if (doomed) updateSettings({ summaryPromptPresets: presets.filter((p) => p.id !== doomed.id), summaryActivePresetId: now === doomed.id ? 'igor' : settings.summaryActivePresetId });
    setDoomed(null);
  };
  return (
    <>
      <Card index={0}>
        {/* 教程视频里 Key 还填在这一块，留个路标 */}
        <Row id="summaryToAIService" free label="API Key 和模型在「AI 服务」" onClick={() => nav.open('ai', { aiJump: true })} control={<LinkValue><span data-testid="summary-to-ai-service">前往</span></LinkValue>} />
      </Card>

      <Card title="沟通风格" meta={summaryVoiceName(settings, navigator)} index={1}>
        <Row id="summaryFamiliar" label="熟悉的人" desc={familiar && <>{voiceNameOf(familiar)}{face && ` · ${copyText(face.line)}`}</>}>
          <PickGrid cols={4} label="熟悉的人">{FAMILIAR_FACES.map((f) => { const name = voiceNameOf(FAMILIAR_FACE_PRESETS.find((p) => p.id === f.id)!); return <Pick key={f.id} on={now === f.id} onPick={() => use(f.id)} ariaLabel={name} hint={name} art={<Mark name={f.icon} size={30} />} />; })}</PickGrid>
        </Row>
        <Row id="summaryPresets" label="内置 / 自定义" free control={<Btn small tone="soft" onClick={() => setEditing({ id: `custom-${Date.now()}`, name: copyText('自定义风格'), systemPrompt: '', isBuiltin: false })}>新增</Btn>}>
          <ChoiceList label="内置 / 自定义">
            <Choice id="summaryNavigatorVoice" on={byNavigator} onPick={() => use(NAVIGATOR_VOICE_ID)} label={`助手 · ${navigator}`} info={SETTING_INFO.summaryNavigatorVoice} />
            {presets.map((p) => (
              <Choice key={p.id} on={now === p.id} onPick={() => use(p.id)} label={voiceNameOf(p)} tag={p.isBuiltin ? '内置' : undefined} desc={p.systemPrompt ? p.systemPrompt.split('\n')[0] : '暂无 prompt，点击编辑'}
                side={<><IconKey name="pen" label={`编辑「${voiceNameOf(p)}」`} onTap={() => setEditing(p)} />{!p.isBuiltin && <IconKey name="trash" label={`删除「${p.name}」`} onTap={() => setDoomed(p)} />}</>} />
            ))}
          </ChoiceList>
        </Row>
      </Card>

      <Card title="自动撰写" index={2}>
        <Row id="summaryAutoWrite" label="自动撰写上一期总结" info={SETTING_INFO.summaryAutoWrite}
          control={<Toggle checked={settings.summaryAutoWrite !== false} onChange={(v) => updateSettings({ summaryAutoWrite: v })} aria-label="自动撰写上一期总结" />} />
      </Card>

      <PresetSheet preset={editing} onClose={() => setEditing(null)} onSave={save} />
      <ConfirmDialog isOpen={!!doomed} tone="danger" title={`删除「${doomed?.name ?? ''}」？`} description="这个风格的要求会一起删掉，写好的总结不受影响。" confirmText="删除" onConfirm={drop} onCancel={() => setDoomed(null)} />
    </>
  );
};
