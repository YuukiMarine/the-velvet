/**
 * 设置里的「主题包」：载入、试穿、停用、导出、删除。
 *
 * 载入只是把包存下来；真正换上永远先走 15 秒试穿（PackTrialBar），到点没点「保留」就换回去。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { AltButton, DangerButton, SheetActions } from '@/ui/dialog/parts';
import { Btn, Note, Pick, PickGrid, Row, Say } from '@/pages/settings/kit';
import { t, useCopyVersion } from '@/i18n/core';
import { LIMITS } from '@/themepack/contract';
import type { ThemePack } from '@/themepack/contract';
import { applyPack, installPack, leavePack, listPacks, packFileName, packFileText, packForExport, removePack, setPackHalves, TRIAL_SECONDS, usePackHalves, usePackTrial, useWornPack } from '@/themepack/runtime';
import type { PackIssue } from '@/themepack/validate';
import { exportTextFile, isNative, isShareCancel } from '@/utils/native';
import { triggerWheelOpenFeedback } from '@/utils/feedback';
import { useDressAsk, type DressAsk } from '@/tailor/state';
import { useNavigatorStore } from '@/store/navigator';
import { useAppStore } from '@/store';
import { Toggle } from '@/components/Toggle';
import { offerVoiceBack, restoreVoice, useVoiceAsk } from '@/flow/voice';
import { changesOf, usageOf } from './changes';
import { ExportSheet } from './ExportSheet';
import { PackThumb } from './PackThumb';

/** 文档是单独一页网页：原生壳里开自带的那份会把 App 自己顶掉，所以去官网看 */
const DOCS_URL = isNative() ? 'https://the-velvet.com/theme-pack/' : `${import.meta.env.BASE_URL}theme-pack/`;

type Entry = { pack: ThemePack; builtin: boolean };
type Open = { entry: Entry; warnings: PackIssue[]; fresh: boolean };

const Issues = ({ list, max = 6 }: { list: PackIssue[]; max?: number }) => (
  <ul className="mt-2 space-y-1.5">
    {list.slice(0, max).map((x, i) => (
      <li key={i} className="text-[13px] leading-snug text-gray-600 dark:text-gray-300">
        {x.path && <b className="mr-1.5 break-all font-mono text-[12px] font-bold text-gray-900 dark:text-white">{x.path}</b>}{x.message}
      </li>
    ))}
    {list.length > max && <li className="text-[13px] text-gray-500 dark:text-gray-400">{t('pack.more', { n: list.length - max })}</li>}
  </ul>
);

export const ThemePackPanel = () => {
  useCopyVersion();
  const active = useWornPack(), half = usePackHalves(), sorted = useAppStore((s) => Object.keys(s.settings.flow ?? {}).length > 0), kept = useAppStore((s) => s.settings.voiceKept);
  const trying = !!usePackTrial();
  const fileRef = useRef<HTMLInputElement>(null);
  const [packs, setPacks] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);
  const [failed, setFailed] = useState<PackIssue[] | null>(null);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState('');
  const [exporting, setExporting] = useState<ThemePack | null>(null);

  const refresh = useCallback(() => { void listPacks().then(setPacks); }, []);
  useEffect(refresh, [refresh]);
  const show = (o: Open) => { setSure(false); setNote(''); setOpen(o); };

  const load = async (file: File) => {
    if (file.size > LIMITS.total) { setFailed([{ path: '', message: t('pack.tooBig', { mb: LIMITS.total / 1048576 }) }]); return; }
    setBusy(true);
    try {
      const report = await installPack(await file.text());
      if (!report.pack) { setFailed(report.errors); return; }
      refresh();
      show({ entry: { pack: report.pack, builtin: false }, warnings: report.warnings, fresh: true });
    } catch (e) {
      setFailed([{ path: '', message: e instanceof Error ? e.message : String(e) }]);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const use = async (pack: ThemePack) => {
    setOpen(null);
    await applyPack(pack, TRIAL_SECONDS);
    triggerWheelOpenFeedback();
  };
  /** 去聊天里把「换装」那张表单摆出来 */
  const ask = (a: DressAsk) => { setOpen(null); useDressAsk.setState({ ask: a }); useNavigatorStore.getState().open(); };
  const exportPack = async (own: ThemePack) => {
    const pack = packForExport(own);
    try { await exportTextFile(packFileName(pack), packFileText(pack), { mime: 'application/json', title: pack.name }); }
    catch (e) { if (!isShareCancel(e)) setNote(e instanceof Error ? e.message : String(e)); }
  };
  const remove = async (pack: ThemePack) => {
    setSure(false);
    await removePack(pack.id);
    setOpen(null);
    refresh();
    offerVoiceBack(pack.id);
  };

  const p = open?.entry.pack;
  const using = !!p && active?.id === p.id;
  /** 让助手做的那些：导出前问一句署名和做法 */
  const mine = !!p?.id.startsWith('my.');
  return (
    <>
      <Row id="themePack">
        <div className="cg-stack">
          <Say>{t('pack.desc')}</Say>
          {packs.length > 0 && (
            <PickGrid cols={3} label={t('pack.title')}>
              {packs.map((e) => {
                const on = active?.id === e.pack.id;
                return <Pick key={e.pack.id} on={on} onPick={() => show({ entry: e, warnings: [], fresh: false })} label={e.pack.name} sub={on ? t(trying ? 'pack.trying' : 'pack.using') : e.pack.author} art={<PackThumb pack={e.pack} className="h-[104px] w-[74px]" />} />;
              })}
            </PickGrid>
          )}
          {kept && active?.id !== kept.packId && <Note testId="voice-left" action={<Btn small tone="soft" onClick={() => void restoreVoice()}>{t('voice.back.ok')}</Btn>}>{t('voice.left', { name: kept.packName })}</Note>}
          <Btn onClick={() => ask({})}>{t('pack.ask')}</Btn>
          <Btn disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? t('pack.importing') : t('pack.import')}</Btn>
          <Say><a href={DOCS_URL} target="_blank" rel="noopener noreferrer" className="cg-link">{t('pack.docs')}</a></Say>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" aria-label={t('pack.import')} data-testid="theme-pack-file" onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); }} />
        </div>
      </Row>

      <SheetModal
        isOpen={!!open}
        onClose={() => setOpen(null)}
        title={p?.name}
        footer={p && (using
          ? <SheetActions ok={t('pack.leave')} onOk={() => { leavePack(); setOpen(null); offerVoiceBack(p.id); }} />
          : <SheetActions ok={t('pack.try', { n: TRIAL_SECONDS })} onOk={() => void use(p)} onCancel={() => setOpen(null)} />)}
      >
        {p && (
          <div className="space-y-4">
            <div className="flex gap-4">
              <PackThumb pack={p} className="h-[136px] w-[96px]" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] text-gray-500 dark:text-gray-400">{t('pack.by', { author: p.author, version: p.version })}</p>
                {p.description && <p className="mt-1.5 text-[15px] leading-relaxed text-gray-900 dark:text-white">{p.description}</p>}
              </div>
            </div>
            <dl className="vf-group space-y-2">
              {[...changesOf(p), ...usageOf(p)].map(([k, v]) => (
                <div key={k} className="flex gap-3 text-[14px]">
                  <dt className="w-16 shrink-0 text-gray-500 dark:text-gray-400">{k}</dt>
                  <dd className="min-w-0 flex-1 font-bold text-gray-900 dark:text-white">{v}</dd>
                </div>
              ))}
            </dl>
            {/* 换上了才能分开要：只要它的颜色、不要它的用法，或者反过来 */}
            {using && p.flow && !trying && (
              <div className="vf-group">
                {(['look', 'use'] as const).map((k) => (
                  <div key={k} className="flex items-center gap-3 py-1.5">
                    <p className="min-w-0 flex-1"><b className="block text-[15px] text-gray-900 dark:text-white">{t(`pack.half.${k}`)}</b><small className="text-[12.5px] text-gray-500 dark:text-gray-400">{t(`pack.half.${k}.note`)}</small></p>
                    <Toggle checked={half[k]} onChange={(v) => setPackHalves({ ...half, [k]: v })} aria-label={t(`pack.half.${k}`)} />
                  </div>
                ))}
                {(!half.look && !half.use) || sorted ? <p className="mt-1 text-[12.5px] text-gray-500 dark:text-gray-400">{t(!half.look && !half.use ? 'pack.half.none' : 'pack.half.mine')}</p> : null}
              </div>
            )}
            <div className="text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">
              <p><b className="mr-1.5 text-gray-900 dark:text-white">{t('pack.license')}</b>{p.license}</p>
              {p.homepage && <p className="mt-1 break-all"><a href={p.homepage} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{p.homepage}</a></p>}
              {!open.entry.builtin && !mine && <p className="mt-2 text-gray-500 dark:text-gray-400">{t('pack.rights')}</p>}
            </div>
            {p.making && (p.making.said.length > 0 || p.making.from) && (
              <details className="text-[13px] text-gray-700 dark:text-gray-200">
                <summary className="cursor-pointer font-bold">{t('pack.making')}</summary>
                {p.making.from && <p className="mt-2">{t('pack.making.from', { name: p.making.from })}</p>}
                {p.making.said.length > 0 && <ol className="mt-2 list-decimal space-y-1.5 pl-5">{p.making.said.map((s, i) => <li key={i} className="leading-snug [overflow-wrap:anywhere]">{s}</li>)}</ol>}
              </details>
            )}
            {open.warnings.length > 0 && (
              <details className="text-[13px] text-gray-700 dark:text-gray-200">
                <summary className="cursor-pointer font-bold">{t('pack.warnings', { n: open.warnings.length })}</summary>
                <Issues list={open.warnings} max={12} />
              </details>
            )}
            {note && <p role="alert" className="text-[13px] text-red-500">{note}</p>}
            <div className="space-y-3">
              {using && !trying && p.voice && (kept?.packId === p.id
                ? <AltButton className="w-full" onClick={() => { setOpen(null); void restoreVoice(); }}>{t('pack.voice.back')}</AltButton>
                : <AltButton className="w-full" onClick={() => { setOpen(null); useVoiceAsk.setState({ ask: { mode: 'ask', pack: p } }); }}>{t('pack.voice.ask')}</AltButton>)}
              <div className="flex flex-wrap gap-3 [&>*]:flex-1">
                <AltButton onClick={() => ask({ packId: p.id, packName: p.name })}>{t('pack.ask.more')}</AltButton>
                <AltButton onClick={() => (mine ? setExporting(p) : void exportPack(p))}>{t(open.entry.builtin ? 'pack.export.base' : 'pack.export')}</AltButton>
              </div>
              {!open.entry.builtin && <DangerButton onClick={() => setSure(true)}>{t('pack.remove')}</DangerButton>}
            </div>
          </div>
        )}
      </SheetModal>

      <ExportSheet pack={exporting} onClose={() => setExporting(null)} onExport={(pack) => void exportPack(pack)} />

      <SheetModal isOpen={!!failed} onClose={() => setFailed(null)} position="center" title={t('pack.failed')} footer={<SheetActions ok={t('pack.gotIt')} onOk={() => setFailed(null)} />}>
        {failed && <Issues list={failed} max={8} />}
      </SheetModal>

      <ConfirmDialog isOpen={sure} tone="danger" title={t('pack.remove.title', { name: p?.name ?? '' })} description={t('pack.remove.note')} confirmText={t('pack.remove')} onConfirm={() => { if (p) void remove(p); }} onCancel={() => setSure(false)} />
    </>
  );
};
