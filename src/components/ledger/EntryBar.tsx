/**
 * EntryBar — 首屏那条录入条（第 38 批 s 从 pages/Ledger 拆出来）：一句话 + 相机键 + 「记一笔」。
 *
 * 以前「📷 拍小票」是输入框下面单独一颗虚线胶囊，占掉首屏一行；现在收进输入框右端。
 * 相机键不写 capture：带 capture 的 file input 在 iOS / 多数安卓上会直开后置相机、没有相册入口；
 * 去掉后系统弹「拍照 / 相册」，两条路都通。
 */
import { useRef } from 'react';
import { motion } from 'motion/react';
import { LkIcon } from '@/components/ledger/ui/icons';
import { P4Flower } from '@/ui/p4Kit';
import { useUiChannel } from '@/ui/useUiChannel';

export function EntryBar({ text, onText, busy, onGo, onShot, shotBusy, hint }: {
  text: string;
  onText: (t: string) => void;
  /** 正在读那句话 */
  busy: boolean;
  /** 有字 = 解析；空着 = 打开手动表单 */
  onGo: () => void;
  onShot: (file: File) => void;
  shotBusy: boolean;
  /** 读图之后要说的一句（没读出来、没配视觉模型…） */
  hint: string | null;
}) {
  const p4 = useUiChannel() === 'p4';
  const file = useRef<HTMLInputElement>(null);
  const word = busy ? '…' : '记一笔';
  return (
    <motion.section
      initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.21, type: 'spring', stiffness: 380, damping: 30 }}
      className="lk mt-5"
    >
      <div className="lk-entry">
        <div className="lk-field lk-s">
          <input
            data-plain value={text} onChange={e => onText(e.target.value)} aria-label="一句话记账" enterKeyHint="go"
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) onGo(); }}
            placeholder={shotBusy ? '正在读这张图…' : '一句话记多笔，或拍张小票'}
          />
          <button type="button" className="cam lk-s" aria-label={shotBusy ? '正在读图' : '拍小票'} disabled={shotBusy} onClick={() => file.current?.click()}>
            {shotBusy
              ? <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden className="lk-spin" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round"><path d="M12 3.5a8.5 8.5 0 1 1-8.5 8.5" /></svg>
              : <LkIcon name="camera" size={21} sw={1.9} />}
          </button>
          <input
            ref={file} type="file" accept="image/*" className="hidden" aria-hidden tabIndex={-1}
            onChange={e => {
              const f = e.target.files?.[0];
              e.target.value = ''; // 允许连拍同一张
              if (f) onShot(f);
            }}
          />
        </div>
        {p4 ? (
          <button type="button" className="lk-flower" disabled={busy} onClick={onGo}><P4Flower size={64} color="var(--ui-accent)" /><span>{word}</span></button>
        ) : (
          <button type="button" className="lk-btn lk-s pri" disabled={busy} onClick={onGo}>{word}</button>
        )}
      </div>
      {hint && <p role="status" className="lk-stage lk-fine mt-1.5 px-1">{hint}</p>}
    </motion.section>
  );
}
