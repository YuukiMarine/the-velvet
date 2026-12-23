/**
 * No.3 备份文件：选一份进来，先看里面是谁、哪天的，确认了再覆盖。
 * 图片包也从这里进得来（认得出来就按图片包导，绝不会拿它当主备份去清空数据）。
 */
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { copyFill } from '@/i18n/source';
import { copyText, getLocale } from '@/i18n/core';
import { Btn, Card, LinkValue, Note, Row, Say, Textarea } from '@/pages/settings/kit';
import { downloadBackup } from '@/services/backup';
import { useAppStore } from '@/store';
import { FormError, FormNote } from '@/ui/dialog/parts';
import { importImagesBundle } from '@/utils/activityImages';
import { isNative, isShareCancel } from '@/utils/native';
import { PickFile } from './PickFile';
import { picturesIn } from './pictures';
import type { HeldFile } from './useSaveFaces';

const why = (e: unknown, or: string) => (e instanceof Error ? e.message : or);
const dayOf = (at: Date) => at.toLocaleDateString(getLocale() === 'zh-CN' ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'long', day: 'numeric' });

interface Props { held: HeldFile | null; onFile: (f: File) => void; onText: (text: string, name: string) => void; onClear: () => void; /** 文件没读进来 */ fault: string }

const Choose = ({ onFile, onText, fault, done }: Pick<Props, 'onFile' | 'onText' | 'fault'> & { done: string }) => {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState('');
  const native = isNative();
  return (
    <Card title="选一份备份">
      <Row>
        <Say>就是「下载备份」存下来的那种文件，名字像 velvet-room-backup-日期.json。选进来先看里面是谁、哪天的，确认了才会覆盖。</Say>
        <div className="sv-keys"><PickFile onFile={onFile} testId="backup-pick">{native ? '从文件管理器选' : '选择备份文件'}</PickFile></div>
        {!native && <span className="sv-mouse"><Say>电脑上也可以直接把文件拖到这一页。</Say></span>}
        <FormNote>{done}</FormNote><FormError>{fault}</FormError>
      </Row>
      <Row label="粘贴备份文本" desc="复制出来的那种，从聊天或邮件里拿到的也行" open={open} onClick={() => setOpen((v) => !v)} control={<LinkValue go={false}>{open ? '收起' : '展开'}</LinkValue>}>
        <Textarea rows={4} value={draft} aria-label="备份文本" placeholder='粘贴备份 JSON 文本（以 {"user":... 开头）' onChange={(e) => setDraft(e.target.value)} />
        <div className="sv-keys"><Btn disabled={!draft.trim()} onClick={() => onText(draft, copyText('粘贴的文本'))}>看看里面是什么</Btn></div>
      </Row>
    </Card>
  );
};

export const FileCards = ({ held, onFile, onText, onClear, fault }: Props) => {
  const importData = useAppStore((s) => s.importData);
  const [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [note, setNote] = useState(''), [done, setDone] = useState('');
  const take = (f: File) => { setError(''); setNote(''); setDone(''); onFile(f); };
  if (!held) return <Choose onFile={take} onText={(text, name) => { setDone(''); onText(text, name); }} fault={fault} done={done} />;
  const { peek, text } = held;
  const swap = <PickFile tone="soft" disabled={busy} onFile={take}>换一份</PickFile>;

  if (peek.kind === 'bad') return (
    <Card title="认不出来" meta={held.size}>
      <Row>
        <Say>{held.name}</Say>
        <FormError>{peek.why}</FormError>
        <div className="sv-keys"><PickFile onFile={take}>换一份</PickFile><Btn tone="soft" onClick={onClear}>不选了</Btn></div>
        <FormError>{fault}</FormError>
      </Row>
    </Card>
  );

  const pictures = async () => {
    setBusy(true); setError('');
    try { setDone(picturesIn(await importImagesBundle(text))); onClear(); } catch (e) { setError(why(e, copyText('没导进来'))); } finally { setBusy(false); }
  };
  if (peek.kind === 'images') return (
    <Card title="图片包" meta={held.size}>
      <Row>
        <Say>里面是 {peek.count} 张记录配图，会按记录挂回去，别的内容不动。</Say>
        <div className="sv-keys"><Btn disabled={busy} onClick={() => void pictures()} testId="backup-images">{busy ? '正在导入…' : <>导入这 {peek.count} 张图</>}</Btn>{swap}</div>
        <FormError>{error || fault}</FormError>
      </Row>
    </Card>
  );

  /** 覆盖之前先把现在的存一份：存好了回到这一页，恢复还是要自己再点一次 */
  const keep = async () => {
    setAsk(false); setError(''); setNote('');
    try {
      const file = await downloadBackup();
      setNote(file ? copyFill('现在的这份存好了：{0}。可以放心恢复了。', file.filename) : copyText('分享面板打开了，存好之后再点恢复'));
      if (file) window.setTimeout(() => URL.revokeObjectURL(file.url), 60_000);
    } catch (e) { if (!isShareCancel(e)) setError(copyText('没存成：') + why(e, String(e))); }
  };
  // 成功之后 store 会切回首页，这一页就卸掉了：没补上的配图、保留了哪几张表，都由 App 顶层的窗去说
  const restore = async () => {
    setAsk(false); setBusy(true); setError(''); setNote('');
    try { await importData(text); } catch (e) { setError(why(e, copyText('没恢复成，本机数据没动'))); setBusy(false); }
  };
  return (
    <Card title="这一份" meta={held.size}>
      <Row>
        <dl className="sv-facts">
          <div><dt>文件</dt><dd>{held.name}</dd></div>
          <div><dt>名字</dt><dd>{peek.name || '没写'}</dd></div>
          <div><dt>导出于</dt><dd>{peek.at ? dayOf(peek.at) : '没写'}</dd></div>
          <div><dt>记录</dt><dd>{peek.records} 条</dd></div>
        </dl>
        <Note tone="warn" word="会覆盖">恢复会清空这台设备上现在的记录，换成这一份。</Note>
        <div className="sv-keys"><Btn disabled={busy} onClick={() => setAsk(true)} testId="backup-restore">{busy ? '正在恢复…' : '恢复这一份'}</Btn>{swap}</div>
        <FormNote>{note}</FormNote><FormError>{error || fault}</FormError>
      </Row>
      <ConfirmDialog
        isOpen={ask} tone="danger" title="换成这一份？" onConfirm={() => void restore()} onCancel={() => setAsk(false)}
        description={peek.at
          ? copyFill('这台设备上现在的记录会全部清空，回到 {0}。没备份、也没同步到云端的内容找不回来。', dayOf(peek.at))
          : '这台设备上现在的记录会全部清空，换成这一份。没备份、也没同步到云端的内容找不回来。'}
        actions={[{ label: '取消', tone: 'cancel', onClick: () => setAsk(false) }, { label: '先备份现在的', tone: 'primary', onClick: () => void keep() }, { label: '恢复', tone: 'danger', onClick: () => void restore() }]}
      />
    </Card>
  );
};
