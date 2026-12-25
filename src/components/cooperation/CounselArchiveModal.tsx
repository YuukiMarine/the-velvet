/**
 * 谏言归档库：浏览过往被归档的 100 字摘要
 */

import { useMemo, useState } from 'react';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { TAROT_BY_ID } from '@/constants/tarot';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AltButton } from '@/ui/dialog/parts';
import { Notice } from './PactModals';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const formatDate = (d: Date | string) => {
  const dt = typeof d === 'string' ? new Date(d) : d;
  if (isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

export function CounselArchiveModal({ isOpen, onClose }: Props) {
  const { counselArchives, confidants, deleteCounselArchive } = useAppStore(useShallow(s => ({ counselArchives: s.counselArchives, confidants: s.confidants, deleteCounselArchive: s.deleteCounselArchive })));
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const sorted = useMemo(
    () => [...counselArchives].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [counselArchives],
  );
  const confidantById = (id: string) => confidants.find(c => c.id === id);
  const remove = async () => {
    if (confirmId) await deleteCounselArchive(confirmId);
    setConfirmId(null);
  };

  return (
    <>
      <SheetModal isOpen={isOpen} onClose={onClose} title="谏言归档库">
        {sorted.length === 0 ? (
          <Notice icon="folder" title="归档库还是空的">聊完之后点「归档」，这次谈话的摘要会留在这里。</Notice>
        ) : (
          <div className="space-y-3">
            <p className="text-xs opacity-80">存了 {sorted.length} 次被你亲手存下的谈话</p>
            {sorted.map(a => {
              const mentioned = a.mentionedConfidantIds.map(confidantById).filter(Boolean);
              return (
                <div key={a.id} className="vf-group">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold opacity-80">{formatDate(a.createdAt)} · {a.messageCount} 条</span>
                    <AltButton className="vf-sm" onClick={() => setConfirmId(a.id)} aria-label={`删除 ${formatDate(a.createdAt)} 的归档`}>删除</AltButton>
                  </div>
                  {mentioned.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                      {mentioned.map(c => c && (
                        // 牌的代表色只点在小圆点上：直接当字色，深蓝底和黄底上有几张看不清
                        <span key={c.id} className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-700 dark:text-gray-200">
                          <i aria-hidden className="h-2 w-2 rounded-full" style={{ background: TAROT_BY_ID[c.arcanaId]?.accent ?? '#6366f1' }} />@{c.name}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-gray-800 dark:text-gray-100">{a.summary}</p>
                </div>
              );
            })}
          </div>
        )}
      </SheetModal>
      <ConfirmDialog
        isOpen={isOpen && !!confirmId} tone="danger" title="删除这条归档？" description="删除后不可恢复。"
        cancelText="再想想" confirmText="删除" onCancel={() => setConfirmId(null)} onConfirm={() => void remove()}
      />
    </>
  );
}
