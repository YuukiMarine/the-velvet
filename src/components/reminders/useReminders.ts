/**
 * 「提醒能不能准时到」那张卡的状态和动作（第 38 批 ii，只有安卓有）。新旧两版设置页共用，长相在 ReminderCard。
 * st 是 null = 不是安卓 / 安装包里还没有这几个方法：整张卡不出现。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { showLkToast } from '@/components/ledger/ui/toast';
import {
  gatesOf, getResidentState, openSystemSettings, readAutostartDone, setResident, setWatch, verdictOf, writeAutostartDone,
  type GateId, type ResidentState, type SystemSettingsPage,
} from '@/utils/nativeResident';
import { getNotifPermission, scheduleDelayedTestNotification } from '@/utils/notifications';

/** 「一分钟后发一条试试」：没试过 / 排好了在等 / 到点了，该看见了 / 没排上 */
export type TrialNotice = 'idle' | 'armed' | 'fired' | 'failed';
const TEST_SEC = 60;

/** remindersOn = 每日提醒开着没有：没开就只剩两个开关，不说「还差哪一步」；askPermission = 弹系统那个「允许通知」 */
export function useReminders(remindersOn: boolean, askPermission: () => Promise<void>) {
  const [st, setSt] = useState<ResidentState | null>(null);
  const [done, setDone] = useState<number | null>(readAutostartDone);
  const [busy, setBusy] = useState(false);
  const [steps, setSteps] = useState(false);
  /** 常驻开着却没在跑：这次进来已经补起来了 / 系统不让起 */
  const [slip, setSlip] = useState<'none' | 'revived' | 'refused'>('none');
  const [testAt, setTestAt] = useState<number | null>(null);
  const [test, setTest] = useState<TrialNotice>('idle');
  const alive = useRef(true);
  // 进来时要重新置真：开发环境的严格模式会「挂上 → 卸掉 → 再挂上」，只在卸载时置假的话第二次挂上就永远是假
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const refresh = useCallback(async () => {
    let s = await getResidentState();
    // 人在设置页 = App 在前台，这时候可以重新拉起
    if (s?.enabled && !s.running) {
      const again = await setResident(true);
      if (again) {
        s = again;
        if (alive.current) setSlip(again.running ? 'revived' : 'refused');
      }
    }
    if (alive.current) setSt(s);
  }, []);

  // 从系统设置回来重新查一遍：放行了的那一样要当场变样
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [refresh]);
  useEffect(() => { void refresh(); }, [refresh, remindersOn]);

  // 到点了：App 在后台时计时会被拖慢，回到前台再对一次
  useEffect(() => {
    if (testAt === null) return;
    const due = () => { if (Date.now() >= testAt) { setTest('fired'); setTestAt(null); } };
    const id = window.setInterval(due, 1000);
    document.addEventListener('visibilitychange', due);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', due); };
  }, [testAt]);

  /** 先按手指点的画，原生回来再对一次；失败就查一遍真实状态 */
  const flip = async (guess: (s: ResidentState) => ResidentState, ask: () => Promise<ResidentState | null>) => {
    if (busy) return;
    setBusy(true);
    setSlip('none');
    setSt(s => s && guess(s));
    const s = (await ask()) ?? (await getResidentState());
    if (!alive.current) return;
    setSt(s);
    // 原生是等服务落定后才回话的：开着却没在跑 = 系统没让它起来
    if (s?.enabled && !s.running) setSlip('refused');
    setBusy(false);
  };
  const toggleWatch = (on: boolean) => flip(s => ({ ...s, watch: s.watch && { ...s.watch, on } }), () => setWatch(on));
  const toggleResident = (on: boolean) => flip(s => ({ ...s, enabled: on, running: on, swiped: false }), () => setResident(on));

  // @copy
  const open = async (page: SystemSettingsPage) => {
    if (!(await openSystemSettings(page))) showLkToast({ text: '没打开。去系统设置的「应用」里找', icon: 'info' });
  };
  const go = async (gate: GateId) => {
    if (gate === 'autostart') { setSteps(true); return; }
    // 还没问过的先弹系统那个「允许通知」；问过又拒了的只能去设置里开
    if (gate === 'notifications' && (await getNotifPermission()) === 'prompt') {
      await askPermission();
      await refresh();
      return;
    }
    await open(gate);
  };
  const markDone = (ok: boolean) => {
    const v = ok ? st?.watch?.gapMs ?? 0 : null;
    writeAutostartDone(v);
    setDone(v);
    setSteps(false);
  };
  const tryOne = async () => {
    const ok = await scheduleDelayedTestNotification(TEST_SEC);
    if (!alive.current) return;
    setTest(ok ? 'armed' : 'failed');
    setTestAt(ok ? Date.now() + TEST_SEC * 1000 + 3000 : null);
  };

  const verdict = st && remindersOn ? verdictOf(st, done) : null;
  const gates = st ? gatesOf(st, done) : [];

  /**
   * 这张卡摆在页面哪儿：进来时有事要办就顶在最前面，都好了就排在提醒后面。这一趟里不挪位置，办完一步卡片不会从手底下跑掉。
   * 在这一页刚把每日提醒打开的，接在「每日提醒」下面——插到它上头，会把手指底下的开关顶下去。
   */
  const [place, setPlace] = useState<'top' | 'next' | 'end' | null>(null);
  const waited = useRef(false); // 每日提醒还没开着
  const tone = verdict?.tone ?? null;
  useEffect(() => {
    if (!st) return;
    const late = waited.current;
    waited.current = !tone;
    if (!tone) setPlace('end');
    else setPlace(p => (p && !late ? p : tone === 'ok' ? 'end' : late ? 'next' : 'top'));
  }, [st, tone]);

  return {
    st, done, verdict, gates, busy, slip, test, steps, place,
    toggleWatch, toggleResident, open, go, tryOne, markDone, setSteps,
  };
}
export type Reminders = ReturnType<typeof useReminders>;
