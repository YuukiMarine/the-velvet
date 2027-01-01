/** 首页这会儿没别的事：没有弹窗、解锁画面、更新提示，也没在试炼。自己冒出来的那几样（添加到桌面、这一版多了什么）都先问它 */
import { useAppStore } from '@/store';
import { overlayOpenCount } from '@/ui/overlayPause';
import { trialGuarding } from '@/utils/trialRun';

export function calm(): boolean {
  const s = useAppStore.getState();
  return document.visibilityState === 'visible'
    && !s.modalBlocker && !s.levelUpNotification && !s.achievementNotification && !s.skillNotification
    && overlayOpenCount() === 0 && !document.querySelector('[aria-modal="true"], [data-pwa-toast], [data-coach-open]')
    && !trialGuarding();
}
