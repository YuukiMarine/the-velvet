/**
 * 导出自己做的那份之前问一下：署谁的名、做法带不带（第 51 批 c）。
 *
 * 做法 = 当初怎么跟助手说的那几句。别人拿到包，照着就能接着改；可那是他自己说的话，先摆出来看清楚，再决定给不给。
 * 别人做的、内置的不走这里，原样导出。
 */
import { useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { CheckRow, Field, SheetActions } from '@/ui/dialog/parts';
import { t } from '@/i18n/core';
import type { ThemePack } from '@/themepack/contract';

export const ExportSheet = ({ pack, onClose, onExport }: { pack: ThemePack | null; onClose: () => void; onExport: (pack: ThemePack) => void }) => (
  <SheetModal isOpen={!!pack} onClose={onClose} title={t('pack.export.ask')}>
    {pack && <Ask key={pack.id + pack.version} pack={pack} onClose={onClose} onExport={onExport} />}
  </SheetModal>
);

const Ask = ({ pack, onClose, onExport }: { pack: ThemePack; onClose: () => void; onExport: (pack: ThemePack) => void }) => {
  const said = pack.making?.said ?? [], [author, setAuthor] = useState(pack.author), [withIt, setWithIt] = useState(said.length > 0);
  const go = () => {
    const { making, ...rest } = pack;
    onExport({ ...rest, author: author.trim() || pack.author, ...(making && withIt ? { making } : making?.from ? { making: { from: making.from, said: [] } } : {}) });
    onClose();
  };
  return (
    <div className="space-y-5">
      <Field label={t('pack.export.author')} hint={t('pack.export.author.hint')}>
        <input value={author} maxLength={40} onChange={(e) => setAuthor(e.target.value)} className="w-full px-3 py-2" />
      </Field>
      {said.length > 0 && (
        <div className="space-y-3">
          <CheckRow checked={withIt} onChange={setWithIt} title={t('pack.export.making')} hint={t('pack.export.making.hint')} />
          <ol className={`vf-group list-decimal space-y-1.5 pl-9 text-[14px] leading-snug text-gray-900 dark:text-white ${withIt ? '' : 'opacity-50'}`}>{said.map((s, i) => <li key={i} className="[overflow-wrap:anywhere]">{s}</li>)}</ol>
        </div>
      )}
      <SheetActions ok={t('pack.export')} onOk={go} onCancel={onClose} />
    </div>
  );
};
