/** 显示与动效：左侧栏（平板）、底部栏、背景动画、开屏动画、天气、背景图片。每张卡单独导出，旧版竖排按自己的顺序拼 */
import { useRef, useState, useSyncExternalStore } from 'react';
import type { ChangeEvent } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { playSound } from '@/utils/feedback';
import { downscaleDataUrl } from '@/utils/imageCrop';
import { getLayoutModeVersion, setSidebarEnabled, sidebarEnabled, sidebarSettingVisible, subscribeLayoutMode } from '@/ui/layoutMode';
import { WeatherSettings } from '@/components/settings/WeatherSettings';
import { BottomNavPicker } from '@/components/settings/BottomNavPicker';
import { copyTable, copyText } from '@/i18n/core';
import { Btn, Card, LinkValue, Pick, PickGrid, Row, Segmented, Slide, Toggle } from '../kit';
import { SplashPick, SPLASH_OPTIONS } from '../pickers';

const useSettings = () => useAppStore(useShallow((s) => ({ settings: s.settings, updateSettings: s.updateSettings })));
const useSidebar = () => { useSyncExternalStore(subscribeLayoutMode, getLayoutModeVersion); return { shown: sidebarSettingVisible(), on: sidebarEnabled() }; };

export const SidebarCard = ({ index }: { index?: number }) => {
  const { shown, on } = useSidebar();
  if (!shown) return null;
  return (
    <Card title="布局" index={index}>
      <Row id="sidebarLayout" label="左侧栏布局" desc={on ? '宽屏时导航在左边一列；只影响这台设备' : '改用手机布局（底部导航），平板上按屏幕放大铺满'}
        control={<Toggle checked={on} onChange={setSidebarEnabled} aria-label="左侧栏布局" />} />
    </Card>
  );
};

/** 首页和助手固定，其余三格自己挑；开着左侧栏时侧栏跟着同一个顺序 */
export const BottomBarCard = ({ index }: { index?: number }) => {
  const { shown, on } = useSidebar();
  return <Card title="底部栏" meta={shown && on ? '首页和助手固定 · 左侧栏同序' : '首页和助手固定'} index={index}><BottomNavPicker /></Card>;
};

const ANIM_OPTIONS = copyTable([
  { value: 'aurora', label: '极光', desc: '柔和色块漂移' },
  { value: 'particles', label: '粒子', desc: '浮尘缓慢上升' },
  { value: 'wave', label: '渐变波', desc: '流动色彩背景' },
  { value: 'pulse', label: '脉冲', desc: '网格线呼吸' },
] as const);
type Anim = typeof ANIM_OPTIONS[number]['value'];

export const BgAnimCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings(), red = useAppStore((s) => s.user?.theme === 'red');
  if (settings.backgroundImage) return null;
  const now = (settings.backgroundAnimation ?? []) as Anim[];
  const flip = (v: Anim) => {
    // 最多两个：已满时再点第三个，挤掉最早开的那个
    const next = now.includes(v) ? now.filter((x) => x !== v) : [...now, v].slice(-2);
    // 红频道默认不开动画：在红主题下动开关 = 亲手开启，记 opt-in；清空收回
    updateSettings(red ? { backgroundAnimation: next, p5BgAnimOptIn: next.length > 0 } : { backgroundAnimation: next });
  };
  return (
    <Card title="背景动画" meta={red ? '最多开两个' : '最多开两个 · 跟随主题色'} index={index}>
      <Row id="backgroundAnimation">
        <PickGrid cols={2} label="背景动画">{ANIM_OPTIONS.map((x) => <Pick key={x.value} on={now.includes(x.value)} onPick={() => flip(x.value)} label={copyText(x.label)} sub={copyText(x.desc)} pic={x.value} />)}</PickGrid>
      </Row>
    </Card>
  );
};

export const SplashCard = ({ index }: { index?: number }) => {
  const { settings, updateSettings } = useSettings();
  return (
    <Card title="开屏动画" meta="启动时的过场" index={index}>
      <Row id="splashStyle">
        <PickGrid cols={2} label="开屏动画">
          {SPLASH_OPTIONS.map((x) => <SplashPick key={x.value} opt={x} on={(settings.splashStyle ?? 'velvet') === x.value} onPick={() => { playSound(x.sound, 0.55); updateSettings({ splashStyle: x.value }); }} />)}
        </PickGrid>
      </Row>
      <Row id="splashSpeed" label="开屏速率">
        <Segmented ariaLabel="开屏速率" size="sm" value={(settings.splashSpeed ?? 'normal') as 'fast' | 'normal' | 'slow'} onChange={(v) => updateSettings({ splashSpeed: v })}
          options={[{ value: 'fast', label: '快' }, { value: 'normal', label: '正常' }, { value: 'slow', label: '慢' }]} />
      </Row>
    </Card>
  );
};

export const WeatherCard = ({ index }: { index?: number }) => <Card title="天气" index={index}><WeatherSettings /></Card>;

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
    <Card title="背景图片" meta={has ? '已经换上' : '换上之后，背景动画会停下来'} index={index}>
      <Row id="backgroundImage">
        <div className="cg-stack">
          {has && <span className="cg-shot"><img src={settings.backgroundImage} alt="背景预览" /></span>}
          <div className="cg-acts">
            <Btn tone={has ? 'soft' : 'primary'} className={has ? '' : 'w-full'} disabled={busy} onClick={() => file.current?.click()}>{busy ? '正在处理…' : has ? '换一张' : '从相册选一张'}</Btn>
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
          <Row label="画面方向">
            <Segmented ariaLabel="背景方向" value={settings.backgroundOrientation || 'landscape'} onChange={(v) => updateSettings({ backgroundOrientation: v })} options={[{ value: 'landscape', label: '横屏' }, { value: 'portrait', label: '竖屏' }]} />
          </Row>
        </>
      )}
    </Card>
  );
};

export const DisplaySection = () => (
  <>
    <SidebarCard index={0} />
    <BottomBarCard index={1} />
    <BgAnimCard index={2} />
    <SplashCard index={3} />
    <WeatherCard index={4} />
    <BgImageCard index={5} />
  </>
);
