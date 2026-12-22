/**
 * 从哪一页进的试炼，收起来就回哪一页（第 38 批 v）。
 * 单独一个小文件：要从启动起就记着——试炼页是懒加载的，等它到了再听，第一次进来的那一下已经错过了。
 */
import { useAppStore } from '@/store';

let from = '';
useAppStore.subscribe((s, prev) => {
  if (s.currentPage === 'trial' && prev.currentPage !== 'trial') from = prev.currentPage;
});

/** 左上角那个 ▾、返回键：回到进来之前的那一页，钟照走 */
export function leaveTrial(): void {
  useAppStore.getState().setCurrentPage(from && from !== 'trial' ? from : 'dashboard');
}
