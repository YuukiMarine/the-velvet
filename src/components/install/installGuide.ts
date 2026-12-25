/**
 * 「添加到桌面」的字（第 39 批 g）：首页小卡、步骤抽屉、欢迎页都从这里取。
 *
 * 按钮的叫法照苹果中文手册和 Chrome 帮助页：共享 / 添加到主屏幕 / 作为网页 App 打开 / 添加、文件 → 添加到程序坞。
 * iOS 换大版本时看一眼 Safari 的共享按钮有没有挪位置（26 起收进了地址栏右边的「…」）。
 */
import { startsEmpty, type InstallWay } from '@/utils/installPrompt';

/** 步骤里嵌的小图标：和浏览器上那个按钮长一样，照着找 */
export type StepIcon = 'share' | 'dots' | 'kebab' | 'add' | 'install';
export type StepPart = string | { icon: StepIcon };
/** 第一步配的示意条：按钮在哪一带 */
export type SketchKind = 'safari' | 'safari-old' | 'ipad' | 'chrome-ios' | 'inapp' | 'mac';
export type StepAction = 'backup' | 'copyBackup';

export interface GuideStep {
  id: 'carry' | 'menu' | 'add' | 'confirm' | 'open';
  parts: StepPart[];
  note?: StepPart[];
  sketch?: SketchKind;
  action?: StepAction;
}

export interface GuideContext {
  way: InstallWay;
  /** iPhone / iPad：换浏览器时说 Safari；别的说浏览器 */
  ios: boolean;
  /** 在哪个 App 里开的（微信…）；认不出是 null */
  app: string | null;
  /** 这里已经有档案了：要多两步，把记录带过去 */
  hasArchive: boolean;
  /** 登录了云端 */
  loggedIn: boolean;
  /** 有内容、又没上云的（记账、愿望、助手的记忆）：换过去只登录是拉不回来的 */
  localOnly: string[];
}

/** 图标落在哪儿：iPhone / iPad 叫主屏幕，Mac 叫程序坞，别的叫桌面 @copy */
export const placeOf = (way: InstallWay): string => (/^(ios|ipad)-/.test(way) ? '主屏幕' : way === 'mac-safari' ? '程序坞' : '桌面');

/** 设置里那一行、步骤抽屉的标题 @copy */
export const installTitle = (way: InstallWay): string => (way === 'inapp' ? '换浏览器打开' : `添加到${placeOf(way)}`);

const ADD = { icon: 'add' } as const;
const SHARE = { icon: 'share' } as const;
// @copy
const moreNote = () => ['没看见就先点「查看更多」'];
// @copy
const webAppNote = () => ['「作为网页 App 打开」要开着'];

// @copy
function baseSteps({ way, ios }: Pick<GuideContext, 'way' | 'ios'>): GuideStep[] {
  switch (way) {
    case 'ios-safari':
      return [
        { id: 'menu', parts: ['点地址栏右边的', { icon: 'dots' }, '，再点', SHARE, '共享'], note: ['底栏上看得到', SHARE, '的，直接点它'], sketch: 'safari' },
        { id: 'add', parts: ['往下翻，点', ADD, '添加到主屏幕'], note: moreNote() },
        { id: 'confirm', parts: ['点「添加」'], note: webAppNote() },
      ];
    case 'ios-safari-old':
      return [
        { id: 'menu', parts: ['点屏幕底下正中间的', SHARE], sketch: 'safari-old' },
        { id: 'add', parts: ['往下翻，点', ADD, '添加到主屏幕'] },
        { id: 'confirm', parts: ['点右上角的「添加」'] },
      ];
    case 'ipad-safari':
      return [
        { id: 'menu', parts: ['点右上角的', SHARE], sketch: 'ipad' },
        { id: 'add', parts: ['点', ADD, '添加到主屏幕'], note: moreNote() },
        { id: 'confirm', parts: ['点「添加」'], note: webAppNote() },
      ];
    case 'ipad-safari-old':
      return [
        { id: 'menu', parts: ['点右上角的', SHARE], sketch: 'ipad' },
        { id: 'add', parts: ['点', ADD, '添加到主屏幕'] },
        { id: 'confirm', parts: ['点「添加」'] },
      ];
    case 'ios-chrome':
      return [
        { id: 'menu', parts: ['点地址栏右边的', SHARE], sketch: 'chrome-ios' },
        { id: 'add', parts: ['往下翻，点', ADD, '添加到主屏幕'] },
        { id: 'confirm', parts: ['点「添加」'] },
      ];
    case 'ios-other':
      return [
        { id: 'menu', parts: ['在浏览器的菜单里找', SHARE, '共享'], note: ['有的写「分享」'] },
        { id: 'add', parts: ['往下翻，点', ADD, '添加到主屏幕'], note: ['有的浏览器没有这一项，换 Safari 打开就有'] },
        { id: 'confirm', parts: ['点「添加」'] },
      ];
    case 'inapp':
      return [
        { id: 'menu', parts: ['点右上角的', { icon: 'dots' }], sketch: 'inapp' },
        ios
          ? { id: 'add', parts: ['选「在 Safari 中打开」'], note: ['各家叫法不一样，也有写「在默认浏览器中打开」的；没有的话，复制网址到 Safari 里打开'] }
          : { id: 'add', parts: ['选「在浏览器打开」'], note: ['没有的话，复制网址到浏览器里打开'] },
      ];
    case 'mac-safari':
      return [
        { id: 'menu', parts: ['点屏幕左上角的「文件」'], sketch: 'mac' },
        { id: 'add', parts: ['选「添加到程序坞」'] },
        { id: 'confirm', parts: ['点「添加」'] },
      ];
    case 'android-menu':
      return [
        { id: 'menu', parts: ['点浏览器的菜单', { icon: 'kebab' }] },
        { id: 'add', parts: ['选「安装应用」或「添加到主屏幕」'], note: ['有的浏览器只会放一个网址的快捷方式，点开还是网页；换 Chrome 或 Edge 装就是单独的应用'] },
      ];
    case 'desktop-other':
      return [
        { id: 'menu', parts: ['这个浏览器装不了，用 Chrome 或 Edge 打开这个网址'] },
        { id: 'add', parts: ['点地址栏右边的', { icon: 'install' }, '安装'] },
      ];
    default: // prompt（点一下就装，走不到这里；安装事件用掉了才会）/ desktop-chromium
      return [
        { id: 'add', parts: ['点地址栏右边的', { icon: 'install' }, '安装'], note: ['没看到这个图标，多半是已经装过了'] },
      ];
  }
}

/** 完整步骤。这里有档案、装完又是单独一份存储的，前面多「先带上备份」、后面多「到那边选它」 @copy */
export function installSteps(ctx: GuideContext): GuideStep[] {
  const steps = baseSteps(ctx);
  if (!ctx.hasArchive || !startsEmpty(ctx.way)) return steps;
  const inapp = ctx.way === 'inapp';
  const login = !ctx.loggedIn ? undefined
    : ctx.localOnly.length ? [`直接登录同一个账号也行，不过${ctx.localOnly.join('、')}没上云，要靠备份带过去`]
      : ['直接登录同一个账号也行'];
  return [
    inapp
      ? { id: 'carry', parts: ['先复制一份备份'], note: [`记录只存在${ctx.app ?? '这个 App'}里，换了浏览器打开是空的`], action: 'copyBackup' }
      : { id: 'carry', parts: ['先导出一份备份'], note: [`${placeOf(ctx.way)}上的是单独一份，第一次打开是空的`], action: 'backup' },
    ...steps,
    inapp
      ? { id: 'open', parts: ['在那边点「我已经是客人了」，粘贴备份'], note: login }
      : { id: 'open', parts: [`从${placeOf(ctx.way)}打开，点「搬过来」选备份`], note: login },
  ];
}

/** 首页那张小卡 @copy */
export function nudgeCopy(way: InstallWay, app: string | null, touch: boolean): { title: string; body: string; action: string } {
  if (way === 'inapp') {
    return { title: '换浏览器打开', body: app ? `现在是在${app}里开的网页，记录也只存在${app}里。` : '现在是在别的 App 里开的网页，换个地方打开就看不到这里的记录。', action: '怎么换' };
  }
  if (startsEmpty(way)) return { title: '放到主屏幕上用', body: '点图标就开，全屏。记录要带过去，步骤里有。', action: '怎么放' };
  return touch
    ? { title: '放到桌面上用', body: '点图标就开，全屏，没有地址栏。记录还是这一份。', action: '添加' }
    : { title: '装到桌面', body: '单独开一个窗口，不用再翻标签页。记录还是这一份。', action: '安装' };
}

/** 欢迎页（还没建档）那一条：装完是空的几种，得在建档之前说 @copy */
export function welcomeInstallCopy(way: InstallWay, app: string | null): { title?: string; body: string; action: string } {
  // 浏览器里打开的那条只留正文和按钮（审文案时作者定的：不要「先加到…再开始」那句标题）
  return way === 'inapp'
    ? { title: '先换浏览器打开', body: `在${app ?? '这个 App '}里建的档，换个地方就看不到了。`, action: '怎么换' }
    : { body: `在浏览器里建的档，从${placeOf(way)}打开看不到。`, action: '怎么加' };
}
