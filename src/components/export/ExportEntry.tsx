/** 「账号与数据」里的一行：导出成表格和文档 → 打开导出面板（第 38 批 ff）。面板用到才下载 */
import { Suspense, lazy, useState } from 'react';
import { LkIcon } from '@/components/ledger/ui/icons';
import '@/components/ledger/ui/ledger-ui.css';
import './export.css';

const ExportSheet = lazy(() => import('./ExportSheet'));

export function ExportEntry() {
  const [open, setOpen] = useState<boolean | null>(null);
  return (
    <div className="lk mt-3" data-testid="readable-export">
      <button type="button" className="xp-entry lk-s lk-press" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <LkIcon name="export" size={22} />
        <span className="grow"><b>导出成表格和文档</b><span className="lk-fine">挑几样打成一包，点开就能看。恢复数据还是用上面的备份</span></span>
        <LkIcon name="right" size={17} sw={2.2} />
      </button>
      {open !== null && <Suspense fallback={null}><ExportSheet isOpen={open} onClose={() => setOpen(false)} /></Suspense>}
    </div>
  );
}
