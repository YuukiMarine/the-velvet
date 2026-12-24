/**
 * 用户资料：头像、名字、等级、状态和目标，五维的等级收在最下面。
 * 三个频道里它直接铺在「用户资料」弹窗的底板上；自定义主题里它在菜单页上，自己带一张玻璃卡。
 */
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ActionSheet } from '@/components/ActionSheet';
import { wordEm } from '@/components/cheer/fit';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { LVTag } from '@/components/LVTag';
import { MyFace } from '@/components/hero/MyFace';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { PresenceEditorProvider, PresenceGoalBar, PresencePanels, PresencePills } from '@/components/profile/ProfilePresenceEditor';
import { copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { Mark } from '@/ui/Mark';
import { Fold, FormError, SheetActions, TinyKey } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { ATTRIBUTE_IDS } from '@/utils/attributeLevelTitles';
import { snapshotFile } from '@/utils/imageCrop';
import { computeTotalLv } from '@/utils/lvTiers';
import './profile/profile.css';

/** 复制一段文字；旧浏览器、非 https 下用不了剪贴板接口，退回老办法 */
const copyOut = async (text: string) => {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
};

/** 名字：平时一行字加一支笔（长的缩小，再长就折行，不截），点了换成输入框 */
const NameLine = ({ name, onSave }: { name: string; onSave: (v: string) => Promise<void> }) => {
  const [draft, setDraft] = useState<string | null>(null), ref = useRef<HTMLInputElement>(null);
  const editing = draft !== null;
  useEffect(() => { if (editing) ref.current?.focus(); }, [editing]);
  const save = async () => {
    const next = (draft ?? '').trim();
    if (next && next !== name) await onSave(next);
    setDraft(null);
  };
  if (!editing) return <div className="me-name"><h3 style={{ fontSize: Math.max(17, Math.min(27, Math.floor(170 / wordEm(name)))) }}>{name}</h3><TinyKey label="修改用户名" onTap={() => setDraft(name)}><Mark name="pen" /></TinyKey></div>;
  return (
    <div className="me-edit">
      <input
        ref={ref} value={draft} maxLength={20} aria-label="用户名" className="w-full px-3 py-2" onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save();
          // 只收起这一格，别把整张弹窗关了
          if (e.key === 'Escape') { e.stopPropagation(); setDraft(null); }
        }}
      />
      <SheetActions ok="保存" onOk={() => void save()} onCancel={() => setDraft(null)} />
    </div>
  );
};

/** 登录了云端才有：UserID（点一下复制）和邮箱 */
const CloudLines = ({ onError }: { onError: (m: string) => void }) => {
  const user = useCloudStore((s) => s.cloudUser), enabled = useCloudStore((s) => s.cloudEnabled);
  const [copied, setCopied] = useState(false);
  if (!enabled || !user) return null;
  const id = (user.username as string | undefined) ?? '';
  const copy = () => copyOut(id).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1400); }, () => onError(copyText('复制失败')));
  return (
    <div className="me-cloud">
      {id && <button type="button" onClick={() => void copy()} aria-label={`复制 UserID：${id}`}><b>@{id}</b><i>{copied ? '已复制' : '复制'}</i></button>}
      <small><Mark inline name="cloud" /> {user.email as string}</small>
    </div>
  );
};

/** 五维现在各几级：平时收着 */
const FiveLevels = () => {
  const { attributes, settings } = useAppStore(useShallow((s) => ({ attributes: s.attributes, settings: s.settings })));
  const [open, setOpen] = useState(false);
  const five = ATTRIBUTE_IDS.flatMap((id) => attributes.find((a) => a.id === id) ?? []);
  const top = Math.max(5, ...five.map((a) => a.level));
  return (
    <Fold title={<>总点数 {five.reduce((s, a) => s + (a.points ?? 0), 0)}</>} note={<>{five.reduce((s, a) => s + a.level, 0)} 级累计</>} open={open} onToggle={() => setOpen(!open)}>
      <ul className="me-five">
        {five.map((a) => (
          <li key={a.id}>
            <i aria-hidden><P5AttrGlyph id={a.id} size={17} color="currentColor" /></i>
            <span>{settings.attributeNames[a.id] || a.displayName}</span>
            <em aria-hidden>{Array.from({ length: top }, (_, i) => <s key={i} data-on={i < a.level || undefined} />)}</em>
            <b>Lv {a.level}</b>
          </li>
        ))}
      </ul>
    </Fold>
  );
};

export function UserProfileCard() {
  const { user, updateUser, attributes } = useAppStore(useShallow((s) => ({ user: s.user, updateUser: s.updateUser, attributes: s.attributes })));
  const [menu, setMenu] = useState(false), [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const card = useUiChannel() === 'neutral';
  // 说完就收起来，不一直挂着
  useEffect(() => { if (!error) return; const id = window.setTimeout(() => setError(''), 4000); return () => window.clearTimeout(id); }, [error]);
  if (!user) return null;

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!/^image\//.test(f.type)) { setError(copyText('请选择图片文件')); return; }
    // 先拷进内存再清空文件框（第 22 批：安卓相册的 content:// 引用过一会儿就读不到）
    void snapshotFile(f).then(setFile).catch((e: Error) => setError(e.message));
  };
  const crop = async (avatarDataUrl: string) => {
    setFile(null); setBusy(true);
    try { await updateUser({ avatarDataUrl }); } catch (e) { setError(e instanceof Error ? e.message : copyText('上传失败')); } finally { setBusy(false); }
  };

  return (
    <div className="me-root vf-page" data-card={card || undefined}>
      <PresenceEditorProvider>
        <div className="me-top">
          <button type="button" className="me-face" onClick={() => setMenu(true)} disabled={busy} aria-busy={busy || undefined} aria-label="头像菜单"><MyFace /><i aria-hidden><Mark name="camera" size={14} /></i></button>
          <div className="me-id">
            <NameLine name={user.name} onSave={(name) => updateUser({ name })} />
            {/* LV 与名片状态（第 6 项）同排 */}
            <div className="me-tags"><LVTag level={computeTotalLv(attributes)} size="md" /><PresencePills /></div>
            <CloudLines onError={setError} />
          </div>
        </div>
        {/* 名片目标（第 6 项）：一条 GOAL 进度条；点它或上面的小胶囊展开编辑 */}
        <PresenceGoalBar />
        <PresencePanels />
        <FiveLevels />
        <FormError>{error}</FormError>
      </PresenceEditorProvider>

      <input ref={picker} type="file" accept="image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      <ActionSheet isOpen={menu} onClose={() => setMenu(false)} title="头像" actions={[
        { label: user.avatarDataUrl ? copyText('更换头像') : copyText('上传头像'), icon: <Mark name="camera" size={18} />, onClick: () => picker.current?.click() },
        ...(user.avatarDataUrl ? [{ label: copyText('移除头像'), icon: <Mark name="trash" size={18} />, tone: 'danger' as const, onClick: () => void updateUser({ avatarDataUrl: undefined }) }] : []),
      ]} />
      <ImageCropDialog isOpen={!!file} file={file} title="调整我的头像" onCancel={() => setFile(null)} onConfirm={crop} />
    </div>
  );
}
