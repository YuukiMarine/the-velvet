/** 设置最底下的「小窍门」：一条一件事，点了就跳过去、把那一块亮出来。内容在 tips.ts */
import { SheetModal } from '@/components/SheetModal';
import { copyText } from '@/i18n/core';
import { TIPS } from './tips';
import type { GuideSheetProps } from './GuideHost';
import './guide.css';

export default function TipsSheet({ isOpen, onClose }: GuideSheetProps) {
  const list = TIPS.filter((t) => !t.when || t.when());
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="小窍门" ghost="TIPS">
      <ol className="gt">
        {list.map((t, i) => (
          <li key={t.id}>
            <button type="button" data-tip={t.id} onClick={t.run}>
              <b aria-hidden>{i + 1}</b>
              <span><strong>{copyText(t.title)}</strong><small>{copyText(t.what)}</small></span>
              <svg aria-hidden viewBox="0 0 9 14"><path d="M1.500 1.500 7.500 7l-6 5.500" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
            </button>
          </li>
        ))}
      </ol>
    </SheetModal>
  );
}
