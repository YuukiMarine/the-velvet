/** 外观与声音：主题色（自定义主题还有色值 / 音效方案 / 塔罗卡面）、主题包、声音、夜间、背景音乐、换一版设置。每张卡单独导出，旧版竖排按自己的顺序拼 */
import { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, applyCustomThemeColor } from '@/store';
import { SoundVolumeRow } from '@/components/SoundVolumeRow';
import { BgmSettings } from '@/components/BgmSettings';
import { usesNewSettingsUi } from '@/utils/settingsUi';
import { useUiChannel } from '@/ui/useUiChannel';
import { ThemePackPanel } from '@/components/themepack/ThemePackPanel';
import { CUSTOM_HUE, THEMES, useThemePick } from '@/components/themepack/themes';
import { usePack } from '@/themepack/runtime';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { useT } from '@/i18n/core';
import { Card, PickGrid, Row, Toggle, Segmented, Input, useInHub } from '../kit';
import { ThemeSwatch } from '../pickers';

const useSettings = () => useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings })));

const isHex = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);

export const ThemeCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  const { pack, theme, hueOf, isOn, pick } = useThemePick();
  const [draft, setDraft] = useState(settings.customThemeColor || CUSTOM_HUE);
  const tint = (v: string) => { setDraft(v); if (isHex(v)) applyCustomThemeColor(v); };
  const save = () => { if (isHex(draft)) updateSettings({ customThemeColor: draft }); };
  return (
    <Card title="主题色" meta={pack ? pack.name : (THEMES.find((x) => x.value === theme) ?? THEMES[0]).label} index={index}>
      <Row id="theme">
        <PickGrid cols={5} label="主题色">{THEMES.map((x) => <ThemeSwatch key={x.value} label={x.label} color={hueOf(x)} on={isOn(x.value)} onPick={() => pick(x.value)} />)}</PickGrid>
      </Row>
      {!pack && theme !== 'custom' && (
        <Row id="plainUi" label="朴素界面" info={SETTING_INFO.plainUi}
          control={<Toggle checked={!!settings.plainUi} onChange={(v) => updateSettings({ plainUi: v })} aria-label="朴素界面" />} />
      )}
      {!pack && theme === 'custom' && (
        <>
          <Row id="customThemeColor" label="自定义颜色">
            <div className="flex items-center gap-3">
              <input type="color" className="cg-well" value={isHex(draft) ? draft : CUSTOM_HUE} aria-label="色盘" onChange={(e) => tint(e.target.value)} onBlur={save} />
              <Input type="text" value={draft} aria-label="HEX 色值" onChange={(e) => tint(e.target.value)} onBlur={save} placeholder="#6366F1" className="font-mono" />
            </div>
          </Row>
          <Row id="customSoundScheme" label="音效方案">
            <Segmented
              ariaLabel="音效方案" value={(settings.customSoundScheme ?? 'blue') as 'blue' | 'yellow' | 'red'} onChange={(v) => updateSettings({ customSoundScheme: v })}
              options={[{ value: 'blue', label: '清亮', hint: 'P3 风格' }, { value: 'yellow', label: '复古', hint: 'P4 风格' }, { value: 'red', label: '霓虹', hint: 'P5 风格' }]}
            />
          </Row>
          <Row id="customTarotSet" label="塔罗卡面" info={SETTING_INFO.customTarotSet}>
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
      <Row id="soundMuted" label="静音模式"
        control={<Toggle checked={!!settings.soundMuted} onChange={(v) => updateSettings({ soundMuted: v })} aria-label="静音模式" />} />
      {!settings.soundMuted && <SoundVolumeRow />}
      {Capacitor.isNativePlatform() && (
        <Row
          id="soundRespectSilent" label="响应系统静音模式"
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
      <Row id="darkMode" label="夜间模式"
        control={<Toggle checked={!!settings.darkMode} onChange={(v) => updateSettings({ darkMode: v })} aria-label="夜间模式" />} />
    </Card>
  );
};

export const MusicCard = ({ index }: { index?: number }) => <Card title="背景音乐" index={index}><BgmSettings /></Card>;

export const LayoutSwitchCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings(), hub = useInHub();
  return (
    <Card title="设置页" index={index}>
      <Row id="newSettingsUi" label="使用新版设置" info={hub ? undefined : SETTING_INFO.newSettingsUiOff}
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
