/** 「一整套说法」那张弹窗在 App 里的落脚点：试穿点了「保留」以后问一次；第一次要用到才下载 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { offerVoice, useVoiceAsk } from '@/flow/voice';
import { getWornPack, onTrialEnd } from '@/themepack/runtime';

const VoiceSheet = lazy(() => import('./VoiceSheet'));

export const VoiceDock = () => {
  const on = useVoiceAsk((s) => s.ask !== null), [ever, setEver] = useState(false);
  if (on && !ever) setEver(true);
  // 换上的那一下还在收试穿条，缓一口气再问
  useEffect(() => onTrialEnd((_, kept) => { if (kept) window.setTimeout(() => void offerVoice(getWornPack()), 700); }), []);
  return ever ? <Suspense fallback={null}><VoiceSheet /></Suspense> : null;
};
