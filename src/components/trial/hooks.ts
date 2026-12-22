/**
 * 试炼界面用的几个小钩子（第 38 批 v）：走字的钟、屏幕常亮、没人碰就暗下去、状态栏跟着入夜。
 */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isPhoneLayout, subscribeLayoutMode } from '@/ui/layoutMode';
import { overrideBarStyle } from '@/utils/nativeBars';
import type { TrialRun } from '@/utils/trial';
import { isPaused, nextDueAt } from '@/utils/trial';
import { keepScreenOn } from '@/utils/trialNative';
import { settleIfDue, useTrialStore } from '@/utils/trialRun';

/** 现在是不是手机布局（有底栏）；开关左侧栏、转屏时跟着变 */
export const usePhoneLayout = (): boolean => useSyncExternalStore(subscribeLayoutMode, isPhoneLayout, () => true);

/** 现在几点。有钟在走才每秒走一次字，卡在整秒的边上换（数字不会忽快忽慢） */
export function useNow(run: TrialRun | null): number {
  const [now, setNow] = useState(() => Date.now());
  const ticking = !!run && !isPaused(run);
  const phase = run ? (run.startedAt + run.pausedMs) % 1000 : 0;
  useEffect(() => {
    setNow(Date.now());
    if (!ticking) return;
    let id = 0;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      // 对齐到「这一场自己的整秒」之后一点点：到点那一下不会先停在 00:01
      id = window.setTimeout(tick, 1000 - ((t - phase + 1000) % 1000) + 12);
    };
    id = window.setTimeout(tick, 1000 - ((Date.now() - phase + 1000) % 1000) + 12);
    const back = () => { if (document.visibilityState === 'visible') setNow(Date.now()); };
    document.addEventListener('visibilitychange', back);
    return () => { window.clearTimeout(id); document.removeEventListener('visibilitychange', back); };
  }, [ticking, phase]);
  return now;
}

/** 走完了（或者停到头了）就叫结算：看守的定时器在后台可能被系统拖住，画面自己也盯着 */
export function useSettleWhenDue(run: TrialRun | null, now: number): void {
  const due = !!run && now >= nextDueAt(run);
  useEffect(() => { if (due) void settleIfDue(); }, [due, run?.id]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** 每分钟醒一次：立约页上「11:25 收工」那种要跟着现在走的字 */
export function useMinute(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    let id = 0;
    const tick = () => { setNow(Date.now()); id = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 20); };
    id = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 20);
    return () => window.clearTimeout(id);
  }, [active]);
  return now;
}

type WakeLockLike = { release: () => Promise<void> };
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockLike> } };
export const wakeLockSupported = (): boolean => typeof navigator !== 'undefined' && !!(navigator as WakeLockNavigator).wakeLock;

/** 屏幕常亮：钟在走、这页在前台的时候拿着；切走会被系统收回，回来再拿。安卓壳里走原生那一路（WebView 没有 wakeLock） */
export function useWakeLock(active: boolean): void {
  const native = useTrialStore((s) => s.nativeSide);
  useEffect(() => {
    if (active && native) {
      void keepScreenOn(true);
      return () => { void keepScreenOn(false); };
    }
    if (!active || !wakeLockSupported()) return;
    let lock: WakeLockLike | null = null;
    let dead = false;
    const acquire = async () => {
      if (dead || document.visibilityState !== 'visible') return;
      try {
        const l = await (navigator as WakeLockNavigator).wakeLock!.request('screen');
        if (dead) { void l.release().catch(() => undefined); return; }
        lock = l;
      } catch { /* 省电模式 / 系统不给：就让它熄 */ }
    };
    void acquire();
    const onVisible = () => { if (document.visibilityState === 'visible') void acquire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [active, native]);
}

/** 没人碰这么久，按钮就退到暗处，只剩钟；一碰就回来（按钮一直在原地、照样按得到） */
export function useIdle(active: boolean, ms = 20_000): boolean {
  const [idle, setIdle] = useState(false);
  const timer = useRef(0);
  useEffect(() => {
    if (!active) { setIdle(false); return; }
    const poke = () => {
      setIdle(false);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setIdle(true), ms);
    };
    poke();
    window.addEventListener('pointerdown', poke, true);
    window.addEventListener('keydown', poke, true);
    window.addEventListener('pointermove', poke, { passive: true });
    return () => {
      window.clearTimeout(timer.current);
      window.removeEventListener('pointerdown', poke, true);
      window.removeEventListener('keydown', poke, true);
      window.removeEventListener('pointermove', poke);
    };
  }, [active, ms]);
  return idle;
}

/**
 * 全屏的那几屏自己有底色：状态栏图标、浏览器地址栏、苹果安全区的着色跟着换，收起来再还回去。
 * color = null 表示现在没有这一屏。
 */
export function useStageChrome(color: string | null, dark: boolean): void {
  useEffect(() => {
    if (!color) return;
    const root = document.documentElement;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const was = { meta: meta?.content, root: root.style.backgroundColor, body: document.body.style.backgroundColor };
    if (meta) meta.content = color;
    root.style.backgroundColor = color;
    document.body.style.backgroundColor = color;
    const undo = overrideBarStyle(dark);
    return () => {
      if (meta && was.meta !== undefined) meta.content = was.meta;
      root.style.backgroundColor = was.root;
      document.body.style.backgroundColor = was.body;
      undo();
    };
  }, [color, dark]);
}
