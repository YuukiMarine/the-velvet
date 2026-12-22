/**
 * 同步账本与判定的纯函数（第 38 批 i）：内容指纹、逐表判定、缩水保护、账本读写、合并引擎的比较口径。
 * 场景级的行为（丢回执、两台设备、登录…）在 syncReconcile.test.ts。
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  fingerprintRows, hashString, judge, shrinksTooMuch, loadBook, saveBook, settleTable, dropTable, forgetSyncBook,
  hasRecentPeer, readPeerAt, readPendingReview, savePendingReview, PEER_WINDOW_MS, type JudgeInput,
} from '@/services/syncState';
import { comparableRow, mergeMemoBookkeeping, mergeTable, SETTINGS_DEVICE_KEYS, SETTINGS_VOLATILE_KEYS } from '@/services/syncMerge';

type Row = Record<string, unknown>;

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
  };
});

describe('hashString', () => {
  it('同一串得到同一个值，不同的串（哪怕只差一个字）得到不同的值', () => {
    expect(hashString('读书 30 分钟')).toBe(hashString('读书 30 分钟'));
    expect(hashString('读书 30 分钟')).not.toBe(hashString('读书 31 分钟'));
    expect(hashString('ab')).not.toBe(hashString('ba'));
    expect(hashString('')).toBe(hashString(''));
    expect(hashString('x', 1)).not.toBe(hashString('x', 2));
  });

  it('落单的代理项（被截断的半个 emoji）和 U+FFFD 算同一个值——服务器存 JSON 时会把它换掉', () => {
    const half = '好\ud83d';                                   // 😀 的前半个
    expect(hashString(half)).toBe(hashString('好\ufffd'));
    expect(hashString('\ude00好')).toBe(hashString('\ufffd好')); // 落单的后半个
    expect(hashString('好😀')).not.toBe(hashString('好\ufffd'));  // 成对的照原样算
    expect(hashString('好😀')).not.toBe(hashString('好😁'));
  });

  it('几万条不同的短串不撞', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 40000; i++) seen.add(hashString('row-' + i));
    expect(seen.size).toBe(40000);
  });
});

describe('fingerprintRows', () => {
  const rows: Row[] = [
    { id: 'a', title: '晨跑', n: 1, createdAt: new Date('2026-11-01T00:00:00.000Z') },
    { id: 'b', title: '读书', n: 2, tags: ['x', 'y'] },
  ];

  it('与行的顺序、行内键的顺序无关', () => {
    const shuffled: Row[] = [{ tags: ['x', 'y'], n: 2, title: '读书', id: 'b' }, { createdAt: new Date('2026-11-01T00:00:00.000Z'), n: 1, id: 'a', title: '晨跑' }];
    expect(fingerprintRows('todos', shuffled)).toBe(fingerprintRows('todos', rows));
  });

  it('Date 和它的 ISO 字符串算同一个值（本机行带 Date，云端行是 JSON）', () => {
    const fromCloud = JSON.parse(JSON.stringify(rows)) as Row[];
    expect(typeof fromCloud[0].createdAt).toBe('string');
    expect(fingerprintRows('todos', fromCloud)).toBe(fingerprintRows('todos', rows));
  });

  it('undefined 的字段和没有这个字段一样（JSON 往返会把它丢掉）', () => {
    expect(fingerprintRows('todos', [{ id: 'a', note: undefined }])).toBe(fingerprintRows('todos', [{ id: 'a' }]));
    expect(fingerprintRows('todos', [{ id: 'a', note: null }])).not.toBe(fingerprintRows('todos', [{ id: 'a' }]));
  });

  it('内容变了、多一行、少一行、数组元素换了顺序，都会变', () => {
    const fp = fingerprintRows('todos', rows);
    expect(fingerprintRows('todos', [{ ...rows[0], title: '夜跑' }, rows[1]])).not.toBe(fp);
    expect(fingerprintRows('todos', [...rows, { id: 'c' }])).not.toBe(fp);
    expect(fingerprintRows('todos', [rows[0]])).not.toBe(fp);
    expect(fingerprintRows('todos', [rows[0], { ...rows[1], tags: ['y', 'x'] }])).not.toBe(fp);
  });

  it('带着行数：空表是 0:…，重复行不会和单行混', () => {
    expect(fingerprintRows('todos', []).startsWith('0:')).toBe(true);
    expect(fingerprintRows('todos', rows).startsWith('2:')).toBe(true);
    expect(fingerprintRows('todos', [rows[0], rows[0]])).not.toBe(fingerprintRows('todos', [rows[0]]));
  });

  it('设置：设备开关和簿记字段不算内容；真的设置算', () => {
    const base: Row = { id: 'default', darkMode: false, attributeNames: { knowledge: '知识' } };
    const noisy: Row = { ...base, lastOpenedAt: '2026-12-01T00:00:00.000Z', ledgerSpToday: 5, lastUploadedAvatarSig: 'abc_1', syncWishesToCloud: true, navigatorGreetDates: { cat: '2026-12-01' } };
    expect(fingerprintRows('settings', [noisy])).toBe(fingerprintRows('settings', [base]));
    expect(fingerprintRows('settings', [{ ...base, darkMode: true }])).not.toBe(fingerprintRows('settings', [base]));
    // 只对 settings 生效：别的表里叫这个名字的字段照算
    expect(fingerprintRows('todos', [noisy])).not.toBe(fingerprintRows('todos', [base]));
    for (const k of [...SETTINGS_DEVICE_KEYS, ...SETTINGS_VOLATILE_KEYS]) {
      expect(fingerprintRows('settings', [{ ...base, [k]: 'x' }])).toBe(fingerprintRows('settings', [base]));
    }
  });

  it('助手记忆：召回簿记不算内容；正文、状态算', () => {
    const memo: Row = { id: 'm1', text: '喜欢喝茶', status: 'active' };
    expect(fingerprintRows('navigatorMemos', [{ ...memo, recallCount: 9, usedCount: 3, lastRecalledAt: '2026-12-01T00:00:00.000Z', lastUsedAt: 1, followUpOffered: 2 }]))
      .toBe(fingerprintRows('navigatorMemos', [memo]));
    expect(fingerprintRows('navigatorMemos', [{ ...memo, status: 'muted' }])).not.toBe(fingerprintRows('navigatorMemos', [memo]));
  });

  it('comparableRow 不改原来的行', () => {
    const row: Row = { id: 'default', lastOpenedAt: 'x', darkMode: true };
    const out = comparableRow('settings', row);
    expect(out).toEqual({ id: 'default', darkMode: true });
    expect(row.lastOpenedAt).toBe('x');
    expect(comparableRow('todos', row)).toBe(row);
  });
});

describe('judge：一张表该怎么办', () => {
  const input = (o: Partial<JudgeInput>): JudgeInput => ({
    local: 'L', cloud: 'C', base: 'B', pending: undefined, versionUnchanged: false, canAutoSide: false, localEmpty: false, cloudEmpty: false, ...o,
  });

  it('云端没有这张表：本机有就推，本机也空就算一样——绝不拿「没有」来盖本机', () => {
    expect(judge(input({ cloud: null }))).toBe('push');
    expect(judge(input({ cloud: null, localEmpty: true }))).toBe('same');
    expect(judge(input({ cloud: null, base: undefined, canAutoSide: true }))).toBe('push');
  });

  it('没下载云端内容（版本没变且有基线）：只看本机变没变', () => {
    expect(judge(input({ cloud: undefined, local: 'B' }))).toBe('same');
    expect(judge(input({ cloud: undefined, local: 'L' }))).toBe('push');
  });

  it('两边内容一样：不管版本号、基线、登记是什么，都是一样', () => {
    expect(judge(input({ local: 'X', cloud: 'X' }))).toBe('same');
    expect(judge(input({ local: 'X', cloud: 'X', base: undefined }))).toBe('same');
    expect(judge(input({ local: 'X', cloud: 'X', base: 'old', pending: 'other' }))).toBe('same');
  });

  it('版本号没变：云端没人动过，差出来的只能是本机的改动', () => {
    expect(judge(input({ versionUnchanged: true, base: undefined }))).toBe('push');   // 旧版升级上来：没有基线，但版本对得上
    expect(judge(input({ versionUnchanged: true, cloud: 'B' }))).toBe('push');
    // 有基线、本机没动，云端内容却和基线不同（这台设备不传的字段口径变了之类）：不折腾
    expect(judge(input({ versionUnchanged: true, local: 'B', cloud: 'C' }))).toBe('same');
  });

  it('版本号变了，但云端正是本机上次写上去的那份（回执丢了 / 写到一半被杀）：不是别处改的', () => {
    expect(judge(input({ pending: 'C', local: 'L2' }))).toBe('push');
    expect(judge(input({ pending: 'C', local: 'L2', base: undefined }))).toBe('push');
    // 登记的不是云端这份：照常按基线判
    expect(judge(input({ pending: 'other' }))).toBe('both');
  });

  it('有基线：只有一边离开了基线就跟那一边，两边都离开了才是「都改过」', () => {
    expect(judge(input({ cloud: 'B', local: 'L' }))).toBe('push');   // 别处原样重写了一遍
    expect(judge(input({ local: 'B', cloud: 'C' }))).toBe('pull');   // 别的设备的新内容
    expect(judge(input({ local: 'L', cloud: 'C' }))).toBe('both');
  });

  it('没有基线：只在这台设备和账号同步过、又从没见过这张表时才自动选边，而且只选不会盖掉东西的那边', () => {
    expect(judge(input({ base: undefined }))).toBe('both');
    expect(judge(input({ base: undefined, cloudEmpty: true }))).toBe('both');
    expect(judge(input({ base: undefined, localEmpty: true }))).toBe('both');
    expect(judge(input({ base: undefined, canAutoSide: true, cloudEmpty: true }))).toBe('push');
    expect(judge(input({ base: undefined, canAutoSide: true, localEmpty: true }))).toBe('pull');
    expect(judge(input({ base: undefined, canAutoSide: true }))).toBe('both');
  });
});

describe('shrinksTooMuch：缩水保护', () => {
  it('少一两条、少得不到两成，都放行', () => {
    expect(shrinksTooMuch(8, 7, false)).toBe(false);          // 撤销一次打卡
    expect(shrinksTooMuch(1, 0, false)).toBe(false);          // 打完的心魔、过期的目标
    expect(shrinksTooMuch(9, 0, false)).toBe(false);          // 不到 10 行
    expect(shrinksTooMuch(200, 185, false)).toBe(false);      // 少了 15 行，但不到两成
    expect(shrinksTooMuch(30, 45, false)).toBe(false);        // 变多
    expect(shrinksTooMuch(0, 0, false)).toBe(false);
  });

  it('少掉一大截（≥10 行且 ≥ 两成）拦下', () => {
    expect(shrinksTooMuch(30, 18, false)).toBe(true);
    expect(shrinksTooMuch(30, 0, false)).toBe(true);
    expect(shrinksTooMuch(50, 40, false)).toBe(true);         // 刚好 10 行、两成
    expect(shrinksTooMuch(50, 41, false)).toBe(false);
    expect(shrinksTooMuch(10, 0, false)).toBe(true);
  });

  it('核心表（档案 / 属性 / 设置）变成空的：哪怕只有一行也拦', () => {
    expect(shrinksTooMuch(1, 0, true)).toBe(true);
    expect(shrinksTooMuch(5, 0, true)).toBe(true);
    expect(shrinksTooMuch(5, 4, true)).toBe(false);
    expect(shrinksTooMuch(0, 0, true)).toBe(false);
  });
});

describe('账本', () => {
  it('记一张、读回来；写前登记在同步完之后清掉', () => {
    const book = loadBook('u1', null);
    expect(book).toEqual({ v: 1, owner: 'u1', seen: {}, base: {}, rows: {}, pending: {} });
    book.pending.todos = 'p';
    settleTable(book, 'todos', '2:abc', 2, '2026-12-01 00:00:00.000Z');
    saveBook(book);
    const again = loadBook('u1', null);
    expect(again.base.todos).toBe('2:abc');
    expect(again.rows.todos).toBe(2);
    expect(again.seen.todos).toBe('2026-12-01 00:00:00.000Z');
    expect(again.pending.todos).toBeUndefined();
  });

  it('没有版本号（云端没这张表 / 服务器没有 updated 字段）：不留旧的版本号', () => {
    const book = loadBook('u1', null);
    settleTable(book, 'todos', 'a', 1, 'v1');
    settleTable(book, 'todos', 'b', 1, undefined);
    expect(book.seen.todos).toBeUndefined();
    expect(book.base.todos).toBe('b');
    dropTable(book, 'todos');
    expect(book).toEqual({ v: 1, owner: 'u1', seen: {}, base: {}, rows: {}, pending: {} });
  });

  it('按账号记：换了账号，上一个人的账当没有', () => {
    const book = loadBook('u1', null);
    settleTable(book, 'todos', 'a', 1, 'v1');
    book.peerAt = 123;
    saveBook(book);
    expect(loadBook('u2', 'u1')).toEqual({ v: 1, owner: 'u2', seen: {}, base: {}, rows: {}, pending: {} });
    expect(readPeerAt('u2')).toBeUndefined();
    expect(readPeerAt('u1')).toBe(123);
    expect(loadBook('u1', 'u1').base.todos).toBe('a');
  });

  it('旧版只记了版本号：还没有新账本、账号对得上时接过来；对不上不接', () => {
    store.set('velvet:cloudSeen', JSON.stringify({ todos: 'v9', bad: 5 }));
    expect(loadBook('u1', 'u1').seen).toEqual({ todos: 'v9' });
    expect(loadBook('u1', 'u2').seen).toEqual({});
    expect(loadBook('u1', null).seen).toEqual({});
  });

  it('存的时候把版本号也写回旧版的位置（装回旧版不至于盲推）', () => {
    const book = loadBook('u1', null);
    settleTable(book, 'todos', 'a', 1, 'v1');
    saveBook(book);
    expect(JSON.parse(store.get('velvet:cloudSeen')!)).toEqual({ todos: 'v1' });
  });

  it('坏掉的内容当没有；忘掉整本账连旧版的版本号、待定名单一起清', () => {
    store.set('velvet:syncBook', '{oops');
    expect(loadBook('u1', null).base).toEqual({});
    store.set('velvet:syncBook', JSON.stringify({ v: 1, owner: 'u1', seen: [1], base: { a: 1, b: 'ok' }, rows: { a: 'x', b: 3 }, pending: null }));
    expect(loadBook('u1', null)).toEqual({ v: 1, owner: 'u1', seen: {}, base: { b: 'ok' }, rows: { b: 3 }, pending: {} });
    savePendingReview('u1', { both: ['todos'], guarded: [] });
    store.set('velvet:cloudSeen', '{}');
    forgetSyncBook();
    expect(store.size).toBe(0);
  });

  it('localStorage 不可用：读成空账本，存不报错', () => {
    (globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); },
    };
    const book = loadBook('u1', 'u1');
    expect(book.base).toEqual({});
    expect(() => saveBook(book)).not.toThrow();
    expect(() => forgetSyncBook()).not.toThrow();
    expect(readPendingReview('u1')).toEqual({ both: [], guarded: [] });
    expect(() => savePendingReview('u1', { both: ['a'], guarded: [] })).not.toThrow();
  });

  it('「最近有别的设备在写」：14 天内见过才算', () => {
    const now = Date.UTC(2026, 11, 20);
    expect(hasRecentPeer({}, now)).toBe(false);
    expect(hasRecentPeer({ peerAt: now - 1000 }, now)).toBe(true);
    expect(hasRecentPeer({ peerAt: now - PEER_WINDOW_MS + 1 }, now)).toBe(true);
    expect(hasRecentPeer({ peerAt: now - PEER_WINDOW_MS }, now)).toBe(false);
  });

  it('待定名单按账号记；空名单 = 删掉', () => {
    savePendingReview('u1', { both: ['todos'], guarded: ['activities'] });
    expect(readPendingReview('u1')).toEqual({ both: ['todos'], guarded: ['activities'] });
    expect(readPendingReview('u2')).toEqual({ both: [], guarded: [] });
    expect(readPendingReview(null)).toEqual({ both: [], guarded: [] });
    savePendingReview('u1', { both: [], guarded: [] });
    expect(store.has('velvet:syncReview')).toBe(false);
  });
});

describe('合并引擎的比较口径（和自动同步同一个）', () => {
  const opts = { conflictWins: 'local' as const, dropOnlyCloud: new Set<string>() };

  it('设置只差簿记 / 设备开关：算一样，留本机那行', () => {
    const local: Row = { id: 'default', darkMode: true, lastOpenedAt: 'L', syncWishesToCloud: true };
    const cloud: Row = { id: 'default', darkMode: true, lastOpenedAt: 'C', ledgerSpToday: 4 };
    const r = mergeTable('settings', [local], [cloud], opts);
    expect(r.stats.conflict).toBe(0);
    expect(r.stats.same).toBe(1);
    expect(r.rows).toEqual([local]);
  });

  it('设置真的不同：算冲突，按选的一边', () => {
    const local: Row = { id: 'default', darkMode: true };
    const cloud: Row = { id: 'default', darkMode: false };
    expect(mergeTable('settings', [local], [cloud], opts).stats.conflict).toBe(1);
    expect(mergeTable('settings', [local], [cloud], { ...opts, conflictWins: 'cloud' }).rows).toEqual([cloud]);
  });

  it('调用方给的口径（这台设备不传的字段）：云端多带的不算不同，合出来的仍是本机那行', () => {
    const local: Row = { id: 'default', darkMode: true };
    const cloud: Row = { id: 'default', darkMode: true, summaryApiKey: 'sk-别的设备传的' };
    const strip = (_t: string, row: Row): Row => { const { summaryApiKey: _k, ...rest } = row; void _k; return rest; };
    expect(mergeTable('settings', [local], [cloud], opts).stats.conflict).toBe(1);
    const r = mergeTable('settings', [local], [cloud], { ...opts, comparable: strip });
    expect(r.stats.conflict).toBe(0);
    expect(r.rows).toEqual([local]);
  });

  it('战场状态按选的一边，但两台设备各自做到过的壮举都留着（毒杀 / 无伤这些成就按它判）', () => {
    const row = (sp: number, battleFeats?: string[]) => ({ id: 'current', sp, ...(battleFeats ? { battleFeats } : {}) });
    const merged = (l: Record<string, unknown>, c: Record<string, unknown>, wins: 'local' | 'cloud' = 'local') => mergeTable('battleStates', [l], [c], { ...opts, conflictWins: wins }).rows[0];
    expect(merged(row(10, ['flawless', 'allout']), row(20, ['poison_elite', 'allout']))).toEqual(row(10, ['flawless', 'allout', 'poison_elite']));
    expect(merged(row(10), row(20, ['poison_elite']))).toEqual(row(10, ['poison_elite']));
    expect(merged(row(10), row(20), 'cloud')).toEqual(row(20));
  });

  it('助手记忆的召回簿记：同一条取两边大的，别的字段照 base', () => {
    const mine: Row = { id: 'm1', text: '喜欢喝茶', recallCount: 5, usedCount: 1, lastRecalledAt: '2026-12-02T00:00:00.000Z', followUpOffered: 1 };
    const theirs: Row = { id: 'm1', text: '喜欢喝热茶', recallCount: 2, usedCount: 4, lastRecalledAt: '2026-12-01T00:00:00.000Z', followUpOffered: 2 };
    const out = mergeMemoBookkeeping(theirs, mine);
    expect(out.text).toBe('喜欢喝热茶');
    expect(out.recallCount).toBe(5);
    expect(out.usedCount).toBe(4);
    expect(out.lastRecalledAt).toBe('2026-12-02T00:00:00.000Z');
    expect(out.followUpOffered).toBe(2);
    expect(theirs.recallCount).toBe(2);                       // 不改传进来的行
  });
});
