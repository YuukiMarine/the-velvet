/**
 * 哪些内容跟着上云，按人看得懂的类目分组。
 * 大多数组管的是几张表（写进 settings.syncExcludedTables = 不同步的表名）；
 * 三组各由 settings 里的一个开关管（API Key、愿望、助手的人格与记忆），都默认不上云。
 */
import { copyTable } from '@/i18n/core';
import type { Settings } from '@/types';

export interface SyncGroup {
  id: string; label: string; hint: string;
  tables?: string[];
  field?: 'syncCloudApiKey' | 'syncWishesToCloud' | 'syncNavigatorToCloud';
  /** 始终同步，关不掉 */ fixed?: boolean;
}

export const SYNC_GROUPS: SyncGroup[] = copyTable<SyncGroup[]>([
  { id: 'core', label: '核心档案', hint: '账号、五项属性、设置。换设备要靠它们才加载得出来，关不掉', tables: ['users', 'attributes', 'settings'], fixed: true },
  { id: 'apiKey', label: 'AI 模型 API', hint: '你填过的 API Key。默认不上传：钥匙留在本机最安全，代价是换设备要重填一次', field: 'syncCloudApiKey' },
  { id: 'journal', label: '成长记录', hint: '每日记录、成就、技能、岁时印章', tables: ['activities', 'achievements', 'skills', 'stamps'] },
  { id: 'arcana', label: '星象 · 塔罗', hint: '每日塔罗、中长期占卜、窥探命运、旧版每日事件', tables: ['dailyDivinations', 'longReadings', 'fateGlimpses', 'dailyEvents'] },
  { id: 'todo', label: '任务与总结', hint: '任务、完成记录、周月总结、本周目标、倒计时、委托板', tables: ['todos', 'todoCompletions', 'summaries', 'weeklyGoals', 'callingCards', 'quests'] },
  // strata（影时间高塔区层）与 battleStates 成对，同开同关——分开会让新设备「层数有、层没了」
  { id: 'battle', label: '逆影战场', hint: 'Persona、Shadow、战斗状态、高塔区层', tables: ['personas', 'shadows', 'battleStates', 'strata'] },
  { id: 'confidant', label: '同伴', hint: '同伴档案、来往经过、谏言的归档摘要。聊天原文永不上云', tables: ['confidants', 'confidantEvents', 'counselArchives'] },
  { id: 'wishes', label: '愿望清单', hint: '愿望和它的每一步。默认只存在这台设备上，打开后换设备能恢复', field: 'syncWishesToCloud' },
  { id: 'navigator', label: '助手 · 人格与记忆', hint: '自定义人格、它记住的关于你的事、你们相处的日子。默认只存在这台设备上，打开后换设备它还认得你。聊天原文永不上云', field: 'syncNavigatorToCloud' },
]);

type SyncSettings = Pick<Settings, 'syncExcludedTables' | 'syncConfidantsToCloud' | 'syncCloudApiKey' | 'syncWishesToCloud' | 'syncNavigatorToCloud'>;

export const groupOn = (g: SyncGroup, s: SyncSettings): boolean => {
  if (g.fixed) return true;
  if (g.field) return s[g.field] ?? false;
  // 同伴另有一个老开关：它关着就算关着，不管排除名单里有没有那几张表
  if (g.id === 'confidant' && s.syncConfidantsToCloud === false) return false;
  return !(g.tables ?? []).some((t) => s.syncExcludedTables?.includes(t));
};

/** 开 / 关一组要改哪些设置 */
export const switchGroup = (g: SyncGroup, on: boolean, s: SyncSettings): Partial<Settings> => {
  if (g.fixed) return {};
  if (g.field) return { [g.field]: on };
  const rest = (s.syncExcludedTables ?? []).filter((t) => !g.tables?.includes(t));
  return { syncExcludedTables: on ? rest : [...rest, ...(g.tables ?? [])], ...(g.id === 'confidant' ? { syncConfidantsToCloud: on } : {}) };
};
