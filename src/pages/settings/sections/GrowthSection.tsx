/** 属性与成长：逆流、属性名称（+ AI 匹配成就 / 技能名）、等级需求（难度档 / 阈值 / 等级称号）。每张卡单独导出，旧版竖排按自己的顺序拼 */
import { useCallback, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { MiniTag } from '@/ui/dialog/parts';
import { useAppStore, toLocalDateKey, settingsAfterPendingEdits } from '@/store';
import { db } from '@/db';
import { LEVEL_PRESETS } from '@/constants';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import type { AttributeId, AttributeLevelTitles, LevelDifficulty } from '@/types';
import { maskOf } from '@/constants/masks';
import { MaskArt } from '@/components/battle/codex/MaskArt';
import { MaskPicker } from '@/components/battle/codex/MaskPicker';
import { useUiChannel } from '@/ui/useUiChannel';
import { generateAttributeLevelTitles, normalizeAttributeLevelTitles, patchAttributeLevelTitle, titleShown } from '@/utils/attributeLevelTitles';
import { generatePresetNameMatches, type PresetNameMatchResult } from '@/utils/presetNameMatcher';
import { LevelTitleSheet, PresetNameSheet } from '@/components/settings/AiNameSheets';
import type { LevelTitleSelection, PresetNameSelection } from '@/components/settings/AiNameSheets';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Btn, Card, LinkValue, Note, NumberBox, Pick, PickGrid, Row, Toggle } from '../kit';
import { ATTRIBUTE_META, AttributeNameField, LevelTitleField } from '../pickers';

const createLevelTitleSelection = (selected: boolean): LevelTitleSelection => ({ knowledge: selected, guts: selected, dexterity: selected, kindness: selected, charm: selected });
const emptyPresetNameSelection = (): PresetNameSelection => ({ achievements: {}, skills: {} });
const useSettings = () => useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings })));

export const CountercurrentCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  return (
    <Card title="逆流" meta="实验性" index={index}>
      <Row id="countercurrentEnabled" label="逆流" info={SETTING_INFO.countercurrentEnabled}
        control={<Toggle checked={!!settings.countercurrentEnabled} onChange={(on) => updateSettings({ countercurrentEnabled: on, countercurrentEnabledAt: on ? toLocalDateKey() : settings.countercurrentEnabledAt })} aria-label="逆流" />} />
    </Card>
  );
};

/** AI 按新的属性名给成就 / 技能改名：先出建议、挑着覆写，留一份原名能还原 */
const usePresetNames = () => {
  const { settings, updateSettings } = useSettings(), loadData = useAppStore((s) => s.loadData);
  const [presetNameRefreshing, setPresetNameRefreshing] = useState(false);
  const [presetNameMessage, setPresetNameMessage] = useState<string | null>(null);
  const [presetNameSuggestions, setPresetNameSuggestions] = useState<PresetNameMatchResult | null>(null);
  const [presetNameSelection, setPresetNameSelection] = useState<PresetNameSelection>(() => emptyPresetNameSelection());
  const [presetNameModalOpen, setPresetNameModalOpen] = useState(false);
  const hasPresetNameBackup = Boolean(settings.aiPresetNameBackup && (Object.keys(settings.aiPresetNameBackup.achievements ?? {}).length > 0 || Object.keys(settings.aiPresetNameBackup.skills ?? {}).length > 0));

  const handleRefreshPresetNames = useCallback(async () => {
    if (presetNameRefreshing) return;
    setPresetNameRefreshing(true);
    setPresetNameMessage(null);
    try {
      // 改完名字直接点：先让还在输入的框上屏、等写完再读最新名字（第 34 批）
      const result = await generatePresetNameMatches(await settingsAfterPendingEdits());
      const nextSelection = emptyPresetNameSelection();
      for (const id of Object.keys(result.achievements)) nextSelection.achievements[id] = true;
      for (const id of Object.keys(result.skills)) nextSelection.skills[id] = true;
      setPresetNameSuggestions(result);
      setPresetNameSelection(nextSelection);
      setPresetNameModalOpen(true);
      setPresetNameMessage('已生成建议，请选择要覆写的名称');
    } catch (err) {
      setPresetNameMessage(err instanceof Error ? err.message : 'AI 匹配成就/技能名称失败');
    } finally {
      setPresetNameRefreshing(false);
    }
  }, [presetNameRefreshing]);
  const handleClosePresetNameModal = useCallback(() => {
    if (presetNameRefreshing) return;
    setPresetNameModalOpen(false);
    setPresetNameSuggestions(null);
    setPresetNameSelection(emptyPresetNameSelection());
  }, [presetNameRefreshing]);
  const handleApplyPresetNameSuggestions = useCallback(async () => {
    if (!presetNameSuggestions || presetNameRefreshing) return;
    const selectedAchievements: Record<string, string> = {};
    const selectedSkills: Record<string, string> = {};
    for (const [id, name] of Object.entries(presetNameSuggestions.achievements)) if (presetNameSelection.achievements[id]) selectedAchievements[id] = name;
    for (const [id, name] of Object.entries(presetNameSuggestions.skills)) if (presetNameSelection.skills[id]) selectedSkills[id] = name;
    const selectedTotal = Object.keys(selectedAchievements).length + Object.keys(selectedSkills).length;
    if (selectedTotal === 0) { setPresetNameMessage('请至少选择一项需要覆写的名称'); return; }
    setPresetNameRefreshing(true);
    setPresetNameMessage(null);
    try {
      const currentAchievements = await db.achievements.toArray();
      const currentSkills = await db.skills.toArray();
      const backup = { achievements: { ...(settings.aiPresetNameBackup?.achievements ?? {}) }, skills: { ...(settings.aiPresetNameBackup?.skills ?? {}) } };
      for (const item of currentAchievements) if (selectedAchievements[item.id] && backup.achievements[item.id] === undefined) backup.achievements[item.id] = item.title;
      for (const item of currentSkills) if (selectedSkills[item.id] && backup.skills[item.id] === undefined) backup.skills[item.id] = item.name;
      await db.achievements.bulkPut(currentAchievements.map(item => (selectedAchievements[item.id] ? { ...item, title: selectedAchievements[item.id] } : item)));
      await db.skills.bulkPut(currentSkills.map(item => (selectedSkills[item.id] ? { ...item, name: selectedSkills[item.id] } : item)));
      await updateSettings({ aiMatchedPresetNames: true, aiPresetNameBackup: backup });
      await loadData();
      setPresetNameModalOpen(false);
      setPresetNameSuggestions(null);
      setPresetNameSelection(emptyPresetNameSelection());
      setPresetNameMessage('已覆写所选成就/技能名称，可还原到覆写前版本');
    } catch (err) {
      setPresetNameMessage(err instanceof Error ? err.message : '应用成就/技能名称失败');
    } finally {
      setPresetNameRefreshing(false);
    }
  }, [loadData, presetNameRefreshing, presetNameSelection, presetNameSuggestions, settings.aiPresetNameBackup, updateSettings]);
  const handleRestorePresetNames = useCallback(async () => {
    setPresetNameMessage(null);
    const backup = settings.aiPresetNameBackup;
    if (!backup || !(Object.keys(backup.achievements ?? {}).length > 0 || Object.keys(backup.skills ?? {}).length > 0)) { setPresetNameMessage('没有可还原的 AI 覆写记录'); return; }
    setPresetNameRefreshing(true);
    try {
      const currentAchievements = await db.achievements.toArray();
      const currentSkills = await db.skills.toArray();
      await db.achievements.bulkPut(currentAchievements.map(item => (backup.achievements[item.id] !== undefined ? { ...item, title: backup.achievements[item.id] } : item)));
      await db.skills.bulkPut(currentSkills.map(item => (backup.skills[item.id] !== undefined ? { ...item, name: backup.skills[item.id] } : item)));
      await updateSettings({ aiMatchedPresetNames: false, aiPresetNameBackup: undefined });
      await loadData();
      setPresetNameSuggestions(null);
      setPresetNameSelection(emptyPresetNameSelection());
      setPresetNameModalOpen(false);
      setPresetNameMessage('已还原到 AI 覆写前的成就/技能名称');
    } catch (err) {
      setPresetNameMessage(err instanceof Error ? err.message : '还原系统成就/技能名称失败');
    } finally {
      setPresetNameRefreshing(false);
    }
  }, [loadData, settings.aiPresetNameBackup, updateSettings]);
  return {
    busy: presetNameRefreshing, message: presetNameMessage, backup: hasPresetNameBackup, match: handleRefreshPresetNames, restore: handleRestorePresetNames,
    sheet: {
      isOpen: presetNameModalOpen, suggestions: presetNameSuggestions, selection: presetNameSelection, busy: presetNameRefreshing, onClose: handleClosePresetNameModal, onApply: handleApplyPresetNameSuggestions,
      onToggle: (kind: 'achievements' | 'skills', id: string) => setPresetNameSelection((prev) => ({ ...prev, [kind]: { ...prev[kind], [id]: !prev[kind][id] } })),
    },
  };
};

export const AttributeNamesCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings(), ai = usePresetNames(), channel = useUiChannel();
  /** 正在给哪一项换面具；收下去的时候还要看得见是谁 */
  const [mask, setMask] = useState<{ id: AttributeId; open: boolean }>({ id: 'knowledge', open: false });
  return (
    <Card title="属性名称" index={index}>
      <Row id="attributeNames">
        <div className="cg-attrs">
          {ATTRIBUTE_META.map((meta, i) => (
            <AttributeNameField key={meta.id} id={meta.id} color={meta.color} defaultLabel={meta.defaultLabel} value={settings.attributeNames[meta.id]} index={i} onCommit={(v) => updateSettings({ attributeNames: { ...settings.attributeNames, [meta.id]: v } })}
              side={<button type="button" className="cg-mask mk-plate" aria-label={`${settings.attributeNames[meta.id] || meta.defaultLabel}：换个面具`} onClick={(e) => { e.preventDefault(); setMask({ id: meta.id, open: true }); }}><MaskArt id={maskOf(settings.attributeMasks, meta.id)} look={channel === 'neutral' ? 'p0' : channel} roomy /></button>} />
          ))}
        </div>
      </Row>
      <Row id="aiPresetNames">
        <div className="cg-stack">
          <Btn onClick={ai.match} disabled={ai.busy}>{ai.busy ? '匹配中…' : 'AI 匹配成就 / 技能名称'}</Btn>
          {ai.backup && <Btn tone="soft" onClick={ai.restore} disabled={ai.busy}>还原</Btn>}
          {ai.message && <Note>{ai.message}</Note>}
        </div>
      </Row>
      <MaskPicker attr={mask.id} open={mask.open} onClose={() => setMask((m) => ({ ...m, open: false }))} />
      <PresetNameSheet {...ai.sheet} />
    </Card>
  );
};

/** 每个属性一套四字称号：AI 先出建议，再选要应用到哪几项 */
const useLevelTitles = () => {
  const { settings, updateSettings } = useSettings();
  const [levelTitleRefreshing, setLevelTitleRefreshing] = useState(false);
  const [levelTitleMessage, setLevelTitleMessage] = useState<string | null>(null);
  const [levelTitleSuggestions, setLevelTitleSuggestions] = useState<AttributeLevelTitles | null>(null);
  const [levelTitleSelection, setLevelTitleSelection] = useState<LevelTitleSelection>(() => createLevelTitleSelection(false));
  const [levelTitleModalOpen, setLevelTitleModalOpen] = useState(false);

  const handleRefreshLevelTitles = useCallback(async () => {
    if (levelTitleRefreshing) return;
    setLevelTitleRefreshing(true);
    setLevelTitleMessage(null);
    try {
      const fresh = await settingsAfterPendingEdits(); // 同「AI 匹配」：改完名字直接点也按新名字（第 34 批）
      const titles = await generateAttributeLevelTitles(fresh, fresh.levelThresholds.length);
      setLevelTitleSuggestions(titles);
      setLevelTitleSelection(createLevelTitleSelection(true));
      setLevelTitleModalOpen(true);
      setLevelTitleMessage('已生成建议，请选择要刷新的属性');
    } catch (err) {
      setLevelTitleMessage(err instanceof Error ? err.message : '刷新等级称号失败');
    } finally {
      setLevelTitleRefreshing(false);
    }
  }, [levelTitleRefreshing]);
  const handleCloseLevelTitleModal = useCallback(() => {
    if (levelTitleRefreshing) return;
    setLevelTitleModalOpen(false);
    setLevelTitleSuggestions(null);
    setLevelTitleSelection(createLevelTitleSelection(false));
  }, [levelTitleRefreshing]);
  const handleApplyLevelTitleSuggestions = useCallback(async () => {
    if (!levelTitleSuggestions || levelTitleRefreshing) return;
    const selectedIds = ATTRIBUTE_META.map(meta => meta.id).filter(id => levelTitleSelection[id]);
    if (selectedIds.length === 0) { setLevelTitleMessage('请至少选择一个需要刷新的属性'); return; }
    setLevelTitleRefreshing(true);
    setLevelTitleMessage(null);
    try {
      const levelCount = settings.levelThresholds.length;
      const nextTitles = normalizeAttributeLevelTitles(settings.attributeLevelTitles, levelCount);
      const normalizedSuggestions = normalizeAttributeLevelTitles(levelTitleSuggestions, levelCount);
      for (const id of selectedIds) nextTitles[id] = [...normalizedSuggestions[id]];
      await updateSettings({ attributeLevelTitles: nextTitles });
      setLevelTitleModalOpen(false);
      setLevelTitleSuggestions(null);
      setLevelTitleSelection(createLevelTitleSelection(false));
      setLevelTitleMessage(`已刷新 ${selectedIds.length} 个属性的等级称号`);
    } catch (err) {
      setLevelTitleMessage(err instanceof Error ? err.message : '应用等级称号失败');
    } finally {
      setLevelTitleRefreshing(false);
    }
  }, [levelTitleRefreshing, levelTitleSelection, levelTitleSuggestions, settings.attributeLevelTitles, settings.levelThresholds.length, updateSettings]);
  return {
    busy: levelTitleRefreshing, message: levelTitleMessage, refresh: handleRefreshLevelTitles,
    reset: () => { updateSettings({ attributeLevelTitles: normalizeAttributeLevelTitles(undefined, settings.levelThresholds.length) }); setLevelTitleMessage('已填入默认等级称号'); },
    sheet: {
      isOpen: levelTitleModalOpen, suggestions: levelTitleSuggestions, selection: levelTitleSelection, busy: levelTitleRefreshing, onClose: handleCloseLevelTitleModal, onApply: handleApplyLevelTitleSuggestions,
      onToggle: (id: keyof LevelTitleSelection) => setLevelTitleSelection((prev) => ({ ...prev, [id]: !prev[id] })),
    },
  };
};

const MAX_LEVEL = 10;
export const LevelsCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings(), ai = useLevelTitles();
  const difficulty = resolveLevelDifficulty(settings), needs = settings.levelThresholds, top = needs.length;
  const [ask, setAsk] = useState<'add' | 'drop' | 'reset' | null>(null), [attr, setAttr] = useState(ATTRIBUTE_META[0].id);
  const titles = normalizeAttributeLevelTitles(settings.attributeLevelTitles, top)[attr];
  const setNeeds = (levelThresholds: number[]) => updateSettings({ levelThresholds });
  // 换档只换数值，已经开到第几级不变
  const setDifficulty = (d: LevelDifficulty) => {
    if (d === difficulty && settings.levelDifficulty === d) return;
    const full = [...LEVEL_PRESETS[d].base, ...LEVEL_PRESETS[d].ext];
    updateSettings({ levelDifficulty: d, levelThresholds: full.slice(0, Math.min(Math.max(top, 5), full.length)) });
  };
  const add = () => {
    const last = needs[top - 1] || 0, preset = LEVEL_PRESETS[difficulty].ext[top - 5];
    setNeeds([...needs, preset !== undefined && preset > last ? preset : last + 300]);
    setAsk(null);
  };
  return (
    <Card title="等级需求" meta={`${top} / ${MAX_LEVEL} 级`} index={index}>
      <Row id="levelDifficulty" label="难度档">
        <PickGrid label="难度档">
          <Pick on={difficulty === 'easy'} onPick={() => setDifficulty('easy')} label="简单" sub={`LV5 需 ${LEVEL_PRESETS.easy.base[4]} 点`} />
          <Pick on={difficulty === 'hard'} onPick={() => setDifficulty('hard')} label="困难" sub={`LV5 需 ${LEVEL_PRESETS.hard.base[4]} 点`} />
        </PickGrid>
      </Row>
      {needs.map((need, i) => (
        <Row key={i} id={i ? undefined : 'levelThresholds'} label={<span className="cg-lvn">LV{i + 1}</span>}
          control={<NumberBox unit="点" value={need} min="0" aria-label={`LV${i + 1} 需求点数`} onChange={(e) => { const next = [...needs]; next[i] = parseInt(e.target.value) || 0; setNeeds(next); }} />} />
      ))}
      <Row>
        <div className="cg-acts">
          <Btn tone="soft" small disabled={top >= MAX_LEVEL} onClick={() => setAsk('add')}>+ 添加一级</Btn>
          {top > 5 && <Btn tone="soft" small ariaLabel="移除最高等级" onClick={() => setAsk('drop')}>移除 LV{top}</Btn>}
          <Btn tone="soft" small ariaLabel="恢复默认阈值" onClick={() => setAsk('reset')}>恢复默认</Btn>
        </div>
      </Row>
      <Row id="levelTitles" label="等级称号" info={SETTING_INFO.levelTitles} control={<LinkValue go={false}>{settings.attributeNames[attr]}</LinkValue>}>
        <div className="cg-stack">
          <PickGrid cols={5} label="看哪个属性的称号">
            {ATTRIBUTE_META.map((m) => <Pick key={m.id} on={attr === m.id} onPick={() => setAttr(m.id)} label={settings.attributeNames[m.id] || m.defaultLabel} art={<P5AttrGlyph id={m.id} size={24} color="currentColor" />} />)}
          </PickGrid>
          <div className="cg-lvs">
            {needs.map((_, i) => (
              <LevelTitleField key={`${attr}-${i}`} level={i + 1} value={titleShown(titles[i])} onCommit={(v) => v !== titleShown(titles[i]) && updateSettings({ attributeLevelTitles: patchAttributeLevelTitle(settings.attributeLevelTitles, attr, i, v, top) })} />
            ))}
          </div>
          <Btn onClick={ai.refresh} disabled={ai.busy}>{ai.busy ? '刷新中' : 'AI 刷新'}</Btn>
          <Btn tone="soft" onClick={ai.reset}>默认</Btn>
          {ai.message && <Note>{ai.message}</Note>}
        </div>
      </Row>

      <LevelTitleSheet start={attr} {...ai.sheet} />
      <ConfirmDialog isOpen={ask === 'reset'} icon="again" title="恢复默认等级阈值？" description={`将等级阈值恢复为${difficulty === 'hard' ? '困难' : '简单'}档的 5 级默认配置。${top > 5 ? '若你当前有 Lv.6 及以上自定义等级，它们会一并被清除。' : ''}`} confirmText="恢复默认" cancelText="取消"
        onConfirm={() => { setNeeds([...LEVEL_PRESETS[difficulty].base]); setAsk(null); }} onCancel={() => setAsk(null)}>
        <span className="flex flex-wrap justify-center gap-1.5">{LEVEL_PRESETS[difficulty].base.map((v, i) => <MiniTag key={i}>LV{i + 1} · {v}</MiniTag>)}</span>
      </ConfirmDialog>
      <ConfirmDialog isOpen={ask === 'drop'} tone="danger" title={`移除 Lv.${top}？`} description={`这是当前的最高等级，所需点数 ${needs[top - 1] ?? 0}。移除后，已达到此等级的属性会回落到上一级。（Lv.1–5 为系统保护等级，无法删除。）`} confirmText="确认移除" cancelText="再想想" onConfirm={() => { if (top > 5) setNeeds(needs.slice(0, -1)); setAsk(null); }} onCancel={() => setAsk(null)} />
      <ConfirmDialog isOpen={ask === 'add'} icon="warn" title="温馨提示" description="该操作不可逆：前方是未曾有人达到过的领域！" confirmText="继续添加" cancelText="取消" onConfirm={add} onCancel={() => setAsk(null)} />
    </Card>
  );
};

export const GrowthSection = () => (
  <>
    <CountercurrentCard index={0} />
    <AttributeNamesCard index={1} />
    <LevelsCard index={2} />
  </>
);
