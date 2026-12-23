/**
 * 同步在界面上的落脚点（第 38 批 gg），挂在 App 顶层：
 *   · 平时只有顶上一条小字：「合好了：上去 3 条，下来 2 条　看看」；自动的那种，有东西下来才说；
 *   · 真要问用户的三件事（一下少了很多 / 两份档案 / 这台是空的）和「同步记录」是面板，用到才下载（SyncSheets）。
 */
import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { LkToastHost, hideLkToast, showLkToast } from '@/components/ledger/ui/toast';
import { useCloudStore, type SyncNews } from '@/store/cloud';
import { trialGuarding } from '@/utils/trialRun';

const SyncSheets = lazy(() => import('./SyncSheets'));

/** 合了多久还没好才说「正在合」：一般一两秒的事，闪一下反而烦 */
const SLOW_MS = 900;

function newsText(n: SyncNews): string {
  const count = [n.up && `上去 ${n.up} 条`, n.down && `下来 ${n.down} 条`].filter(Boolean).join('，');
  const head = n.by === 'auto' ? (n.down ? `从云端下来 ${n.down} 条` : '和云端合好了') : count ? `合好了：${count}` : n.moved || n.kept ? '和云端合好了' : '两边已经一样了';
  return n.kept ? `${head}\n有 ${n.kept} 条两边都改过，先用了新的` : head;
}

export function SyncHost() {
  const news = useCloudStore(s => s.news);
  const syncing = useCloudStore(s => s.syncStatus === 'syncing');
  const wanted = useCloudStore(s => !!s.ask || s.logOpen);
  const [used, setUsed] = useState(false);
  if (wanted && !used) setUsed(true);

  // 登录、大档案头一次拉下来要好几秒：说一声在做什么（退到后台的那轮不用说）
  const slow = useRef(0);
  useEffect(() => {
    if (!syncing) { if (slow.current) hideLkToast(slow.current); slow.current = 0; return; }
    const t = setTimeout(() => {
      if (document.visibilityState === 'visible') slow.current = showLkToast({ text: '正在和云端合…', icon: 'cloud', ms: 120_000 });
    }, SLOW_MS);
    return () => clearTimeout(t);
  }, [syncing]);

  useEffect(() => {
    if (!news) return;
    const cloud = useCloudStore.getState();
    cloud.setNews(null);
    // 试炼进行中不打扰：自动合好的那种不说，记录里都有
    if (news.by === 'auto' && trialGuarding()) return;
    const more = news.up || news.down || news.kept;
    showLkToast({ text: newsText(news), icon: 'okc', action: more ? { label: '看看', run: () => cloud.setLogOpen(true) } : undefined });
  }, [news]);

  return (
    <>
      <LkToastHost />
      {used && <Suspense fallback={null}><SyncSheets /></Suspense>}
    </>
  );
}
