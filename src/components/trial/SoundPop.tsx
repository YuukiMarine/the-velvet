/**
 * 音律（第 38 批 w）：试炼的时候放点什么。白噪音四种，或者自己导入过的歌；点哪个马上响哪个。
 */
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Capacitor } from '@capacitor/core';
import { useAppStore } from '@/store';
import { LkIcon, type LkIconName } from '@/components/ledger/ui/icons';
import { LkPop } from '@/components/ledger/ui/Pop';
import { LkBtn, LkSeg, cx } from '@/components/ledger/ui/parts';
import type { BgmTrack } from '@/types';
import { BGM_MAX_TRACKS, importBgmTrack, listBgmTracks, unlockBgm } from '@/utils/bgm';
import { TRIAL_MUSIC_ALL, TRIAL_NOISES, type TrialNoise, type TrialSound } from '@/utils/trial';
import { setTrialPrefs, useTrialStore } from '@/utils/trialRun';
import { NOISE_NAMES, previewTrialSound, useTrialSound } from '@/utils/trialSound';
import { isSystemMuted } from '@/utils/nativeAudio';
import { Range } from '@/ui/components/Range';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

const NOISE_ICONS: Record<TrialNoise, LkIconName> = { rain: 'rain', wind: 'wind', sea: 'sea', fire: 'fire' };

/** 已经导入的歌；null = 还在读 */
export function useTracks(open = true): { tracks: BgmTrack[] | null; reload: () => Promise<void> } {
  const [tracks, setTracks] = useState<BgmTrack[] | null>(null);
  const reload = async () => setTracks(await listBgmTracks());
  useEffect(() => { if (open) void reload(); }, [open]);
  return { tracks, reload };
}

/** 选了什么，用几个字说（按钮上、立约那一页） */
export function useSoundName(): string {
  const sound = useTrialStore((s) => s.prefs.sound);
  const { tracks } = useTracks();
  // 刚在面板里导入的那首，上面那份还没有：换了选择再读一遍
  const [fresh, setFresh] = useState<BgmTrack[] | null>(null);
  useEffect(() => { if (sound?.kind === 'music') void listBgmTracks().then(setFresh); }, [sound]);
  if (!sound) return '';
  if (sound.kind === 'noise') return NOISE_NAMES[sound.id];
  if (sound.id === TRIAL_MUSIC_ALL) return copyText('全部歌');
  return (fresh ?? tracks)?.find((t) => t.id === sound.id)?.name ?? '';
}

/** 正在响：三根小柱子 */
const Bars = ({ still }: { still?: boolean }) => <span className={cx('ts-bars', still && 'still')} aria-hidden><i /><i /><i /></span>;

export function SoundPop({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { sound, volume } = useTrialStore(useShallow((s) => ({ sound: s.prefs.sound, volume: s.prefs.soundVolume })));
  const { live, trackId, broken } = useTrialSound();
  const { soundMuted, updateSettings } = useAppStore(useShallow((s) => ({ soundMuted: !!s.settings.soundMuted, updateSettings: s.updateSettings })));
  const { tracks, reload } = useTracks(open);
  const [tab, setTab] = useState<TrialSound['kind']>('noise');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTab(useTrialStore.getState().prefs.sound?.kind ?? 'noise');
    setError('');
    previewTrialSound(true);
    return () => previewTrialSound(false);
  }, [open]);

  const is = (kind: TrialSound['kind'], id: string) => sound?.kind === kind && sound.id === id;
  // 再点一下正在放的 = 关掉
  const pick = (next: TrialSound) => { unlockBgm(); setTrialPrefs({ sound: is(next.kind, next.id) && live ? null : { ...next } }); };
  const bring = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setError('');
    let first: BgmTrack | null = null;
    try {
      for (const f of Array.from(files)) { const t = await importBgmTrack(f, true); first = first ?? t; }
    } catch (e) { setError(e instanceof Error ? e.message : '没导进来，再试一次'); }
    await reload();
    if (first) setTrialPrefs({ sound: { kind: 'music', id: first.id } });
    setBusy(false);
    if (file.current) file.current.value = ''; // 选同一个文件也要能再触发
  };

  const n = tracks?.length ?? 0;
  const row = (id: string, name: string, tail: string) => {
    const on = is('music', id);
    const bad = broken.includes(id);
    // 轮着放的时候，下面那首正在响的也动
    const sounding = live === 'music' && (on || (is('music', TRIAL_MUSIC_ALL) && trackId === id));
    return (
      <button key={id} type="button" className="ts-row lk-s" aria-pressed={on} disabled={bad} onClick={() => pick({ kind: 'music', id })} data-testid="trial-track">
        <LkIcon name={id === TRIAL_MUSIC_ALL ? 'loop' : 'music'} size={18} /><span className="t lk-cut">{name}</span>
        {sounding ? <Bars /> : <em>{bad ? '这首放不出来' : tail}</em>}
      </button>
    );
  };
  const ios = Capacitor.getPlatform() === 'ios' || /iPhone|iPad|iPod/.test(navigator.userAgent);

  return (
    <LkPop open={open} onClose={onClose} title="音律" testId="trial-sound">
      <div className="tr-pop">
        <div className="ts-top">
          <LkSeg label="放什么" value={tab} onChange={setTab} items={[{ key: 'noise', label: '白噪音' }, { key: 'music', label: '音乐' }]} />
          {sound && <button type="button" className="lk-link" onClick={() => setTrialPrefs({ sound: null })} data-testid="trial-sound-off">关掉</button>}
        </div>

        {tab === 'noise' ? (
          <div className="ts-tiles" role="group" aria-label="白噪音">
            {TRIAL_NOISES.map((id) => (
              <button key={id} type="button" className="ts-tile lk-s" aria-pressed={is('noise', id)} onClick={() => pick({ kind: 'noise', id })} data-testid={`trial-noise-${id}`}>
                <LkIcon name={NOISE_ICONS[id]} size={30} sw={1.9} />{NOISE_NAMES[id]}
                {is('noise', id) && live === 'noise' && <Bars />}
              </button>
            ))}
          </div>
        ) : (
          <>
            <input ref={file} type="file" multiple accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac" className="hidden" onChange={(e) => void bring(e.target.files)} data-testid="trial-import" />
            {tracks !== null && n === 0 && (
              <>
                <p className="lk-fine">还没有导入过歌。从手机里选几首：只存在这台设备上，不上云；请只导入你有权使用的音频。</p>
                <LkBtn tone="pri" icon="plus" disabled={busy} onClick={() => { unlockBgm(); file.current?.click(); }}>{busy ? '导入中…' : '导入音乐'}</LkBtn>
              </>
            )}
            {n > 0 && (
              <div className="ts-list" role="group" aria-label="放哪首">
                {n > 1 && row(TRIAL_MUSIC_ALL, copyText('全部轮着放'), copyFill('{0} 首', n))}
                {(tracks ?? []).map((t) => row(t.id, t.name, ''))}
              </div>
            )}
            {n > 0 && (n < BGM_MAX_TRACKS
              ? <button type="button" className="lk-link ts-more" disabled={busy} onClick={() => { unlockBgm(); file.current?.click(); }}><LkIcon name="plus" size={16} sw={2.4} />{busy ? '导入中…' : `再导入一首（还能放 ${BGM_MAX_TRACKS - n} 首）`}</button>
              : <p className="lk-fine">最多放 {BGM_MAX_TRACKS} 首。想换的话，去设置里的「导入音乐」删掉几首。</p>)}
            {error && <p className="lk-fine ts-err">{error}</p>}
          </>
        )}

        <label className="ts-vol">
          <span>音量</span>
          <Range min={0} max={100} step={5} value={volume} aria-label="音律的音量" onChange={(e) => setTrialPrefs({ soundVolume: Number(e.target.value) })} />
          <b>{volume}</b>
        </label>
        {soundMuted
          ? <p className="lk-fine">App 现在是静音的，听不到。<button type="button" className="lk-link" onClick={() => void updateSettings({ soundMuted: false })}>取消静音</button></p>
          : isSystemMuted()
            ? <p className="lk-fine">手机现在是静音或振动，App 跟着不出声。想让它照样响，去设置里关掉「响应系统静音模式」。</p>
            : <p className="lk-fine">只在试炼的时候放，歇着就停。{ios ? '苹果手机锁屏以后会停声，回来接着放。' : ''}</p>}
      </div>
    </LkPop>
  );
}
