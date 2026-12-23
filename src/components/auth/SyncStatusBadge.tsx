/**
 * 右下角的同步小条，停在加号键上面：同步中一直在；成了停 2.8 秒自己走；
 * 没成的话 5 秒后缩成一枚小叹号留着（不占地方，也不会让人以为已经同步了），等下一次同步。
 * 账号页自己写着同步到哪一步（云端那格存档、「同步」那张卡），在那一页就不再冒出来盖住内容。
 */
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { copyTable, copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import { useCloudStore, type SyncStatus } from '@/store/cloud';
import { Mark } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import './syncBadge.css';

const WORDS = copyTable({
  syncing: { pull: '拉取中…', push: '上传中…', any: '同步中…' },
  success: { pull: '已从云端拉取', push: '已同步到云端', any: '已同步到云端' },
  error: { pull: '同步失败', push: '同步失败', any: '同步失败' },
});

export const SyncStatusBadge = () => {
  const channel = useUiChannel();
  const inside = useCloudStore((s) => s.cloudEnabled && !!s.cloudUser), status = useCloudStore((s) => s.syncStatus), way = useCloudStore((s) => s.lastSyncDirection), error = useCloudStore((s) => s.lastError);
  const home = useAppStore((s) => s.currentPage === 'account');
  /** 这一种状态已经亮够了 */
  const [seen, setSeen] = useState<SyncStatus | null>(null);
  useEffect(() => {
    setSeen(null);
    if (status !== 'success' && status !== 'error') return;
    const timer = setTimeout(() => setSeen(status), status === 'success' ? 2800 : 5000);
    return () => clearTimeout(timer);
  }, [status]);

  const now = inside && !home && (status === 'syncing' || status === 'error' || (status === 'success' && seen !== 'success')) ? status : null;
  return (
    <AnimatePresence mode="wait">
      {now && (
        <motion.div
          key={now} role="status" data-tone={now} data-small={(now === 'error' && seen === 'error') || undefined} title={now === 'error' ? error ?? undefined : undefined}
          className={`syb syb-p${channel === 'neutral' ? 0 : channel.slice(1)} pointer-events-none fixed bottom-[calc(10.5rem+var(--trial-strip-h,0px))] right-4 z-[80] wide:bottom-[calc(6.5rem+var(--trial-float-h,0px))]`}
          initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }} transition={{ duration: 0.18 }}
        >
          {now === 'syncing' ? <i aria-hidden /> : <Mark name={now === 'success' ? 'tick' : 'warn'} size={15} />}
          <span>{copyText(WORDS[now][way ?? 'any'])}</span>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
