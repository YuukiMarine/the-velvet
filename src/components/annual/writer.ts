/** 写信的人（第 38 批 bb）：信封上的章、落款、「〇〇还在写信」，都用真的那位的名字和头像 */
import type { MarkName } from '@/ui/marks';
import { useMemo } from 'react';
import { FAMILIAR_FACES } from '@/constants/summaryFaces';
import { BUILTIN_NAVIGATOR_PRESETS, knownCustomPreset, presetNameOf } from '@/constants/navigatorPresets';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import type { NavigatorPreset, PeriodSummary } from '@/types';
import { yearJobOf } from '@/utils/annualRun';
import { NAVIGATOR_VOICE_ID, getActiveSummaryPreset, isNavigatorVoice, voiceNameOf } from '@/utils/summaryAI';
import { useSummaryJobs } from '@/utils/summaryJobs';

/** 助手有头像，熟悉的几位有图标，都没有就盖一个名字的头一个字 */
export interface WriterFace { name: string; icon?: MarkName; avatar?: string }

/**
 * 总结存档里记的是风格 id：助手亲自写的是 navigator:<人格 id>（还没定下是哪个人格时只有 navigator，就是现在这位）。
 * 人格后来删掉了就找不到头像，退回名字的头一个字。
 * @copy
 */
export function writerFace(id: string, name: string, personas: readonly NavigatorPreset[], current: NavigatorPreset): WriterFace {
  const who = voiceNameOf({ id, name: name.trim() });
  if (!isNavigatorVoice(id)) return { name: who, icon: FAMILIAR_FACES.find(f => f.id === id)?.icon };
  const pid = id.slice(NAVIGATOR_VOICE_ID.length + 1);
  const own = pid ? [current, ...personas, ...BUILTIN_NAVIGATOR_PRESETS].find(p => p.id === pid) ?? knownCustomPreset(pid) : current;
  return { name: who || (own && presetNameOf(own.id, own.name)) || '助手', avatar: own ? own.avatar ?? 'cat' : undefined };
}

/** 归档里的看那一份是谁写的；手上这封看那条任务；还没动笔，就是成长总结里现在选的那位 */
export function useLetterWriter(year: number, saved?: Pick<PeriodSummary, 'promptPresetId' | 'promptPresetName'>): WriterFace {
  const settings = useAppStore(s => s.settings);
  const personas = useNavigatorStore(s => s.presets), current = useNavigatorStore(s => s.activePreset());
  const preset = useSummaryJobs(s => yearJobOf(s.job, year)?.req?.preset), draft = useSummaryJobs(s => yearJobOf(s.job, year)?.draft);
  return useMemo(() => {
    const s = saved ?? (preset ? undefined : draft), by = s ? { id: s.promptPresetId, name: s.promptPresetName } : preset ?? getActiveSummaryPreset(settings, current.name);
    return writerFace(by.id, by.name, personas, current);
  }, [saved, preset, draft, settings, personas, current]);
}
