/**
 * 每天第一次看首页时的逆流扣减（第 38 批 u：三张首页各抄了一份，收成一处）。
 *
 * 先后有讲究，四步都等前一步：
 *   ① 开机闸（utils/bootGate）：登录着、网又慢的时候，别的设备昨天记的那几笔可能还没落库——在旧数据上扣，会把刚记过的那项也扣掉。
 *      等的时候有云端数据落了库，先把它读进来；
 *   ② 没打开 App 时做的收进来（通知栏里写的、桌面上勾的，见 utils/outside）、没走完的试炼接回来该收的收掉：昨晚 23:50 写的那句、勾的那件、开的那一场都记在昨天，算昨天的增长；
 *   ③ 人还在一场（或一轮）里：这一趟不扣也不弹——正守着「温柔」，首页照样弹一张「温柔被侵蚀」就太不会看场合了。
 *      等它完了再来（guarding 变回 false 时重跑）；
 *   ④ 真的扣（store.applyCountercurrentDecay）。
 */
import { useEffect, useRef } from 'react';
import { useAppStore } from '@/store';
import { bootGate } from '@/utils/bootGate';
import { isNative } from '@/utils/native';
import { isGuarding } from '@/utils/trial';
import { hydrateTrial, trialGuarding, useTrialStore } from '@/utils/trialRun';
import type { AttributeId } from '@/types';

let inflight: Promise<AttributeId[]> | null = null;

/** 走一趟（同时只有一趟）。返回这一趟真的扣了哪几项 */
export function runDailyDecay(): Promise<AttributeId[]> {
  inflight ??= (async () => {
    if (await bootGate()) await useAppStore.getState().loadData();
    if (isNative()) await (await import('@/utils/outside')).outsideSettled();
    await hydrateTrial();
    return trialGuarding() ? [] : useAppStore.getState().applyCountercurrentDecay();
  })().catch((e) => {
    console.warn('[velvet] 逆流这一趟没走完，下次进首页再来', e);
    return [];
  }).finally(() => { inflight = null; });
  return inflight;
}

export function useDailyDecay(onDecayed: (ids: AttributeId[]) => void): void {
  const enabled = useAppStore((s) => s.settings.countercurrentEnabled);
  const guarding = useTrialStore((s) => isGuarding(s.run));
  const tell = useRef(onDecayed);
  tell.current = onDecayed;
  useEffect(() => {
    if (!enabled || guarding) return;
    let alive = true;
    void runDailyDecay().then((ids) => { if (alive && ids.length > 0) tell.current(ids); });
    return () => { alive = false; };
  }, [enabled, guarding]);
}
