/** 记录、任务、记账三张表单在 App 里的落脚点：第一次叫到才下载。自己只有几行，常驻着不占地方 */
import { lazy, Suspense, useState } from 'react';
import { useActs } from '@/flow/acts';

const ActHost = lazy(() => import('./ActHost'));

export const ActDock = () => {
  const on = useActs((s) => s.form !== null), [ever, setEver] = useState(false);
  if (on && !ever) setEver(true);
  return ever ? <Suspense fallback={null}><ActHost /></Suspense> : null;
};
