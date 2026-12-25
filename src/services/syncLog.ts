/**
 * 同步记录（第 38 批 gg）：每次合好上去几条、下来几条；两边改了同一处时没用上的那一份留 7 天，能换回来。
 * 只存本机（syncLog 表）；换回来 = 改本机这一行，之后照常同步上去。
 */
import { db } from '@/db';
import { levelForPoints } from '@/utils/levels';
import { reloadStores } from './syncReload';
import { rowKeyOf, TOUCHED } from './syncMerge';
import { itemKey, snapWorld, WORLD_RUN_FIELDS, type KeptPath, type KeptRow, type WorldSnap } from './syncRows';

type Row = Record<string, unknown>;
export interface SyncLogRow { id: string; at: number; up: number; down: number; kept: KeptRow[] }

export const KEEP_DAYS = 7;
const KEEP_MS = KEEP_DAYS * 86400_000;
/** 挨得这么近的两轮算一次：拉回来之后 40 秒的补看、合完紧跟着的那次推 */
const SAME_ROUND_MS = 2 * 60_000;

/** 记一笔（什么都没变就不记），顺手清掉过期的 */
export async function noteSync(e: { up: number; down: number; kept: KeptRow[] }, now = Date.now()): Promise<void> {
  if (!e.up && !e.down && !e.kept.length) return;
  try {
    const all = await db.syncLog.toArray();
    const old = all.filter(r => now - r.at > KEEP_MS).map(r => r.id);
    if (old.length) await db.syncLog.bulkDelete(old);
    const last = all.sort((a, b) => b.at - a.at)[0];
    if (last && now - last.at >= 0 && now - last.at < SAME_ROUND_MS) {
      await db.syncLog.put({ ...last, at: now, up: last.up + e.up, down: last.down + e.down, kept: [...last.kept, ...e.kept] });
    } else {
      await db.syncLog.put({ id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now, ...e });
    }
  } catch (err) {
    console.warn('[velvet-sync] log: 没记下来', err);
  }
}

/** 7 天内的记录，新的在前 */
export async function readSyncLog(now = Date.now()): Promise<SyncLogRow[]> {
  const all = await db.syncLog.toArray();
  return all.filter(r => now - r.at <= KEEP_MS).sort((a, b) => b.at - a.at);
}

/** 这几条现在是什么样（表 → 行键 → 行）：记录里「用着的」那一边按现在的写，不按合的那一刻 */
export async function rowsOfKept(kept: readonly KeptRow[]): Promise<Map<string, Row>> {
  const out = new Map<string, Row>();
  for (const table of new Set(kept.filter(k => !k.world).map(k => k.table))) {
    const want = new Set(kept.filter(k => k.table === table).map(k => k.key));
    for (const r of (await db.table(table).toArray()) as Row[]) {
      const key = rowKeyOf(table, r);
      if (want.has(key)) out.set(`${table}|${key}`, r);
    }
  }
  return out;
}

const isObj = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const pick = (r: Row, f: readonly string[]): Row => { const o: Row = {}; for (const k of f) if (r[k] !== undefined) o[k] = r[k]; return o; };
const put = (r: Row, f: readonly string[], v: Row): void => { for (const k of f) if (v[k] === undefined) delete r[k]; else r[k] = v[k]; };

/** 走到改动所在的那个对象。copy = 沿途复制（要改）；走不到（步骤被删了）返回 null */
export function walkTo(row: Row, at: KeptPath, copy = false): Row | null {
  let cur: Row = row;
  for (let i = 0; i < at.length; i++) {
    const step = at[i], next = at[i + 1];
    if (typeof step !== 'string') return null;
    const v = cur[step];
    if (next && typeof next !== 'string') {
      if (!Array.isArray(v)) return null;
      const idx = v.findIndex(x => itemKey(x) === next.id);
      if (idx < 0 || !isObj(v[idx])) return null;
      const list = copy ? [...v] : v;
      if (copy) { cur[step] = list; list[idx] = { ...(list[idx] as Row) }; }
      cur = list[idx] as Row;
      i++;
      continue;
    }
    if (!isObj(v)) return null;
    if (copy) cur[step] = { ...v };
    cur = cur[step] as Row;
  }
  return cur;
}

/** 点数那张表跟着动 d，等级按现在的门槛重算（d 空 = 只重算等级） */
async function shiftPoints(d: Row): Promise<void> {
  const conf = (await db.settings.toArray())[0] as unknown as Row | undefined;
  const th = Array.isArray(conf?.levelThresholds) ? (conf.levelThresholds as number[]) : [];
  for (const a of await db.attributes.toArray()) {
    const points = Math.max(0, a.points + (Number(d[a.id]) || 0));
    const level = levelForPoints(points, th.length ? th : a.levelThresholds ?? []);
    if (points !== a.points || level !== a.level) await db.attributes.put({ ...a, points, level });
  }
}

/** 爬塔那一套整个换：区层 / 心魔 / 面具 + 当前这一趟的状态和血量（攒下来的点数不动） */
async function swapWorld(k: KeptRow & { world: NonNullable<KeptRow['world']> }): Promise<void> {
  const bs = (await db.battleStates.toArray())[0] as unknown as Row | undefined;
  const now: WorldSnap = snapWorld({
    strata: (await db.strata.toArray()) as unknown as Row[], shadows: (await db.shadows.toArray()) as unknown as Row[],
    personas: (await db.personas.toArray()) as unknown as Row[], battle: bs,
  });
  const to = k.world.was, at = Date.now();
  for (const name of ['strata', 'shadows', 'personas'] as const) {
    await db.table(name).clear();
    if (to[name].length) await db.table(name).bulkAdd(to[name].map(r => ({ ...r, [TOUCHED]: at })));
  }
  if (bs) { const next = { ...bs }; put(next, WORLD_RUN_FIELDS, to.run); await db.battleStates.put(next as never); }
  k.world = { now: to, was: now };
}

/**
 * 换一份：用着的和留着的对调（再点一次换回去）。返回 false = 这一条后来被删了，换不了。
 * 一边删了、另一边改过先留着的（gone）：换 = 删掉它；再换 = 放回来。
 */
export async function swapKept(logId: string, keptId: string): Promise<boolean> {
  const seen = (await db.syncLog.get(logId))?.kept.find(k => k.id === keptId);
  if (!seen) return false;
  const names = seen.world ? ['strata', 'shadows', 'personas', 'battleStates'] : [...new Set([seen.table, 'attributes', 'settings'])];
  const ok = await db.transaction('rw', [db.syncLog, ...names.map(n => db.table(n))], async () => {
    const log = await db.syncLog.get(logId);
    const k = log?.kept.find(x => x.id === keptId);
    if (!log || !k) return false;
    if (k.world) { await swapWorld(k as KeptRow & { world: NonNullable<KeptRow['world']> }); await db.syncLog.put(log); return true; }
    const table = db.table(k.table);
    const row = ((await table.toArray()) as Row[]).find(r => rowKeyOf(k.table, r) === k.key);
    if (k.gone) {
      if (row) { k.gone = row; await table.delete(row.id as never); } else await table.put({ ...k.gone, [TOUCHED]: Date.now() });
      await db.syncLog.put(log);
      return true;
    }
    if (!row) return false;
    const next = { ...row };
    let did = false;
    let gain: Row = {}, relevel = false;
    for (const p of k.parts ?? []) {
      const to = walkTo(next, p.at, true);
      if (!to) continue;
      const was = pick(to, p.f);
      put(to, p.f, p.was);
      if (k.table === 'activities' && p.u === 'worth') gain = diffPoints(was.pointsAwarded, p.was.pointsAwarded);
      if (k.table === 'settings' && p.u === 'curve') relevel = true;
      p.now = p.was;
      p.was = was;
      did = true;
    }
    if (!did) return false;
    await table.put(next);
    if (relevel || Object.keys(gain).length) await shiftPoints(gain);
    await db.syncLog.put(log);
    return true;
  });
  if (ok) await reloadStores(names);
  return ok;
}
const diffPoints = (from: unknown, to: unknown): Row => {
  const a = isObj(from) ? from : {}, b = isObj(to) ? to : {};
  const out: Row = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (Number(b[id]) || 0) - (Number(a[id]) || 0); if (d) out[id] = d; }
  return out;
};
