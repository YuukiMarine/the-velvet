/**
 * 「账号与数据」：三格存档 —— 这台设备、云端、备份文件。点一格，下面换成它的那几张卡：
 *   No.1 这台设备  备份、图片包、表格和文档、清空
 *   No.2 云端      登录、同步、上云的内容、退出和注销
 *   No.3 备份文件  选一份进来，先看里面是谁、哪天的，再覆盖。文件拖到这一页的任何地方都算数
 * 格子怎么画在 components/account/SaveSlots.tsx；要去别处改数据的（备份、同步、注销）都在各自的卡里。
 */
import { useEffect, useLayoutEffect, useState } from 'react';
import type { DragEvent } from 'react';
import { CloudCards } from '@/components/account/CloudCards';
import { FileCards } from '@/components/account/FileCards';
import { HereCards } from '@/components/account/HereCards';
import { RewindBed } from '@/components/account/RewindBed';
import { SaveSlots } from '@/components/account/SaveSlots';
import { SAVE_ORDER, askedSave, clearAskedSave, peekBackup, type SaveId } from '@/components/account/saves';
import { useSaveFaces, type HeldFile } from '@/components/account/useSaveFaces';
import { CloudConsentModal } from '@/components/auth/CloudConsentNotice';
import { LoginModal } from '@/components/auth/LoginModal';
import { SlantBoard } from '@/components/p3r/SlantBoard';
import { PagePanel } from '@/components/PageTabs';
import { TabbedPage } from '@/components/TabbedPage';
import { copyText } from '@/i18n/core';
import { Panel, SettingsBoard } from '@/pages/settings/kit';
import { readBackupFile, sizeOf } from '@/services/backup';
import { syncOnLogin } from '@/services/sync';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { useUiChannel } from '@/ui/useUiChannel';

export const Account = () => {
  const channel = useUiChannel();
  const setCurrentPage = useAppStore((s) => s.setCurrentPage), updateSettings = useAppStore((s) => s.updateSettings), agreed = useAppStore((s) => !!s.settings.cloudConsentAt);
  const signed = useCloudStore((s) => s.cloudEnabled && !!s.cloudUser);
  const [at, setAt] = useState<SaveId>(() => askedSave() ?? (signed ? 'cloud' : 'here'));
  const [held, setHeld] = useState<HeldFile | null>(null), [fault, setFault] = useState('');
  const [login, setLogin] = useState(false);
  // 免责声明补看：声明上线前就登录了的人，进这一页补看一次。可以先不同意，不挡任何功能，下次进来再问
  const [later, setLater] = useState(false);
  const { faces, ask } = useSaveFaces(held);
  useEffect(clearAskedSave, []);
  useLayoutEffect(() => { document.getElementById('root')?.scrollTo(0, 0); }, []);

  const load = (text: string, name: string) => { setFault(''); setHeld({ text, name, size: sizeOf(text), peek: peekBackup(text) }); };
  const take = async (file: File) => {
    setAt('file');
    try {
      const text = await readBackupFile(file);
      if (text.trim()) load(text, file.name); else setFault(copyText('这个文件是空的'));
    } catch (e) { setFault(e instanceof Error ? copyText(e.message) : copyText('没读出来，换一份试试')); }
  };
  const drop = (e: DragEvent) => { const f = e.dataTransfer.files?.[0]; if (!f) return; e.preventDefault(); void take(f); };

  return (
    <div onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }} onDrop={drop}>
      <TabbedPage name="account" label="账号与数据" word={channel === 'p4' ? 'SAVE DATA' : 'save data'} items={[{ id: 'account', label: copyText('账号与数据') }]} value="account" onPick={() => undefined} onBack={() => setCurrentPage('menu')}>
        <SlantBoard className="sv-p3 sv-rew" bed={<RewindBed />}>
          <div className={`sv-two sv-two-${channel}`}>
            <SaveSlots faces={faces} value={at} onPick={setAt} ask={ask[at]} />
            <PagePanel name="save" value={at} order={SAVE_ORDER}>
              <SettingsBoard className="sv-cards">
                <Panel>
                  {at === 'here' ? <HereCards /> : at === 'cloud' ? <CloudCards onLogin={() => setLogin(true)} /> : <FileCards held={held} onFile={(f) => void take(f)} onText={load} onClear={() => { setHeld(null); setFault(''); }} fault={fault} />}
                </Panel>
              </SettingsBoard>
            </PagePanel>
          </div>
        </SlantBoard>
      </TabbedPage>

      <CloudConsentModal isOpen={signed && !agreed && !later} onAccept={() => { void updateSettings({ cloudConsentAt: new Date().toISOString() }); }} onDecline={() => setLater(true)} />
      <LoginModal
        isOpen={login} onClose={() => setLogin(false)} origin="settings"
        onSuccess={async () => {
          // 失败的原因已经记进 cloudStore.lastError，「同步」那张卡会念出来
          try { if (await syncOnLogin() === 'conflict') useCloudStore.getState().setConflictPending(true); } catch { /* 同上 */ }
        }}
      />
    </div>
  );
};
