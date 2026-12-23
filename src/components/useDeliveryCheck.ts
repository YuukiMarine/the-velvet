/**
 * 「送达保障」卡的状态与动作（第 38 批 h）：常驻模式开关 + 送达体检 + 一分钟后的测试提醒。
 * 画面在 pages/settings/sections/DeliveryCard。
 * 只有安卓、且安装包里有这几个原生方法时 state 才不是 null——是 null 就整张卡不显示。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { copyTable } from '@/i18n/core';
import {
  deliveryItems, getResidentState, openSystemSettings, residentSupported, setResident,
  type DeliveryItem, type ResidentState, type SystemSettingsPage,
} from '@/utils/nativeResident';
import { scheduleDelayedTestNotification } from '@/utils/notifications';

export const DELIVERY_COPY = copyTable({
  title: '送达保障',
  lead: '这个 App 没有接厂商推送，提醒全靠手机本地的闹钟。系统把 App 清出后台时，闹钟可能跟着被撤——下面几项放行了，提醒才稳。',
  residentLabel: '常驻模式',
  residentDesc: '在通知栏留一条不响的常驻通知（显示今天的任务进度），系统清后台时不容易把提醒一起清掉。会多耗一点电；嫌它占地方，可以在系统里只关掉「常驻模式」这一类通知，效果还在。',
  residentRevived: '它刚才被系统停掉了，已经重新拉起。老是这样的话，把下面几项放行。',
  residentRefused: '开关开着，但系统没让它起来（多半是后台限制）。先把下面的「电池优化」放行，回来再开一次。',
  checkTitle: '送达体检',
  testLabel: '一分钟后发一条测试提醒',
  testArmed: '排好了。现在把 App 划掉（或者锁屏放一分钟）：到点收到了，说明划掉后提醒也送得到；没收到就是系统在拦，照上面几项放行后再试一次。',
  testFailed: '没排上——先把通知权限打开。',
} as const);

export function useDeliveryCheck() {
  const supported = residentSupported();
  const [state, setState] = useState<ResidentState | null>(null);
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState<'idle' | 'armed' | 'failed'>('idle');
  /** 开着却没在跑时的交代：revived = 这次进设置页补起来了；refused = 系统不让起 */
  const [hiccup, setHiccup] = useState<'none' | 'revived' | 'refused'>('none');
  const alive = useRef(true);
  // 进来时要重新置真：开发环境的严格模式会「挂上 → 卸掉 → 再挂上」，只在卸载时置假的话第二次挂上就永远是假
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const refresh = useCallback(async () => {
    if (!supported) return;
    let st = await getResidentState();
    // 开着但没在跑（被系统停过）：人在设置页 = App 在前台，这时候可以重新拉起
    if (st && st.enabled && !st.running) {
      const again = await setResident(true);
      if (again) {
        st = again;
        if (alive.current) setHiccup(again.running ? 'revived' : 'refused');
      }
    }
    if (alive.current) setState(st);
  }, [supported]);

  useEffect(() => {
    void refresh();
    // 从系统设置回来：重新查一遍（放行了的那一项要立刻变绿）
    const onVis = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refresh]);

  const toggleResident = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    setHiccup('none');
    // 先按用户点的画，原生回来再对一次（失败就查一遍真实状态）
    setState(s => (s ? { ...s, enabled: on, running: on } : s));
    const st = (await setResident(on)) ?? (await getResidentState());
    if (!alive.current) return;
    setState(st);
    // 原生是等服务落定后才回话的：开着却没在跑 = 系统没让它起来，照实说
    if (st && st.enabled && !st.running) setHiccup('refused');
    setBusy(false);
  };

  const open = async (page: SystemSettingsPage) => { await openSystemSettings(page); };

  const armTest = async () => {
    const ok = await scheduleDelayedTestNotification(60);
    if (alive.current) setTest(ok ? 'armed' : 'failed');
  };

  const items: DeliveryItem[] = state ? deliveryItems(state) : [];
  const problems = items.filter(i => i.ok === false).length;
  return { supported: supported && !!state, state, items, problems, busy, test, hiccup, toggleResident, open, armTest };
}
