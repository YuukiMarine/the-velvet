/**
 * 账号页三格存档背后的数据：这台设备、云端、手里的备份文件。
 * 备份文件选进来先只看一眼封面（谁的、哪天、几级、多少条），看清楚了再覆盖。
 * 认不认得出来和真导入时走同一处校验（services/backupFormat 的 parseBackup）。
 */
import { parseBackup } from '@/services/backupFormat';
import { useAppStore } from '@/store';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import { computeTotalLv } from '@/utils/lvTiers';
import { isImagesBundleJson } from '@/utils/activityImages';
import type { Settings } from '@/types';

export type SaveId = 'here' | 'cloud' | 'file';
export const SAVE_ORDER: readonly SaveId[] = ['here', 'cloud', 'file'];

/** 从哪天开始用的，算到 at 是第几天（头一天就是第 1 天） */
export const dayCount = (from: Date, at: Date): number => {
  const zero = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.max(1, Math.round((zero(at) - zero(from)) / 864e5) + 1);
};

export type BackupPeek =
  | { kind: 'save'; at: Date | null; name: string; lv: number; days: number | null; hard: boolean; records: number }
  | { kind: 'images'; at: Date | null; count: number }
  /** 导不了，why 说哪里不对 */
  | { kind: 'bad'; why: string };

const dateOf = (v: unknown): Date | null => {
  const d = typeof v === 'string' || typeof v === 'number' ? new Date(v) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export const peekBackup = (text: string): BackupPeek => {
  // 图片包动辄几十 MB，只为看一眼不值得整份解析
  if (isImagesBundleJson(text)) return { kind: 'images', at: dateOf(/"_exportedAt"\s*:\s*"([^"]+)"/.exec(text.slice(0, 400))?.[1]), count: (text.match(/"dataUrl"\s*:/g) ?? []).length };
  let data: Record<string, unknown>;
  try { data = parseBackup(text); } catch (e) { return { kind: 'bad', why: e instanceof Error ? e.message : String(e) }; }
  const first = (key: string) => (Array.isArray(data[key]) ? (data[key] as Array<Record<string, unknown> | null>)[0] : null) ?? {};
  const user = first('user'), at = dateOf(data._exportedAt), born = dateOf(user.createdAt);
  return {
    kind: 'save', at, name: typeof user.name === 'string' ? user.name : '',
    lv: computeTotalLv(data.attributes as Array<{ level: number; unlocked?: boolean }>),
    days: at && born ? dayCount(born, at) : null,
    hard: resolveLevelDifficulty(first('settings') as unknown as Settings) === 'hard',
    records: Array.isArray(data.activities) ? data.activities.length : 0,
  };
};

/** 别的页面想让人直接停在某一格（组织页要登录 → 云端）：先记下，账号页挂上来时自己停过去 */
let asked: SaveId | null = null;
export const openAccountAt = (id: SaveId): void => { asked = id; useAppStore.getState().setCurrentPage('account'); };
export const askedSave = (): SaveId | null => asked;
export const clearAskedSave = (): void => { asked = null; };
