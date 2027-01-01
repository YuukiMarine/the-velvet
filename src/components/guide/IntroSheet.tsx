/** 设置里再看一遍的「软件简介」：和第一次打开时是同一份四页 */
import { useEffect, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { useAppStore } from '@/store';
import { SheetActions } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { INTRO, IntroPages } from './IntroPages';
import type { GuideSheetProps } from './GuideHost';

export default function IntroSheet({ isOpen, onClose }: GuideSheetProps) {
  const channel = useUiChannel(), names = useAppStore((s) => s.settings.attributeNames), [at, setAt] = useState(0), last = at === INTRO.length - 1;
  useEffect(() => { if (isOpen) setAt(0); }, [isOpen]);
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="软件简介" ghost="ABOUT" footer={<SheetActions ok={last ? '看完了' : '下一页'} onOk={() => { if (last) onClose(); else setAt(at + 1); }} />}>
      <IntroPages look={channel === 'neutral' ? 'p0' : channel} names={names} at={at} onAt={setAt} />
    </SheetModal>
  );
}
