/**
 * 收起来的页不跟着数据当场重画。
 *
 * 底栏那几页常驻（transition/PageSwitcher.tsx）。在首页勾一个任务，收起来的三页也订着同一份数据，
 * 四页一起重算，手机上那一下就多出几十毫秒，勾选的动效跟着掉帧。所以收起来的页先看着人走开时的那一份，
 * 等数据停下来、手上没事了再补；人来的时候还没补的话，先补上再露面。
 *
 *   PageData      每页一份，PageSwitcher 给
 *   paged(store)  包一层 zustand 的 hook：在页里用走上面这套，别处（外壳、测试）和原来一样
 */
import { createContext, useContext } from 'react';
import { useStore, type StoreApi, type UseBoundStore } from 'zustand';

type Api = Pick<StoreApi<unknown>, 'getState' | 'getInitialState' | 'subscribe'>;
type Fan = Parameters<Api['subscribe']>[0];

/** 数据停下来多久才补（毫秒）：勾任务、记一笔的那段动效先走完 */
const QUIET = 900;

export class PageData {
  private late = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** 收起来那一刻的样子 */
  private held = new Map<Api, unknown>();
  private views = new Map<Api, { api: Api; fans: Set<Fan> }>();
  constructor(private live: boolean) {}

  /** 这一页眼里的 store */
  of(store: Api): Api {
    const had = this.views.get(store);
    if (had) return had.api;
    const fans = new Set<Fan>();
    let off: (() => void) | undefined;
    const api: Api = {
      getInitialState: store.getInitialState,
      getState: () => (this.live ? store.getState() : this.held.get(store)),
      subscribe: (fan) => {
        off ??= store.subscribe((now, was) => { if (this.live) fans.forEach((f) => f(now, was)); else this.wait(); });
        fans.add(fan);
        return () => { fans.delete(fan); if (!fans.size) { off?.(); off = undefined; } };
      },
    };
    if (!this.live) this.held.set(store, store.getState());
    this.views.set(store, { api, fans });
    return api;
  }

  private wait() {
    this.late = true;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (typeof requestIdleCallback === 'function') requestIdleCallback(() => this.catchUp(), { timeout: 2000 }); else this.catchUp(); }, QUIET);
  }
  private catchUp() {
    if (this.live || !this.late) return;
    this.late = false;
    for (const store of this.views.keys()) this.held.set(store, store.getState());
    this.tell();
  }
  private tell() { for (const [store, { fans }] of this.views) { const now = store.getState(); fans.forEach((f) => f(now, now)); } }

  /** 这一页要露面了：落下的先补上 */
  show() {
    if (this.live) return;
    this.live = true; clearTimeout(this.timer); this.held.clear();
    if (this.late) { this.late = false; this.tell(); }
  }
  hide() {
    if (!this.live) return;
    this.live = false;
    for (const store of this.views.keys()) this.held.set(store, store.getState());
  }
}

export const PageDataContext = createContext<PageData | null>(null);

const all = <S>(state: S): S => state;
export const paged = <T>(store: UseBoundStore<StoreApi<T>>): UseBoundStore<StoreApi<T>> => {
  const usePaged = <U>(selector?: (state: T) => U, same?: (a: U, b: U) => boolean): U => {
    const page = useContext(PageDataContext), api = (page ? page.of(store as Api) : store) as StoreApi<T>;
    return useStore(api, (selector ?? all) as (state: T) => U, same);
  };
  return Object.assign(usePaged, store) as UseBoundStore<StoreApi<T>>;
};
