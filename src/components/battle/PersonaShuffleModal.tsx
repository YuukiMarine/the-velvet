/**
 * Persona 洗牌 —— 把一个属性的人格换成新的：选属性 → AI 重新匹配 / 手动填 → 完成。
 */
import { useState } from 'react';
import { motion } from 'motion/react';
import { Mark } from '@/ui/Mark';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { AttributeId } from '@/types';
import { reshuffleAttributePersonaAI, generateSkillsForManualPersona, generateAISkillsForPersona } from '@/utils/battleAI';
import { aiConfigLabel, getDeliberateAIConfig } from '@/utils/aiClient';
import { triggerLightHaptic, playSound } from '@/utils/feedback';
import { SheetModal } from '@/components/SheetModal';
import { AltButton, CheckRow, Field, FormError, SheetActions } from '@/ui/dialog/parts';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

export function PersonaShuffleModal({ isOpen, onClose }: Props) {
  const { persona, settings, savePersona } = useAppStore(useShallow(s => ({ persona: s.persona, settings: s.settings, savePersona: s.savePersona })));
  const [selectedAttr, setSelectedAttr] = useState<AttributeId | null>(null);
  const [mode, setMode] = useState<'choose' | 'manual' | 'generating' | 'done'>('choose');
  const [manualName, setManualName] = useState('');
  const [manualDesc, setManualDesc] = useState('');
  const [useAISkills, setUseAISkills] = useState(true);
  const [error, setError] = useState('');
  const [resultName, setResultName] = useState('');

  const attrNamesMap = settings.attributeNames as Record<AttributeId, string>;

  const reset = () => {
    setSelectedAttr(null);
    setMode('choose');
    setManualName('');
    setManualDesc('');
    setUseAISkills(true);
    setError('');
    setResultName('');
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleAIReshuffle = async () => {
    if (!selectedAttr || !persona) return;
    setMode('generating');
    setError('');
    try {
      const current = persona.attributePersonas?.[selectedAttr];
      const result = await reshuffleAttributePersonaAI(
        settings,
        selectedAttr,
        attrNamesMap[selectedAttr],
        current?.name ?? '',
        persona.sources, // 召唤时选过「力量之源」就沿用（没选 = 原规则）
      );
      if (!result) {
        setError('AI 不可用，请尝试手动输入');
        setMode('choose');
        return;
      }
      const newAttrPersonas = { ...persona.attributePersonas, [selectedAttr]: { name: result.name, description: result.description } } as Record<AttributeId, { name: string; description: string }>;
      const newSkills = { ...persona.skills, [selectedAttr]: result.skills };
      await savePersona({ ...persona, attributePersonas: newAttrPersonas, skills: newSkills, summonLines: undefined }); // 紧急修复 #6：面具换了，召唤台词（羁绊卡「」里那句）作废，进战场页时按新面具重新生成
      setResultName(result.name);
      triggerLightHaptic();
      playSound('/battle-summon.mp3');
      setMode('done');
    } catch (e) {
      // 写明原因和这一步用的哪一档哪个模型（第 16 批）：洗牌走深思熟虑档
      const dc = getDeliberateAIConfig(settings);
      const via = dc ? `（这一步用的是「深思熟虑」档：${aiConfigLabel(dc)}，可在「设置 → AI 服务 → 模型分档」换）` : '';
      setError(`洗牌失败：${e instanceof Error ? e.message : '请重试'}${via}`);
      setMode('choose');
    }
  };

  const handleManualSave = async () => {
    if (!selectedAttr || !persona || !manualName.trim()) return;
    const name = manualName.trim().slice(0, 15);
    const desc = manualDesc.trim() || `${name}，${attrNamesMap[selectedAttr]}的化身`;

    let skills;
    if (useAISkills) {
      setMode('generating');
      setError('');
      const aiSkills = await generateAISkillsForPersona(
        settings,
        name,
        selectedAttr,
        attrNamesMap[selectedAttr],
        manualDesc.trim() || undefined,
      );
      if (aiSkills) {
        skills = aiSkills;
      } else {
        // AI failed, fall back to default
        skills = generateSkillsForManualPersona(name, attrNamesMap[selectedAttr]);
      }
    } else {
      skills = generateSkillsForManualPersona(name, attrNamesMap[selectedAttr]);
    }

    const newAttrPersonas = { ...persona.attributePersonas, [selectedAttr]: { name, description: desc } } as Record<AttributeId, { name: string; description: string }>;
    const newSkills = { ...persona.skills, [selectedAttr]: skills };
    await savePersona({ ...persona, attributePersonas: newAttrPersonas, skills: newSkills, summonLines: undefined }); // 紧急修复 #6：面具换了，召唤台词（羁绊卡「」里那句）作废，进战场页时按新面具重新生成
    setResultName(name);
    triggerLightHaptic();
    playSound('/battle-summon.mp3');
    setMode('done');
  };

  const attrName = selectedAttr ? attrNamesMap[selectedAttr] : '';
  const current = selectedAttr ? persona?.attributePersonas?.[selectedAttr]?.name ?? '未设定' : '';
  const generating = mode === 'generating';

  const footer = !selectedAttr || generating ? undefined
    : mode === 'manual' ? <SheetActions ok="确认" onOk={() => void handleManualSave()} disabled={!manualName.trim()} cancel="返回" onCancel={() => setMode('choose')} />
      : mode === 'done' ? <SheetActions ok="完成" onOk={handleClose} />
        : <AltButton className="w-full" onClick={() => { setSelectedAttr(null); setError(''); }}>返回</AltButton>;

  return (
    <SheetModal isOpen={isOpen && !!persona} onClose={handleClose} title="Persona 洗牌" ghost="SHUFFLE" busy={generating} footer={footer}>
      {/* 各步长短不一：定个最低高度，换步时抽屉不跳 */}
      <div className="flex min-h-[260px] flex-col">
        {/* 第一步：选属性 */}
        {!selectedAttr && (
          <>
            <p className="mb-2.5 text-[13px] font-bold">选择要重置的属性 Persona</p>
            <div className="space-y-2">
              {ATTR_IDS.map(attr => {
                const ap = persona?.attributePersonas?.[attr];
                return (
                  <AltButton key={attr} onClick={() => { setSelectedAttr(attr); setMode('choose'); }} className="w-full !justify-start gap-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px]">{ap?.name ?? '未设定'}</span>
                      {ap?.description && <span className="block truncate text-[12px] font-semibold opacity-80">{ap.description}</span>}
                    </span>
                    <span className="shrink-0 text-[12px] opacity-80">{attrNamesMap[attr]}</span>
                  </AltButton>
                );
              })}
            </div>
          </>
        )}

        {/* 第二步：怎么换 */}
        {selectedAttr && mode === 'choose' && (
          <>
            <p className="text-[13px] font-bold">重置「{attrName}」的 Persona，当前：{current}</p>
            <div className="break-words"><FormError>{error}</FormError></div>
            <div className="mt-3 space-y-2.5">
              <button type="button" onClick={() => void handleAIReshuffle()} className="w-full rounded-xl bg-primary px-4 py-3 text-white">
                <span className="block text-[15px]">AI 重新匹配</span>
                <span className="mt-0.5 block text-[12px] font-semibold opacity-90">由 AI 根据文化多样性随机匹配新人物</span>
              </button>
              <AltButton onClick={() => setMode('manual')} className="w-full flex-col !gap-0.5 !py-3">
                <span className="text-[15px]">手动输入</span>
                <span className="text-[12px] font-semibold opacity-80">自定义人物名称与描述，自动生成技能</span>
              </AltButton>
            </div>
          </>
        )}

        {/* 手动填 */}
        {selectedAttr && mode === 'manual' && (
          <div className="space-y-4">
            <Field label={`${attrName} · 人物名称`}>
              <input
                type="text" value={manualName} onChange={e => setManualName(e.target.value)}
                placeholder="如：诸葛亮、雅典娜、福尔摩斯……" maxLength={15} autoFocus className="w-full px-3 py-2"
              />
            </Field>
            <Field label="描述（可选）">
              <input
                type="text" value={manualDesc} onChange={e => setManualDesc(e.target.value)}
                placeholder="一句话说明该人物与此属性的契合点" maxLength={50} className="w-full px-3 py-2"
              />
            </Field>
            <CheckRow
              checked={useAISkills} onChange={setUseAISkills} title="AI 生成技能"
              hint={useAISkills ? '根据人物特质定制专属技能名称' : '使用通用默认技能组'}
            />
          </div>
        )}

        {generating && (
          <div className="m-auto py-8 text-center">
            <motion.div
              animate={{ rotate: 360 }} transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
              className="mx-auto mb-4 h-10 w-10 rounded-full border-[3px] border-current border-t-transparent"
            />
            <p className="text-[15px] font-bold">正在匹配新的 Persona……</p>
            <p className="mt-1.5 text-[12px] opacity-80">请稍等片刻</p>
          </div>
        )}

        {mode === 'done' && selectedAttr && (
          <div className="m-auto py-6 text-center">
            <motion.div initial={{ scale: 0 }} animate={{ scale: [0, 1.3, 1] }} transition={{ duration: 0.5 }} className="inline-block"><Mark name="spark" size={44} /></motion.div>
            <p className="mt-3 text-[20px] font-black">{resultName}</p>
            <p className="mt-1.5 text-[13px]">已成为新的{attrName} Persona</p>
          </div>
        )}
      </div>
    </SheetModal>
  );
}
