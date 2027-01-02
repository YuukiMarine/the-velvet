/** 记录、任务、记账三张表单：在哪一页都能直接弹（中间的键、小卡片的按钮、流程的一步）。第一次用到才下载 */
import { useState } from 'react';
import { LedgerSavedModal, SaveSuccessModal } from '@/components/cheer/shows';
import { EntrySheet, type EntryRequest } from '@/components/ledger/EntrySheet';
import { RecordSheet, type SavedRecord } from '@/components/records/RecordSheet';
import { TaskSheet } from '@/components/todo/TaskSheet';
import { closeForm, goPage, useActs } from '@/flow/acts';
import { useAppStore } from '@/store';
import { sym } from '@/utils/ledgerFormat';

const NO_HINT = { achievements: 0, skills: 0 };

export default function ActHost() {
  const form = useActs((s) => s.form), currency = useAppStore((s) => s.settings.currency), block = useAppStore((s) => s.setModalBlocker);
  const [saved, setSaved] = useState<SavedRecord | null>(null), [cheer, setCheer] = useState(false), [bill, setBill] = useState<string | null>(null);
  // 每开一次给一个新的请求：同一张表连开两回也要重新填
  const [entry, setEntry] = useState<{ of: typeof form; req: EntryRequest | null }>({ of: null, req: null });
  if (entry.of !== form) setEntry({ of: form, req: form === 'ledger' ? { kind: 'new' } : null });
  return (
    <>
      <RecordSheet open={form === 'record'} backdate={null} phone={null} onClose={closeForm} onSaved={(r) => { closeForm(); setSaved(r); block(true); setCheer(true); }} />
      <SaveSuccessModal isOpen={cheer} onClose={() => { setCheer(false); block(false); }} description={saved?.description ?? ''} pointsAwarded={saved?.points ?? {}} unlockHint={saved?.hint ?? NO_HINT} important={saved?.important ?? false} />
      <TaskSheet open={form === 'todo'} todoId={null} onClose={closeForm} />
      <EntrySheet request={entry.req} $={sym(currency)} onClose={closeForm} onManageAccounts={() => { closeForm(); useAppStore.getState().setLedgerJump('accounts'); goPage('ledger'); }}
        // 「再记」：表还开着接着填下一笔，不关、不放庆祝
        onDone={(r) => { if (r.more) return; closeForm(); if (r.kind === 'create') setBill(r.summary); }} />
      <LedgerSavedModal isOpen={bill !== null} onClose={() => setBill(null)} title={bill ?? ''} />
    </>
  );
}
