/**
 * 库里的数据被整体换过一部分之后（同步拉回来 / 在「同步记录」里换回另一份）：内存里的状态照着库重读一遍。
 */
import { useAppStore } from '@/store';

/** written = 换过哪些表；migrate = 可能是没做过迁移的老设备的数据，补跑一次（已迁移的读到标记瞬时返回） */
export async function reloadStores(written: readonly string[], opts: { migrate?: boolean } = {}): Promise<void> {
  await useAppStore.getState().initializeApp();
  // 可能有新的自定义人格：人格表「读过了」的标记作废，下次用到时重读（第 31 批）
  if (written.includes('navigatorPresets')) {
    try {
      const { invalidateNavigatorPresets, useNavigatorStore } = await import('@/store/navigator');
      invalidateNavigatorPresets();
      void useNavigatorStore.getState().loadPresets();
    } catch { /* 助手模块没加载过：下次加载自然读最新的 */ }
  }
  if (opts.migrate) {
    try {
      await useAppStore.getState().runTasksMergeMigration();
    } catch (e) {
      console.warn('[velvet-sync] pull: tasks-merge 迁移补跑失败，下次启动续跑', e);
    }
  }
  // 本地通知和桌面小组件按新的重排一遍（另一台设备上做完的待办别再提醒、小组件别停在旧数字上）。内部有合并计时，多叫不多排
  try { void useAppStore.getState().syncNotifications(); } catch { /* ignore */ }
}
