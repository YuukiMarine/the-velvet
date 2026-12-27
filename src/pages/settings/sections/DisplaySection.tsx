/** 显示与动效：添加到桌面（在浏览器里开着时）、左侧栏（平板）、底部栏、背景动画、开屏动画、天气、背景图片。每张卡单独导出，旧版竖排按自己的顺序拼 */
import { useRef, useState, useSyncExternalStore } from 'react';
import type { ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { useUiChannel } from '@/ui/useUiChannel';
import { playSound } from '@/utils/feedback';
import { downscaleDataUrl } from '@/utils/imageCrop';
import { getLayoutModeVersion, setSidebarEnabled, sidebarEnabled, sidebarSettingVisible, subscribeLayoutMode } from '@/ui/layoutMode';
import { SplashScreen } from '@/components/SplashScreen';
import { WeatherSettings } from '@/components/settings/WeatherSettings';
import { NavEditor } from '@/components/nav/NavEditor';
import { useInstallEntry } from '@/components/install/useInstallEntry';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { copyTable, copyText } from '@/i18n/core';
import { Btn, Card, LinkValue, Pick, PickGrid, Row, Segmented, Slide, Toggle } from '../kit';
import { DAY_OPTIONS, SplashPick, SPLASH_OPTIONS, type SplashOpt } from '../pickers';

const useSettings = () => useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings })));
const useSidebar = () => { useSyncExternalStore(subscribeLayoutMode, getLayoutModeVersion); return { shown: sidebarSettingVisible(), on: sidebarEnabled() }; };

export const SidebarCard = ({ index }: { index?: number }) => {
  const { shown, on } = useSidebar();
  if (!shown) return null;
  return (
    <Card title="布局" index={index}>
      <Row id="sidebarLayout" label="左侧栏布局" info={SETTING_INFO.sidebarLayout}
        control={<Toggle checked={on} onChange={setSidebarEnabled} aria-label="左侧栏布局" />} />
    </Card>
  );
};

/** 首页和助手不动，其余三格拖上去就换；开着左侧栏时侧栏跟着同一个顺序 */
export const BottomBarCard = ({ index }: { index?: number }) => {
  const { shown, on } = useSidebar();
  return <Card title="底部栏" meta="首页和助手不动" index={index}><Row id="bottomNav"><NavEditor note={shown && on ? '左侧栏跟着同一个顺序' : '长按底部栏也能直接换'} /></Row></Card>;
};

/** 只在浏览器里开着时有：把 App 装到桌面 */
export const InstallCard = ({ index }: { index?: number }) => {
  const install = useInstallEntry();
  if (!install) return null;
  return <Card index={index}><Row id="install" label={install.title} control={<Btn small onClick={install.run} ariaLabel={`${install.title}：${install.action}`}>{install.action}</Btn>} /></Card>;
};

const ANIM_OPTIONS = copyTable([
  { value: 'aurora', label: '极光', desc: '柔和色块漂移' },
  { value: 'particles', label: '粒子', desc: '浮尘缓慢上升' },
  { value: 'wave', label: '渐变波', desc: '流动色彩背景' },
  { value: 'pulse', label: '脉冲', desc: '网格线呼吸' },
] as const);
type Anim = typeof ANIM_OPTIONS[number]['value'];

export const BgAnimCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings(), red = useUiChannel() === 'p5';
  if (settings.backgroundImage) return null;
  const now = (settings.backgroundAnimation ?? []) as Anim[];
  const flip = (v: Anim) => {
    // 最多两个：已满时再点第三个，挤掉最早开的那个
    const next = now.includes(v) ? now.filter((x) => x !== v) : [...now, v].slice(-2);
    // 红频道默认不开动画：在红主题下动开关 = 亲手开启，记 opt-in；清空收回
    updateSettings(red ? { backgroundAnimation: next, p5BgAnimOptIn: next.length > 0 } : { backgroundAnimation: next });
  };
  return (
    <Card title="背景动画" meta="最多两个" index={index}>
      <Row id="backgroundAnimation">
        <PickGrid cols={2} label="背景动画">{ANIM_OPTIONS.map((x) => <Pick key={x.value} on={now.includes(x.value)} onPick={() => flip(x.value)} label={copyText(x.label)} sub={copyText(x.desc)} pic={x.value} />)}</PickGrid>
      </Row>
    </Card>
  );
};

export const SplashCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  const when = settings.splashWhen ?? 'always', style = settings.splashStyle ?? 'velvet', [trying, setTrying] = useState(false);
  const picks = (list: SplashOpt[]) => list.map((x) => <SplashPick key={x.value} opt={x} on={style === x.value} onPick={() => { playSound(x.sound, 0.55); updateSettings({ splashStyle: x.value }); }} />);
  return (
    <Card title="开屏动画" index={index}>
      <Row id="splashWhen" label="什么时候放" info={SETTING_INFO.splashWhen}>
        <Segmented ariaLabel="什么时候放" size="sm" value={when} onChange={(v) => updateSettings({ splashWhen: v })}
          options={[{ value: 'always', label: '每次打开' }, { value: 'daily', label: '每天第一次' }, { value: 'never', label: '不放' }]} />
      </Row>
      {when !== 'never' && <>
        <Row id="splashStyle" label="开场动画"><PickGrid cols={3} label="开场动画">{picks(SPLASH_OPTIONS)}</PickGrid></Row>
        <Row id="splashDay" label="日期动画"><PickGrid cols={3} label="日期动画">{picks(DAY_OPTIONS)}</PickGrid></Row>
        <Row id="splashSpeed" label="速率">
          <Segmented ariaLabel="开屏速率" size="sm" value={(settings.splashSpeed ?? 'normal') as 'fast' | 'normal' | 'slow'} onChange={(v) => updateSettings({ splashSpeed: v })}
            options={[{ value: 'fast', label: '快' }, { value: 'normal', label: '正常' }, { value: 'slow', label: '慢' }]} />
        </Row>
        <Row label="放一遍看看" control={<Btn onClick={() => setTrying(true)}>试放</Btn>} />
      </>}
      {trying && createPortal(<SplashScreen isVisible onComplete={() => setTrying(false)} splashStyle={style} splashSpeed={settings.splashSpeed} />, document.body)}
    </Card>
  );
};

export const WeatherCard = ({ index }: { index?: number }) => <Card title="天气" info={SETTING_INFO.weather} index={index}><WeatherSettings /></Card>;

export const BgImageCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  const file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  // 拖动时每一格都写库会卡：先放在手边，松手再存
  const [draft, setDraft] = useState<number | null>(null), opacity = draft ?? settings.backgroundOpacity ?? 0.3;
  const save = () => { if (draft !== null) { updateSettings({ backgroundOpacity: draft }); setDraft(null); } };
  const load = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = ''; // 选同一张也要能再触发
    if (!picked) return;
    setBusy(true);
    const reader = new FileReader();
    reader.onerror = () => setBusy(false);
    reader.onload = () => {
      const raw = reader.result as string;
      // 长边缩到 2400px、质量 0.9：3 倍屏也够铺满；原图动辄 5MB，settings 每次读写都得搬它一遍
      void downscaleDataUrl(raw, 2400, 0.9).catch(() => raw).then((img) => updateSettings({ backgroundImage: img })).finally(() => setBusy(false));
    };
    reader.readAsDataURL(picked);
  };
  const has = !!settings.backgroundImage;
  return (
    <Card title="背景图片" index={index}>
      <Row id="backgroundImage">
        <div className="cg-stack">
          {has && <span className="cg-shot"><img src={settings.backgroundImage} alt="背景预览" /></span>}
          <div className="cg-acts">
            <Btn tone={has ? 'soft' : 'primary'} className={has ? '' : 'w-full'} disabled={busy} onClick={() => file.current?.click()}>{busy ? '正在处理…' : has ? '换一张' : '选择背景图片'}</Btn>
            {has && <Btn tone="danger" className="!w-auto px-5" onClick={() => updateSettings({ backgroundImage: undefined })}>移除</Btn>}
          </div>
          <input ref={file} type="file" accept="image/*" className="hidden" aria-label="选择背景图片" onChange={load} />
        </div>
      </Row>
      {has && (
        <>
          <Row id="backgroundOpacity" label="透明度" control={<LinkValue go={false}>{Math.round(opacity * 100)}%</LinkValue>}>
            <Slide lo="淡" hi="浓" min={0} max={1} step={0.05} value={opacity} aria-label="背景透明度" onChange={(e) => setDraft(parseFloat(e.target.value))} onPointerUp={save} onPointerCancel={save} onTouchEnd={save} onKeyUp={save} onBlur={save} />
          </Row>
          <Row label="背景方向">
            <Segmented ariaLabel="背景方向" value={settings.backgroundOrientation || 'landscape'} onChange={(v) => updateSettings({ backgroundOrientation: v })} options={[{ value: 'landscape', label: '横屏模式' }, { value: 'portrait', label: '竖屏模式' }]} />
          </Row>
        </>
      )}
    </Card>
  );
};

export const DisplaySection = () => (
  <>
    <InstallCard index={0} />
    <SidebarCard index={0} />
    <BottomBarCard index={1} />
    <BgAnimCard index={2} />
    <SplashCard index={3} />
    <WeatherCard index={4} />
    <BgImageCard index={5} />
  </>
);
