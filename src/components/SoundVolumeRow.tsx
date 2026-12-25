/**
 * 设置 → 声音 →「音量大小」。拖动时滑块走草稿值（受控值在异步写库期间会回跳），松手才落库，并按新音量响一声；
 * 「!」里写着音效走的哪条通道——iOS 用户点开截个图就能看出是不是掉进了「音量不可调」的那条路；真掉进去了，下面直接写出来。
 */
import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { getSoundPipelineInfo, playVolumePreview, type SoundPipelineInfo } from '@/utils/feedback';
import { LinkValue, Row, Slide } from '@/pages/settings/kit';

// @copy
const LAST_PLAYED_LABEL: Record<NonNullable<SoundPipelineInfo['lastPlayed']>, string> = {
  'buffer': 'Web Audio 缓冲（音量可调）',
  'element+gain': '原生播放 + 增益（音量可调）',
  'element': '原生播放（本机音量不可调）',
};

/** 松手 / 键盘松开才提交的滑条：拖动时只改草稿 */
export const useVolumeDraft = (value: number, commit: (v: number, moved: boolean) => void) => {
  const [draft, setDraft] = useState<number | null>(null);
  const done = () => { if (draft === null) return; setDraft(null); commit(draft, draft !== value); };
  return { shown: draft ?? value, setDraft, bind: { onPointerUp: done, onTouchEnd: done, onBlur: done, onKeyUp: (e: { key: string }) => { if (/^Arrow|^Home$|^End$|^Page/.test(e.key)) done(); } } };
};

export function SoundVolumeRow() {
  const { volume, updateSettings } = useAppStore(useShallow((s) => ({ volume: s.settings.soundVolume ?? 80, updateSettings: s.updateSettings })));
  const [info, setInfo] = useState<SoundPipelineInfo>(() => getSoundPipelineInfo());
  const { shown, setDraft, bind } = useVolumeDraft(volume, (v, moved) => { if (moved) void updateSettings({ soundVolume: v }); playVolumePreview(v); });

  // 试听后等一会儿再看通道（播放是异步的，走哪条路要等它跑完才知道）
  useEffect(() => {
    const t = window.setTimeout(() => setInfo(getSoundPipelineInfo()), 700);
    return () => window.clearTimeout(t);
  }, [volume]);

  const line = !info.webAudio && info.lastPlayed === null
    ? '音效通道：还没播过音效'
    : info.lastPlayed
      ? `音效通道：${LAST_PLAYED_LABEL[info.lastPlayed]}${info.fallbacks > 0 ? ` · 降级 ${info.fallbacks} 次` : ''}`
      : `音效通道：${info.webAudio ? 'Web Audio 就绪' : '无 AudioContext'}`;
  return (
    <Row
      id="soundVolume" label="音量大小" control={<LinkValue go={false}>{shown}%</LinkValue>}
      info={<span data-testid="sound-pipeline">松手会响一声试听。{line}{info.lastFallback && info.fallbacks > 0 ? `（最近：${info.lastFallback.reason}）` : ''}</span>}
      desc={info.lastPlayed === 'element' && '这台设备上调不了音效音量，请用手机的音量键。'}
    >
      <Slide min={0} max={100} step={5} value={shown} aria-label="音量大小" onChange={(e) => setDraft(Number(e.target.value))} {...bind} />
    </Row>
  );
}
