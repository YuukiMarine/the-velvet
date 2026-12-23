/** 外观与声音：主题色（自定义主题还有色值 / 音效方案 / 塔罗卡面）、主题包、声音、夜间、背景音乐、换一版设置。每张卡单独导出，旧版竖排按自己的顺序拼 */
import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, applyCustomThemeColor } from '@/store';
import { triggerThemeSwitchFeedback } from '@/utils/feedback';
import type { ThemeType } from '@/types';
import { SoundVolumeRow } from '@/components/SoundVolumeRow';
import { BgmSettings } from '@/components/BgmSettings';
import { usesNewSettingsUi } from '@/utils/settingsUi';
import { useUiChannel } from '@/ui/useUiChannel';
import { ThemePackPanel } from '@/components/themepack/ThemePackPanel';
import { usePack } from '@/themepack/runtime';
import { copyTable, copyText, useT } from '@/i18n/core';
import { Card, PickGrid, Row, Toggle, Segmented, Input, useInHub } from '../kit';
import { ThemeSwatch } from '../pickers';

const useSettings = () => useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings })));

const THEMES: Array<{ value: ThemeType; label: string; color: string }> = copyTable([
  { value: 'blue', label: '蓝色', color: '#3B82F6' },
  { value: 'yellow', label: '黄色', color: '#F59E0B' },
  { value: 'red', label: '红色', color: '#EF4444' },
  { value: 'pink', label: '粉色', color: '#EC4899' },
  { value: 'custom', label: '自定义', color: '' },
]);
const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

export const ThemeCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  const theme = useAppStore((s) => s.user?.theme), setTheme = useAppStore((s) => s.setTheme);
  // 用着主题包时五个色块都不算选中：点其中一个 = 停用主题包
  const pack = usePack();
  const [draft, setDraft] = useState(settings.customThemeColor || '#1c1c1c');
  const pick = (value: ThemeType) => {
    triggerThemeSwitchFeedback(value);
    setTheme(value);
    if (value !== 'custom') return;
    const color = settings.customThemeColor || draft;
    applyCustomThemeColor(color);
    if (!settings.customThemeColor) updateSettings({ customThemeColor: color });
  };
  const tint = (v: string) => { setDraft(v); if (isHex(v)) applyCustomThemeColor(v); };
  const save = () => { if (isHex(draft)) updateSettings({ customThemeColor: draft }); };
  return (
    <Card title="主题色" meta={pack ? pack.name : copyText(THEMES.find((x) => x.value === theme)?.label ?? '蓝色')} index={index}>
      <Row id="theme">
        <PickGrid cols={5} label="主题色">{THEMES.map((x) => <ThemeSwatch key={x.value} label={copyText(x.label)} color={x.color || settings.customThemeColor || '#1c1c1c'} on={!pack && theme === x.value} onPick={() => pick(x.value)} />)}</PickGrid>
      </Row>
      {!pack && theme === 'custom' && (
        <>
          <Row id="customThemeColor" label="自定义颜色" desc="输入 HEX 色值，或者点左边的色块挑">
            <div className="flex items-center gap-3">
              <input type="color" className="cg-well" value={isHex(draft) ? draft : '#1c1c1c'} aria-label="色盘" onChange={(e) => tint(e.target.value)} onBlur={save} />
              <Input type="text" value={draft} aria-label="HEX 色值" onChange={(e) => tint(e.target.value)} onBlur={save} placeholder="#6366F1" className="font-mono" />
            </div>
          </Row>
          <Row id="customSoundScheme" label="音效方案" desc="自定义主题借用哪一套音效">
            <Segmented
              ariaLabel="音效方案" value={(settings.customSoundScheme ?? 'blue') as 'blue' | 'yellow' | 'red'} onChange={(v) => updateSettings({ customSoundScheme: v })}
              options={[{ value: 'blue', label: '清亮', hint: 'P3 风格' }, { value: 'yellow', label: '复古', hint: 'P4 风格' }, { value: 'red', label: '霓虹', hint: 'P5 风格' }]}
            />
          </Row>
          <Row id="customTarotSet" label="塔罗卡面" desc="换的是星象页抽到的牌长什么样；小组件上的牌面不跟随，始终是蓝那套">
            <Segmented
              ariaLabel="塔罗卡面" value={(settings.customTarotSet ?? 'p3') as 'p3' | 'p4' | 'p5'} onChange={(v) => updateSettings({ customTarotSet: v })}
              options={[{ value: 'p3', label: '蓝' }, { value: 'p4', label: '黄' }, { value: 'p5', label: '红' }]}
            />
          </Row>
        </>
      )}
    </Card>
  );
};

export const PackCard = ({ index }: { index?: number }) => {
  const pack = usePack(), t = useT();
  return <Card title={t('pack.title')} meta={pack ? pack.name : undefined} index={index}><ThemePackPanel /></Card>;
};

export const SoundCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  const ios = Capacitor.getPlatform() === 'ios', respect = settings.soundRespectSilent ?? ios;
  return (
    <Card title="声音" index={index}>
      <Row id="soundMuted" label="静音模式" desc="开启后所有音效静音"
        control={<Toggle checked={!!settings.soundMuted} onChange={(v) => updateSettings({ soundMuted: v })} aria-label="静音模式" />} />
      {!settings.soundMuted && <SoundVolumeRow />}
      {Capacitor.isNativePlatform() && (
        <Row
          id="soundRespectSilent" label="响应系统静音模式"
          desc={ios
            ? (respect ? '手机拨到静音时，这里的音效和音乐也不出声' : '静音拨键不影响这里的音效和音乐（和视频类 App 一样）')
            : (respect ? '手机处于静音 / 振动时，这里的音效和音乐也不出声' : '手机静音 / 振动时照常出声（安卓的媒体音量本来就不受静音影响）')}
          control={<Toggle checked={respect} onChange={(v) => updateSettings({ soundRespectSilent: v })} aria-label="响应系统静音模式" />}
        />
      )}
    </Card>
  );
};

/** 红频道没有夜间：设置中心里不列这张；旧版竖排一直列着，留给「在红里先定好、换回别的颜色再看」 */
export const NightCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  const red = useUiChannel() === 'p5', hub = useInHub();
  if (red && hub) return null;
  return (
    <Card title="夜间" index={index}>
      <Row id="darkMode" label="夜间模式" desc="降低屏幕亮度，保护眼睛"
        control={<Toggle checked={!!settings.darkMode} onChange={(v) => updateSettings({ darkMode: v })} aria-label="夜间模式" />} />
    </Card>
  );
};

export const MusicCard = ({ index }: { index?: number }) => <Card title="背景音乐" index={index}><BgmSettings /></Card>;

export const LayoutSwitchCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings(), hub = useInHub();
  return (
    <Card title="设置页" index={index}>
      <Row id="newSettingsUi" label="使用新版设置"
        desc={hub ? '关掉就回到竖排的旧设置页；想再换回来，在那边「主题」最下面打开' : '打开就换成宫格式的新设置页（还在逐步开放）；两版改的是同一份数据，随时能换回来'}
        control={<Toggle checked={usesNewSettingsUi(settings)} onChange={(v) => updateSettings({ newSettingsUi: v })} aria-label="使用新版设置" />} />
    </Card>
  );
};

export const AppearanceSection = () => (
  <>
    <ThemeCard index={0} />
    <PackCard index={1} />
    <SoundCard index={2} />
    <NightCard index={3} />
    <MusicCard index={4} />
    <LayoutSwitchCard index={5} />
  </>
);
