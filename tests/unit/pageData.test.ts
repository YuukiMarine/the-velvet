import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { create } from 'zustand';
import { PageData } from '@/ui/pageData';

/** 收起来的页先不跟着数据重画（ui/pageData.ts）：眼前那一页不能被它们拖慢，来的时候又不能是旧的 */
const store = () => create<{ n: number }>(() => ({ n: 0 }));

describe('收起来的页', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('在屏上：数据一变当场知道', () => {
    const s = store(), page = new PageData(true), view = page.of(s), seen = vi.fn();
    view.subscribe(seen); s.setState({ n: 1 });
    expect(seen).toHaveBeenCalledTimes(1); expect(view.getState()).toEqual({ n: 1 });
  });
  it('收起来：先看着走开时的样子，连着变几次也只补一次', () => {
    const s = store(), page = new PageData(true), view = page.of(s), seen = vi.fn();
    view.subscribe(seen); page.hide();
    s.setState({ n: 1 }); vi.advanceTimersByTime(500); s.setState({ n: 2 });
    expect(seen).not.toHaveBeenCalled(); expect(view.getState()).toEqual({ n: 0 });
    vi.advanceTimersByTime(3500);
    expect(seen).toHaveBeenCalledTimes(1); expect(view.getState()).toEqual({ n: 2 });
  });
  it('人来了还没补：露面之前先补上', () => {
    const s = store(), page = new PageData(true), view = page.of(s), seen = vi.fn();
    view.subscribe(seen); page.hide(); s.setState({ n: 3 }); page.show();
    expect(seen).toHaveBeenCalledTimes(1); expect(view.getState()).toEqual({ n: 3 });
    vi.advanceTimersByTime(5000); expect(seen).toHaveBeenCalledTimes(1);
  });
  it('什么也没变：来的时候不白喊一声', () => {
    const s = store(), page = new PageData(true), view = page.of(s), seen = vi.fn();
    view.subscribe(seen); page.hide(); page.show();
    expect(seen).not.toHaveBeenCalled();
  });
  it('后台备着的页：第一眼就是此刻的数据；没人看了就不再听', () => {
    const s = store(); s.setState({ n: 7 });
    const page = new PageData(false), view = page.of(s), seen = vi.fn(), off = view.subscribe(seen);
    expect(view.getState()).toEqual({ n: 7 });
    off(); page.show(); s.setState({ n: 8 });
    expect(seen).not.toHaveBeenCalled(); expect(view.getState()).toEqual({ n: 8 });
  });
});
