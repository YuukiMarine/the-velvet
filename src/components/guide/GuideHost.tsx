/** 引导那几样挂在这里（App 最外层）：要用到哪张才下载哪张。开关在 utils/guide */
import { lazy, Suspense, useEffect, useState } from 'react';
import { closeGuide, useGuide, type GuideSheet } from '@/utils/guide';

const SHEETS = {
  widgets: lazy(() => import('./WidgetSheet')), tips: lazy(() => import('./TipsSheet')), intro: lazy(() => import('./IntroSheet')), news: lazy(() => import('./NewsSheet')),
} satisfies Record<GuideSheet, unknown>;
const Coach = lazy(() => import('./Coach'));

export default function GuideHost() {
  const sheet = useGuide((s) => s.sheet), run = useGuide((s) => s.run);
  /** 关掉以后还留着，收起的动画才放得完 */
  const [last, setLast] = useState<GuideSheet | null>(sheet);
  useEffect(() => { if (sheet) setLast(sheet); }, [sheet]);
  const Sheet = last && SHEETS[last];
  return (
    <>
      {/* 各等各的：高亮那层第一次用要去下载，等它的时候弹窗得照常收起来 */}
      <Suspense fallback={null}>{Sheet && <Sheet key={last} isOpen={sheet === last} onClose={closeGuide} />}</Suspense>
      <Suspense fallback={null}>{run && <Coach key={run.id} run={run} />}</Suspense>
    </>
  );
}
export interface GuideSheetProps { isOpen: boolean; onClose: () => void }
