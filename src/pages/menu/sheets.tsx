/** 主菜单上点开的三张面板：用户资料、主题、关于。三个频道和自定义主题的菜单共用 */
import { useEffect, useState, type RefObject } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { ThemeThumb } from '@/components/themepack/PackThumb';
import { THEMES, useThemePick } from '@/components/themepack/themes';
import { UserProfileCard } from '@/components/UserProfileCard';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import { copyText } from '@/i18n/core';
import { openSettingsAt } from '@/pages/settings/nav';
import { useAppStore } from '@/store';
import { Mark } from '@/ui/Mark';
import { AltButton, CheckRow, Chips, Entry, Field, FormNote } from '@/ui/dialog/parts';
import { checkForUpdate, privacyLink, UPDATE_LINK, useAppUpdate } from '@/utils/appUpdate';
import './sheets.css';

interface Props { open: boolean; onClose: () => void }

export const ProfileSheet = ({ open, onClose }: Props) => <SheetModal isOpen={open} onClose={onClose} title="用户资料"><UserProfileCard /></SheetModal>;

/** 主题：五张小样，点哪张整个房间当场换掉；自定义色、音效、主题包在设置里 */
export const ThemeSheet = ({ open, onClose }: Props) => {
  const { pack, theme, hueOf, isOn, pick } = useThemePick(), plain = useAppStore((s) => !!s.settings.plainUi) && !pack, updateSettings = useAppStore((s) => s.updateSettings);
  return (
    <SheetModal isOpen={open} onClose={onClose} title="主题">
      <div className="space-y-5">
        <Field group label="选一套，整个房间随之换样" hint={pack ? <>正用着主题包「{pack.name}」，点任何一套就换下它</> : undefined}>
          <Chips
            pics cols={5} label="主题" value={THEMES.find((x) => isOn(x.value))?.value ?? ''} onPick={(v) => { const to = THEMES.find((x) => x.value === v); if (to) pick(to.value); }}
            items={THEMES.map((x) => ({ value: x.value, aria: `切换主题：${x.label}`, label: <><ThemeThumb theme={x.value} hue={hueOf(x)} plain={plain} className="h-[72px] w-[51px]" /><b>{x.label}</b></> }))}
          />
        </Field>
        {!pack && theme !== 'custom' && <CheckRow title="朴素界面" hint={SETTING_INFO.plainUi} checked={plain} onChange={(v) => void updateSettings({ plainUi: v })} />}
        <AltButton className="w-full" onClick={() => { onClose(); openSettingsAt('appearance'); }}>更多主题设置（自定义色 / 音效 / 主题包）</AltButton>
      </div>
    </SheetModal>
  );
};

/** 催更 / 内测群（QQ） */
const QQ_GROUP = '1005276503';
/** 走 QQ 的加群 scheme 直达群名片页；没装 QQ、系统拦掉 scheme 时（页面还停在原地）退化为复制群号 */
const joinGroup = (onCopied: () => void) => {
  try { window.location.href = `mqqapi://card/show_pslcard?src_type=internal&version=1&uin=${QQ_GROUP}&card_type=group&source=qrcode`; } catch { /* scheme 不可用时走下面的兜底 */ }
  window.setTimeout(() => {
    // 已经跳去 QQ 了就什么都不做；还在前台说明 scheme 没被接住
    if (document.visibilityState !== 'visible') return;
    if (navigator.clipboard?.writeText) void navigator.clipboard.writeText(QQ_GROUP).then(onCopied, onCopied);
    else onCopied();
  }, 1200);
};

/** 作者的署名写成变量：主题包能换 App 的名字，换不掉是谁做的 */
const AUTHOR = 'IIInk', AUTHOR_GITHUB = '@YuukiMarine', AUTHOR_BILIBILI = String('@关注阿茗谢谢喵');

/** 关于。有新版本时最上面多一条，点了去 B 站动态（安卓包在那儿发）。寄语逐字保留 */
export const AboutSheet = ({ open, onClose, originRef }: Props & { originRef?: RefObject<HTMLElement> }) => {
  const upd = useAppUpdate(), [copied, setCopied] = useState(false);
  useEffect(() => { if (open) void checkForUpdate(); }, [open]);
  useEffect(() => { if (!copied) return; const id = window.setTimeout(() => setCopied(false), 2600); return () => window.clearTimeout(id); }, [copied]);
  const go = <Mark name="play" size={13} />;
  return (
    <SheetModal isOpen={open} onClose={onClose} title="关于" originRef={originRef}>
      <div className="space-y-4">
        <header className="menu-ab">
          <Mark name="butterfly" size={56} />
          <h3>靛蓝色房间</h3>
          <p>JRPG Growth Tracker</p>
          <small>v{upd.current}</small>
        </header>
        <div className="space-y-2">
          {upd.hasUpdate && <Entry fresh href={UPDATE_LINK} face={<Mark name="spark" size={19} />} text={<>有新版本 v{upd.latest}</>} note="去 B 站动态看看" side={go} />}
          <Entry face={<Mark name="pen" size={18} />} text={AUTHOR} note="作者" />
          <Entry href="https://github.com/YuukiMarine" face={<Mark name="star" size={19} />} text={AUTHOR_GITHUB} note="GitHub" side={go} />
          <Entry href="https://space.bilibili.com/15727079" face={<Mark name="tv" size={19} />} text={AUTHOR_BILIBILI} note="Bilibili" side={go} />
          <Entry onTap={() => joinGroup(() => setCopied(true))} face={<Mark name="pair" size={19} />} text={QQ_GROUP} note="催更 / 内测群" side={go} />
          {/* 应用里得点得到（App Store 5.1.1(i)），读「健康」的更是（第 38 批 kk） */}
          <Entry href={privacyLink()} face={<Mark name="shield" size={19} />} text="看一看" note="隐私政策" side={go} />
        </div>
        <FormNote>{copied && copyText('没能唤起 QQ，群号已复制，手动搜一下就行')}</FormNote>
        <footer className="menu-ab">
          <small>100%用爱发电，用得习惯欢迎点个star或者关注b站获取更新动态喵</small>
          <small>I am thou, thou art I...</small>
        </footer>
      </div>
    </SheetModal>
  );
};
