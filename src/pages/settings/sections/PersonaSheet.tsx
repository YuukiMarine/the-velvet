/** 新建 / 编辑一位助手人格。状态和保存规则在 usePersonaEditor */
import { useRef, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { PresetAvatar, PRESET_GLYPH_IDS } from '@/components/navigator/PresetAvatar';
import { TONE_WORDS, type GeneratorState, type usePersonaEditor } from '@/components/navigator/usePersonaEditor';
import { snapshotFile } from '@/utils/imageCrop';
import { AltButton, Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { copyTable, copyText } from '@/i18n/core';

const TRAITS = copyTable([
  { key: 'likes', label: '喜欢', placeholder: '晒太阳、热可可' },
  { key: 'dislikes', label: '讨厌', placeholder: '下雨、闹钟' },
  { key: 'habits', label: '小习惯', placeholder: '下雨天话变少' },
] as const);
const text = 'w-full px-4 py-2 text-[15px]';

export const PersonaSheet = ({ editor, hasAI }: { editor: ReturnType<typeof usePersonaEditor>; hasAI: boolean }) => {
  const { gen, setGen, editingBuiltin } = editor;
  const file = useRef<HTMLInputElement>(null), [crop, setCrop] = useState<File | null>(null);
  const put = (patch: Partial<GeneratorState>) => setGen((s) => ({ ...s, ...patch }));
  const own = gen.avatar.startsWith('data:'), written = !!(gen.personaPrompt || gen.editId);
  return (
    <>
      <SheetModal
        isOpen={gen.open} onClose={editor.closeEditor} title={gen.editId ? '编辑人格' : '新建人格'}
        footer={<SheetActions ok="保存" disabled={!gen.personaPrompt.trim() || !gen.name.trim()} onOk={() => void editor.savePreset()} onCancel={editor.closeEditor} />}
      >
        <div className="space-y-5" data-persona-editor>
          <Field label="名字"><input value={gen.name} onChange={(e) => put({ name: e.target.value })} placeholder="如：白手套 / 老班长…" className={text} /></Field>
          <Field group label="头像">
            <Chips label="头像" cols={own ? 6 : 5} value={own ? 'own' : gen.avatar} onPick={(v) => { if (v !== 'own') put({ avatar: v }); }}
              items={[
                ...PRESET_GLYPH_IDS.map((g) => ({ value: g, aria: `剪影 ${g}`, label: <PresetAvatar avatar={g} className="mx-auto h-7 w-7" /> })),
                ...(own ? [{ value: 'own', aria: copyText('上传的头像'), label: <PresetAvatar avatar={gen.avatar} className="mx-auto h-8 w-8" /> }] : []),
              ]} />
            <AltButton className="mt-3" onClick={() => file.current?.click()}>从相册选一张</AltButton>
            <input ref={file} type="file" accept="image/*" className="hidden" aria-label="上传头像" data-plain="1"
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void snapshotFile(f).then(setCrop).catch(() => setCrop(f)); }} />
          </Field>

          {!gen.editId && (
            <>
              <Field label="它怎么称呼你"><input value={gen.callUser} onChange={(e) => put({ callUser: e.target.value })} placeholder="可空，如：老板 / 小朋友" className={text} /></Field>
              <Field group label="语气关键词（多选）"><Chips label="语气关键词" cols={4} value={gen.toneWords} items={TONE_WORDS.map((w) => ({ value: w, label: w }))} onPick={(w) => put({ toneWords: gen.toneWords.includes(w) ? gen.toneWords.filter((x) => x !== w) : [...gen.toneWords, w] })} /></Field>
              <Field label="自由描述（可空）"><textarea value={gen.freeText} rows={2} onChange={(e) => put({ freeText: e.target.value })} placeholder="口头禅、背景设定、想避免的说话方式…" className={`${text} resize-none`} /></Field>
              <button type="button" disabled={gen.generating} onClick={() => void editor.runGenerate()} className="w-full rounded-xl bg-primary py-3 font-bold text-white disabled:opacity-50">{gen.generating ? '生成中…' : gen.personaPrompt ? '换一版' : 'AI 生成人格设定'}</button>
            </>
          )}

          {written && (
            <>
              <Field label="人格设定"><textarea value={gen.personaPrompt} rows={7} onChange={(e) => put({ personaPrompt: e.target.value })} className={`${text} resize-none`} /></Field>
              <div data-persona-examples>
                <Field label="口吻示例" info={SETTING_INFO.personaExamples}><textarea aria-label="口吻示例" value={gen.examples} rows={3} onChange={(e) => put({ examples: e.target.value })} placeholder={'嗯，我在听。\n书架第三排，慢慢找。'} className={`${text} resize-none`} /></Field>
                {hasAI && <AltButton className="mt-3" disabled={gen.examplesBusy || !gen.personaPrompt.trim()} onClick={() => void editor.runExamples()}>{gen.examplesBusy ? '写着…' : '让 AI 写三句'}</AltButton>}
              </div>
              <div data-persona-coach>
                <Field group label="相处方式" info={SETTING_INFO.personaCoach}>
                  <Chips label="相处方式" cols={2} value={gen.coach} onPick={(coach) => put({ coach })} items={[{ value: 'accompany', label: '陪伴型' }, { value: 'push', label: '督促型' }]} />
                </Field>
              </div>
              {!editingBuiltin && (
                <>
                  <div data-persona-know-since>
                    <Field group label="认识你多久了" info={SETTING_INFO.personaKnowSince}>
                      <Chips label="认识你多久了" cols={2} value={gen.knowSince} onPick={(knowSince) => put({ knowSince })} items={[{ value: 'always', label: '一直都在' }, { value: 'fresh', label: '刚认识' }]} />
                    </Field>
                  </div>
                  <div className="vf-group" data-persona-traits>
                    <Field group label="喜好" info={SETTING_INFO.personaTraits}>
                      <div className="space-y-3">{TRAITS.map((x) => <Field key={x.key} label={copyText(x.label)}><input value={gen[x.key]} placeholder={copyText(x.placeholder)} onChange={(e) => put({ [x.key]: e.target.value })} className={text} /></Field>)}</div>
                    </Field>
                  </div>
                </>
              )}
            </>
          )}
          <FormError>{gen.error}</FormError>
        </div>
      </SheetModal>
      <ImageCropDialog isOpen={!!crop} file={crop} title="调整人格头像" onCancel={() => setCrop(null)} onConfirm={(avatar) => { put({ avatar }); setCrop(null); }} />
    </>
  );
};
