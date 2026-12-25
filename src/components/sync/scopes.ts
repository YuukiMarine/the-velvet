/**
 * 同步哪些内容（第 38 批 gg，原 SyncPrivacyPanel）：一类一个开关，这里是分类和怎么开关，画在 ScopeSheet。
 *
 * 关掉的类别只留在这台上，上去下来都跳过它；已经在云端的那份不会跟着删。
 * 大多数写在 settings.syncExcludedTables（不同步的表名）里；同伴另外还有一个老开关 syncConfidantsToCloud，两处一起写；
 * 愿望、助手的性格和记忆、API Key 是「打开才上去」的，各有自己的字段。
 */
import { copyTable } from '@/i18n/core';
import type { Settings } from '@/types';

type OptIn = 'syncCloudApiKey' | 'syncWishesToCloud' | 'syncNavigatorToCloud';
export interface Scope { id: string; label: string; sub: string; tables?: readonly string[]; optIn?: OptIn }
const CONFIDANT = ['confidants', 'confidantEvents', 'counselArchives'] as const;

export const SCOPES = copyTable<readonly Scope[]>([
  { id: 'journal', label: '成长记录', sub: '每天的记录、成就、技能、岁时印章', tables: ['activities', 'achievements', 'skills', 'stamps'] },
  { id: 'todo', label: '任务与总结', sub: '任务、周目标、倒计时、委托、总结', tables: ['todos', 'todoCompletions', 'summaries', 'weeklyGoals', 'callingCards', 'quests'] },
  { id: 'arcana', label: '塔罗', sub: '每日塔罗、中长期占卜、窥探命运', tables: ['dailyDivinations', 'longReadings', 'fateGlimpses', 'dailyEvents'] },
  // 高塔（strata）和战场（battleStates）是一套，同开同关——分开的话新设备上「层数有、层没了」
  { id: 'battle', label: '逆影战场', sub: '面具、心魔、战场、高塔', tables: ['personas', 'shadows', 'battleStates', 'strata'] },
  { id: 'confidant', label: '同伴', sub: '同伴档案、来往、谏言摘要', tables: CONFIDANT },
]);
export const OPT_INS = copyTable<readonly Scope[]>([
  { id: 'wishes', label: '愿望清单', sub: '终极目标和子愿望', optIn: 'syncWishesToCloud' },
  { id: 'navigator', label: '助手的性格和记忆', sub: '换了手机也认得你。聊天原文不上去', optIn: 'syncNavigatorToCloud' },
  { id: 'apiKey', label: 'AI 的 API Key', sub: '几台设备共用一把，不用重填', optIn: 'syncCloudApiKey' },
]);

type Conf = Pick<Settings, 'syncExcludedTables' | 'syncConfidantsToCloud' | OptIn>;
export function scopeOn(s: Scope, conf: Conf): boolean {
  if (s.optIn) return conf[s.optIn] === true;
  if (s.id === 'confidant' && conf.syncConfidantsToCloud === false) return false;
  // 一类里只要有一张表关着，就算关
  return !s.tables!.some(t => conf.syncExcludedTables?.includes(t));
}

/** 开 / 关一类要改哪些设置 */
export function switchScope(s: Scope, on: boolean, conf: Conf): Partial<Settings> {
  if (s.optIn) return { [s.optIn]: on };
  const next = new Set(conf.syncExcludedTables ?? []);
  for (const t of s.tables!) if (on) next.delete(t); else next.add(t);
  return { syncExcludedTables: [...next], ...(s.id === 'confidant' ? { syncConfidantsToCloud: on } : {}) };
}

/** 「同步 7 / 9 类」：档案和设置一直同步，算进去 */
export const scopeCount = (conf: Conf): { on: number; all: number } => {
  const list = [...SCOPES, ...OPT_INS];
  return { on: 1 + list.filter(s => scopeOn(s, conf)).length, all: 1 + list.length };
};
