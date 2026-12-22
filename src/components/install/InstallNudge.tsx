/**
 * 「添加到桌面」的主动提醒（第 39 批 g）：只在浏览器里开着的网页版上挂（App.tsx），App 和从桌面打开的都没有。
 *
 * 首页安静下来才出一张小卡：开屏后至少 6 秒（首开帧率采样要安静，回归面板、逆流、塔罗这些也先走），
 * 没有弹窗、没在试炼、没有「有新版本」。最多提三次，隔 3 天、14 天（utils/installPrompt）；
 * 这次才建的档不提——欢迎页上刚说过。步骤抽屉也挂在这里，设置里那一行打开的是同一个。
 */
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence } from 'motion/react';
import { useAppStore } from '@/store';
import { overlayOpenCount } from '@/ui/overlayPause';
import { trialGuarding } from '@/utils/trialRun';
import {
  closeInstallSheet, fireInstallPrompt, inAppName, inBrowserTab, installWay, noteNudged, nudgeable, nudgeDue, openInstallSheet, readNudge, useInstall,
  type InstallWay,
} from '@/utils/installPrompt';
import { nudgeCopy } from './installGuide';
import type { InstallCardProps } from './InstallCard';

const FIRST_WAIT = 6000;
const RETRY = 4000;
const JUST_CREATED = 30 * 60_000;

/** 首页这会儿没别的事 */
function calm(): boolean {
  const s = useAppStore.getState();
  return document.visibilityState === 'visible'
    && !s.modalBlocker && !s.levelUpNotification && !s.achievementNotification && !s.skillNotification
    && overlayOpenCount() === 0 && !document.querySelector('[aria-modal="true"], [data-pwa-toast]')
    && !trialGuarding();
}

export function InstallNudge() {
  const onHome = useAppStore(s => s.currentPage === 'dashboard');
  const createdAt = useAppStore(s => s.user?.createdAt);
  const canPrompt = useInstall(s => s.canPrompt);
  const sheet = useInstall(s => s.sheet);
  const [phase, setPhase] = useState<'waiting' | 'up' | 'done'>('waiting');
  /** 亮出来那一刻定下：之后安装事件来了、用掉了，卡上的字不跟着变 */
  const [way, setWay] = useState<InstallWay>('desktop-other');
  const mountedAt = useRef(performance.now());
  // 小卡和抽屉用到才取。不走 React.lazy：离线或刚换了版本时分包取不到，lazy 会把整个页面带进错误屏，这里取不到就当没这回事
  const [Card, setCard] = useState<ComponentType<InstallCardProps> | null>(null);
  const [Sheet, setSheet] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (sheet && !Sheet) void import('./InstallSheet').then(m => setSheet(() => m.InstallSheet), closeInstallSheet);
  }, [sheet, Sheet]);

  useEffect(() => {
    if (phase !== 'waiting' || !onHome || !inBrowserTab()) return;
    const w = installWay(canPrompt);
    if (!nudgeable(w) || !nudgeDue(readNudge(), Date.now())) return;
    if (createdAt && Date.now() - new Date(createdAt).getTime() < JUST_CREATED) return;
    let timer = 0;
    let alive = true;
    const tick = async () => {
      try {
        const m = await import('./InstallCard');
        if (!alive) return;
        if (!calm()) { timer = window.setTimeout(tick, RETRY); return; }
        setCard(() => m.InstallCard);
        noteNudged();
        setWay(w);
        setPhase('up');
      } catch { /* 取不到：这次不提 */ }
    };
    timer = window.setTimeout(tick, Math.max(RETRY, FIRST_WAIT - (performance.now() - mountedAt.current)));
    return () => { alive = false; window.clearTimeout(timer); };
  }, [phase, onHome, canPrompt, createdAt]);

  // 从浏览器自己的菜单装好了（安装事件没了）：卡也收掉
  useEffect(() => { if (phase === 'up' && way === 'prompt' && !canPrompt) setPhase('done'); }, [phase, way, canPrompt]);

  const act = async () => {
    setPhase('done');
    if (way === 'prompt' && (await fireInstallPrompt()) !== 'gone') return;
    openInstallSheet('nudge');
  };

  const copy = nudgeCopy(way, inAppName(), navigator.maxTouchPoints > 0);
  return createPortal(
    <>
      <AnimatePresence>
        {Card && phase === 'up' && onHome && !sheet && <Card key="nudge" {...copy} onAction={() => void act()} onClose={() => setPhase('done')} />}
      </AnimatePresence>
      {Sheet && <Sheet />}
    </>,
    document.body,
  );
}
