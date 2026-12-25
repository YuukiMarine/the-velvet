/** 同步哪些内容（第 38 批 gg，原 SyncPrivacyPanel）：一类一个开关。分类和规则在 scopes.ts */
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkSwitchRow } from '@/components/ledger/ui/parts';
import { showLkToast } from '@/components/ledger/ui/toast';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { deleteAllCloudData } from '@/services/sync';
import { useAppStore } from '@/store';
import { OPT_INS, SCOPES, scopeOn, switchScope, type Scope } from './scopes';
import './sync.css';

export function ScopeSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const settings = useAppStore(s => s.settings), updateSettings = useAppStore(s => s.updateSettings);
  const [asking, setAsking] = useState(false), [busy, setBusy] = useState(false);

  const wipe = async () => {
    setBusy(true);
    try {
      const { deleted } = await deleteAllCloudData();
      showLkToast({ text: deleted ? '云端的都删了，这台上的没动' : '云端本来就是空的', icon: 'okc' });
      onClose();
    } catch (e) {
      showLkToast({ text: e instanceof Error && e.message.length <= 16 ? copyFill('没删成：{0}', copyText(e.message)) : '没删成，稍后再试', icon: 'alert' });
    } finally { setBusy(false); setAsking(false); }
  };
  const row = (s: Scope) => <LkSwitchRow key={s.id} label={copyText(s.label)} sub={copyText(s.sub)} checked={scopeOn(s, settings)} onChange={v => { void updateSettings(switchScope(s, v, settings)); }} />;

  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="同步哪些内容" tight>
      <div className="lk lk-form sy-scope" data-testid="sync-scope">
        <div className="lk-card lk-s">
          <LkSwitchRow label="档案和设置" sub="名字、五项点数、设置。一直同步" checked disabled onChange={() => {}} />
          {SCOPES.map(row)}
        </div>
        <p className="lk-lbl">平时只留在这台上，打开才上去</p>
        <div className="lk-card lk-s">{OPT_INS.map(row)}</div>
        <p className="lk-fine">关掉的只留在这台上，以后上去下来都跳过它；已经在云端的那份不会删。</p>
        <button type="button" className="lk-link dng" data-testid="sync-wipe" onClick={() => setAsking(true)}><LkIcon name="trash" size={16} />删除云端的全部数据</button>
      </div>
      <ConfirmDialog
        isOpen={asking} tone="danger" busy={busy} title="删除云端的全部数据？"
        description={'这台上的一条都不会动，照常用。\n下次同步时，会把这台的重新传上去。'}
        confirmText={busy ? '正在删…' : '删除'} cancelText="取消" onConfirm={() => void wipe()} onCancel={() => setAsking(false)}
      />
    </SheetModal>
  );
}
