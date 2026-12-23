/**
 * 「这一行最后一次真改动是什么时候」（第 38 批 gg）：写库时自己盖在行上（touchedAt，毫秒）。
 *
 * 两台设备改了同一处时要「用新的」，得知道谁新——绝大多数表的行上没有修改时间，散在两百多个写库的地方一处处补又一定会漏，
 * 所以挂在数据库上：改一行（put / update / modify）时比一比，真的变了才盖上这一刻；整行原样写回来、只动了簿记或只留本机的字段不算。
 * 新建的行不盖（只有一边有，不用比）；同步往本机写是「清空再写入」，不走这里，云端带来的时间原样留着。
 */
import type Dexie from 'dexie';
import {
  LOCAL_ONLY_FIELDS, MEMO_BOOKKEEPING, SETTINGS_DEVICE_KEYS, SETTINGS_PRESENCE_KEYS, SETTINGS_VOLATILE_KEYS, stableStringify, TOUCHED,
} from '@/services/syncMerge';

type Row = Record<string, unknown>;

/** 合并时会问「谁新」的表。点数 / 打卡 / 印章 / 委托另有合法（加起来、取早的），不用 */
const TOUCH_TABLES = [
  'users', 'settings', 'activities', 'achievements', 'skills', 'dailyDivinations', 'longReadings', 'fateGlimpses',
  'todos', 'summaries', 'weeklyGoals', 'personas', 'shadows', 'battleStates', 'strata',
  'confidants', 'confidantEvents', 'counselArchives', 'callingCards', 'wishes', 'navigatorPresets', 'navigatorMemos',
] as const;

/** 只动了这些不算改过：只留本机的、按设备生效的、自己会变的 */
const quietOf = (table: string): ReadonlySet<string> => new Set<string>([
  TOUCHED, ...(LOCAL_ONLY_FIELDS[table] ?? []),
  ...(table === 'settings' ? [...SETTINGS_DEVICE_KEYS, ...SETTINGS_VOLATILE_KEYS, ...SETTINGS_PRESENCE_KEYS] : []),
  ...(table === 'navigatorMemos' ? MEMO_BOOKKEEPING : []),
]);

const at = (row: Row, path: string): unknown => {
  if (path in row) return row[path];
  let v: unknown = row;
  for (const k of path.split('.')) v = v && typeof v === 'object' ? (v as Row)[k] : undefined;
  return v;
};

/**
 * 这次写库要不要盖时间。mods = Dexie 比出来的改动（点号路径 → 新值；数组和日期即使一样也会列出来，所以还要自己比一遍）。
 * 没真改就把库里那个时间留着——整行写回来的那份可能是旧的，也可能根本没带。
 */
export function touchOf(quiet: ReadonlySet<string>, mods: Row, old: Row, now = Date.now()): Row | undefined {
  const moved = Object.keys(mods).some(p => !quiet.has(p.split('.')[0]) && stableStringify(at(old, p)) !== stableStringify(mods[p]));
  if (moved) return { [TOUCHED]: now };
  return TOUCHED in mods ? { [TOUCHED]: old[TOUCHED] } : undefined;
}

export function installTouch(db: Dexie): void {
  for (const name of TOUCH_TABLES) {
    const quiet = quietOf(name);
    db.table(name).hook('updating', (mods, _key, old) => touchOf(quiet, mods as Row, old as Row));
  }
}
