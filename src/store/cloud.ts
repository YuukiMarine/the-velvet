import { create } from 'zustand';
import type { AuthRecord } from 'pocketbase';
import { cloudEnabled, pb, getAuthRecord } from '@/services/pocketbase';
import { hasReview, NO_REVIEW, readPendingReview, type GuardedTable, type PendingReview } from '@/services/syncState';

export type SyncStatus = 'idle' | 'syncing' | 'success' | 'error' | 'offline';

/**
 * 同步自己定不了、要问一句的事（第 38 批 gg 起只剩这三种）：
 * guard = 一下少了很多，先停住；archives = 这台和云端各有一份档案（换手机登录 / 换账号；manual = 用户自己从账号页点「只留一边」进来的）；
 * restore = 这台是空的，云端有。
 */
export type SyncAsk = { kind: 'guard'; tables: GuardedTable[] } | { kind: 'archives'; manual?: boolean } | { kind: 'restore' };

/** 刚合好的一轮，给人看一眼的小条用。by：user = 自己点的（总要回一声），auto = 自动的（有东西下来才说） */
export interface SyncNews { by: 'user' | 'auto'; up: number; down: number; kept: number; moved: boolean }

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
  /** 正在问用户的那件事（弹层开着）；null = 没有 */
  ask: SyncAsk | null;
  setAsk: (a: SyncAsk | null) => void;
  /** 「同步记录」弹层开着没有 */
  logOpen: boolean;
  setLogOpen: (b: boolean) => void;
  news: SyncNews | null;
  setNews: (n: SyncNews | null) => void;
  /** 自动同步没敢动、等用户定的事：账号页常驻提示。由同步流程维护，按账号记在本机 */
  pendingReview: PendingReview;
  setPendingReview: (r: PendingReview) => void;

  setCloudUser: (u: AuthRecord | null) => void;
  setSyncStatus: (s: SyncStatus) => void;
  setLastSyncAt: (d: Date | null) => void;
  setLastError: (e: string | null) => void;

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
  ask: null,
  setAsk: ask => set({ ask }),
  logOpen: false,
  setLogOpen: logOpen => set({ logOpen }),
  news: null,
  setNews: news => set({ news }),
  pendingReview: readPendingReview(getAuthRecord()?.id),
  setPendingReview: pendingReview => set({ pendingReview: hasReview(pendingReview) ? pendingReview : NO_REVIEW }),

  setCloudUser: cloudUser => set({ cloudUser }),
  setSyncStatus: syncStatus => set({ syncStatus }),
  setLastSyncAt: lastSyncAt => set({ lastSyncAt }),
  setLastError: lastError => set({ lastError }),

  initAuthListener: () => {
    if (!cloudEnabled || !pb) return () => {};
    return pb.authStore.onChange((_token, record) => {
      // 名单是按账号记的：换了登录的人就换一份（退出登录 = 没有）
      set({ cloudUser: record ?? null, pendingReview: readPendingReview(record?.id) });
    });
  },
}));
