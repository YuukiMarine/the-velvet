/**
 * No.2 云端：没接 / 没登录 / 登录后。登录后先是同步（停住了、等人拿主意的事顶在最前面），
 * 再是账号，退出和删号收在最后一张卡里。
 * 要人选的（两份档案、一下少了很多）和同步记录是面板，在 components/sync/SyncSheets；这里只管把人带过去。
 */
import { useState } from 'react';
import { AccountManagePanel } from '@/components/auth/AccountManagePanel';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { MyFace } from '@/components/hero/MyFace';
import { runSync } from '@/components/sync/run';
import { ScopeSheet } from '@/components/sync/ScopeSheet';
import { scopeCount } from '@/components/sync/scopes';
import { copyFill } from '@/i18n/source';
import { copyText } from '@/i18n/core';
import { Btn, Card, LinkValue, Note, Row, Say } from '@/pages/settings/kit';
import { deleteAccount, logout } from '@/services/auth';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { FormError } from '@/ui/dialog/parts';
import { agoText } from '@/utils/ago';

const Sync = () => {
  const status = useCloudStore((s) => s.syncStatus), last = useCloudStore((s) => s.lastSyncAt), error = useCloudStore((s) => s.lastError), review = useCloudStore((s) => s.pendingReview);
  const count = scopeCount(useAppStore((s) => s.settings));
  const [scope, setScope] = useState(false);
  const busy = status === 'syncing', lost = review.guarded.reduce((n, g) => n + g.lost, 0);
  return (
    <Card title="同步" meta={busy ? '正在合…' : last ? <>{agoText(last)}同步过</> : '还没同步过'}>
      {status === 'error' && error && <Row attrs={{ 'data-testid': 'sync-error' }}><Note tone="warn" word="没同步上">{error}</Note></Row>}
      {review.archives && (
        <Row><Note tone="warn" word="等你定" testId="sync-pending" action={<Btn small disabled={busy} onClick={() => useCloudStore.getState().setAsk({ kind: 'archives' })}>去选</Btn>}>这台和云端各有一份档案，还没选怎么放</Note></Row>
      )}
      {!review.archives && lost > 0 && (
        <Row><Note tone="warn" word="等你定" testId="sync-pending" action={<Btn small disabled={busy} onClick={() => void runSync()}>去看</Btn>}>{review.guarded[0].dir === 'push' ? '这台' : '云端'}少了 {lost} 条，先停住了</Note></Row>
      )}
      <Row><div className="sv-keys"><Btn onClick={() => void runSync()} disabled={busy} testId="sync-now">{busy ? '正在合…' : '立即同步'}</Btn></div></Row>
      <Row label="同步记录" onClick={() => useCloudStore.getState().setLogOpen(true)} control={<LinkValue>最近 7 天</LinkValue>} attrs={{ 'data-testid': 'open-sync-log' }} />
      <Row label="同步哪些内容" onClick={() => setScope(true)} control={<LinkValue>{count.on} / {count.all}</LinkValue>} attrs={{ 'data-testid': 'open-sync-scope' }} />
      <ScopeSheet isOpen={scope} onClose={() => setScope(false)} />
    </Card>
  );
};

const Mine = () => {
  const name = useAppStore((s) => s.user?.name), cloudUser = useCloudStore((s) => s.cloudUser);
  const [panel, setPanel] = useState(false), [copied, setCopied] = useState(false);
  const uid = cloudUser?.username as string | undefined, email = cloudUser?.email as string | undefined;
  const copy = () => {
    if (!uid) { setPanel(true); return; }
    void navigator.clipboard?.writeText(uid).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }).catch(() => undefined);
  };
  return (
    <Card title="账号">
      <Row>
        <div className="sv-me">
          <MyFace className="sv-face" />
          <span><b>{name || (cloudUser?.nickname as string) || '还没起名字'}</b><small>{email}</small></span>
          <Btn small tone="soft" onClick={() => setPanel(true)} ariaLabel={uid ? '管理账号' : '管理账号：还没设 UserID'}>账号</Btn>
        </div>
      </Row>
      <Row label="UserID" desc={uid ? undefined : '还没设 UserID，好友找不到你'} free onClick={copy} control={<LinkValue go={!uid} lamp={uid ? undefined : 'warn'}>{!uid ? '去设一个' : copied ? '已复制' : `@${uid}`}</LinkValue>} attrs={{ 'data-testid': 'cloud-uid' }} />
      <AccountManagePanel isOpen={panel} onClose={() => setPanel(false)} />
    </Card>
  );
};

/** 退出、只留一边、删号（App Store 5.1.1(v)：应用内能注册就必须能删号，要找得到，但不做成一颗大钮） */
const Leave = () => {
  const busyNow = useCloudStore((s) => s.syncStatus === 'syncing');
  const [ask, setAsk] = useState<'out' | 'gone' | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const shut = () => { if (!busy) setAsk(null); };
  const gone = async () => {
    setBusy(true); setError('');
    try { await deleteAccount(); } catch (e) { setError(copyFill('没删成：{0}', e instanceof Error ? copyText(e.message) : copyText('请稍后再试'))); }
    finally { setBusy(false); setAsk(null); }
  };
  return (
    <Card title="离开">
      <Row label="退出登录" free control={<Btn small tone="soft" onClick={() => setAsk('out')} testId="cloud-logout">退出</Btn>} />
      <Row label="只留一边…" onClick={() => { if (!busyNow) useCloudStore.getState().setAsk({ kind: 'archives', manual: true }); }} control={<LinkValue>打开</LinkValue>} attrs={{ 'data-testid': 'sync-one-side' }} />
      <Row label="删除云端账号" free control={<Btn small tone="danger" onClick={() => { setError(''); setAsk('gone'); }} testId="cloud-delete">删除</Btn>}><FormError>{error}</FormError></Row>

      <ConfirmDialog
        isOpen={ask === 'out'} tone="danger" title="退出登录？" confirmText="确认退出" onConfirm={() => { setAsk(null); logout(); }} onCancel={shut}
        description="退出后此设备将停止同步，但本机数据不会被删除。下次登录同一账号可继续。"
      />
      <ConfirmDialog
        isOpen={ask === 'gone'} tone="danger" title="永久删除云端账号？" busy={busy} confirmText={busy ? '正在删除…' : '永久删除'} onConfirm={() => void gone()} onCancel={shut}
        description={'将删除：\n• 云端账号（邮箱 / UserID / 档案）\n• 云端同步的全部数据\n• 与好友的 COOP 关联\n\n本机数据不受影响，仍完整保留在此设备上。\n此操作无法撤销！'}
      />
    </Card>
  );
};

export const CloudCards = ({ onLogin }: { onLogin: () => void }) => {
  const enabled = useCloudStore((s) => s.cloudEnabled), signed = useCloudStore((s) => !!s.cloudUser);
  if (!enabled) return <Card title="云同步"><Row><Note word="没接云端">云同步功能未配置。如需启用，请在 .env.local 中设置 VITE_PB_URL。</Note></Row></Card>;
  if (!signed) return (
    <Card title="云同步">
      <Row>
        <Say>登录后，您在本机的数据可以同步到云端，让多台设备共享同一份成长记录。</Say>
        <div className="sv-keys"><Btn onClick={onLogin} testId="cloud-login">登录云端</Btn></div>
        <Say>登录仅需邮箱验证码，不需要密码</Say>
      </Row>
    </Card>
  );
  return <><Sync /><Mine /><Leave /></>;
};
