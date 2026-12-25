/**
 * No.1 这台设备：把记录带走（主备份 / 图片包 / 表格和文档），最下面是清空。
 * 主备份是给 App 恢复用的整库 JSON；图片包单独一份（叠进主备份的话，大段图片会拖慢导入）；
 * 表格和文档能直接打开看，只出不进，面板在 components/export，用到才下载。
 */
import { Suspense, lazy, useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { Btn, Card, LinkValue, Note, Row, Say } from '@/pages/settings/kit';
import { copyBackupToClipboard, downloadBackup, downloadImagesBackup, readBackupFile } from '@/services/backup';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { toLocalDateKey, useAppStore } from '@/store';
import { byClause } from '@/ui/byClause';
import { FormError, FormNote } from '@/ui/dialog/parts';
import { estimateImagesBundleBytes, importImagesBundle } from '@/utils/activityImages';
import { isNative, isShareCancel } from '@/utils/native';
import { PickFile } from './PickFile';
import { picturesIn } from './pictures';
import { SavedFile, useSavedLink } from './SavedFile';

const ExportSheet = lazy(() => import('@/components/export/ExportSheet'));

const why = (e: unknown, or: string) => (e instanceof Error ? e.message : or);
const fmtBytes = (n: number) => (n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

const Backup = () => {
  const native = isNative();
  const [link, setLink] = useSavedLink(), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false), [note, setNote] = useState(''), [error, setError] = useState('');
  /** null = 还没点开过，那几十 KB 先不下载 */
  const [sheet, setSheet] = useState<boolean | null>(null);
  const save = async () => {
    setBusy(true); setNote(''); setError('');
    try {
      const file = await downloadBackup();
      setLink(file);
      if (!file) setNote(copyText('分享面板已打开，请选择保存位置（文件管理 / 云盘 / 邮件 等）'));
    } catch (e) {
      // 在分享面板上点了取消不算失败
      if (!isShareCancel(e)) setError(copyFill('导出失败：{0}', why(e, String(e))));
    } finally { setBusy(false); }
  };
  const copy = async () => {
    setNote(''); setError('');
    try {
      const size = await copyBackupToClipboard();
      setCopied(true);
      setNote(copyFill('已复制到剪贴板（{0}）', size));
      window.setTimeout(() => setCopied(false), 2000);
    } catch { setError(copyText('复制失败，请尝试下载')); }
  };
  return (
    <Card title="备份导出">
      <Row>
        {!native && <Say>数据保存在本地，已构建防护但以防万一如需清理浏览器缓存请注意备份数据哦</Say>}
        <div className="sv-keys">
          <Btn onClick={() => void save()} disabled={busy} testId="backup-save">{busy ? '处理中…' : native ? '分享备份' : '下载备份'}</Btn>
          <Btn tone="soft" onClick={() => void copy()}>{copied ? '已复制' : '复制 JSON'}</Btn>
        </div>
        <SavedFile link={link} onClose={() => setLink(null)} />
        <FormNote>{note}</FormNote><FormError>{error}</FormError>
      </Row>
      <Row><Note tone="warn" word="收好它"><b className="block">{byClause(copyText('方便起见，备份里带着你填过的 API Key，不要给别人哦。'))}</b>背景图、头像、导入的音乐和助手的聊天原文不在里面。</Note></Row>
      <Row
        label="导出成表格和文档" desc="挑几样打成一包，点开就能看。恢复数据还是用上面的备份"
        onClick={() => setSheet(true)} control={<LinkValue>打开</LinkValue>} attrs={{ 'data-testid': 'readable-export' }}
      />
      {sheet !== null && <Suspense fallback={null}><ExportSheet isOpen={sheet} onClose={() => setSheet(false)} /></Suspense>}
    </Card>
  );
};

const Pictures = () => {
  const [stat, setStat] = useState<{ count: number; bytes: number } | null>(null), [busy, setBusy] = useState(false);
  const [link, setLink] = useSavedLink(), [note, setNote] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void estimateImagesBundleBytes().then((s) => { if (alive) setStat(s); }).catch(() => undefined);
    return () => { alive = false; };
  }, [note]);
  const run = async (work: () => Promise<void>, or: string) => {
    if (busy) return;
    setBusy(true); setNote(''); setError('');
    try { await work(); } catch (e) { if (!isShareCancel(e)) setError(why(e, or)); } finally { setBusy(false); }
  };
  const give = () => run(async () => {
    const file = await downloadImagesBackup();
    setLink(file);
    setNote(file ? copyFill('图片包已生成：{0} 张，{1}', file.count, file.size) : copyText('分享面板已打开，请选择保存位置'));
  }, copyText('导出失败'));
  const take = (file: File) => run(async () => { setNote(picturesIn(await importImagesBundle(await readBackupFile(file)))); }, copyText('导入失败'));
  return (
    <Card title="记录配图 · 单独备份" info={SETTING_INFO.imagesBackup} meta={stat ? <>{stat.count} 张 · 约 {fmtBytes(stat.bytes)}</> : undefined}>
      <Row>
        <div className="sv-keys">
          <Btn onClick={() => void give()} disabled={busy || !stat?.count}>{busy ? '处理中…' : '导出图片包'}</Btn>
          <PickFile tone="soft" disabled={busy} onFile={(f) => void take(f)}>{isNative() ? '从文件导入图片包' : '导入图片包'}</PickFile>
        </div>
        <SavedFile link={link} onClose={() => setLink(null)} />
        <FormNote>{note}</FormNote><FormError>{error}</FormError>
      </Row>
    </Card>
  );
};

/** 这份记录里攒了多少：总点数，点开看五项各多少 */
const Inside = () => {
  const attributes = useAppStore((s) => s.attributes), born = useAppStore((s) => s.user?.createdAt);
  const [open, setOpen] = useState(false);
  return (
    <Card title="这份记录" meta={born ? <>从 {toLocalDateKey(new Date(born))} 开始</> : undefined}>
      <Row label="总点数" open={open} onClick={() => setOpen((v) => !v)} control={<LinkValue go={false}>{attributes.reduce((n, a) => n + (a.points ?? 0), 0)}</LinkValue>}>
        <dl className="sv-facts">{attributes.map((a) => <div key={a.id}><dt>{a.displayName}</dt><dd>{a.points}<small>Lv {a.level}</small></dd></div>)}</dl>
      </Row>
    </Card>
  );
};

const Wipe = () => {
  const resetAllData = useAppStore((s) => s.resetAllData);
  const [ask, setAsk] = useState(false);
  return (
    <Card title="危险区域">
      <Row label="重置所有数据" desc="删除全部数据，无法恢复。" free control={<Btn tone="danger" small onClick={() => setAsk(true)} testId="account-reset">重置</Btn>} />
      <ConfirmDialog
        isOpen={ask} tone="danger" title="确认重置数据" confirmText="确认重置"
        description={'此操作将删除所有用户数据，包括：\n• 所有行为记录\n• 所有成就进度\n• 所有技能解锁\n• 所有属性进度\n• 同伴、战场、记账和全部设置\n\n此操作无法撤销！'}
        onConfirm={() => { void resetAllData().then(() => setAsk(false)); }} onCancel={() => setAsk(false)}
      />
    </Card>
  );
};

export const HereCards = () => <><Backup /><Pictures /><Inside /><Wipe /></>;
