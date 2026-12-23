/**
 * 「底」（第 38 批 gg）：上次两边对齐时，每张表是什么样子（上云口径的行，一张表一段 JSON）。
 *
 * 逐条合并要分清「是谁动的」，光有账本里的指纹（syncState）不够，得有当时的内容。
 * 行键 = 表名|指纹：和账本里的基线指纹对得上才用；对不上（没存成、库被清过、上一版没有它）就当没有底——
 * 那时只会两边都留、不删东西。存不下（空间满）也只是退回这一步，不影响同步。
 * 先存新的、等账本记好了再清旧的（pruneBases）：中途被杀，账本指着的那份一定还在。
 * 正要写上去的那份也先存（写前登记）：回执没等到、别的设备又在它上面改过的话，它才是真正的底（见 syncRows 的 landed）。
 */
import { db } from '@/db';

type Row = Record<string, unknown>;
export interface SyncBaseRow { id: string; json: string }

const idOf = (key: string, fp: string): string => `${key}|${fp}`;

export async function loadBase(key: string, fp: string | undefined): Promise<Row[] | null> {
  if (!fp) return null;
  try {
    const hit = await db.syncBase.get(idOf(key, fp));
    const rows: unknown = hit ? JSON.parse(hit.json) : null;
    return Array.isArray(rows) ? (rows as Row[]) : null;
  } catch { return null; }
}

/** 存一张表的底（这份内容存过就不写） */
export async function saveBase(key: string, fp: string, rows: readonly Row[]): Promise<void> {
  const id = idOf(key, fp);
  try {
    if (await db.syncBase.where('id').equals(id).count()) return;
    await db.syncBase.put({ id, json: JSON.stringify(rows) });
  } catch (e) {
    console.warn('[velvet-sync] base: 没存下来，下次按没有底来合', key, e);
  }
}

/** 账本已经不指着的那些清掉。marks = 账本里各表的基线指纹、写前登记 */
export async function pruneBases(...marks: Array<Readonly<Record<string, string>>>): Promise<void> {
  try {
    const live = new Set(marks.flatMap(m => Object.keys(m).map(k => idOf(k, m[k]))));
    const old = ((await db.syncBase.toCollection().primaryKeys()) as string[]).filter(id => !live.has(id));
    if (old.length) await db.syncBase.bulkDelete(old);
  } catch { /* 多占一点地方，下一轮再清 */ }
}
