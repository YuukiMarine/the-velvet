/**
 * 云同步的随机对撞（第 38 批 gg）：几台设备随便记、随便删、随便改，随时断网 / 回执丢了 / 写到一半被杀，再以随便的次序同步。
 * 最后大家都同步几轮，要守住的是：
 *   ① 几台和云端一模一样；② 点数正好等于「起点 + 现有每条记录加的点」，一分不多一分不少；
 *   ③ 谁新记的都没丢（没人删过的话）；④ 平时不弹窗；⑤ 稳定下来之后再同步不写任何东西。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/db', async () => (await import('./helpers/syncWorld')).dbModule());
vi.mock('@/services/pocketbase', async () => (await import('./helpers/syncWorld')).pocketbaseModule());
vi.mock('@/store', async () => (await import('./helpers/syncWorld')).storeModule());
vi.mock('@/store/cloud', async () => (await import('./helpers/syncWorld')).cloudStoreModule());
vi.mock('@/store/navigator', async () => (await import('./helpers/syncWorld')).navigatorStoreModule());
vi.mock('@/utils/lvTiers', () => ({ computeTotalLv: () => 1 }));
vi.mock('@/utils/attributeLevelTitles', () => ({ normalizeAttributeLevelTitles: (t: unknown) => t ?? {} }));
vi.mock('@/utils/levelDifficulty', () => ({ resolveLevelDifficulty: () => 'normal' }));
vi.mock('@/utils/profilePresence', () => ({ buildPresencePatch: () => ({}) }));

import { cloudTable, dismissUi, local, newActivity, newDevice, newWorld, seed, takeLog, use, writesIn, type Device, type Row, type Server } from './helpers/syncWorld';
import { stableStringify, comparableRow } from '@/services/syncMerge';

type Sync = typeof import('@/services/sync');
let sync: Sync;
let srv: Server;

const HOUR = 3600_000;
const later = (ms: number): void => { vi.setSystemTime(Date.now() + ms); };
const boot = async (): Promise<void> => { vi.resetModules(); sync = await import('@/services/sync'); };

/** 可重放的随机数 */
const rng = (seedN: number) => {
  let a = seedN >>> 0;
  return (): number => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-01T08:00:00.000Z'));
  vi.spyOn(console, 'log').mockImplementation(() => { /* 安静 */ });
  vi.spyOn(console, 'warn').mockImplementation(() => { /* 安静 */ });
  srv = newWorld();
  await boot();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const ATTR = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
const sig = (key: string, rows: Row[]): string => rows.map(({ weather: _w, counted: _c, ...r }) => { void _w; void _c; return stableStringify(comparableRow(key, r)); }).sort().join('\n');

async function scenario(n: number): Promise<void> {
  const rand = rng(n);
  const int = (k: number): number => Math.floor(rand() * k);
  const A = use(seed(newDevice('A')));
  // 起点：每一项 100 点（够扣），记录 30 条
  for (const a of local(A, 'attributes')) a.points = 100;
  await sync.pushAll();
  const devices: Device[] = [A];
  for (const name of rand() < 0.5 ? ['B'] : ['B', 'C']) { devices.push(use(newDevice(name))); await sync.syncOnLogin(); }
  const start = new Map(local(A, 'activities').map(r => [String(r.id), r.pointsAwarded as Record<string, number>]));
  const added = new Set<string>(), removed = new Set<string>();
  /** 只删了条目、点数留着的那一条：属性 → 点数 */
  const extra = new Map<string, number>();
  let seq = 0;
  /**
   * 三局里有一局试「仅删除条目」（点数不退，变成记录之外的底数）。只由第一台拿一条来试，也不改别的记录：
   * 这边不退点地删了甲、那边退点地删了乙、第三台又改了乙——光看总数分不清那几点是哪条的，本来就没有对错。
   */
  const entryOnly = n % 3 === 0;

  const act = (d: Device): void => {
    const acts = local(d, 'activities'), attrs = local(d, 'attributes');
    const bump = (p: Row, k: number): void => { for (const [id, v] of Object.entries(p)) { const a = attrs.find(x => x.id === id); if (a && v) { a.points += (v as number) * k; a.touchedAt = Date.now(); } } };
    const what = rand();
    if (what < 0.45) {
      const id = `${d.name}${++seq}`;
      const pts = { [ATTR[int(5)]]: 1 + int(3), [ATTR[int(5)]]: 1 + int(3) };
      acts.push({ ...newActivity(id, `第 ${seq} 条`, new Date().toISOString()), pointsAwarded: pts });
      bump(pts, 1);
      local(d, 'battleStates')[0].sp += 1;
      added.add(id);
    } else if (what < 0.55 && removed.size < 6 && acts.length > 20) {
      const i = int(acts.length);
      if (acts[i].id === 'act5') return;
      const [r] = acts.splice(i, 1);
      bump(r.pointsAwarded, -1);
      removed.add(String(r.id));
    } else if (entryOnly && what < 0.72) {
      if (what > 0.6 || d !== A) return;
      const i = acts.findIndex(r => r.id === 'act5');
      if (i < 0) return;
      const [r] = acts.splice(i, 1);
      removed.add('act5');
      for (const [id, v] of Object.entries(r.pointsAwarded as Record<string, number>)) extra.set(id, v);
    } else if (what < 0.65) {
      const r = acts[int(acts.length)];
      r.description = `${d.name} 改过 ${++seq}`;
      r.touchedAt = Date.now();
    } else if (what < 0.72) {
      // 把一条试炼改短：每一项只减不加
      const r = acts[int(Math.min(12, acts.length))];
      const was = r.pointsAwarded as Record<string, number>, now = Object.fromEntries(Object.entries(was).map(([k, v]) => [k, v > 0 ? v - int(2) : v]));
      bump(was, -1); bump(now, 1);
      Object.assign(r, { pointsAwarded: now, touchedAt: Date.now() });
    } else if (what < 0.78) {
      // 逆流：每台每天每项最多扣一次（两台可能各扣一遍）
      const day = new Date().toDateString(), id = ATTR[int(2)];
      const had = acts.some(r => r.category === 'countercurrent' && (r.date as Date).toDateString() === day && (r.pointsAwarded as Row)[id]);
      if (!had) {
        acts.push({ ...newActivity(`cc${d.name}${++seq}`, '逆流', new Date().toISOString()), category: 'countercurrent', pointsAwarded: { [id]: -1 } });
        bump({ [id]: -1 }, 1);
      }
    } else if (what < 0.88) {
      const t = local(d, 'todos')[0];
      if (rand() < 0.5) t.title = `${d.name} 起的名 ${++seq}`; else t.targetCount = 1 + int(9);
      t.touchedAt = Date.now();
    } else {
      local(d, 'todoCompletions').push({ id: `tc${d.name}${++seq}`, todoId: 'todo2', date: `2026-12-${String(1 + int(28)).padStart(2, '0')}`, count: 1 });
      const seen = new Set<string>();
      d.tables.set('todoCompletions', local(d, 'todoCompletions').filter(r => { const k = `${r.todoId}|${r.date}`; if (seen.has(k)) return false; seen.add(k); return true; }));
    }
  };
  const syncOne = async (d: Device, calm = false): Promise<void> => {
    use(d);
    d.ls.delete('velvet:lastAutoSyncAt'); d.ls.delete('velvet:autoSyncFail'); d.ls.delete('velvet:lastCatchUpAt'); d.ls.delete('velvet:syncBusyAt');
    const keys = ['activities', 'attributes', 'battleStates', 'todos', 'todoCompletions'];
    const luck = calm ? 1 : rand();
    if (luck < 0.12) srv.faults.applyThenDrop.add(keys[int(keys.length)]);
    else if (luck < 0.18) srv.faults.failKeys.add(keys[int(keys.length)]);
    else if (luck < 0.24) srv.faults.offline = true;
    else if (luck < 0.34) srv.faults.hangAt = keys[int(keys.length)];
    else if (luck < 0.4) d.hangReload = true;
    let over = false;
    const job = (calm || rand() < 0.75 ? sync.trySyncInBackground() : sync.tryCatchUp()).then(() => { over = true; });
    for (let i = 0; i < 400 && !over; i++) await new Promise<void>(r => setImmediate(r));
    srv.faults.applyThenDrop.clear(); srv.faults.failKeys.clear(); srv.faults.offline = false; srv.faults.hangAt = null; d.hangReload = false;
    if (!over) await boot();                                  // 卡住了 = 进程被杀：重启
    else await job;
    if (d.ui.ask) throw new Error(`弹窗了：${JSON.stringify(d.ui.ask)}`);
  };

  const steps = 14 + int(14);
  for (let i = 0; i < steps; i++) {
    const d = devices[int(devices.length)];
    use(d);
    later(int(4) * HOUR + 60_000);
    if (rand() < 0.6) act(d); else await syncOne(d);
  }
  for (let round = 0; round < 3; round++) for (const d of devices) { later(HOUR); await syncOne(d, true); }

  const cloudActs = cloudTable('activities')!;
  for (const d of devices) {
    dismissUi(d);
    for (const key of ['activities', 'attributes', 'todos', 'todoCompletions', 'battleStates']) {
      expect(sig(key, local(d, key)), `${d.name} 的「${key}」和云端不一样`).toBe(sig(key, cloudTable(key)!));
    }
  }
  const have = new Set(cloudActs.map(r => String(r.id)));
  for (const id of added) if (!removed.has(id)) expect(have.has(id), `${id} 丢了`).toBe(true);
  const total = (rows: Iterable<Record<string, number>>, id: string): number => { let s = 0; for (const r of rows) s += r[id] ?? 0; return s; };
  for (const a of cloudTable('attributes')!) {
    const was = total(start.values(), a.id), now = total(cloudActs.map(r => r.pointsAwarded), a.id);
    // 只删了条目的：点数该还在（那条后来又被另一台留下来的，就在 now 里了）
    const kept = have.has('act5') ? 0 : extra.get(a.id) ?? 0;
    expect(a.points, `「${a.id}」的点数和记录对不上`).toBe(100 + now - was + kept);
  }
  expect(cloudTable('battleStates')![0].sp, 'SP 对不上').toBe(12 + added.size);
  for (const d of devices) { takeLog(); await syncOne(d, true); expect(writesIn(takeLog())).toEqual([]); }
}

describe('随机对撞', () => {
  const N = Number(process.env.SYNC_FUZZ ?? 60), FROM = Number(process.env.SYNC_FUZZ_FROM ?? 0);
  it(`${N} 局：几台设备乱记乱删乱断网，最后记录、点数都对得上`, async () => {
    for (let n = FROM; n < FROM + N; n++) {
      srv = newWorld();
      vi.setSystemTime(new Date('2026-12-01T08:00:00.000Z'));
      await boot();
      try { await scenario(n); } catch (e) { throw new Error(`第 ${n} 局：${(e as Error).message}`); }
    }
  }, 60_000);
});
