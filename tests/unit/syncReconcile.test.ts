/**
 * 云同步的场景测试（第 38 批 i）：真的 services/sync.ts，跑在一台假的 PocketBase + 若干台假设备上（见 helpers/syncWorld）。
 *
 * 要守住的是两件事：
 *   ① 内容没有冲突时，不弹「和云端对一对」/「条目差异」——丢回执、推到一半被杀、另一台设备推过一次、本机删了一条，都不该问；
 *   ② 真有冲突、或者一次同步会让某一边少掉一大截时，不自动动那张表，交给用户。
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

import {
  bookOf, cloudKeys, cloudTable, dismissUi, local, localSettings, newActivity, newDevice, newWorld, seed, takeLog, use, writesIn,
  type Device, type Row, type Server,
} from './helpers/syncWorld';
import { forgetSyncBook } from '@/services/syncState';

type Sync = typeof import('@/services/sync');
let sync: Sync;
let srv: Server;

const HOUR = 3600_000;
const later = (ms: number): void => { vi.setSystemTime(Date.now() + ms); };
/** 「App 重启」：模块级状态（同步锁、补看定时器）归零；本机库、localStorage、服务器都还在 */
const boot = async (): Promise<Sync> => {
  vi.resetModules();
  sync = await import('@/services/sync');
  return sync;
};
/** 让挂起的 promise 链往前走（假库 / 假服务器都是纯 promise，没有真定时器） */
const settle = async (until: () => boolean): Promise<void> => {
  for (let i = 0; i < 200 && !until(); i++) await new Promise<void>(r => setImmediate(r));
};
/** 过了一天，这台设备切到后台 → 自动同步。返回这一轮的请求流水 */
const background = async (d: Device, after = 25 * HOUR): Promise<string[]> => {
  use(d);
  later(after);
  takeLog();
  await sync.trySyncInBackground();
  return takeLog();
};
/** 这台设备切回前台 → 追平 */
const foreground = async (d: Device, after = 2 * HOUR): Promise<string[]> => {
  use(d);
  later(after);
  takeLog();
  await sync.tryCatchUp();
  return takeLog();
};
/** 点开「和云端对一对」会看到哪些表有差异 */
const diffs = async (d: Device): Promise<string[]> => {
  use(d);
  const p = await sync.previewMerge();
  return p.tables.filter(t => t.onlyLocal || t.onlyCloud || t.conflict).map(t => t.key);
};
const prompted = (d: Device): boolean => d.ui.mergeOpen || !!d.ui.diffWarning || d.ui.conflictPending;
const ids = (rows: Row[] | undefined): string[] => (rows ?? []).map(r => String(r.id)).sort();

/** 一台已经首次上传过的设备 A */
const firstDevice = async (): Promise<Device> => {
  const A = use(seed(newDevice('A')));
  await sync.pushAll();
  takeLog();
  return A;
};
/** 第二台设备 B：新设备登录（本机没数据 → 拉取） */
const secondDevice = async (name = 'B'): Promise<Device> => {
  const B = use(newDevice(name));
  expect(await sync.syncOnLogin()).toBe('pulled');
  takeLog();
  return B;
};

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date('2026-12-01T08:00:00.000Z'));
  vi.spyOn(console, 'log').mockImplementation(() => { /* 安静 */ });
  vi.spyOn(console, 'warn').mockImplementation(() => { /* 安静 */ });
  srv = newWorld();
  await boot();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('单设备：没有冲突就不该问', () => {
  it('首次上传之后立刻对账：两边一样（以前头像指纹 / 上次打开时间会让「设置」显示不同）', async () => {
    const A = await firstDevice();
    expect(cloudTable('wishes')).toBeUndefined();            // 愿望默认不上云
    expect(cloudTable('activities')).toHaveLength(30);
    expect(localSettings(A).lastUploadedAvatarSig).toBeTruthy(); // 头像传完，本机记了指纹
    expect(await diffs(A)).toEqual([]);
  });

  it('什么都没改：自动同步不写任何东西，也不重推公开档案', async () => {
    const A = await firstDevice();
    const log = await background(A);
    expect(writesIn(log)).toEqual([]);
    expect(log).not.toContain('users.update');
    expect(log).toEqual(['list:ids', 'get:_meta']);          // 只看了一眼版本号
    expect(prompted(A)).toBe(false);
    expect(A.ui.syncStatus).toBe('success');
  });

  it('只加了一条记录：只推「记录」这一张表', async () => {
    const A = await firstDevice();
    local(A, 'activities').push(newActivity('actNEW'));
    const log = await background(A);
    expect(writesIn(log)).toEqual(['activities']);
    expect(log.filter(l => l.startsWith('get:') && l !== 'get:_meta')).toEqual([]); // 没下载任何表的内容
    expect(ids(cloudTable('activities'))).toContain('actNEW');
    expect(prompted(A)).toBe(false);
  });

  it('只动了簿记字段（上次打开、记账当日计数、问候过没有）：不算改动；改了真的设置才推', async () => {
    const A = await firstDevice();
    Object.assign(localSettings(A), { lastOpenedAt: '2026-12-02T08:00:00.000Z', ledgerSpToday: 9, navigatorGreetDates: { cat: '2026-12-02' }, lastReturnPanelAt: '2026-12-02T08:00:00.000Z' });
    expect(writesIn(await background(A))).toEqual([]);
    localSettings(A).darkMode = true;
    expect(writesIn(await background(A))).toEqual(['settings']);
    expect(cloudTable('settings')![0].darkMode).toBe(true);
    expect(cloudTable('settings')![0].lastOpenedAt).toBe('2026-12-02T08:00:00.000Z'); // 簿记字段跟着整行上去
  });

  it('回执丢了（写到了服务器、响应没回来）：下一轮不弹核对，也不用重写', async () => {
    const A = await firstDevice();
    local(A, 'activities').push(newActivity('actNEW'));
    srv.faults.applyThenDrop.add('activities');
    await background(A);
    expect(A.ui.syncStatus).toBe('error');
    expect(prompted(A)).toBe(false);
    expect(bookOf(A).pending.activities).toBeTruthy();       // 写前登记还在

    srv.faults.applyThenDrop.clear();
    const log = await background(A);
    expect(prompted(A)).toBe(false);
    expect(A.ui.syncStatus).toBe('success');
    expect(log).toContain('get:activities');                 // 版本号变了：只下载这一张来核对
    expect(writesIn(log)).toEqual([]);                       // 云端已经是这一份
    expect(bookOf(A).pending.activities).toBeUndefined();
    expect(await diffs(A)).toEqual([]);
  });

  it('回执丢了之后本机又改了：照常推这一张，不问', async () => {
    const A = await firstDevice();
    local(A, 'activities').push(newActivity('act1'));
    srv.faults.applyThenDrop.add('activities');
    await background(A);
    srv.faults.applyThenDrop.clear();
    local(A, 'activities').push(newActivity('act2'));
    const log = await background(A);
    expect(prompted(A)).toBe(false);
    expect(writesIn(log)).toEqual(['activities']);
    expect(ids(cloudTable('activities'))).toEqual(expect.arrayContaining(['act1', 'act2']));
  });

  it('推到一半进程被杀：重启后只补没推完的，不弹核对（以前会把已经推上去的那几张都当成「别处改过」）', async () => {
    const A = await firstDevice();
    local(A, 'activities').push(newActivity('actNEW'));
    local(A, 'attributes')[0].points += 2;
    localSettings(A).darkMode = true;
    local(A, 'todos')[0].title = '夜跑';
    srv.faults.hangAt = 'settings';                           // 写到 settings 时响应永远等不到
    later(25 * HOUR);
    void sync.trySyncInBackground();
    await settle(() => srv.log.includes('write:settings'));
    expect(writesIn(takeLog())).toEqual(['activities', 'attributes', 'settings']);

    srv.faults.hangAt = null;
    await boot();                                             // 重启 App
    const log = await background(A);
    expect(prompted(A)).toBe(false);
    expect(A.ui.syncStatus).toBe('success');
    expect(writesIn(log)).toEqual(['todos']);                 // settings 那一写其实成了，认得出来；只剩 todos
    expect(await diffs(A)).toEqual([]);
  });

  it('本机删了东西（过期目标自动清掉、打完的心魔、撤销一次打卡）：照常推，不弹「条目差异」', async () => {
    const A = await firstDevice();
    local(A, 'weeklyGoals').length = 0;
    local(A, 'shadows').length = 0;
    local(A, 'todoCompletions').pop();
    local(A, 'activities').push(newActivity('actNEW'));
    const log = await background(A);
    expect(prompted(A)).toBe(false);
    expect(writesIn(log)).toEqual(['activities', 'shadows', 'todoCompletions', 'weeklyGoals']);
    expect(cloudTable('shadows')).toEqual([]);
    expect(cloudTable('todoCompletions')).toHaveLength(7);
  });

  it('一次少掉一大截（≥10 行且 ≥ 两成）：那张表先不推，弹「条目差异」；别的表照常', async () => {
    const A = await firstDevice();
    local(A, 'activities').splice(0, 12);
    localSettings(A).darkMode = true;
    const log = await background(A);
    expect(A.ui.diffWarning).toBeTruthy();
    expect(A.ui.mergeOpen).toBe(false);
    expect(writesIn(log)).toEqual(['settings']);
    expect(cloudTable('activities')).toHaveLength(30);       // 云端没动

    // 24 小时内不重复提
    dismissUi(A);
    A.ls.delete('velvet:lastAutoSyncAt');
    await background(A, HOUR);
    expect(prompted(A)).toBe(false);

    // 用户确认「以本机为准」
    await sync.acceptDiffKeepLocal();
    expect(cloudTable('activities')).toHaveLength(18);
    dismissUi(A);
    const after = await background(A);
    expect(prompted(A)).toBe(false);
    expect(writesIn(after)).toEqual([]);
  });

  it('清空了本机数据：不自动拉回来，也不拿空的去盖云端——弹「条目差异」', async () => {
    const A = await firstDevice();
    for (const k of [...A.tables.keys()]) A.tables.set(k, []);
    forgetSyncBook();                                        // store.resetAllData 做的事
    const log = await background(A);
    expect(A.ui.diffWarning).toBeTruthy();
    expect(writesIn(log)).toEqual([]);
    expect(cloudTable('activities')).toHaveLength(30);
    expect(A.reloads).toBe(0);

    // 重新建了档（新的用户 / 属性 / 设置），记录还是空的：不把旧记录悄悄拉回来，交给用户对一对
    dismissUi(A);
    local(A, 'users').push({ id: 'new-user', name: '新客人', createdAt: new Date(), theme: 'blue' });
    local(A, 'attributes').push({ id: 'knowledge', displayName: '知识', points: 0, level: 1 });
    local(A, 'settings').push({ id: 'default', attributeNames: {}, darkMode: false });
    const again = await background(A);
    expect(A.ui.mergeOpen).toBe(true);
    expect(A.ui.mergeHint).toEqual(expect.arrayContaining(['users', 'attributes', 'settings', 'activities']));
    expect(local(A, 'activities')).toHaveLength(0);
    expect(writesIn(again)).toEqual([]);
    expect(cloudTable('users')![0].id).toBe('local-user');
  });

  it('节流：24 小时内第二次切后台，一个请求都不发', async () => {
    const A = await firstDevice();
    await background(A);
    local(A, 'activities').push(newActivity('actNEW'));
    expect(await background(A, 3 * HOUR)).toEqual([]);
    expect(writesIn(await background(A, 22 * HOUR))).toEqual(['activities']);
  });

  it('断网：记一次失败、退避；不弹任何东西', async () => {
    const A = await firstDevice();
    local(A, 'activities').push(newActivity('actNEW'));
    srv.faults.offline = true;
    await background(A);
    expect(A.ui.syncStatus).toBe('error');
    expect(prompted(A)).toBe(false);
    srv.faults.offline = false;
    expect(await background(A, 10 * 60_000)).toEqual([]);    // 退避期内不试
    expect(writesIn(await background(A, 30 * 60_000))).toEqual(['activities']);
  });

  it('隐私开关：打开「愿望上云」才传；关掉之后云端那份删掉', async () => {
    const A = await firstDevice();
    localSettings(A).syncWishesToCloud = true;               // 设备开关本身不算设置改动
    const on = await background(A);
    expect(writesIn(on)).toEqual(['wishes']);
    expect(cloudTable('wishes')).toHaveLength(1);

    localSettings(A).syncWishesToCloud = false;
    const off = await background(A);
    expect(off).toContain('delete:wishes');
    expect(cloudTable('wishes')).toBeUndefined();
    expect(bookOf(A).base.wishes).toBeUndefined();
    expect(prompted(A)).toBe(false);
  });

  it('一张表推失败不连累别的；下次只补这一张', async () => {
    const A = await firstDevice();
    local(A, 'activities').push(newActivity('actNEW'));
    local(A, 'todos')[0].title = '夜跑';
    srv.faults.failKeys.add('activities');
    const log = await background(A);
    expect(writesIn(log)).toEqual(['todos']);
    expect(A.ui.lastError).toContain('activities');
    srv.faults.failKeys.clear();
    expect(writesIn(await background(A))).toEqual(['activities']);
  });

  it('大表分片：照样只在变了的时候重写；_meta 没登记成的那次，下一轮补上', async () => {
    const A = use(seed(newDevice('A')));
    const big = 'x'.repeat(600);
    local(A, 'activities').length = 0;
    for (let i = 0; i < 4000; i++) local(A, 'activities').push(newActivity('big' + i, big));
    await sync.pushAll();
    const chunks = cloudKeys().filter(k => k.startsWith('activities'));
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks).toEqual(chunks.map((_, i) => `activities#${i + 1}`)); // 只有分片，没有整表记录
    takeLog();

    expect(writesIn(await background(A))).toEqual([]);

    local(A, 'activities')[0].description = '改了一条';
    srv.faults.failKeys.add('_meta');
    await background(A);
    expect(A.ui.lastError).toContain('_meta');
    expect(bookOf(A).pending.activities).toBeTruthy();       // 分片表要等 _meta 登记成功才算数

    srv.faults.failKeys.clear();
    const log = await background(A);
    expect(writesIn(log)).toEqual(chunks);
    expect(prompted(A)).toBe(false);
    expect(writesIn(await background(A))).toEqual([]);
    expect(await diffs(A)).toEqual([]);
  });

  it('服务器的集合没建 updated 字段：退回每轮按内容比，照样不误报', async () => {
    srv.lacksUpdated = true;
    const A = await firstDevice();
    const log = await background(A);
    expect(log).toContain('list:full');
    expect(writesIn(log)).toEqual([]);
    local(A, 'activities').push(newActivity('actNEW'));
    expect(writesIn(await background(A))).toEqual(['activities']);
    expect(prompted(A)).toBe(false);
  });

  it('手动「立即同步」：有改动推上去，没改动什么都不写', async () => {
    const A = await firstDevice();
    local(A, 'todos')[0].title = '夜跑';
    const r = await sync.syncNow();
    expect(r?.pushed).toEqual(['todos']);
    const r2 = await sync.syncNow();
    expect(r2?.pushed).toEqual([]);
    expect(writesIn(takeLog())).toEqual(['todos']);
    expect(prompted(A)).toBe(false);
  });

  it('删空云端之后：账本作废，下一轮把本机的重新传上去', async () => {
    const A = await firstDevice();
    await sync.deleteAllCloudData();
    expect(cloudKeys()).toEqual([]);
    expect(A.ls.has('velvet:syncBook')).toBe(false);
    const log = await background(A);
    expect(writesIn(log)).toContain('activities');
    expect(cloudTable('activities')).toHaveLength(30);
    expect(prompted(A)).toBe(false);
  });
});

describe('两台设备：只有一边变了就自己同步，两边都变了才问', () => {
  it('谁都没改：两台轮流切后台，没有任何写入，也不弹（以前每推一次，另一台 24 张表全被标成「别处改过」）', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    expect(await diffs(B)).toEqual([]);
    for (const d of [A, B, A, B]) {
      const log = await background(d);
      expect(writesIn(log)).toEqual([]);
      expect(prompted(d)).toBe(false);
    }
  });

  it('A 加了一条记录并推了；B 什么都没动：B 自动把它拉下来，本机的簿记和不上云的字段留着', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    Object.assign(localSettings(B), { lastOpenedAt: '2026-12-05T01:00:00.000Z', ledgerSpToday: 7, summaryApiKey: 'sk-B', backgroundImage: 'data:B' });

    local(A, 'activities').push(newActivity('actA'));
    local(A, 'attributes')[0].points += 2;
    localSettings(A).darkMode = true;
    expect(writesIn(await background(A))).toEqual(['activities', 'attributes', 'settings']);

    const resyncs = B.notifResyncs;
    const log = await background(B);
    expect(prompted(B)).toBe(false);
    expect(writesIn(log)).toEqual([]);
    expect(log.filter(l => l.startsWith('get:')).sort()).toEqual(['get:_meta', 'get:activities', 'get:attributes', 'get:settings']); // 只下载变了的三张
    expect(ids(local(B, 'activities'))).toContain('actA');
    expect(local(B, 'attributes')[0].points).toBe(local(A, 'attributes')[0].points);
    expect(localSettings(B).darkMode).toBe(true);
    expect(localSettings(B).lastOpenedAt).toBe('2026-12-05T01:00:00.000Z');
    expect(localSettings(B).ledgerSpToday).toBe(7);
    expect(localSettings(B).summaryApiKey).toBe('sk-B');
    expect(localSettings(B).backgroundImage).toBe('data:B');
    expect(B.reloads).toBeGreaterThan(1);                    // 拉完重载了内存态
    expect(B.notifResyncs).toBeGreaterThan(resyncs);         // 本地通知 / 桌面小组件按新数据重排
    expect(B.ui.lastSyncDirection).toBe('pull');

    // 拉完不会又推回去
    expect(writesIn(await background(B))).toEqual([]);
    expect(writesIn(await background(A))).toEqual([]);
    expect(await diffs(A)).toEqual([]);
    expect(await diffs(B)).toEqual([]);
  });

  it('切回前台的追平：云端没动静时只发一次小请求；有别处的新内容就拉，拉完隔一会儿再补看一眼', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    const reloads = B.reloads;
    const resyncs = B.notifResyncs;
    const quiet = await foreground(B);
    expect(quiet).toEqual(['list:ids', 'get:_meta']);
    expect(B.reloads).toBe(reloads);
    expect(B.notifResyncs).toBe(resyncs);                    // 没拉到东西就不重排通知
    expect(B.ui.syncStatus).not.toBe('syncing');

    // A 正在一张一张往上推：activities 先到，attributes 还在路上
    local(A, 'activities').push(newActivity('actA'));
    use(A);
    await sync.pushAll();
    const log = await foreground(B);
    expect(writesIn(log)).toEqual([]);
    expect(ids(local(B, 'activities'))).toContain('actA');
    expect(B.ui.lastSyncDirection).toBe('pull');
    expect(prompted(B)).toBe(false);

    local(A, 'attributes')[0].points += 2;
    use(A);
    await sync.pushAll();
    use(B);
    takeLog();
    await vi.advanceTimersByTimeAsync(41_000);               // 补看
    expect(takeLog()).toContain('get:attributes');
    expect(local(B, 'attributes')[0].points).toBe(local(A, 'attributes')[0].points);

    // 节流：刚看过，马上再切回前台不发请求
    expect(await foreground(B, 60_000)).toEqual([]);
  });

  it('追平只拉不推：本机没推的改动留给后台那一轮；本机改过的表不会被云端盖掉', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(B, 'todos')[0].title = 'B 改的标题';
    localSettings(B).darkMode = true;                        // 只有本机变了的表
    local(A, 'todos')[0].title = 'A 改的标题';
    local(A, 'activities').push(newActivity('actA'));
    await background(A);

    const log = await foreground(B);
    expect(writesIn(log)).toEqual([]);                       // 追平不往云端写
    expect(log).not.toContain('users.update');
    expect(cloudTable('settings')![0].darkMode).toBe(false);
    expect(ids(local(B, 'activities'))).toContain('actA');   // 只云端变了的：拉
    expect(local(B, 'todos')[0].title).toBe('B 改的标题');     // 两边都变了的：不动
    expect(prompted(B)).toBe(false);                         // 前台不弹

    // 留给后台那一轮：本机的设置推上去，两边都改过的任务交给用户
    const bg = await background(B, HOUR);
    expect(writesIn(bg)).toEqual(['settings']);
    expect(B.ui.mergeHint).toEqual(['todos']);
  });

  it('两台各改各的表：互不打扰，各推各的、各拉对方的', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'activities').push(newActivity('actA'));
    local(B, 'todos')[0].title = 'B 改的标题';
    expect(writesIn(await background(A))).toEqual(['activities']);
    expect(writesIn(await background(B))).toEqual(['todos']);
    expect(ids(local(B, 'activities'))).toContain('actA');
    expect(writesIn(await background(A))).toEqual([]);
    expect(local(A, 'todos')[0].title).toBe('B 改的标题');
    expect(prompted(A) || prompted(B)).toBe(false);
  });

  it('两台改了同一张表：只把这一张交给「和云端对一对」，别的表照常同步；合并之后两边对齐', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'activities').push(newActivity('actA'));
    local(A, 'todos')[0].title = 'A 改的标题';
    await background(A);
    local(B, 'activities').push(newActivity('actB'));
    localSettings(B).darkMode = true;

    const log = await background(B);
    expect(B.ui.mergeOpen).toBe(true);
    expect(B.ui.mergeHint).toEqual(['activities']);          // 只点名真的两边都改过的那张
    expect(B.ui.diffWarning).toBeNull();
    expect(writesIn(log)).toEqual(['settings']);             // B 自己的设置改动照常推
    expect(local(B, 'todos')[0].title).toBe('A 改的标题');    // A 的任务改动照常拉
    expect(ids(cloudTable('activities'))).not.toContain('actB'); // 冲突的那张没动
    expect(await diffs(B)).toEqual(['activities']);          // 点开只看到这一张

    // 24 小时内不重复弹；别的同步照常
    dismissUi(B);
    B.ls.delete('velvet:lastAutoSyncAt');
    await background(B, HOUR);
    expect(prompted(B)).toBe(false);

    // 用户点「合并」
    use(B);
    await sync.applyMerge({ conflictWins: 'local', dropOnlyCloud: new Set() });
    expect(ids(cloudTable('activities'))).toEqual(expect.arrayContaining(['actA', 'actB']));
    const a = await background(A);
    expect(writesIn(a)).toEqual([]);
    expect(ids(local(A, 'activities'))).toEqual(expect.arrayContaining(['actA', 'actB']));
    expect(prompted(A)).toBe(false);
    expect(await diffs(A)).toEqual([]);
  });

  it('两台各自做了同一件事（都清掉了同一个过期目标）：内容一样，不问', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'weeklyGoals').length = 0;
    local(B, 'weeklyGoals').length = 0;
    await background(A);
    const log = await background(B);
    expect(prompted(B)).toBe(false);
    expect(writesIn(log)).toEqual([]);
  });

  it('老版本的设备整份重推了一遍（内容没变、版本号全变）：这台只核对，不拉不推不弹', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    use(A);
    await sync.pushAll({ force: true });                     // 老版本每次推送都是这样：所有表重写
    const reloads = B.reloads;
    const log = await background(B);
    expect(prompted(B)).toBe(false);
    expect(writesIn(log)).toEqual([]);
    expect(B.reloads).toBe(reloads);                         // 没写本机
    expect(writesIn(await background(B))).toEqual([]);
  });

  it('发现有别的设备在写之后：自动同步从一天一次变成最多半小时一次', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    expect(bookOf(A).peerAt).toBeUndefined();                // A 还不知道有 B（B 只是拉了一份）
    local(B, 'activities').push(newActivity('actB'));
    await background(B);
    await background(A);                                     // A 看到了不是自己写的改动
    expect(bookOf(A).peerAt).toBeTruthy();

    local(A, 'todos')[0].title = '夜跑';
    expect(await background(A, 10 * 60_000)).toEqual([]);    // 半小时内还是不发
    expect(writesIn(await background(A, 25 * 60_000))).toEqual(['todos']);

    // 两周没再见到别的设备：回到一天一次
    later(15 * 24 * HOUR);
    await background(A, 0);
    local(A, 'todos')[0].title = '晨跑';
    expect(await background(A, HOUR)).toEqual([]);
  });

  it('另一台设备删了一大截并推了：这台不悄悄跟着删，弹「条目差异」', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'activities').splice(0, 15);
    use(A);
    await sync.pushAll({ force: true });
    const log = await background(B);
    expect(B.ui.diffWarning).toBeTruthy();
    expect(local(B, 'activities')).toHaveLength(30);
    expect(writesIn(log)).toEqual([]);
  });

  it('另一台设备只删了一两条：这台跟着删，不问', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'activities').splice(0, 2);
    local(A, 'shadows').length = 0;
    await background(A);
    await background(B);
    expect(prompted(B)).toBe(false);
    expect(local(B, 'activities')).toHaveLength(28);
    expect(local(B, 'shadows')).toHaveLength(0);
  });

  it('云端的「设置」是空的：不拿它盖本机的设置', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    const rec = [...srv.recs.values()].find(r => r.key === 'settings')!;
    rec.value = [];
    rec.updated = '2026-12-09 00:00:00.000Z';
    await background(B);
    expect(local(B, 'settings')).toHaveLength(1);
    expect(A).toBeTruthy();
  });

  it('一台传 API Key、一台不传：不会你推我拉没完没了', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    localSettings(A).syncCloudApiKey = true;
    expect(writesIn(await background(A))).toEqual(['settings']);
    expect(cloudTable('settings')![0].summaryApiKey).toBe('sk-sum');

    // B 不传 Key：云端那行多出来的 Key 不算差异
    expect(writesIn(await background(B))).toEqual([]);
    expect(prompted(B)).toBe(false);

    // B 改了个真设置（推上去的那行不带 Key）→ A 拉下来、把自己的 Key 补回去、再推一次 → 之后稳定
    localSettings(B).darkMode = true;
    expect(writesIn(await background(B))).toEqual(['settings']);
    await background(A);
    expect(localSettings(A).darkMode).toBe(true);
    expect(localSettings(A).summaryApiKey).toBe('sk-sum');
    await background(A);
    await background(B);
    for (const d of [A, B, A, B]) expect(writesIn(await background(d))).toEqual([]);
    expect(cloudTable('settings')![0].summaryApiKey).toBe('sk-sum');
    expect(prompted(A) || prompted(B)).toBe(false);
  });

  it('助手相处记录（每台各有各的行）：不弹核对、不来回推；两台最后都有对方的日子', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    localSettings(A).syncNavigatorToCloud = true;
    localSettings(B).syncNavigatorToCloud = true;
    local(A, 'navigatorSessions').push({ id: 'a1', dateKey: '2026-11-30', presetId: 'cat', compactedSummary: 'A 的摘要', userSpoke: true, createdAt: new Date('2026-11-30T01:00:00.000Z'), updatedAt: new Date('2026-11-30T02:00:00.000Z') });
    local(B, 'navigatorSessions').push(
      { id: 'b1', dateKey: '2026-11-30', presetId: 'cat', compactedSummary: 'B 的摘要', userSpoke: true, createdAt: new Date('2026-11-30T03:00:00.000Z'), updatedAt: new Date('2026-11-30T04:00:00.000Z') },
      { id: 'b2', dateKey: '2026-12-01', presetId: 'cat', compactedSummary: 'B 第二天', userSpoke: true, createdAt: new Date('2026-12-01T03:00:00.000Z'), updatedAt: new Date('2026-12-01T04:00:00.000Z') },
    );
    for (const d of [A, B, A, B, A, B]) {
      await background(d);
      expect(prompted(d)).toBe(false);
    }
    const days = (d: Device): string[] => local(d, 'navigatorSessions').map(r => `${r.dateKey}:${r.id}`).sort();
    expect(days(A)).toEqual(['2026-11-30:a1', '2026-12-01:b2']);  // 自己的那天留自己的行，对方多出来的日子并进来
    expect(days(B)).toEqual(['2026-11-30:b1', '2026-12-01:b2']);
    // 已经稳定：再轮几次没有任何写入
    for (const d of [A, B, A, B]) expect(writesIn(await background(d))).toEqual([]);

    // A 又聊了一天 → 推上去 → B 并进来，不再推回
    local(A, 'navigatorSessions').push({ id: 'a3', dateKey: '2026-12-02', presetId: 'cat', compactedSummary: 'A 第三天', userSpoke: true, createdAt: new Date('2026-12-02T01:00:00.000Z'), updatedAt: new Date('2026-12-02T02:00:00.000Z') });
    expect(writesIn(await background(A))).toEqual(['navigatorSessions']);
    expect(writesIn(await background(B))).toEqual([]);
    expect(days(B)).toContain('2026-12-02:a3');
    expect(writesIn(await background(A))).toEqual([]);
  });

  it('助手记忆：只有召回簿记变了不算改动；拉取时簿记取两边大的', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    localSettings(A).syncNavigatorToCloud = true;
    localSettings(B).syncNavigatorToCloud = true;
    local(A, 'navigatorMemos').push({ id: 'm1', text: '喜欢喝茶', status: 'active', recallCount: 1, usedCount: 1 });
    await background(A);
    await background(B);
    expect(local(B, 'navigatorMemos')).toHaveLength(1);

    local(B, 'navigatorMemos')[0].recallCount = 5;           // B 这边想起过几次：簿记
    expect(writesIn(await background(B))).toEqual([]);
    local(A, 'navigatorMemos')[0].text = '喜欢喝热茶';         // A 改了内容
    await background(A);
    await background(B);
    expect(local(B, 'navigatorMemos')[0].text).toBe('喜欢喝热茶');
    expect(local(B, 'navigatorMemos')[0].recallCount).toBe(5);
    expect(prompted(B)).toBe(false);
  });
});

describe('登录：重新登录同一个账号不该每次都问', () => {
  it('两边内容一样：直接过（以前只要两边都有数据就弹「选哪边」）', async () => {
    const A = await firstDevice();
    expect(await sync.syncOnLogin()).toBe('skip');
    expect(prompted(A)).toBe(false);
    expect(writesIn(takeLog())).toEqual([]);
  });

  it('退出期间本机有新改动：登录后推上去，不问', async () => {
    const A = await firstDevice();
    local(A, 'activities').push(newActivity('actNEW'));
    expect(await sync.syncOnLogin()).toBe('pushed');
    expect(ids(cloudTable('activities'))).toContain('actNEW');
    expect(prompted(A)).toBe(false);
  });

  it('退出期间另一台设备推了新内容：登录后拉下来，不问', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'activities').push(newActivity('actA'));
    await background(A);
    use(B);
    expect(await sync.syncOnLogin()).toBe('pulled');
    expect(ids(local(B, 'activities'))).toContain('actA');
    expect(prompted(B)).toBe(false);
  });

  it('同一个账号回来，但有一张表两边都改过：其余照常同步，这一张交给「和云端对一对」', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'activities').push(newActivity('actA'));
    await background(A);
    local(B, 'activities').push(newActivity('actB'));
    local(B, 'todos')[0].title = 'B 改的标题';
    use(B);
    expect(await sync.syncOnLogin()).toBe('review');
    expect(B.ui.mergeOpen).toBe(true);
    expect(B.ui.mergeHint).toEqual(['activities']);
    expect(B.ui.conflictPending).toBe(false);
    expect(cloudTable('todos')![0].title).toBe('B 改的标题');
  });

  it('这台设备从没和这个账号对过账、内容又不一样：照旧弹「选哪边」，什么都不动', async () => {
    await firstDevice();
    const B = use(seed(newDevice('B')));
    local(B, 'activities').push(newActivity('actB'));
    expect(await sync.syncOnLogin()).toBe('conflict');
    expect(writesIn(takeLog())).toEqual([]);
    expect(B.reloads).toBe(0);
    // 用户选了「保留本地」
    await sync.resolveConflictKeepLocal();
    expect(ids(cloudTable('activities'))).toContain('actB');
    expect(writesIn(await background(B))).toEqual([]);
    expect(prompted(B)).toBe(false);
  });

  it('这台设备没对过账，但内容恰好和云端一样（比如导入的就是同一份备份）：不问', async () => {
    await firstDevice();
    const B = use(seed(newDevice('B')));
    expect(await sync.syncOnLogin()).toBe('skip');
    expect(prompted(B)).toBe(false);
    expect(bookOf(B).base.activities).toBeTruthy();
  });

  it('换了账号登录：不自动合、不自动推；后台也不替用户做主', async () => {
    const A = await firstDevice();
    // 另一个账号 u2 在云端有自己的数据
    const other = use(seed(newDevice('other', 'u2')));
    local(other, 'users')[0].name = '另一个人';
    await sync.pushAll();
    takeLog();
    // A 这台设备改登 u2
    use(A);
    A.userId = 'u2';
    expect(await sync.syncOnLogin()).toBe('conflict');
    expect(await background(A)).toEqual([]);
    await sync.syncNow();
    expect(A.ui.conflictPending).toBe(true);
    expect(writesIn(takeLog())).toEqual([]);
    expect(cloudTable('users', 'u2')![0].name).toBe('另一个人');
  });

  it('连不上云端：不当成「云端没数据」去推', async () => {
    const A = await firstDevice();
    srv.faults.offline = true;
    await expect(sync.syncOnLogin()).rejects.toThrow('连不上云端');
    expect(A.ui.lastError).toContain('连不上云端');
  });
});

describe('从旧版升级上来（只有版本号的旧账，没有基线）', () => {
  /** 旧版的状态：云端有整份数据，本机记着各表的版本号和账号归属，没有新账本 */
  const legacy = async (): Promise<Device> => {
    const A = await firstDevice();
    const seen = bookOf(A).seen;
    A.ls.delete('velvet:syncBook');
    A.ls.set('velvet:cloudSeen', JSON.stringify(seen));
    return A;
  };

  it('内容没变：第一轮整份核对一次、建好基线，不写不弹；之后回到只看版本号', async () => {
    const A = await legacy();
    const first = await background(A);
    expect(first).toContain('list:full');
    expect(writesIn(first)).toEqual([]);
    expect(prompted(A)).toBe(false);
    expect(await background(A)).toEqual(['list:ids', 'get:_meta']);
  });

  it('上次推送之后本机有新改动（版本号对得上）：只推变了的表', async () => {
    const A = await legacy();
    local(A, 'activities').push(newActivity('actNEW'));
    const log = await background(A);
    expect(writesIn(log)).toEqual(['activities']);
    expect(prompted(A)).toBe(false);
  });

  it('旧版留下的「版本号对不上」（当时推到一半 / 回执丢了），内容其实一样：不再弹核对', async () => {
    const A = await legacy();
    const seen = JSON.parse(A.ls.get('velvet:cloudSeen')!);
    for (const k of ['activities', 'attributes', 'settings', 'todos']) seen[k] = '2026-11-30 00:00:00.000Z';
    A.ls.set('velvet:cloudSeen', JSON.stringify(seen));
    const log = await background(A);
    expect(prompted(A)).toBe(false);
    expect(writesIn(log)).toEqual([]);
  });

  it('版本号对不上、内容也真的不一样：分不清谁新，照旧交给用户（只点名这几张）', async () => {
    const A = await legacy();
    const seen = JSON.parse(A.ls.get('velvet:cloudSeen')!);
    seen.activities = '2026-11-30 00:00:00.000Z';
    A.ls.set('velvet:cloudSeen', JSON.stringify(seen));
    local(A, 'activities').push(newActivity('actNEW'));
    const log = await background(A);
    expect(A.ui.mergeOpen).toBe(true);
    expect(A.ui.mergeHint).toEqual(['activities']);
    expect(writesIn(log)).toEqual([]);
  });

  it('追平要等第一次完整同步建好基线之后才做', async () => {
    const A = await legacy();
    expect(await foreground(A)).toEqual(['list:ids', 'get:_meta']);
    expect(A.reloads).toBe(0);
  });
});

describe('用户点的整体操作', () => {
  it('「以云端为准」之后：两边对齐，下一轮没有动作；本机多出来的表下一轮推上去', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'activities').push(newActivity('actA'));
    await background(A);
    local(B, 'activities').push(newActivity('actB'));
    use(B);
    await sync.pullAll();
    expect(ids(local(B, 'activities'))).toContain('actA');
    expect(ids(local(B, 'activities'))).not.toContain('actB');
    expect(writesIn(await background(B))).toEqual([]);
    expect(prompted(B)).toBe(false);
  });

  it('合并时勾了「丢掉云端多出来的」：之后那次推送不被缩水保护拦下', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    for (let i = 0; i < 14; i++) local(A, 'activities').push(newActivity('extra' + i));
    await background(A);
    local(B, 'activities').push(newActivity('actB'));
    await background(B);
    expect(B.ui.mergeHint).toEqual(['activities']);
    use(B);
    await sync.applyMerge({ conflictWins: 'local', dropOnlyCloud: new Set(['activities']) });
    expect(cloudTable('activities')).toHaveLength(31);
    expect(ids(cloudTable('activities'))).toContain('actB');
    expect(B.ui.diffWarning).toBeNull();
  });

  it('严格推送（合并之后那一步、首次上传）：云端有本机没见过的改动 → 拦下，什么都不写', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    // B 对完账之后，A 又推了一次
    local(A, 'activities').push(newActivity('actA'));
    await background(A);
    local(B, 'activities').push(newActivity('actB'));
    local(B, 'todos')[0].title = 'B 改的标题';
    use(B);
    takeLog();
    const err = await sync.pushAll().catch(e => e);
    expect(err).toBeInstanceOf(sync.SyncConflictError);
    expect((err as InstanceType<Sync['SyncConflictError']>).tables).toEqual(['activities']);
    expect(writesIn(takeLog())).toEqual([]);                  // 连没冲突的任务表也没推：要么整轮成、要么不动
    expect(ids(cloudTable('activities'))).not.toContain('actB');
    expect(B.ui.syncStatus).toBe('error');
  });

  it('只剩没登记的分片（读不出来的表）：整体拉取不会把本机那张清空', async () => {
    const A = await firstDevice();
    const rec = [...srv.recs.values()].find(r => r.key === 'activities')!;
    rec.key = 'activities#1';                                 // 整表记录没了，只剩一片孤儿分片
    use(A);
    await sync.pullAll();
    expect(local(A, 'activities')).toHaveLength(30);
  });
});

describe('边角：没同步过的表、记账的时机、多窗口、常驻提示、出错兜底', () => {
  /** 不走时间：把节流记录删掉再触发一次后台同步（同一天之内连着同步几轮用） */
  const bg0 = async (d: Device): Promise<string[]> => {
    use(d);
    d.ls.delete('velvet:lastAutoSyncAt');
    takeLog();
    await sync.trySyncInBackground();
    return takeLog();
  };

  it('别的设备先开了「愿望上云」：这台后来也打开、本机还没有愿望 → 直接拉下来；本机也有自己的 → 才问', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    localSettings(A).syncWishesToCloud = true;
    await background(A);
    expect(cloudTable('wishes')).toHaveLength(1);

    // B 本机没有愿望（新设备登录时愿望没跟着下来），打开开关
    expect(local(B, 'wishes')).toHaveLength(0);
    localSettings(B).syncWishesToCloud = true;
    const log = await background(B);
    expect(prompted(B)).toBe(false);
    expect(ids(local(B, 'wishes'))).toEqual(['w1']);
    expect(writesIn(log)).toEqual([]);

    // 第三台设备 C：本机有自己的愿望（和云端不是一份），也打开开关 → 分不清谁新，问
    const C = await secondDevice('C');
    local(C, 'wishes').push({ id: 'wC', title: 'C 的愿望', status: 'active', source: 'manual', createdAt: new Date('2026-06-01T00:00:00.000Z') });
    localSettings(C).syncWishesToCloud = true;
    const logC = await background(C);
    expect(C.ui.mergeOpen).toBe(true);
    expect(C.ui.mergeHint).toEqual(['wishes']);
    expect(writesIn(logC)).toEqual([]);
    expect(ids(local(C, 'wishes'))).toEqual(['wC']);
  });

  it('登录时两边对不上、用户把「选哪边」关掉了：之后的自动同步不替他选边（一边是空的表也不自动拉 / 推）', async () => {
    await firstDevice();
    const B = use(seed(newDevice('B')));
    local(B, 'activities').length = 0;                        // 这台没有记录，云端有 30 条
    local(B, 'personas').push({ id: 'pB', name: 'B 的面具', createdAt: new Date('2026-05-01T00:00:00.000Z') });
    expect(await sync.syncOnLogin()).toBe('conflict');
    dismissUi(B);                                              // 用户点了关闭，没选

    const log = await background(B);
    expect(local(B, 'activities')).toHaveLength(0);            // 没有悄悄拉下来
    expect(writesIn(log)).toEqual([]);
    expect(B.ui.mergeOpen).toBe(true);
    expect(B.ui.mergeHint).toEqual(expect.arrayContaining(['activities', 'personas']));
    expect(B.ui.pendingReview.both).toEqual(expect.arrayContaining(['activities', 'personas']));
  });

  it('拉取落库之后、重载内存态的时候被杀：账已经记下，下次不把自己刚拉的东西当成「本机改过」', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    const { toLocalDateKey } = (await import('./helpers/syncWorld')).storeModule();
    const today = toLocalDateKey();
    // B 今天抽了一张塔罗并同步；A 拉到
    local(B, 'dailyDivinations').push({ id: 'ddToday', date: today, drawnFrom: ['a', 'b', 'c'], pickedIndex: 1, cardId: 'b', orientation: 'upright', effect: { attribute: 'guts', multiplier: 1.2 }, narration: 'n', advice: 'a', source: 'offline', createdAt: new Date() });
    expect(writesIn(await bg0(B))).toEqual(['dailyDivinations']);
    await bg0(A);
    expect(ids(local(A, 'dailyDivinations'))).toContain('ddToday');
    // A 那边今天这张没了（老版本 / 清过），又改了别的，推上去：云端不再有今天这张
    const rowsA = local(A, 'dailyDivinations');
    rowsA.splice(rowsA.findIndex(r => r.id === 'ddToday'), 1);
    rowsA[0].narration = 'A 改过';
    expect(writesIn(await bg0(A))).toEqual(['dailyDivinations']);

    // B 拉：今天这张留本机的（每日一抽不可逆）→ 拉完本机比云端多一张。落库后重载时卡住 = 被系统挂起 / 杀掉
    B.hangReload = true;
    use(B);
    B.ls.delete('velvet:lastAutoSyncAt');
    const before = B.reloads;
    void sync.trySyncInBackground();
    await settle(() => B.reloads > before);
    expect(local(B, 'dailyDivinations')[0].narration).toBe('A 改过'); // 已经落库
    expect(ids(local(B, 'dailyDivinations'))).toContain('ddToday');

    B.hangReload = false;
    await boot();                                              // 重启
    later(4 * 60_000);                                         // 被杀的那次留下的「正在同步」标记过期
    const log = await bg0(B);
    expect(prompted(B)).toBe(false);                           // 以前：云端变了 + 本机和旧基线不一样 → 「两边都改过」
    expect(writesIn(log)).toEqual(['dailyDivinations']);       // 本机多的那张推回去
    expect(ids(cloudTable('dailyDivinations'))).toContain('ddToday');
  });

  it('判定之后、落库之前用户正好又改了那张表：这张先不拉，用户刚改的留着', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'todos')[0].title = 'A 改的标题';
    local(A, 'activities').push(newActivity('actA'));
    await background(A);

    B.beforeLocalWrite = () => { local(B, 'todos')[0].title = 'B 刚改的'; };
    const log = await background(B);
    expect(local(B, 'todos')[0].title).toBe('B 刚改的');       // 没被云端那份盖掉
    expect(ids(local(B, 'activities'))).toContain('actA');     // 别的表照常拉
    expect(writesIn(log)).toEqual([]);                         // 这一轮也不把它推上去（两边都改过）
    expect(cloudTable('todos')![0].title).toBe('A 改的标题');

    // 下一轮：两边都改过 → 交给用户
    await bg0(B);
    expect(B.ui.mergeHint).toEqual(['todos']);
  });

  it('另一个窗口正在同步：自动同步让路；它留下的标记过期之后照常', async () => {
    const A = await firstDevice();
    expect(A.ls.has('velvet:syncBusyAt')).toBe(false);         // 正常跑完会清掉
    local(A, 'activities').push(newActivity('actNEW'));
    use(A);
    later(25 * HOUR);
    A.ls.set('velvet:syncBusyAt', String(Date.now()));         // 别的窗口刚开始同步
    takeLog();
    await sync.trySyncInBackground();
    await sync.tryCatchUp();
    expect(takeLog()).toEqual([]);

    later(4 * 60_000);                                         // 那个窗口早就没了（被关掉 / 被杀）
    await sync.trySyncInBackground();
    expect(writesIn(takeLog())).toEqual(['activities']);
    expect(A.ls.has('velvet:syncBusyAt')).toBe(false);

    // 用户亲手点的不受这个标记拦
    A.ls.set('velvet:syncBusyAt', String(Date.now()));
    local(A, 'todos')[0].title = '夜跑';
    expect((await sync.syncNow())?.pushed).toEqual(['todos']);
  });

  it('账号页常驻提示：两边都改过的表 / 被缩水保护拦下的表记在名单里，处理完清掉；重开 App 还在', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'activities').push(newActivity('actA'));
    await background(A);
    local(B, 'activities').push(newActivity('actB'));
    local(B, 'todoCompletions').length = 0;                    // 8 行全没了：不到 10 行，不算「一大截」
    local(B, 'achievements').splice(0, 11);                    // 12 → 1：拦
    await background(B);
    expect(B.ui.pendingReview).toEqual({ both: ['activities'], guarded: ['achievements'] });
    expect(JSON.parse(B.ls.get('velvet:syncReview')!)).toEqual({ owner: 'u1', both: ['activities'], guarded: ['achievements'] });
    expect(cloudTable('todoCompletions')).toEqual([]);         // 没被拦的照常推了

    // 追平（只拉不推）没看全所有表：不动名单
    await foreground(B);
    expect(B.ui.pendingReview.guarded).toEqual(['achievements']);

    // 用户合并 → 两张都处理掉了
    use(B);
    await sync.applyMerge({ conflictWins: 'local', dropOnlyCloud: new Set(['achievements']) });
    expect(B.ui.pendingReview).toEqual({ both: [], guarded: [] });
    expect(B.ls.has('velvet:syncReview')).toBe(false);
    expect(cloudTable('achievements')).toHaveLength(1);
    dismissUi(B);
    await background(B);
    expect(prompted(B)).toBe(false);
    expect(B.ui.pendingReview).toEqual({ both: [], guarded: [] });
  });

  it('同一个账号重新登录，这一次没同步成（某张表没传上去）：报错，不弹「选哪边」', async () => {
    const A = await firstDevice();
    local(A, 'activities').push(newActivity('actNEW'));
    srv.faults.failKeys.add('activities');
    await expect(sync.syncOnLogin()).rejects.toThrow('没有传上去');
    expect(A.ui.conflictPending).toBe(false);
    expect(A.ui.syncStatus).toBe('error');
    expect(A.ui.lastError).toContain('activities');
    srv.faults.failKeys.clear();
    expect(await sync.syncOnLogin()).toBe('pushed');
  });

  it('同一个账号重新登录，云端内容一时下载不下来：报错，不弹「选哪边」；没对过账的设备才退回让用户选', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'activities').push(newActivity('actA'));
    await background(A);
    A.ls.delete('velvet:syncBook');                            // 逼它整份下载
    A.ls.delete('velvet:cloudSeen');
    srv.faults.failFull = true;
    use(A);
    await expect(sync.syncOnLogin()).rejects.toThrow();
    expect(A.ui.conflictPending).toBe(false);
    expect(A.ui.syncStatus).toBe('error');

    const C = use(seed(newDevice('C')));
    local(C, 'activities').push(newActivity('actC'));
    expect(await sync.syncOnLogin()).toBe('conflict');
    expect(B).toBeTruthy();
  });

  it('手动同步时本机没有档案、又查不到云端：把错误亮出来', async () => {
    await firstDevice();
    const B = use(newDevice('B'));
    srv.faults.offline = true;
    await expect(sync.syncNow()).rejects.toThrow();
    expect(B.ui.syncStatus).toBe('error');
    srv.faults.offline = false;
    expect(await sync.syncNow()).toBeNull();
    expect(B.ui.diffWarning).toBeTruthy();                      // 本机空、云端有：让用户定
    expect(B.reloads).toBe(0);
  });
});

describe('开机追平：不挡开机，只让会改数据的开机维护等一下', () => {
  let gate: typeof import('@/utils/bootGate');
  /** 冷启动：模块级状态归零；内存里的设置还没读进来 */
  const coldStart = async (d: Device, after = 2 * HOUR): Promise<void> => {
    use(d);
    later(after);
    await boot();
    gate = await import('@/utils/bootGate');
    d.storeLoaded = false;
    takeLog();
  };
  /** 首屏那一截读完了 */
  const loaded = (d: Device): void => {
    d.storeLoaded = true;
    sync.noteBootLoaded();
  };
  /** 开机尾巴里的自动维护（拿「同伴每日维护」当代表）：改本机的表 */
  const bootMaintenance = (d: Device): void => { local(d, 'confidants')[0].dailyUsedDate = '2026-12-03'; };
  /** A 和同伴互动了一次，同步上去了 */
  const aTouchesConfidant = async (A: Device): Promise<void> => {
    local(A, 'confidants')[0].intimacy = 4;
    expect(writesIn(await background(A))).toEqual(['confidants']);
  };
  const ticks = async (n = 30): Promise<void> => { for (let i = 0; i < n; i++) await new Promise<void>(r => setImmediate(r)); };
  const idle = (): Promise<void> => settle(() => !sync.isSyncInFlight());

  it('另一台设备刚用过：开机维护等它的改动落库、跑在新数据上 → 之后只推不问', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    await aTouchesConfidant(A);

    await coldStart(B);
    const reloads = B.reloads;
    sync.beginBoot();
    expect(gate.isBootGateClosed()).toBe(true);
    const tail = gate.bootGate();                              // 开机尾巴在这儿等
    loaded(B);
    expect(await tail).toBe(true);                             // 有云端数据落库：这一趟维护别做，等重载
    expect(local(B, 'confidants')[0].intimacy).toBe(4);
    await idle();
    expect(B.reloads).toBe(reloads + 1);                       // 整体重载一次
    expect(await gate.bootGate()).toBe(false);                 // 重载里再问：不用等
    bootMaintenance(B);                                        // 重载里的维护：跑在新数据上
    expect(writesIn(takeLog())).toEqual([]);

    const log = await background(B, HOUR);
    expect(prompted(B)).toBe(false);
    expect(B.ui.pendingReview.both).toEqual([]);
    expect(writesIn(log)).toEqual(['confidants']);
    expect(cloudTable('confidants')![0]).toMatchObject({ intimacy: 4, dailyUsedDate: '2026-12-03' }); // 两边的改动都在
  });

  it('云端没动静：闸马上放开，维护不用干等；只发了一次小请求', async () => {
    await firstDevice();
    const B = await secondDevice();
    await coldStart(B);
    const reloads = B.reloads;
    sync.beginBoot();
    const tail = gate.bootGate();
    loaded(B);
    expect(await tail).toBe(false);
    expect(takeLog()).toEqual(['list:ids', 'get:_meta']);
    expect(B.reloads).toBe(reloads);
    expect(B.ui.syncStatus).not.toBe('syncing');
  });

  it('首屏那一截还在读的时候不落库：追平先到也等着，读完才写（最多等 15 秒）', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    await aTouchesConfidant(A);

    await coldStart(B);
    const reloads = B.reloads;
    sync.beginBoot();
    await settle(() => srv.log.includes('get:confidants'));
    await ticks();
    expect(local(B, 'confidants')[0].intimacy).toBe(3);        // 下载完了，但开机还在读：先不写
    expect(gate.isBootGateClosed()).toBe(true);
    sync.beginBoot();                                          // 开发模式下启动流程会跑两遍：第二遍不能把第一遍等着的东西弄丢
    loaded(B);
    await idle();
    expect(local(B, 'confidants')[0].intimacy).toBe(4);
    expect(B.reloads).toBe(reloads + 1);

    // 开机卡住了（noteBootLoaded 一直没来）：不让同步的锁一直占着
    local(A, 'confidants')[0].intimacy = 5;
    await background(A);
    await coldStart(B);
    sync.beginBoot();
    await settle(() => srv.log.includes('get:confidants'));
    await ticks();
    expect(local(B, 'confidants')[0].intimacy).toBe(4);
    await vi.advanceTimersByTimeAsync(15_000);
    await idle();
    expect(local(B, 'confidants')[0].intimacy).toBe(5);
  });

  it('网慢：限时一到维护照常做（跑在旧数据上）；追平后来落库时，维护动过的表不拉、别的照常；之后才交给用户', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    local(A, 'confidants')[0].intimacy = 4;
    local(A, 'activities').push(newActivity('actA'));
    expect(writesIn(await background(A))).toEqual(['activities', 'confidants']);

    await coldStart(B);
    srv.faults.delayMs = 2000;                                 // 每个请求两秒
    sync.beginBoot();
    let opened: boolean | null = null;
    void gate.bootGate().then(v => { opened = v; });
    loaded(B);
    await vi.advanceTimersByTimeAsync(2900);
    expect(opened).toBe(null);                                 // 这个账号有别的设备在用：最多等 3 秒
    await vi.advanceTimersByTimeAsync(200);
    expect(opened).toBe(false);                                // 到点放开：没有云端数据落库，维护照常
    bootMaintenance(B);

    await vi.advanceTimersByTimeAsync(10_000);                 // 追平这才下载完
    await idle();
    expect(local(B, 'confidants')[0]).toMatchObject({ intimacy: 3, dailyUsedDate: '2026-12-03' }); // 本机刚改的留着
    expect(ids(local(B, 'activities'))).toContain('actA');     // 没被维护动过的表照常拉

    srv.faults.delayMs = 0;
    const log = await background(B, HOUR);
    expect(writesIn(log)).toEqual([]);                         // 没把旧的推回去盖掉 A 的
    expect(B.ui.mergeHint).toEqual(['confidants']);
    expect(cloudTable('confidants')![0].intimacy).toBe(4);
  });

  it('只有这一台在用：网再慢维护也最多等 1.5 秒；那次请求照常做完，不留尾巴', async () => {
    const A = await firstDevice();
    await coldStart(A);
    srv.faults.delayMs = 5000;
    sync.beginBoot();
    let opened: boolean | null = null;
    void gate.bootGate().then(v => { opened = v; });
    loaded(A);
    await vi.advanceTimersByTimeAsync(1400);
    expect(opened).toBe(null);
    await vi.advanceTimersByTimeAsync(200);
    expect(opened).toBe(false);
    await vi.advanceTimersByTimeAsync(12_000);
    await idle();
    expect(takeLog()).toEqual(['list:ids', 'get:_meta']);
    expect(A.reloads).toBe(0);
  });

  it('连不上：闸放开、开机照常，不报错；维护跑在旧数据上、同一张表两边都动过 → 这才问，只点名这一张', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    await aTouchesConfidant(A);

    await coldStart(B);
    srv.faults.offline = true;
    sync.beginBoot();
    const tail = gate.bootGate();
    loaded(B);
    expect(await tail).toBe(false);
    srv.faults.offline = false;
    expect(B.ui.syncStatus).not.toBe('error');                 // 悄悄的
    bootMaintenance(B);

    await background(B, HOUR);
    expect(B.ui.mergeHint).toEqual(['confidants']);
    expect(local(B, 'confidants')[0]).toMatchObject({ intimacy: 3, dailyUsedDate: '2026-12-03' });
  });

  it('没登录 / 没对过账 / 安全模式：闸不关、不发请求；一次开机只做一回', async () => {
    const A = await firstDevice();
    await coldStart(A);
    A.loggedIn = false;
    sync.beginBoot();
    expect(gate.isBootGateClosed()).toBe(false);
    await ticks();
    expect(takeLog()).toEqual([]);
    A.loggedIn = true;

    const C = seed(newDevice('C'));                            // 登录了，但从没同步过
    await coldStart(C);
    sync.beginBoot();
    expect(gate.isBootGateClosed()).toBe(false);
    await ticks();
    expect(takeLog()).toEqual([]);

    await coldStart(A);
    sync.beginBoot({ skipCatchUp: true });                     // 安全模式
    expect(gate.isBootGateClosed()).toBe(false);
    await ticks();
    expect(takeLog()).toEqual([]);

    await coldStart(A, 0);
    sync.beginBoot();
    expect(gate.isBootGateClosed()).toBe(true);
    sync.beginBoot();                                          // 开发模式下启动流程会跑两遍
    sync.noteBootLoaded();
    expect(await gate.bootGate()).toBe(false);
    await idle();
    expect(takeLog()).toEqual(['list:ids', 'get:_meta']);      // 只看了一次
    expect(A.reloads).toBe(0);
  });

  it('节流：只有这一台在用，一小时内再冷启动不看；有别的设备在用，隔一分钟就能再看', async () => {
    const A = await firstDevice();
    /** 冷启动一次，返回这次开机追平发了哪些请求 */
    const bootOnce = async (d: Device, after: number): Promise<string[]> => {
      await coldStart(d, after);
      sync.beginBoot();
      loaded(d);
      await gate.bootGate();
      await idle();
      return takeLog();
    };
    expect(await bootOnce(A, 2 * HOUR)).toEqual(['list:ids', 'get:_meta']);
    expect(await bootOnce(A, 30 * 60_000)).toEqual([]);
    expect(await bootOnce(A, 31 * 60_000)).toEqual(['list:ids', 'get:_meta']);

    const B = await secondDevice();                            // 新设备登录、从云端拉了一份：这个账号有别的设备
    expect(bookOf(B).peerAt).toBeTruthy();
    expect(bookOf(A).peerAt).toBeUndefined();
    expect(await bootOnce(B, 2 * HOUR)).toEqual(['list:ids', 'get:_meta']);
    expect(await bootOnce(B, 30_000)).toEqual([]);
    expect(await bootOnce(B, 31_000)).toEqual(['list:ids', 'get:_meta']);
    // 平时切回前台还是一刻钟一次
    expect(await foreground(B, 10 * 60_000)).toEqual([]);
    expect(await foreground(B, 6 * 60_000)).toEqual(['list:ids', 'get:_meta']);
  });

  it('同步口径读库里那行设置：追平赶在内存里的设置读进来之前，照样认得「愿望上云」「上传 Key」', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    for (const d of [A, B]) Object.assign(localSettings(d), { syncWishesToCloud: true, syncCloudApiKey: true });
    await background(A);                                       // A：愿望、带 Key 的设置上云
    await background(B, HOUR);                                 // B：都拉下来，基线建好
    expect(ids(local(B, 'wishes'))).toEqual(['w1']);
    expect(localSettings(B).summaryApiKey).toBe('sk-sum');

    local(A, 'wishes').push({ id: 'w2', title: '第二个愿望', status: 'active', source: 'manual', createdAt: new Date('2026-12-02T00:00:00.000Z') });
    localSettings(A).darkMode = true;
    expect(writesIn(await background(A))).toEqual(['settings', 'wishes']);

    await coldStart(B);                                        // 内存里的设置是默认值：愿望不上云、不传 Key
    sync.beginBoot();
    await settle(() => srv.log.includes('get:wishes'));        // 判定做完了，内存里的设置这时还没读进来
    await ticks();
    loaded(B);
    await idle();
    expect(ids(local(B, 'wishes'))).toEqual(['w1', 'w2']);     // 没被当成「这台设备不同步愿望」跳过
    expect(localSettings(B).darkMode).toBe(true);              // 没因为 Key 的口径算错而判成「两边都改过」
    expect(writesIn(await background(B, HOUR))).toEqual([]);
    expect(prompted(B)).toBe(false);
  });
});

describe('设置里的一次性标记（迁移时间戳）：按「有没有」比，不按值比', () => {
  it('两台各自升级、各自迁移（时间戳不同）：不算差异，不推不拉不问；各留各的值', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    localSettings(A).tasksMergeMigratedAt = '2026-12-02T08:00:00.000Z';
    expect(writesIn(await background(A))).toEqual(['settings']); // 从没有到有：推
    localSettings(B).tasksMergeMigratedAt = '2026-12-02T20:30:00.000Z';
    const log = await background(B, HOUR);
    expect(writesIn(log)).toEqual([]);
    expect(prompted(B)).toBe(false);
    expect(localSettings(B).tasksMergeMigratedAt).toBe('2026-12-02T20:30:00.000Z');
    expect(await diffs(B)).toEqual([]);
    expect(writesIn(await background(A))).toEqual([]);
  });

  it('拉「设置」时：两边都迁移过就留本机的时间戳；云端那份没迁移过就不带标记（拉完要补跑迁移）', async () => {
    const A = await firstDevice();
    const B = await secondDevice();
    localSettings(A).tasksMergeMigratedAt = '2026-12-02T08:00:00.000Z';
    await background(A);
    localSettings(B).tasksMergeMigratedAt = '2026-12-02T20:30:00.000Z';
    await background(B, HOUR);

    localSettings(A).darkMode = true;
    await background(A);
    await background(B, HOUR);
    expect(localSettings(B).darkMode).toBe(true);
    expect(localSettings(B).tasksMergeMigratedAt).toBe('2026-12-02T20:30:00.000Z');

    // 一台还没迁移的老设备整份推了上来（云端的设置没有标记）→ 用户选「以云端为准」
    const rec = [...srv.recs.values()].find(r => r.key === 'settings')!;
    const { tasksMergeMigratedAt: _gone, ...old } = rec.value[0];
    void _gone;
    rec.value = [{ ...old, darkMode: false }];
    rec.updated = '2026-12-09 00:00:00.000Z';
    use(B);
    await sync.pullAll();
    expect(localSettings(B).darkMode).toBe(false);
    expect(localSettings(B).tasksMergeMigratedAt).toBeUndefined();
  });
});

