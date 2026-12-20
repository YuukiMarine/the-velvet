/** 开机闸（utils/bootGate）：开机维护在动数据之前等的那道闸 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Gate = typeof import('@/utils/bootGate');
let g: Gate;
beforeEach(async () => {
  vi.resetModules();
  g = await import('@/utils/bootGate');
});

describe('bootGate', () => {
  it('平时不关：来问的立刻拿到 false', async () => {
    expect(g.isBootGateClosed()).toBe(false);
    expect(await g.bootGate()).toBe(false);
    g.openBootGate(true);                                      // 没关着：什么都不做
    expect(await g.bootGate()).toBe(false);
  });

  it('关上之后：等的人在放开时拿到「这段时间有没有云端数据落库」；之后再来问的不用等、拿到 false', async () => {
    g.closeBootGate();
    expect(g.isBootGateClosed()).toBe(true);
    const a = g.bootGate();
    const b = g.bootGate();
    let seen: boolean | null = null;
    void a.then(v => { seen = v; });
    await Promise.resolve();
    expect(seen).toBe(null);
    g.openBootGate(true);
    expect(await a).toBe(true);
    expect(await b).toBe(true);
    expect(g.isBootGateClosed()).toBe(false);
    expect(await g.bootGate()).toBe(false);                    // 重载里重跑的那一趟维护
  });

  it('放开只算第一次：限时先到（false），后来才落库的那次放开不改结果', async () => {
    g.closeBootGate();
    const waiter = g.bootGate();
    g.openBootGate(false);
    g.openBootGate(true);
    expect(await waiter).toBe(false);
  });

  it('关着的时候再关一次：还是同一道闸', async () => {
    g.closeBootGate();
    const a = g.bootGate();
    g.closeBootGate();
    expect(g.bootGate()).toBe(a);
    g.openBootGate(false);
    expect(await a).toBe(false);
  });
});
