/**
 * 「自适应」现在摸到哪了（第 38 批 p）：设置里「性格」那一行下面的几行读数 + 「重新摸索」。
 * 新旧两套设置页各用各的皮，数据和文案共用这一个钩子。账在本机（navigatorPace），这里只读、只清。
 */
import { useCallback, useState } from 'react';
import { loadPace, paceReadout, resetPace, type PaceReadout } from '@/utils/navigatorPace';

const readNow = (): PaceReadout => paceReadout(loadPace(), Date.now());

export function usePaceReadout(): { readout: PaceReadout; reset: () => void; resetDone: boolean } {
  const [readout, setReadout] = useState<PaceReadout>(readNow);
  const [resetDone, setResetDone] = useState(false);
  const reset = useCallback(() => {
    resetPace();
    setReadout(readNow());
    setResetDone(true);
  }, []);
  return { readout, reset, resetDone };
}
