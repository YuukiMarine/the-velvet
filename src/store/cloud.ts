import { create } from 'zustand';
import type { AuthRecord } from 'pocketbase';
import { cloudEnabled, pb, getAuthRecord } from '@/services/pocketbase';
import type { SyncDiff } from '@/services/sync';
import { NO_REVIEW, readPendingReview, type PendingReview } from '@/services/syncState';

export type SyncStatus = 'idle' | 'syncing' | 'success' | 'error' | 'offline';

interface CloudState {
  /** 是否配置了云端后端地址（.env.local 中的 VITE_PB_URL） */
  cloudEnabled: boolean;
  /** 当前登录的云端用户，null = 未登录 */
  cloudUser: AuthRecord | null;
  /** 最近一次同步的状态 */
  syncStatus: SyncStatus;
  /** 最近一次同步完成的时间，null = 从未同步 */
  lastSyncAt: Date | null;
  /** 最近一次同步 / 登录 / 其他云操作的错误信息 */
  lastError: string | null;
  /** 是否存在未解决的本地/云端冲突（登录后发现两边都有数据时置为 true） */
  conflictPending: boolean;
  /** 最近一次同步的方向（用于 UI 反馈） */
  lastSyncDirection: 'push' | 'pull' | null;
  /** 待确认的「条目差异」提示：同步会让某一边的表少掉一大截（或本机没有档案而云端有）时，由同步流程置上 */
  diffWarning: SyncDiff | null;
  /** 「和云端对一对」弹层是否打开（第 3 轮）；mergeHint = 同步时发现两边都改过、自动合不了的表，弹层顶上提一句 */
  mergeOpen: boolean;
  mergeHint: string[] | null;
  setMergeOpen: (b: boolean) => void;
  openMerge: (hint: string[] | null) => void;
  /** 自动同步没敢动、等用户定夺的表（两边都改过 / 会少掉一大截）：账号页常驻提示。由同步流程维护，按账号记在本机 */
  pendingReview: PendingReview;
  setPendingReview: (r: PendingReview) => void;

  setCloudUser: (u: AuthRecord | null) => void;
  setSyncStatus: (s: SyncStatus) => void;
  setLastSyncAt: (d: Date | null) => void;
  setLastError: (e: string | null) => void;
  setConflictPending: (b: boolean) => void;
  setLastSyncDirection: (d: 'push' | 'pull' | null) => void;
  setDiffWarning: (d: SyncDiff | null) => void;

  /**
   * 订阅 PocketBase authStore 变化，自动同步到本 store
   * 应用启动时调用一次即可。返回取消订阅函数。
   */
  initAuthListener: () => () => void;
}

export const useCloudStore = create<CloudState>(set => ({
  cloudEnabled,
  cloudUser: getAuthRecord(),
  syncStatus: 'idle',
  lastSyncAt: null,
  lastError: null,
  conflictPending: false,
  lastSyncDirection: null,
  diffWarning: null,
  mergeOpen: false,
  mergeHint: null,
  setMergeOpen: mergeOpen => set(mergeOpen ? { mergeOpen } : { mergeOpen, mergeHint: null }),
  openMerge: mergeHint => set({ mergeOpen: true, mergeHint }),
  pendingReview: readPendingReview(getAuthRecord()?.id),
  setPendingReview: pendingReview => set({ pendingReview: pendingReview.both.length || pendingReview.guarded.length ? pendingReview : NO_REVIEW }),

  setCloudUser: cloudUser => set({ cloudUser }),
  setSyncStatus: syncStatus => set({ syncStatus }),
  setLastSyncAt: lastSyncAt => set({ lastSyncAt }),
  setLastError: lastError => set({ lastError }),
  setConflictPending: conflictPending => set({ conflictPending }),
  setLastSyncDirection: lastSyncDirection => set({ lastSyncDirection }),
  setDiffWarning: diffWarning => set({ diffWarning }),

  initAuthListener: () => {
    if (!cloudEnabled || !pb) return () => {};
    return pb.authStore.onChange((_token, record) => {
      // 名单是按账号记的：换了登录的人就换一份（退出登录 = 没有）
      set({ cloudUser: record ?? null, pendingReview: readPendingReview(record?.id) });
    });
  },
}));
