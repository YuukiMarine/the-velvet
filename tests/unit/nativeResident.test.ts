import { afterEach, describe, expect, it, vi } from 'vitest';

// nativeKeepAlive 里注册的是真插件句柄：测试里不需要，换成一个空壳
vi.mock('@/utils/nativeKeepAlive', () => ({ keepAliveHandle: () => ({}) }));

import {
  _installResidentForTest, deliveryAllClear, deliveryItems, getResidentState, openSystemSettings,
  residentSupported, setResident, vendorGuide, type ResidentState,
} from '@/utils/nativeResident';

const base: ResidentState = {
  enabled: false, running: false, batteryUnrestricted: true, notificationsOn: true, exactAlarmsOn: true, brand: 'google', sdk: 33,
};

afterEach(() => _installResidentForTest(null));

describe('常驻模式：平台与老安装包', () => {
  it('网页 / iOS：不支持，三个入口都安静地返回空', async () => {
    expect(residentSupported()).toBe(false);
    expect(await getResidentState()).toBeNull();
    expect(await setResident(true)).toBeNull();
    expect(await openSystemSettings('battery')).toBe(false);
  });

  it('老安装包（方法不存在 → 调用抛错）：当不支持', async () => {
    _installResidentForTest({
      residentState: () => Promise.reject(new Error('not implemented')),
      setResident: () => Promise.reject(new Error('not implemented')),
      openSettings: () => Promise.reject(new Error('not implemented')),
    });
    expect(residentSupported()).toBe(true);
    expect(await getResidentState()).toBeNull();
    expect(await setResident(true)).toBeNull();
    expect(await openSystemSettings('app')).toBe(false);
  });

  it('回了个空对象（没有 enabled）：不拿缺省值装「全都正常」', async () => {
    _installResidentForTest({
      residentState: () => Promise.resolve({}),
      setResident: () => Promise.resolve({}),
      openSettings: () => Promise.resolve({}),
    });
    expect(await getResidentState()).toBeNull();
    // openSettings 没带 ok 字段：当成功（老实现只 resolve 不带值）
    expect(await openSystemSettings('app')).toBe(true);
  });

  it('正常回话：字段规整（厂商名小写、缺的体检项按「没问题」）', async () => {
    const calls: unknown[] = [];
    _installResidentForTest({
      residentState: () => Promise.resolve({ enabled: true, running: true, brand: 'Xiaomi', sdk: 34, batteryUnrestricted: false }),
      setResident: (o) => { calls.push(o); return Promise.resolve({ enabled: o.enabled, running: o.enabled, brand: 'Xiaomi', sdk: 34 }); },
      openSettings: (o) => { calls.push(o); return Promise.resolve({ ok: true }); },
    });
    expect(await getResidentState()).toEqual({
      enabled: true, running: true, batteryUnrestricted: false, notificationsOn: true, exactAlarmsOn: true, brand: 'xiaomi', sdk: 34,
    });
    expect((await setResident(false))?.enabled).toBe(false);
    expect(await openSystemSettings('battery')).toBe(true);
    expect(calls).toEqual([{ enabled: false }, { page: 'battery' }]);
  });
});

describe('送达体检清单', () => {
  it('全都放行：三行（通知 / 电池 / 自启动），精确闹钟不占行', () => {
    const items = deliveryItems(base);
    expect(items.map(i => i.id)).toEqual(['notifications', 'battery', 'autostart']);
    expect(items.map(i => i.ok)).toEqual([true, true, null]);
    expect(items[0].action).toBeUndefined();
    expect(items[1].action).toBeUndefined();
    expect(deliveryAllClear(base)).toBe(true);
  });

  it('通知被关 / 电池受限 / 闹钟被收回：各自给出去处', () => {
    const items = deliveryItems({ ...base, notificationsOn: false, batteryUnrestricted: false, exactAlarmsOn: false });
    expect(items.map(i => i.id)).toEqual(['notifications', 'battery', 'alarms', 'autostart']);
    expect(items.slice(0, 3).map(i => i.ok)).toEqual([false, false, false]);
    expect(items.slice(0, 3).map(i => i.action?.page)).toEqual(['notifications', 'battery', 'alarms']);
    expect(deliveryAllClear({ ...base, batteryUnrestricted: false })).toBe(false);
  });

  it('自启动那行：查不到（ok=null），永远带「应用设置」的去处和几步指引', () => {
    const auto = deliveryItems(base).find(i => i.id === 'autostart')!;
    expect(auto.ok).toBeNull();
    expect(auto.action).toEqual({ label: '应用设置', page: 'app' });
    expect(auto.steps!.length).toBeGreaterThanOrEqual(2);
  });
});

describe('厂商指引', () => {
  it.each([
    ['xiaomi', '小米'], ['Redmi', '小米'], ['POCO', '小米'],
    ['HUAWEI', '华为'], ['honor', '华为'],
    ['OPPO', 'OPPO'], ['realme', 'OPPO'], ['OnePlus', 'OPPO'],
    ['vivo', 'vivo'], ['iQOO', 'vivo'],
    ['samsung', '三星'],
  ])('%s → %s', (brand, vendor) => {
    const g = vendorGuide(brand);
    expect(g.vendor).toContain(vendor);
    expect(g.steps.length).toBeGreaterThanOrEqual(2);
  });

  it('不认识的牌子 / 空：给通用说法，不署厂商名', () => {
    for (const b of ['google', 'nothing', '']) {
      const g = vendorGuide(b);
      expect(g.vendor).toBe('');
      expect(g.steps.length).toBe(3);
    }
  });
});
