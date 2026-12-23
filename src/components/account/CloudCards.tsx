/**
 * No.2 云端：没接 / 没登录 / 登录后。登录后先是同步（没同步上、等人拿主意的事顶在最前面），
 * 再是账号和上云的内容，删东西的都收在最后一张卡里。
 */
import { useState } from 'react';
import { AccountManagePanel } from '@/components/auth/AccountManagePanel';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { MyFace } from '@/components/hero/MyFace';
import { copyFill } from '@/i18n/source';
import { copyText } from '@/i18n/core';
import { Btn, Card, LinkValue, Note, Row, Say, Toggle } from '@/pages/settings/kit';
import { deleteAccount, logout } from '@/services/auth';
import { deleteAllCloudData, pullAll, syncNow } from '@/services/sync';
import { tableLabel } from '@/services/backupFormat';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { FormError, FormNote } from '@/ui/dialog/parts';
import { agoText } from '@/utils/ago';
import { SYNC_GROUPS, groupOn, switchGroup } from './syncGroups';

const why = (e: unknown, or: string) => (e instanceof Error ? e.message : or);

const Sync = () => {
  const status = useCloudStore((s) => s.syncStatus), last = useCloudStore((s) => s.lastSyncAt), error = useCloudStore((s) => s.lastError), review = useCloudStore((s) => s.pendingReview);
  const [ask, setAsk] = useState(false);
  const busy = status === 'syncing', { both, guarded } = review;
  const merge = (hint: string[] | null) => { if (!busy) useCloudStore.getState().openMerge(hint); };
  // 逐表按内容对账：只本机变了的推、只云端变了的拉；两边都改过的、会让某张表少一大截的不自动动，syncNow 里会弹窗让人定。
  // 出错由同步流程写进 cloudStore.lastError，下面那条会念出来
  const sync = () => { void syncNow().catch((e) => console.error('[velvet-sync] sync failed:', e)); };
  const pull = () => { setAsk(false); void pullAll().catch((e) => console.error('[velvet-sync] pull failed:', e)); };
  return (
    <Card title="同步" meta={busy ? '同步中…' : last ? <>上次 {agoText(last)}</> : '还没同步过'}>
      {status === 'error' && error && <Row><Note tone="warn" word="没同步上">{error}</Note></Row>}
      {/* 自动同步没敢动的表：弹窗一天只提一次，这一条常驻，不然脸上写着「已同步」，其实还有几张表悬着 */}
      {both.length + guarded.length > 0 && (
        <Row>
          <Note tone="warn" word="等你定" action={<Btn small disabled={busy} onClick={() => merge(both.length ? both : null)}>对一对</Btn>}>
            {both.length > 0 && <>{both.map(tableLabel).join('、')}在这台设备和云端都有改动，自动同步先没动。</>}
            {guarded.length > 0 && <>{guarded.map(tableLabel).join('、')}一同步就会少掉一大截，等你确认方向。</>}
            其余内容已照常同步。
          </Note>
        </Row>
      )}
      <Row>
        <div className="sv-keys">
          <Btn onClick={sync} disabled={busy} testId="cloud-sync">{busy ? '同步中…' : '立即同步'}</Btn>
          <Btn tone="soft" onClick={() => setAsk(true)} disabled={busy}>从云端拉取</Btn>
        </div>
      </Row>
      <Row label="和云端对一对" desc="先看清两边差在哪，再决定留哪边" onClick={() => merge(null)} control={<LinkValue>打开</LinkValue>} />
      <ConfirmDialog
        isOpen={ask} tone="danger" title="从云端拉取数据？" confirmText="确认拉取" onConfirm={pull} onCancel={() => setAsk(false)}
        description="会用云端数据覆盖本机，本机还没同步上去的改动会丢。平时点「立即同步」就够了：它只拉云端新增的，不动本机改过的。"
      />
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
          <span><b>{name || (cloudUser?.nickname as string) || '未命名的客人'}</b><small>{email}</small></span>
          <Btn small tone="soft" onClick={() => setPanel(true)} ariaLabel="账号管理">管理</Btn>
        </div>
      </Row>
      <Row label="UserID" desc={uid ? '好友靠它找到你，点一下就复制' : '还没有。没有它，好友找不到你'} free onClick={copy} control={<LinkValue go={!uid} lamp={uid ? undefined : 'warn'}>{!uid ? '去设一个' : copied ? '已复制' : `@${uid}`}</LinkValue>} attrs={{ 'data-testid': 'cloud-userid' }} />
      <AccountManagePanel isOpen={panel} onClose={() => setPanel(false)} />
    </Card>
  );
};

const Goods = () => {
  const settings = useAppStore((s) => s.settings), updateSettings = useAppStore((s) => s.updateSettings);
  const [open, setOpen] = useState(false);
  const on = SYNC_GROUPS.filter((g) => groupOn(g, settings)).length;
  return (
    <Card title="上云的内容" meta={<>开着 {on} / {SYNC_GROUPS.length} 组</>}>
      <Row label="挑哪些跟着上云" desc="关掉的只留在这台设备上，推送和拉取都会跳过它们" open={open} onClick={() => setOpen((v) => !v)} control={<LinkValue go={false}>{open ? '收起' : '展开'}</LinkValue>} attrs={{ 'data-testid': 'cloud-groups' }} />
      {open && SYNC_GROUPS.map((g) => (
        <Row key={g.id} label={copyText(g.label)} desc={copyText(g.hint)} control={<Toggle checked={groupOn(g, settings)} disabled={g.fixed} onChange={(v) => { void updateSettings(switchGroup(g, v, settings)); }} aria-label={`切换 ${copyText(g.label)}`} />} attrs={{ 'data-testid': `cloud-group-${g.id}` }} />
      ))}
    </Card>
  );
};

/** 退出、清空云端、注销账号（App Store 5.1.1(v)：应用内能注册就必须能删号，要找得到） */
const Leave = () => {
  const [ask, setAsk] = useState<'out' | 'wipe' | 'gone' | null>(null), [busy, setBusy] = useState(false), [note, setNote] = useState(''), [error, setError] = useState(''), [wipeError, setWipeError] = useState('');
  const shut = () => { if (!busy) setAsk(null); };
  const open = (what: 'out' | 'wipe' | 'gone') => { setNote(''); setError(''); setWipeError(''); setAsk(what); };
  const wipe = async () => {
    setBusy(true); setWipeError('');
    try { setNote(copyFill('云端的 {0} 条记录已经删掉，这台设备上的没动。', (await deleteAllCloudData()).deleted)); setAsk(null); }
    catch (e) { setWipeError(why(e, copyText('没删成，请稍后再试'))); }
    finally { setBusy(false); }
  };
  const gone = async () => {
    setBusy(true);
    try { await deleteAccount(); } catch (e) { setError(copyFill('没注销成：{0}', why(e, copyText('请稍后再试')))); }
    finally { setBusy(false); setAsk(null); }
  };
  return (
    <Card title="离开">
      <Row label="退出登录" desc="本机的记录留着，下次登录接着用" free control={<Btn small tone="soft" onClick={() => open('out')} testId="cloud-logout">退出</Btn>} />
      <Row label="删除云端数据" desc="只清空云端那一份，本机的一条不少" free control={<Btn small tone="danger" onClick={() => open('wipe')} testId="cloud-wipe">删除</Btn>} />
      <Row label="永久删除云端账号" desc="账号和云端数据一起没，本机的留着" free control={<Btn small tone="danger" onClick={() => open('gone')} testId="cloud-delete">注销</Btn>} />
      {(note || error) && <Row><FormNote>{note}</FormNote><FormError>{error}</FormError></Row>}

      <ConfirmDialog isOpen={ask === 'out'} tone="danger" title="退出登录？" confirmText="确认退出" onConfirm={() => { setAsk(null); logout(); }} onCancel={shut} description="退出后这台设备停止同步，本机数据不会被删除。下次登录同一个账号可以接着用。" />
      <ConfirmDialog isOpen={ask === 'wipe'} tone="danger" title="删除云端数据？" busy={busy} confirmText={busy ? '正在删除…' : '确认删除'} onConfirm={() => void wipe()} onCancel={shut} description={'• 只清空云端那一份，删掉就找不回来\n• 这台设备上的记录不动，照常用\n• 之后再点「立即同步」，会重新传上去\n• 别的设备登录后会看到云端是空的'}>
        {/* 没删成的时候这一层不关，原因要在这里看得见 */}
        <FormError>{wipeError}</FormError>
      </ConfirmDialog>
      <ConfirmDialog isOpen={ask === 'gone'} tone="danger" title="永久删除云端账号？" busy={busy} confirmText={busy ? '正在删除…' : '永久删除'} onConfirm={() => void gone()} onCancel={shut} description={'会删掉：\n• 云端账号（邮箱、UserID、档案）\n• 云端同步的全部数据\n• 与好友的 COOP 关联\n\n没法撤销。这台设备上的数据不受影响，完整留着。'} />
    </Card>
  );
};

export const CloudCards = ({ onLogin }: { onLogin: () => void }) => {
  const enabled = useCloudStore((s) => s.cloudEnabled), signed = useCloudStore((s) => !!s.cloudUser);
  if (!enabled) return <Card title="云端存档"><Row><Note word="没接云端">云同步功能未配置。要用的话，在 .env.local 里填上 VITE_PB_URL 再重新打包。</Note></Row></Card>;
  if (!signed) return (
    <Card title="云端存档">
      <Row>
        <Say>登录后，几台设备共用同一份成长记录。</Say>
        <div className="sv-keys"><Btn onClick={onLogin} testId="cloud-login">登录云端</Btn></div>
        <Say>只要用邮箱收一个验证码，不用记密码。</Say>
      </Row>
    </Card>
  );
  return <><Sync /><Mine /><Goods /><Leave /></>;
};
