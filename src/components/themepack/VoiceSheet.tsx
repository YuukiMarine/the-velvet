/**
 * 「一整套说法」逐样问（第 51 批 e）：五维、等级称号、成就、助手的人格，每样写着原来是什么、换成什么，挑了才换。
 * 人格那一段会写进给 AI 的话里，是别人写的，所以全文摆出来给他看，默认不挑。
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { showLkToast } from '@/components/ledger/ui/toast';
import { SheetModal } from '@/components/SheetModal';
import { Toggle } from '@/components/Toggle';
import { applyVoice, closeVoiceAsk, restoreVoice, sayNoToVoice, useVoiceAsk, voiceParts, type VoicePart } from '@/flow/voice';
import { t } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import { useAppStore } from '@/store';
import type { ThemePack } from '@/themepack/contract';
import type { AttributeId } from '@/types';
import { SheetActions } from '@/ui/dialog/parts';
import './voice.css';

const To = ({ a, b }: { a: string; b: string }) => <span className="vo-to"><s>{a}</s><i aria-hidden />{b}</span>;

/** 每一样的前后对照，最多摆几条，多的写一共几条 */
const useLook = (pack: ThemePack): Record<VoicePart, ReactNode> => {
  const s = useAppStore((x) => x.settings), rows = useAppStore((x) => x.achievements), v = pack.voice!;
  const names = Object.entries(v.attributes ?? {}).filter(([id, name]) => s.attributeNames[id as AttributeId] !== name);
  const awards = rows.flatMap((a) => { const x = v.achievements?.[a.id]; return x && ((x.title && x.title !== a.title) || (x.text && x.text !== a.description)) ? [{ a, x }] : []; });
  return {
    attributes: names.map(([id, name]) => <To key={id} a={s.attributeNames[id as AttributeId]} b={name!} />),
    levels: Object.entries(v.levels ?? {}).slice(0, 3).map(([id, list]) => <span key={id} className="vo-line"><b>{v.attributes?.[id as AttributeId] ?? s.attributeNames[id as AttributeId]}</b>{list!.slice(0, s.levelThresholds.length).map((x, i) => <i key={i}>{x}</i>)}</span>),
    achievements: <>{awards.slice(0, 3).map(({ a, x }) => <To key={a.id} a={a.title} b={x.title ?? a.title} />)}{awards.length > 3 && <span className="vo-more">{t('voice.more', { n: awards.length })}</span>}</>,
    persona: v.persona && <details className="vo-who"><summary>{v.persona.name}</summary><p>{v.persona.text}</p></details>,
  };
};

const Ask = ({ pack }: { pack: ThemePack }) => {
  const settings = useAppStore((s) => s.settings), rows = useAppStore((s) => s.achievements);
  const parts = voiceParts(pack.voice, settings, rows), look = useLook(pack), [off, setOff] = useState<VoicePart[]>(['persona']), [busy, setBusy] = useState(false);
  const on = parts.filter((p) => !off.includes(p));
  const go = async () => {
    if (!on.length) { sayNoToVoice(pack); closeVoiceAsk(); return; }
    setBusy(true);
    try { await applyVoice(pack, on); closeVoiceAsk(); showLkToast({ text: t('voice.done'), icon: 'okc', action: { label: t('voice.undo'), run: () => restoreVoice() } }); } finally { setBusy(false); }
  };
  return (
    <div className="vo">
      <p className="vo-say">{t('voice.ask', { name: pack.name })}</p>
      {parts.map((p) => (
        <section key={p} data-voice={p} data-off={off.includes(p) || undefined}>
          <header><b>{t(`voice.${p}` as CopyKey)}</b><Toggle checked={!off.includes(p)} onChange={(v) => setOff(v ? off.filter((x) => x !== p) : [...off, p])} aria-label={t(`voice.${p}` as CopyKey)} /></header>
          {p === 'persona' && <small>{t('voice.persona.note')}</small>}
          <div>{look[p]}</div>
        </section>
      ))}
      <SheetActions ok={on.length ? t('voice.ok', { n: on.length }) : t('voice.none')} cancel={t('voice.later')} disabled={busy} onOk={() => void go()} onCancel={() => { sayNoToVoice(pack); closeVoiceAsk(); }} />
    </div>
  );
};

export default function VoiceSheet() {
  const ask = useVoiceAsk((s) => s.ask), kept = useAppStore((s) => s.settings.voiceKept), [last, setLast] = useState(ask);
  // 收起来的动画还要画刚才那张
  useEffect(() => { if (ask) setLast(ask); }, [ask]);
  const now = ask ?? last;
  return (
    <SheetModal isOpen={!!ask} onClose={closeVoiceAsk} title={t(now?.mode === 'back' ? 'voice.back.title' : 'voice.title')}>
      {now?.mode === 'ask' && <Ask key={now.pack.id + now.pack.version} pack={now.pack} />}
      {now?.mode === 'back' && (
        <div className="vo">
          <p className="vo-say">{t('voice.back', { name: kept?.packName ?? '' })}</p>
          <SheetActions ok={t('voice.back.ok')} cancel={t('voice.back.no')} onOk={() => { closeVoiceAsk(); void restoreVoice().then(() => showLkToast({ text: t('voice.back.done'), icon: 'okc' })); }} onCancel={closeVoiceAsk} />
        </div>
      )}
    </SheetModal>
  );
}
