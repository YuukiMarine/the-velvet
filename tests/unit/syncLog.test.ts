/** 同步记录（第 38 批 gg）：记一笔、7 天、挨着的两轮算一次；「换一份」之后本机真的变了、再点一次能换回来 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/db', async () => (await import('./helpers/syncWorld')).dbModule());
vi.mock('@/store', async () => (await import('./helpers/syncWorld')).storeModule());
vi.mock('@/store/navigator', async () => (await import('./helpers/syncWorld')).navigatorStoreModule());

import { local, newDevice, newWorld, seed, use, type Device, type Row } from './helpers/syncWorld';
import { noteSync, readSyncLog, rowsOfKept, swapKept, walkTo } from '@/services/syncLog';
import type { KeptRow } from '@/services/syncRows';

const NOW = Date.UTC(2026, 11, 20, 4);
let d: Device;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  newWorld();
  d = use(seed(newDevice('A')));
});
afterEach(() => { vi.useRealTimers(); });

const kept = (more: Partial<KeptRow>): KeptRow => ({ id: 'k1', table: 'todos', key: 'todo1', title: '晨跑', ...more });
const log = async (k: KeptRow): Promise<string> => { await noteSync({ up: 0, down: 1, kept: [k] }); return (await readSyncLog())[0].id; };

describe('记一笔', () => {
  it('什么都没变不记；两分钟内的两轮算一次；过了 7 天的清掉', async () => {
    await noteSync({ up: 0, down: 0, kept: [] });
    expect(await readSyncLog()).toEqual([]);
    await noteSync({ up: 0, down: 2, kept: [] });
    vi.setSystemTime(NOW + 60_000);
    await noteSync({ up: 3, down: 0, kept: [kept({})] });
    expect(await readSyncLog()).toMatchObject([{ up: 3, down: 2, at: NOW + 60_000, kept: [{ id: 'k1' }] }]);
    vi.setSystemTime(NOW + 3600_000);
    await noteSync({ up: 1, down: 0, kept: [] });
    expect((await readSyncLog()).map(r => r.up)).toEqual([1, 3]);
    vi.setSystemTime(NOW + 8 * 86400_000);
    expect(await readSyncLog()).toEqual([]);
    await noteSync({ up: 1, down: 1, kept: [] });
    expect(local(d, 'syncLog')).toHaveLength(1);
  });
});

describe('换一份', () => {
  it('一处字段：换过去、再换回来；别的字段不动', async () => {
    const id = await log(kept({ parts: [{ at: [], u: 'due', f: ['deadline', 'deadlineTime'], now: { deadline: '2026-12-31', deadlineTime: '21:30' }, was: { deadline: '2026-12-25' } }] }));
    expect(await swapKept(id, 'k1')).toBe(true);
    expect(local(d, 'todos')[0]).toMatchObject({ title: '晨跑', deadline: '2026-12-25' });
    expect(local(d, 'todos')[0].deadlineTime).toBeUndefined();
    expect(d.reloads).toBe(1);
    expect(await swapKept(id, 'k1')).toBe(true);
    expect(local(d, 'todos')[0]).toMatchObject({ deadline: '2026-12-31', deadlineTime: '21:30' });
  });

  it('步骤里的一处：换的是那一步；后来步骤删了就换不了', async () => {
    const id = await log(kept({ key: 'todo2', parts: [{ at: ['steps', { id: 's1' }], u: 'steps.title', f: ['title'], now: { title: 'a' }, was: { title: '改过的 a' } }] }));
    expect(await swapKept(id, 'k1')).toBe(true);
    expect(local(d, 'todos')[1].steps[0]).toMatchObject({ id: 's1', title: '改过的 a', done: true });
    local(d, 'todos')[1].steps = [];
    expect(await swapKept(id, 'k1')).toBe(false);
    expect(walkTo({ steps: [] }, ['steps', { id: 's1' }])).toBeNull();
  });

  it('删了又留下来的：换 = 删掉，再换 = 放回去', async () => {
    const row = local(d, 'todos')[0];
    const id = await log(kept({ gone: { ...row } }));
    expect(await swapKept(id, 'k1')).toBe(true);
    expect(local(d, 'todos').map(r => r.id)).toEqual(['todo2']);
    expect(await swapKept(id, 'k1')).toBe(true);
    expect(local(d, 'todos').map(r => r.id).sort()).toEqual(['todo1', 'todo2']);
  });

  it('记录加的点：点数和等级跟着动', async () => {
    local(d, 'attributes')[0].points = 41;
    const id = await log(kept({ table: 'activities', key: 'act1', title: '读书 1', parts: [{
      at: [], u: 'worth', f: ['pointsAwarded'], now: { pointsAwarded: { knowledge: 2, guts: 0 } }, was: { pointsAwarded: { knowledge: 0, guts: 1 } },
    }] }));
    await swapKept(id, 'k1');
    expect(local(d, 'attributes').slice(0, 2)).toMatchObject([{ points: 39, level: 1 }, { points: 11, level: 1 }]);
    await swapKept(id, 'k1');
    expect(local(d, 'attributes').slice(0, 2)).toMatchObject([{ points: 41, level: 2 }, { points: 10, level: 1 }]);
  });

  it('升级门槛：换了之后等级重算', async () => {
    const id = await log(kept({ table: 'settings', key: '__single__', title: '升级要的点数', parts: [{ at: [], u: 'curve', f: ['levelThresholds'], now: { levelThresholds: [0, 40, 90] }, was: { levelThresholds: [0, 10, 30] } }] }));
    await swapKept(id, 'k1');
    expect(local(d, 'attributes').map(a => a.level)).toEqual([1, 2, 2, 3, 3]);
  });

  it('爬塔那一套：区层、心魔、面具和这一趟的血量整个换，攒下的点数不动', async () => {
    const snap = (id: string, hp: number): Row => ({ strata: [{ id, level: 1 }], shadows: [], personas: [], run: { playerHp: hp }, where: '第 3 层' });
    const id = await log(kept({ table: 'battle', key: '__single__', title: '高塔', world: { now: snap('st1', 90), was: snap('other', 40) } as never }));
    await swapKept(id, 'k1');
    expect(local(d, 'strata').map(r => r.id)).toEqual(['other']);
    expect(local(d, 'battleStates')[0]).toMatchObject({ playerHp: 40, sp: 12 });
    await swapKept(id, 'k1');
    expect(local(d, 'strata').map(r => r.id)).toEqual(['st1']);
  });

  it('这几条现在是什么样：按现在库里的写', async () => {
    const rows = await rowsOfKept([kept({}), kept({ id: 'k2', table: 'settings', key: '__single__' })]);
    expect(rows.get('todos|todo1')).toMatchObject({ title: '晨跑' });
    expect(rows.get('settings|__single__')).toMatchObject({ id: 'default' });
  });
});
