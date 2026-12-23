import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** 提醒能不能准时到（第 38 批 ii）：平台 / 老安装包、状态怎么读、还差哪一步、两个开关下面那句话 */
const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
  removeItem: (k: string) => { store.delete(k); },
});

import {
  _installResidentForTest, awayText, dropResidentNotes, gatesOf, getResidentState, onResidentOpen, openSystemSettings, readAutostartDone,
  refreshResident, residentLine, residentNotes, residentSupported, setResident, setWatch, vendorGuide, verdictOf, watchLine, watchStuck, writeAutostartDone,
  type ResidentPlugin, type ResidentState,
} from '@/utils/nativeResident';

const H = 3_600_000;
const base: ResidentState = {
  enabled: false, running: false, hidden: false, swiped: false, watch: { on: false, gapMs: 0, gapWakes: 0, gapLate: 0 },
  batteryUnrestricted: true, notificationsOn: true, exactAlarmsOn: true, brand: 'xiaomi', sdk: 33,
};
const watching = (gapH: number, gapWakes = 0, gapLate = 0): ResidentState => ({ ...base, watch: { on: true, gapMs: gapH * H, gapWakes, gapLate } });

beforeEach(() => store.clear());
afterEach(() => _installResidentForTest(null));

describe('平台与老安装包', () => {
  it('网页 / iOS：一样都没有，也不报错', async () => {
    expect(residentSupported()).toBe(false);
    expect(await getResidentState()).toBeNull();
    expect(await setResident(true)).toBeNull();
    expect(await setWatch(true)).toBeNull();
    expect(await openSystemSettings('battery')).toBeNull();
    expect(await residentNotes()).toEqual([]);
    await expect(refreshResident()).resolves.toBeUndefined();
    await expect(dropResidentNotes(['a'])).resolves.toBeUndefined();
  });

  it('老安装包（方法没有 / 回个空对象）：当不支持，不拿缺省值画「全都正常」', async () => {
    _installResidentForTest({ residentState: async () => { throw new Error('not implemented'); }, setWatch: async () => { throw new Error('x'); } });
    expect(await getResidentState()).toBeNull();
    expect(await setWatch(true)).toBeNull();
    _installResidentForTest({ residentState: async () => ({}) });
    expect(await getResidentState()).toBeNull();
  });

  it('只有常驻、还没有后台存活的安装包：watch 是 null，那一行不出现', async () => {
    _installResidentForTest({ residentState: async () => ({ enabled: true, running: true, brand: 'OPPO', sdk: 33 }) });
    expect(await getResidentState()).toEqual({ ...base, enabled: true, running: true, brand: 'oppo', watch: null });
  });

  it('缺了的放行项当作没问题；数字是坏的当 0；牌子一律小写', async () => {
    _installResidentForTest({ residentState: async () => ({ enabled: false, brand: 'HUAWEI', watch: { on: true, gapMs: NaN, gapWakes: -3 } }) });
    const s = (await getResidentState())!;
    expect(s).toMatchObject({ batteryUnrestricted: true, notificationsOn: true, exactAlarmsOn: true, hidden: false, swiped: false, brand: 'huawei', sdk: 0 });
    expect(s.watch).toEqual({ on: true, gapMs: 0, gapWakes: 0, gapLate: 0 });
  });

  it('打开系统设置：说出真正打开的是哪一页，一页都没打开是 null', async () => {
    const opened: string[] = [];
    let reply: { ok?: boolean; page?: string } = { ok: true, page: 'autostart' };
    _installResidentForTest({ openSettings: async ({ page }) => { opened.push(page); return reply; } });
    expect(await openSystemSettings('autostart')).toBe('autostart');
    reply = { ok: true, page: 'app' };
    expect(await openSystemSettings('autostart')).toBe('app');
    reply = { ok: false, page: 'app' };
    expect(await openSystemSettings('resident')).toBeNull();
    expect(opened).toEqual(['autostart', 'autostart', 'resident']);
  });

  it('通知上按的只认那三个', async () => {
    let fire: (e: { to?: string }) => void = () => undefined;
    _installResidentForTest({ addListener: async (_e, cb) => { fire = cb; return { remove: () => undefined }; } } as Partial<ResidentPlugin>);
    const got: string[] = [];
    await onResidentOpen(to => got.push(to));
    for (const to of ['trial', 'navigator', 'record', 'elsewhere', undefined]) fire({ to });
    expect(got).toEqual(['trial', 'navigator', 'record']);
  });

  it('记下的几句：坏的不要，按写下的先后', async () => {
    _installResidentForTest({ notes: async () => ({ notes: [{ id: 'b', text: '后写的', at: 20 }, { id: 'a', text: '先写的', at: 10 }, { id: 'c', text: '  ', at: 30 }, { id: '', text: 'x', at: 1 }, null, { id: 'd', text: '没有时刻' }] }) });
    expect((await residentNotes()).map(n => n.id)).toEqual(['a', 'b']);
    _installResidentForTest({ notes: async () => ({}) });
    expect(await residentNotes()).toEqual([]);
  });
});

describe('还差哪一步', () => {
  const v = (patch: Partial<ResidentState>, done: number | null = null) => verdictOf({ ...base, ...patch }, done);

  it('一次只说一步，最要命的先说', () => {
    expect(v({ notificationsOn: false, batteryUnrestricted: false, exactAlarmsOn: false })).toEqual({ tone: 'bad', title: '提醒现在发不出来', sub: '系统里把这个 App 的通知关了', next: 'notifications', go: '去打开通知' });
    expect(v({ batteryUnrestricted: false, exactAlarmsOn: false })).toEqual({ tone: 'bad', title: '还差三步，提醒才准时', sub: '锁屏久了，系统会拦住提醒', next: 'battery', go: '去放行后台' });
    expect(v({ batteryUnrestricted: false }, 0)).toMatchObject({ title: '还差一步，提醒才准时', next: 'battery' });
    expect(v({ exactAlarmsOn: false })).toMatchObject({ tone: 'bad', title: '还差两步，提醒才准时', next: 'alarms', go: '去打开准点闹钟' });
  });

  it('自启动查不到：只剩它的时候口气放软，点了看步骤；用户说设好了就算好了', () => {
    expect(v({})).toEqual({ tone: 'ask', title: '还差一步，提醒才准时', sub: '小米 / 红米上，自启动要自己打开', next: 'autostart', go: '看看怎么开' });
    expect(v({ brand: 'samsung' })).toMatchObject({ tone: 'ask', sub: '三星上，要让它别休眠' });
    expect(v({}, 0)).toEqual({ tone: 'ok', title: '提醒能准时到', sub: '该放行的都放行了', next: null, go: '' });
  });

  it('认不出的牌子不拿「自启动」当一步——多半没有这回事', () => {
    expect(v({ brand: 'google' }).tone).toBe('ok');
    expect(gatesOf({ ...base, brand: 'google' }, null).map(g => g.id)).toEqual(['notifications', 'battery', 'alarms']);
    expect(gatesOf(base, null).map(g => [g.id, g.ok])).toEqual([['notifications', true], ['battery', true], ['alarms', true], ['autostart', false]]);
  });
});

describe('后台存活拿事实说话', () => {
  it('出去三小时以上一次都没醒 = 系统拦着；刚放下手机、醒过、没开着的都不算', () => {
    expect(watchStuck(watching(7), null)).toBe(true);
    expect(watchStuck(watching(2.5), null)).toBe(false);
    expect(watchStuck(watching(7, 1), null)).toBe(false);
    expect(watchStuck({ ...base, watch: { on: false, gapMs: 7 * H, gapWakes: 0, gapLate: 0 } }, null)).toBe(false);
    expect(watchStuck({ ...base, watch: null }, null)).toBe(false);
  });

  it('真被拦了：说过「设好了」也要再提；认不出的牌子也算一步', () => {
    const blocked = { tone: 'bad', title: '还差一步，提醒才准时', sub: '上次离开 7 小时，它一次都没醒过来', next: 'autostart', go: '看看怎么放行' };
    expect(verdictOf(watching(7), 0)).toEqual(blocked);
    expect(verdictOf({ ...watching(7), brand: 'google' }, null)).toEqual(blocked);
  });

  it('看完步骤说「设好了」：旧的那一趟不再拿出来说；之后又一趟没醒，照样说', () => {
    expect(verdictOf(watching(7), 7 * H).tone).toBe('ok');
    expect(watchLine(watching(7), 7 * H)).toEqual({ text: '开着了。离开一阵再回来，这里会写它醒过几次', tone: 'plain' });
    expect(verdictOf(watching(9), 7 * H).tone).toBe('bad');
  });

  it('下面那句：关着说它是什么，开着说它醒过几次', () => {
    expect(watchLine(base, null)).toEqual({ text: '被系统清掉后会自己醒来，不挂通知', tone: 'plain' });
    expect(watchLine(watching(0), null).text).toBe('开着了。离开一阵再回来，这里会写它醒过几次');
    expect(watchLine(watching(7.6, 19), null)).toEqual({ text: '上次离开 7 小时，中间自己醒了 19 次', tone: 'good' });
    expect(watchLine(watching(7, 19, 1), null).text).toBe('上次离开 7 小时，中间自己醒了 19 次，补上了 1 条提醒');
    expect(watchLine(watching(26), null)).toEqual({ text: '上次离开 26 小时，一次都没醒过来', tone: 'bad' });
    expect([awayText(1.9 * H), awayText(47.9 * H), awayText(48 * H), awayText(80 * H)]).toEqual(['1 小时', '47 小时', '2 天', '3 天']);
  });
});

describe('常驻通知栏下面那句', () => {
  const on = (p: Partial<ResidentState> = {}) => residentLine({ ...base, enabled: true, running: true, ...p });
  it('嫌烦有嫌烦的办法：13 起划掉，8 起去系统里藏，更早的没有', () => {
    expect(residentLine(base).act).toBeUndefined();
    expect(on()).toEqual({ text: '嫌烦就划掉，后台照样在', act: { label: '一直藏着', do: 'hide' } });
    expect(on({ sdk: 30 }).act).toEqual({ label: '去藏起来', do: 'hide' });
    expect(on({ sdk: 24 })).toEqual({ text: '在通知栏里了' });
  });
  it('藏起来了 / 划掉了：说清楚后台还在，给一个要回来的按钮', () => {
    expect(on({ hidden: true, swiped: true })).toEqual({ text: '藏起来了，后台照样在', act: { label: '放出来', do: 'show' } });
    expect(on({ swiped: true })).toEqual({ text: '被你划掉了，后台照样在', act: { label: '挂回来', do: 'back' } });
  });
});

describe('各家怎么开', () => {
  it('同一家的几个牌子是一套；认不出的给通用的几步', () => {
    expect(['Xiaomi', 'redmi', 'POCO'].map(b => vendorGuide(b).vendor)).toEqual(['小米 / 红米', '小米 / 红米', '小米 / 红米']);
    expect(['huawei', 'honor', 'oppo', 'realme', 'oneplus', 'vivo', 'iqoo', 'samsung'].every(b => vendorGuide(b).steps.length >= 2 && !!vendorGuide(b).vendor)).toBe(true);
    expect(vendorGuide('')).toMatchObject({ vendor: '', title: '让它留在后台' });
    expect(vendorGuide('google').steps).toHaveLength(3);
  });
  it('「我设好了」记在这台手机上，也能反悔', () => {
    expect(readAutostartDone()).toBeNull();
    writeAutostartDone(0);
    expect(readAutostartDone()).toBe(0);
    writeAutostartDone(7 * H);
    expect(readAutostartDone()).toBe(7 * H);
    writeAutostartDone(null);
    expect(readAutostartDone()).toBeNull();
  });
});
