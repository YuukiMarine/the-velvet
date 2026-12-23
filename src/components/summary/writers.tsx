/** 成长总结里能请谁来写（第 38 批 dd）：五位熟悉的 + 你的助手，其余的收在「…」里 */
import { useMemo } from 'react';
import { writerFace } from '@/components/annual/writer';
import { LkIcon } from '@/components/ledger/ui/icons';
import { PresetAvatar } from '@/components/navigator/PresetAvatar';
import { DEFAULT_SUMMARY_PROMPT_PRESETS, FAMILIAR_FACE_PRESETS, useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import type { SummaryPromptPreset } from '@/types';
import { NAVIGATOR_VOICE_ID, isNavigatorVoice } from '@/utils/summaryAI';

/** 名字不写在这里：在设置里能改，跟着预设走 */
const FACES = [
  { id: 'igor', icon: '🗝️', line: '德高望重，娓娓道来' },
  { id: 'elizabeth', icon: '🦋', line: '好奇探索，郑重记录' },
  { id: 'theodore', icon: '🌿', line: '恭谨诚挚，深情服侍' },
  { id: 'margaret', icon: '📖', line: '典雅沉思，潜能鉴证' },
  { id: 'caroline-justine', icon: '⚔️', line: '急峻与冷静，双声问讯' },
] as const;
const ICON = new Map<string, string>(FACES.map(f => [f.id, f.icon]));

export interface Writer { id: string; name: string; icon?: string; line?: string }

/** 选人那一排要的东西：眼下选的是谁、排在外面的几位、收起来的几位 */
export function useWriters(): { active: Writer; faces: Writer[]; nav: Writer; more: Writer[] } {
  const presets = useAppStore(s => s.settings.summaryPromptPresets), picked = useAppStore(s => s.settings.summaryActivePresetId) ?? 'igor';
  const navName = useNavigatorStore(s => s.activePreset().name);
  return useMemo(() => {
    const mine: SummaryPromptPreset[] = presets?.length ? presets : DEFAULT_SUMMARY_PROMPT_PRESETS;
    const all = [...mine, ...DEFAULT_SUMMARY_PROMPT_PRESETS, ...FAMILIAR_FACE_PRESETS], find = (id: string) => all.find(p => p.id === id);
    const faces: Writer[] = FACES.map(f => ({ ...f, name: find(f.id)?.name ?? '' }));
    const nav: Writer = { id: NAVIGATOR_VOICE_ID, name: navName, line: '平时跟你说话的口吻' };
    const now = isNavigatorVoice(picked) ? nav : faces.find(f => f.id === picked);
    // 还没写提示词的空白风格不摆出来（选了也只是馆长的口吻），除非现在选的就是它
    const more = mine.filter(p => !ICON.has(p.id) && (p.systemPrompt.trim() || p.id === picked))
      // 内置的那份也叫「助手」，和你自己的助手不是一回事：说清楚，免得选错
      .map((p): Writer => ({ id: p.id, name: p.id === 'lavenza' && p.name === '助手' ? '助手（内置口吻）' : p.name.trim() || '没起名字的风格' }));
    const other = find(picked);
    return { active: now ?? { id: other?.id ?? 'igor', name: other?.name.trim() || faces[0].name }, faces, nav, more };
  }, [presets, picked, navName]);
}

/** 写信的人的小标记：熟悉的几位是图标，助手是它自己的头像，自己写的风格是一支笔 */
export function WriterMark({ id, name, className = 'h-6 w-6' }: { id: string; name: string; className?: string }) {
  const personas = useNavigatorStore(s => s.presets), current = useNavigatorStore(s => s.activePreset());
  const icon = ICON.get(id);
  if (icon) return <span aria-hidden>{icon}</span>;
  if (isNavigatorVoice(id)) return <PresetAvatar avatar={writerFace(id, name, personas, current).avatar} className={className} />;
  return <LkIcon name="pen" size={21} />;
}

/** 「馆长的信」；自己起的名字太长就只说「来信」，标题一行放得下 */
export const letterTitle = (name: string): string => (name.trim() && [...name.trim()].length <= 5 ? `${name.trim()}的信` : '来信');
export const askTo = (name: string): string => (name.trim() && [...name.trim()].length <= 6 ? `请${name.trim()}` : '');
