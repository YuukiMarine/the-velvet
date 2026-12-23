/**
 * 账号页 · 云同步，登录以后那一块（第 38 批 gg 换皮，原来各皮肤都是紫色渐变卡）。
 * 外面的壳（白卡 / 斜切面板 / 剪纸）由页面按皮肤给，这里只管里面。
 */
import { useState, type ReactNode } from 'react';
import { LVTag } from '@/components/LVTag';
import { LkIcon, type LkIconName } from '@/components/ledger/ui/icons';
import { LkBtn, LkHint } from '@/components/ledger/ui/parts';
import { ATTR_IDS } from '@/components/weeklyGoal/weeklyGoalShared';
import { agoText } from '@/services/syncWords';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { computeTotalLv } from '@/utils/lvTiers';
import { runSync } from './run';
import { ScopeSheet, scopeCount } from './ScopeSheet';
import './sync.css';

const Row = ({ icon, label, side, onClick, ...rest }: { icon: LkIconName; label: string; side?: string; onClick: () => void; 'data-testid'?: string }) => (
  <button type="button" className="lk-linkrow lk-s lk-press" aria-haspopup="dialog" onClick={onClick} {...rest}>
    <LkIcon name={icon} size={19} sw={2} />{label}{side && <span className="side lk-tn">{side}</span>}<LkIcon name="right" size={16} sw={2.2} className={side ? undefined : 'ml-auto'} />
  </button>
);
const Warn = ({ children, onClick, disabled, ...rest }: { children: ReactNode; onClick: () => void; disabled?: boolean; 'data-testid'?: string }) => (
  <button type="button" className="lk-linkrow lk-s lk-press warn" disabled={disabled} onClick={onClick} {...rest}>
    <LkIcon name="alert" size={18} sw={2} /><span className="grow">{children}</span><LkIcon name="right" size={16} sw={2.2} />
  </button>
);

export function CloudPanel({ onManage, onLogout, onDelete, deleteError }: {
  /** 账号管理：设 UserID、改密码 */
  onManage: () => void;
  onLogout: () => void;
  onDelete: () => void;
  deleteError: string | null;
}) {
  const user = useAppStore(s => s.user), attributes = useAppStore(s => s.attributes), settings = useAppStore(s => s.settings);
  const cloudUser = useCloudStore(s => s.cloudUser), status = useCloudStore(s => s.syncStatus), lastSyncAt = useCloudStore(s => s.lastSyncAt);
  const lastError = useCloudStore(s => s.lastError), review = useCloudStore(s => s.pendingReview);
  const [copied, setCopied] = useState(false), [open, setOpen] = useState(false), [scope, setScope] = useState(false);
  if (!cloudUser) return null;

  const uid = typeof cloudUser.username === 'string' ? cloudUser.username : '', email = typeof cloudUser.email === 'string' ? cloudUser.email : '';
  const name = user?.name || (typeof cloudUser.nickname === 'string' ? cloudUser.nickname : '') || '还没起名字';
  const syncing = status === 'syncing', total = attributes.reduce((s, a) => s + (a.points ?? 0), 0), count = scopeCount(settings);
  const lost = review.guarded.reduce((s, g) => s + g.lost, 0);
  const copy = () => {
    navigator.clipboard?.writeText(uid).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => {});
  };

  return (
    <div className="lk sy-panel" data-testid="cloud-panel">
      <div className="sy-who">
        <span className="pic lk-s">{user?.avatarDataUrl ? <img src={user.avatarDataUrl} alt="" /> : name.slice(0, 1).toUpperCase()}</span>
        <span className="tx">
          <b className="lk-cut">{name}</b>
          {uid && <button type="button" className="id" onClick={copy} aria-label={`复制 UserID ${uid}`}><span className="lk-cut">@{uid}</span><LkIcon name={copied ? 'check' : 'copy'} size={14} sw={2.2} /></button>}
          <span className="mail lk-cut">{email}</span>
        </span>
        <LkBtn size="xs" className={uid ? undefined : 'need'} onClick={onManage} aria-label={uid ? '管理账号' : '管理账号：还没设 UserID'}>账号{!uid && <em aria-hidden />}</LkBtn>
      </div>
      {!uid && <Warn onClick={onManage}>还没设 UserID，好友找不到你</Warn>}

      <button type="button" className="sy-lv" aria-expanded={open} onClick={() => setOpen(v => !v)}>
        <LVTag level={computeTotalLv(attributes)} size="md" subdued />
        <span className="sum">总点数<b className="lk-num">{total}</b></span>
        <LkIcon name="down" size={16} sw={2.2} />
      </button>
      {open && (
        <div className="sy-attrs">
          {ATTR_IDS.map(id => attributes.find(a => a.id === id)).map(a => a && <span key={a.id} className="lk-s"><i className="lk-cut">{a.displayName}</i><b className="lk-num">{a.points}</b><i className="lk-tn">Lv.{a.level}</i></span>)}
        </div>
      )}

      {review.archives && <Warn disabled={syncing} data-testid="sync-pending" onClick={() => useCloudStore.getState().setAsk({ kind: 'archives' })}>这台和云端各有一份档案，还没选怎么放</Warn>}
      {!review.archives && lost > 0 && (
        <Warn disabled={syncing} data-testid="sync-pending" onClick={() => void runSync()}>{review.guarded[0].dir === 'push' ? '这台' : '云端'}少了 {lost} 条，先停住了</Warn>
      )}
      <LkBtn tone="pri" icon="sync" disabled={syncing} data-testid="sync-now" onClick={() => void runSync()}>{syncing ? '正在合…' : '立即同步'}</LkBtn>
      {status === 'error' && lastError
        ? <LkHint tone="bad" data-testid="sync-error">{lastError}</LkHint>
        : <p className={`sy-stat${lastSyncAt ? ' ok' : ''}`}><LkIcon name={lastSyncAt ? 'okc' : 'cloud'} size={15} sw={2.2} />{lastSyncAt ? `${agoText(lastSyncAt)}同步过` : '还没同步过'}</p>}

      <div className="sy-rows">
        <Row icon="clock" label="同步记录" side="最近 7 天" data-testid="open-sync-log" onClick={() => useCloudStore.getState().setLogOpen(true)} />
        <Row icon="tune" label="同步哪些内容" side={`${count.on} / ${count.all}`} data-testid="open-sync-scope" onClick={() => setScope(true)} />
      </div>
      <LkBtn onClick={onLogout}>退出登录</LkBtn>
      <div className="sy-ends">
        <button type="button" className="lk-link" disabled={syncing} data-testid="sync-one-side" onClick={() => useCloudStore.getState().setAsk({ kind: 'archives', manual: true })}>只留一边…</button>
        {/* 应用内能注册就必须能删号（App Store 5.1.1(v)）：找得到，但不做成一颗大钮 */}
        <button type="button" className="lk-link bad" onClick={onDelete}>删除云端账号</button>
      </div>
      {deleteError && <LkHint tone="bad" role="alert">没删成：{deleteError}</LkHint>}
      <ScopeSheet isOpen={scope} onClose={() => setScope(false)} />
    </div>
  );
}
