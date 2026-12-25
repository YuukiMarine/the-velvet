/**
 * 「添加到桌面」的步骤抽屉（第 39 批 g）。首页小卡和设置里那一行都打开它。
 * 这里已经有档案、装完又是单独一份存储的（iPhone、iPad、Mac 的 Safari、微信里的网页）：第一步是把记录带上。
 */
import { useEffect, useState } from 'react';
import { db } from '@/db';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { SheetModal } from '@/components/SheetModal';
import { useUiChannel } from '@/ui/useUiChannel';
import { copyBackupToClipboard, downloadBackup } from '@/services/backup';
import { closeInstallSheet, inAppName, installWay, startsEmpty, stopNudging, useInstall } from '@/utils/installPrompt';
import { isIOSDevice } from '@/utils/platform';
import { Btn } from '@/pages/settings/kit';
import { guideInk, InstallSteps } from './InstallSteps';
import { installSteps, installTitle, type GuideStep } from './installGuide';

const count = (table: { count: () => PromiseLike<number> }): Promise<number> => Promise.resolve(table.count()).catch(() => 0);

/** 有内容、又没上云的：光靠登录拉不回来。记账永远不上云；愿望、助手的记忆要自己开了才同步 @copy */
async function findLocalOnly(): Promise<string[]> {
  const { syncWishesToCloud, syncNavigatorToCloud } = useAppStore.getState().settings;
  const [ledger, wishes, memos] = await Promise.all([
    count(db.ledgerEntries),
    syncWishesToCloud === true ? 0 : count(db.wishes),
    syncNavigatorToCloud === true ? 0 : count(db.navigatorMemos),
  ]);
  return [ledger && '记账', wishes && '愿望', memos && '助手的记忆'].filter((x): x is string => !!x);
}

/** 「先带上备份」那一步的按钮：Safari 里是下载一个文件；微信之类下不了文件，改成复制 */
const CarryButton = ({ kind }: { kind: NonNullable<GuideStep['action']> }) => {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; filename: string } | null>(null);
  const run = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (kind === 'copyBackup') {
        setMsg(`已复制（${await copyBackupToClipboard()}），到那边粘贴`);
      } else {
        const r = await downloadBackup();
        if (r) { setLink(r); setMsg(`已导出（${r.size}），在「文件」App 里找得到`); }
      }
    } catch (e) {
      setMsg(kind === 'copyBackup' ? '没复制成功，到「账号与数据」里再试一次' : e instanceof Error ? e.message : '导出失败');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="mt-2">
      <Btn small onClick={() => void run()} disabled={busy}>{busy ? '处理中…' : kind === 'copyBackup' ? '复制备份' : '导出备份'}</Btn>
      {msg && <p className="mt-1.5 text-[12.5px] font-semibold" role="status">{msg}</p>}
      {link && <a href={link.url} download={link.filename} target="_blank" rel="noopener noreferrer" className="mt-0.5 block truncate text-[12px] font-semibold underline underline-offset-2">没弹出来？点这里另存为</a>}
    </div>
  );
};

const CopyUrl = () => {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const url = `${location.origin}/`;
  const run = async () => {
    try { await navigator.clipboard.writeText(url); setState('ok'); } catch { setState('fail'); }
  };
  return (
    <div className="mt-5">
      <Btn tone="soft" className="w-full" onClick={() => void run()}>{state === 'ok' ? '网址已复制' : '复制网址'}</Btn>
      {/* 复制不了的内核：把网址摆出来，长按自己选 */}
      {state === 'fail' && <p className="mt-2 select-text break-all text-center text-[13px] font-bold">{url}</p>}
    </div>
  );
};

/** 按钮在这几种浏览器里可能找不到，给一个换浏览器的退路 */
const NEEDS_URL = new Set(['ios-chrome', 'ios-other', 'inapp', 'android-menu', 'desktop-other']);

export const InstallSheet = () => {
  const from = useInstall(s => s.sheet);
  const canPrompt = useInstall(s => s.canPrompt);
  const tone = useUiChannel();
  const loggedIn = useCloudStore(s => s.cloudEnabled && !!s.cloudUser);
  const hasArchive = useAppStore(s => !!s.user);
  const [localOnly, setLocalOnly] = useState<string[]>([]);
  const [hasImages, setHasImages] = useState(false);
  const way = installWay(canPrompt);
  // 关上的那一下还在播退场：标题和「别再提醒」按上一次的来，不要闪没
  const [lastFrom, setLastFrom] = useState(from);
  if (from && from !== lastFrom) setLastFrom(from);
  const carries = hasArchive && startsEmpty(way);

  useEffect(() => {
    if (!from || !carries) return;
    let alive = true;
    void findLocalOnly().then(v => { if (alive) setLocalOnly(v); });
    void count(db.activityImages).then(n => { if (alive) setHasImages(n > 0); });
    return () => { alive = false; };
  }, [from, carries]);

  const steps = installSteps({ way, ios: isIOSDevice(), app: inAppName(), hasArchive, loggedIn, localOnly });
  return (
    // tight：黄皮的标题整行落到硬币下面（六个字会钻进去），步骤也多一点宽度
    <SheetModal isOpen={!!from} onClose={closeInstallSheet} title={installTitle(way)} maxHeightClass="max-h-[80vh]" tight>
      <div className="px-1.5 pb-2" data-install-sheet={way} style={{ color: guideInk(tone) }}>
        <InstallSteps steps={steps} tone={tone} renderAction={(s) => (s.action ? <CarryButton kind={s.action} /> : null)} />
        {carries && hasImages && (
          <p className="mt-4 text-[12.5px] font-medium leading-relaxed" style={{ opacity: 0.74 }}>记录里的配图不在这份备份里，要到「账号与数据」另外导出一份图片包。</p>
        )}
        {NEEDS_URL.has(way) && <CopyUrl />}
        {lastFrom === 'nudge' && (
          <button type="button" className="mt-4 w-full py-2 text-center text-[13px] font-bold underline underline-offset-4" style={{ opacity: 0.74 }}
            onClick={() => { stopNudging(); closeInstallSheet(); }}>
            {way === 'inapp' ? '别再提醒' : '加过了，别再提醒'}
          </button>
        )}
      </div>
    </SheetModal>
  );
};
