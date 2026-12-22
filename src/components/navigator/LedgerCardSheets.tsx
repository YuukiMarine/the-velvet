/**
 * LedgerCardSheets — 从聊天里打开的那几张记账表（第 38 批 t）：和记账页是同一张 EntrySheet / ReceiptSheet / BatchSheet。
 *
 *   · 记一笔（快捷条 / 卡上的「编辑」「补全」）：填完只交回一张草稿，落账还是等确认卡点了「确认」；
 *   · 「在表单里改」：把要改的先填好，保存就是改完了——卡片收成「已改」，照样能撤销；
 *   · 小票 / 几笔账「逐条看」：在表里存下几笔，卡片就收成「已记 N 笔」，撤销 = 那几笔都删掉。
 * 平时不挂（聊天窗第一次用到才加载）。
 */
import { useMemo, useRef } from 'react';
import { toLocalDateKey, useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { BatchSheet, type BatchRequest } from '@/components/ledger/BatchSheet';
import { EntrySheet, type EntryRequest } from '@/components/ledger/EntrySheet';
import { ReceiptSheet, type ReceiptRequest } from '@/components/ledger/ReceiptSheet';
import { LkToastHost } from '@/components/ledger/ui/toast';
import { sym } from '@/utils/ledgerFormat';
import { logCardAction, summaryOf } from '@/utils/navigatorActions';
import { ledgerChange, ledgerEditDiff, ledgerEditReceipt, ledgerEditStorePatch, entryTitle, type EditLedgerDraft } from '@/utils/navigatorLedgerEdit';
import type { LedgerDraft } from '@/utils/navigatorLedger';
import { bulkReceipt, savedTotalText, type LedgerBatchDraft, type ReceiptDraft } from '@/utils/navigatorReceipt';
import type { NavigatorDraft, UndoSpec } from '@/utils/navigatorRegistry';
import type { LedgerEntry } from '@/types';

/** 开哪张表、给哪张卡开的；没有 id = 快捷条「记一笔」，填完另开一张卡。每次都传一个新对象 */
export type LedgerSheetJob =
  | { kind: 'ledger'; id?: string; draft?: LedgerDraft }
  | { kind: 'editLedger'; id: string; draft: EditLedgerDraft }
  | { kind: 'receipt'; id: string; draft: ReceiptDraft }
  | { kind: 'ledgerBatch'; id: string; draft: LedgerBatchDraft };

export default function LedgerCardSheets({ job, onClose }: { job: LedgerSheetJob | null; onClose: () => void }) {
  const $ = sym(useAppStore(s => s.settings.currency));

  // 开表那一刻的样子：改完要和它比出「改了哪几项」，日志里的摘要也得在动手之前取
  const at = useMemo(() => {
    const st = useAppStore.getState();
    let entry: EntryRequest | null = null;
    let receipt: ReceiptRequest | null = null;
    let batch: BatchRequest | null = null;
    let was: LedgerEntry | undefined;
    if (job?.kind === 'ledger') entry = job.draft ? { kind: 'card', of: job.draft } : { kind: 'new' };
    if (job?.kind === 'editLedger') {
      was = st.ledgerEntries.find(e => e.id === job.draft.entryId);
      if (was) entry = { kind: 'edit', entry: { ...was, ...ledgerEditStorePatch(was, ledgerEditDiff(was, job.draft.patch)) } };
    }
    if (job?.kind === 'receipt') {
      const { shotId } = job.draft;
      receipt = { receipt: job.draft.receipt, how: job.draft.how, image: useNavigatorStore.getState().messages.find(m => m.id === shotId)?.imageDataUrl };
    }
    if (job?.kind === 'ledgerBatch') batch = { rows: job.draft.rows, source: 'ai' };
    return { entry, receipt, batch, was, summary: job?.draft ? summaryOf(job.draft) : '' };
  }, [job]);

  // 收起来的那一下 job 已经是空的：按钮上的字、有没有加点那一栏，照刚才那张表的样子留着
  const asDraft = useRef(false);
  if (job) asDraft.current = job.kind === 'ledger';

  /** 在表里已经存下了：补一行操作日志（撤销要用），卡片收起来 */
  const settle = (id: string, draft: NavigatorDraft, receipt: string, undo: UndoSpec | null) => {
    const nav = useNavigatorStore.getState();
    onClose();
    void logCardAction({ id, draft }, { receipt, undo, summary: at.summary }, { sessionId: nav.sessionId ?? undefined, presetId: nav.activePreset().id })
      .then(() => useNavigatorStore.getState().updateCard(id, { cardStatus: 'done', receipt, actionAt: Date.now(), userEdited: true }));
  };
  const bulkDone = (ids: string[]) => {
    if (job?.kind !== 'receipt' && job?.kind !== 'ledgerBatch') return;
    const saved = useAppStore.getState().ledgerEntries.filter(e => ids.includes(e.id));
    settle(job.id, job.draft, bulkReceipt(ids.length, savedTotalText(saved)), { kind: 'ledgerBatch', entryIds: ids });
  };

  return (
    <>
      <EntrySheet
        request={at.entry}
        $={$}
        onClose={onClose}
        onDraft={asDraft.current ? draft => {
          if (job?.kind !== 'ledger') return; // 正在收起时又点了一下
          const nav = useNavigatorStore.getState();
          // userEdited：卡片实录里会标「用户已手改」，模型才知道内容不是它提议的那版了
          if (job.id) nav.updateCard(job.id, { draft, userEdited: true }); else nav.pushCard(draft);
          onClose();
        } : undefined}
        onDone={r => {
          if (job?.kind !== 'editLedger') return;
          const now = useAppStore.getState().ledgerEntries.find(e => e.id === job.draft.entryId);
          if (r.kind === 'delete' || !at.was || !now) {
            useNavigatorStore.getState().updateCard(job.id, { cardStatus: 'cancelled' });
            onClose();
            return;
          }
          const change = ledgerChange(at.was, now);
          const title = entryTitle(at.was, useAppStore.getState().ledgerAccounts);
          settle(
            job.id, job.draft, ledgerEditReceipt(title, change, toLocalDateKey()),
            Object.keys(change.after).length ? { kind: 'editLedger', entryId: now.id, ...change } : null,
          );
        }}
      />
      <ReceiptSheet request={at.receipt} $={$} onClose={onClose} onDone={(_n, _date, _total, ids) => bulkDone(ids)} />
      <BatchSheet request={at.batch} $={$} onClose={onClose} onDone={(_n, _date, ids) => bulkDone(ids)} />
      <LkToastHost />
    </>
  );
}
