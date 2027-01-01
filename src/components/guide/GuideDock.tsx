/**
 * 引导那几样在 App 里的落脚点（第 48 批 c），开屏放完才挂：数着上手四件事、更新后弹一次「这一版多了什么」，
 * 叫到哪张再去下载哪张。自己只有几行，常驻着不占地方。
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { LkToastHost } from '@/components/ledger/ui/toast';
import { calm } from '@/components/install/calm';
import { useAppStore } from '@/store';
import { openGuide, useGuide } from '@/utils/guide';
import { markNewsSeen, newsDue } from '@/utils/news';
import { watchStarter } from '@/utils/starter';

const GuideHost = lazy(() => import('./GuideHost'));

export const GuideDock = () => {
  const on = useGuide((s) => !!s.sheet || !!s.run), home = useAppStore((s) => s.currentPage === 'dashboard'), [ever, setEver] = useState(false);
  if (on && !ever) setEver(true);
  useEffect(() => watchStarter(), []);
  // 首页安静下来再说：回归面板、逆流、塔罗这些先走
  useEffect(() => {
    if (!home || !newsDue()) return;
    let t = window.setTimeout(function look() { if (!newsDue()) return; if (!calm()) { t = window.setTimeout(look, 1500); return; } markNewsSeen(); openGuide('news'); }, 1800);
    return () => window.clearTimeout(t);
  }, [home]);
  return <>{ever && <Suspense fallback={null}><GuideHost /></Suspense>}<LkToastHost /></>;
};
