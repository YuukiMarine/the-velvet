/**
 * 每天第一次看首页时的逆流扣减（第 38 批 u：三张首页各抄了一份，收成一处）。
 *
 * 先后有讲究，四步都等前一步：
 *   ① 等云端追平（utils/bootGate）：登录着、网又慢的时候，别的设备昨天记的那几笔可能还没落库——在旧数据上扣，会把刚记过的那项也扣掉。
 *      扣点不急，等到追平真的走完（第 39 批，以前只等开机闸那 1.5～3 秒）；等的时候有云端数据落了库，先把它读进来；
 *   ② 没打开 App 时做的收进来（通知栏里写的、桌面上勾的，见 utils/outside）、没走完的试炼接回来该收的收掉：昨晚 23:50 写的那句、勾的那件、开的那一场都记在昨天，算昨天的增长；
 *   ③ 人还在一场（或一轮）里：这一趟不扣也不弹——正守着「温柔」，首页照样弹一张「温柔 −1」就太不会看场合了。
 *      等它完了再来（guarding 变回 false 时重跑）；
 *   ④ 真的扣（store.applyCountercurrentDecay）。
 *
 * 首页常驻以后（transition/PageSwitcher.tsx），「看首页」= 首页上屏，不是挂载：收在后面的时候不扣也不弹；过了零点还停在首页上，也会再走一趟。
 * 扣了一定说一声：扣完时人已经离开首页的，记着，下次回来再弹（第 39 批）——以前就这么静悄悄地扣掉了。
 */
import { useEffect, useRef } from 'react';
import { useAppStore } from '@/store';
import { copyTable } from '@/i18n/core';
import { bootGate, catchUpSettled } from '@/utils/bootGate';
import { isNative } from '@/utils/native';
import { isGuarding, trialDayKey } from '@/utils/trial';
import { hydrateTrial, trialGuarding, useTrialStore } from '@/utils/trialRun';
import type { AttributeId } from '@/types';
import { usePageLive } from '@/ui/pageLive';
/** 扣完弹的那张卡上的话（三张首页共用一句） */
export const DECAYED_NOTE = copyTable('以下属性连续3日无增长，已各扣减 1 点');

/** 等追平最多等这么久（断网时追平根本不会开始，不用等） */
const CATCH_UP_WAIT_MS = 20_000;

let inflight: Promise<AttributeId[]> | null = null;
/** 扣了、但还没告诉过用户的 */
let untold: AttributeId[] = [];

/** 走一趟（同时只有一趟）。返回这一趟真的扣了哪几项 */
export function runDailyDecay(): Promise<AttributeId[]> {
  inflight ??= (async () => {
    if (await bootGate()) await useAppStore.getState().loadData();
    await catchUpSettled(CATCH_UP_WAIT_MS);
    if (isNative()) await (await import('@/utils/outside')).outsideSettled();
    await hydrateTrial();
    return trialGuarding() ? [] : useAppStore.getState().applyCountercurrentDecay();
  })().catch((e) => {
    console.warn('[velvet] 逆流这一趟没走完，下次进首页再来', e);
    return [];
  }).finally(() => { inflight = null; });
  return inflight;
}

/** 今天的逆流还扣着这一项（没被退回去、也不是昨天的事） */
function stillDocked(id: AttributeId): boolean {
  const today = trialDayKey(Date.now());
  return useAppStore.getState().activities.some((a) => a.category === 'countercurrent' && (a.pointsAwarded?.[id] ?? 0) < 0 && trialDayKey(a.date) === today);
}

export function useDailyDecay(onDecayed: (ids: AttributeId[]) => void): void {
  const enabled = useAppStore((s) => s.settings.countercurrentEnabled);
  const guarding = useTrialStore((s) => isGuarding(s.run));
  const live = usePageLive(), day = trialDayKey(Date.now());
  const tell = useRef(onDecayed);
  tell.current = onDecayed;
  useEffect(() => {
    if (!enabled || guarding || !live) return;
    let alive = true;
    void runDailyDecay().then((ids) => {
      untold = [...new Set([...untold, ...ids])];
      if (!alive || !untold.length) return;
      const now = untold.filter(stillDocked);
      untold = [];
      if (now.length) tell.current(now);
    });
    return () => { alive = false; };
  }, [enabled, guarding, live, day]);
}
