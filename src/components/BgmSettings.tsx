/**
 * 设置 → 背景音乐：把自己的歌导进来，挑它们在哪儿放。常态收着，点一下那行才展开。曲目本体只在本机（utils/bgm）。
 */
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { Toggle } from '@/components/Toggle';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useVolumeDraft } from '@/components/SoundVolumeRow';
import { Btn, LinkValue, Note, Row, Say, Select, Slide } from '@/pages/settings/kit';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { copyTable, copyText } from '@/i18n/core';
import type { BgmTrack, ThemeType } from '@/types';
import { BGM_MAX_TRACKS, bgmVolumeOf, getBgmState, importBgmTrack, listBgmTracks, previewBgmVolume, refreshBgm, removeBgmTrack, subscribeBgm, unlockBgm } from '@/utils/bgm';

const HOME: Array<{ theme: ThemeType; label: string }> = copyTable([
  { theme: 'blue', label: '蓝主题' },
  { theme: 'yellow', label: '黄主题' },
  { theme: 'red', label: '红主题' },
  { theme: 'pink', label: '粉主题' },
  { theme: 'custom', label: '自定义主题' },
]);
const sizeOf = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`);

const TrackRow = ({ label, value, none, tracks, onChange }: { label: string; value?: string; none: string; tracks: BgmTrack[]; onChange: (v: string) => void }) => (
  <Row label={label} control={<Select value={value ?? ''} aria-label={label} onChange={(e) => onChange(e.target.value)}><option value="">{none}</option>{tracks.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>} />
);

export function BgmSettings() {
  const { settings, updateSettings } = useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings })));
  const [open, setOpen] = useState(false), [tracks, setTracks] = useState<BgmTrack[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [doomed, setDoomed] = useState<BgmTrack | null>(null), [, bump] = useState(0);
  const file = useRef<HTMLInputElement>(null), now = getBgmState();
  const on = settings.bgmEnabled !== false, live = on && tracks.length > 0, full = tracks.length >= BGM_MAX_TRACKS;
  const volume = useVolumeDraft(bgmVolumeOf(settings), (v, moved) => { if (moved) void updateSettings({ bgmVolume: v }); });
  const reload = async () => setTracks(await listBgmTracks());
  useEffect(() => { void reload(); }, []);
  useEffect(() => subscribeBgm(() => bump((n) => n + 1)), []);

  const load = async (picked: File | undefined) => {
    if (!picked) return;
    setBusy(true); setError(null);
    try {
      unlockBgm();
      await importBgmTrack(picked);
      await reload();
      if (!settings.bgmNoticeSeen) void updateSettings({ bgmNoticeSeen: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : copyText('导入失败'));
    } finally {
      setBusy(false);
      if (file.current) file.current.value = ''; // 选同一个文件也要能再触发
    }
  };
  const home = (theme: ThemeType, id: string) => void updateSettings({ bgmHomeTrackIds: { ...settings.bgmHomeTrackIds, [theme]: id } });
  const playing = now.playing && tracks.find((x) => x.id === now.trackId)?.name;

  return (
    <>
      <Row
        id="bgm" attrs={{ 'data-testid': 'bgm-settings' }} open={open} onClick={() => setOpen(!open)} label="导入音乐" info={SETTING_INFO.bgm}
        control={<LinkValue>{tracks.length ? `${tracks.length} 首 · ${!live ? '已关闭' : now.playing ? '播放中' : '已开启'}` : '本机 BGM'}</LinkValue>}
      >
        <div className="cg-stack">
          <input ref={file} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac" className="hidden" aria-label="选择音乐文件" onChange={(e) => void load(e.target.files?.[0])} />
          <Btn disabled={busy || full} onClick={() => { unlockBgm(); file.current?.click(); }}>{busy ? '导入中…' : full ? `已满 ${BGM_MAX_TRACKS} 首` : '导入音乐'}</Btn>
          {!tracks.length && <Say>请只导入你有权使用的音频。</Say>}
          {error && <Note tone="warn">{error}</Note>}
        </div>
      </Row>
      {open && tracks.length > 0 && (
        <>
          <Row label="播放背景音乐" control={<Toggle checked={on} onChange={(v) => { unlockBgm(); void updateSettings({ bgmEnabled: v }); }} aria-label="播放背景音乐" />} />
          <Row label="音乐音量" desc={settings.soundMuted && '「静音模式」开着，音乐不出声。'} control={<LinkValue go={false}>{volume.shown}%</LinkValue>}>
            <Slide min={0} max={100} step={5} value={volume.shown} aria-label="音乐音量" onChange={(e) => { const v = Number(e.target.value); volume.setDraft(v); previewBgmVolume(v); }} {...volume.bind} />
          </Row>
          {tracks.map((x, i) => (
            <Row key={x.id} attrs={i ? undefined : { 'data-testid': 'bgm-tracks' }} free label={x.name} desc={`${sizeOf(x.size)}${now.playing && now.trackId === x.id ? ' · 播放中' : ''}`} control={<Btn small tone="soft" ariaLabel={`删除 ${x.name}`} onClick={() => setDoomed(x)}>删除</Btn>} />
          ))}
          <Row><Say>在哪里放哪首</Say></Row>
          <TrackRow label="战斗" none="跟随主页曲目" tracks={tracks} value={settings.bgmBattleTrackId} onChange={(v) => void updateSettings({ bgmBattleTrackId: v })} />
          <TrackRow label="Boss 战" none="跟随战斗曲目" tracks={tracks} value={settings.bgmBossTrackId} onChange={(v) => void updateSettings({ bgmBossTrackId: v })} />
          <TrackRow label="爬塔" none="跟随主页曲目" tracks={tracks} value={settings.bgmTowerTrackId} onChange={(v) => void updateSettings({ bgmTowerTrackId: v })} />
          <Row><Say>各主题的主页默认曲目</Say></Row>
          {HOME.map((x) => <TrackRow key={x.theme} label={copyText(x.label)} none="不放" tracks={tracks} value={settings.bgmHomeTrackIds?.[x.theme]} onChange={(v) => home(x.theme, v)} />)}
          <Row free label="现在" desc={<span data-testid="bgm-now">{playing ? `正在播放：${playing}` : live ? '现在没有在放（当前场景没选曲，或 App 在后台）' : '已关闭'}</span>} control={<Btn small tone="soft" onClick={() => { unlockBgm(); void refreshBgm(); }}>没响？点一下重放</Btn>} />
        </>
      )}
      <ConfirmDialog isOpen={!!doomed} tone="danger" title={`删除「${doomed?.name ?? ''}」？`} confirmText="删除" onCancel={() => setDoomed(null)}
        onConfirm={() => { if (doomed) void removeBgmTrack(doomed.id).then(reload); setDoomed(null); }} />
    </>
  );
}
