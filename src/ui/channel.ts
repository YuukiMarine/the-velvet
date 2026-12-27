/**
 * Channel（频道）系统 —— PERSONA_UI_REWRITE_GUIDE.md §3.1 / §12.2 的工程入口。
 *
 * 「主题色」与「频道」是两层：
 *   - data-theme（既有）：驱动 --color-primary 等强调色，pink/custom 也有效。
 *   - data-ui-channel（本模块）：驱动 --ui-* 频道 token（舞台底色/纸面/描边/裁切/噪点），
 *     只有三大频道有完整视觉语言，其余落 neutral（继承 :root 缺省中性值）。
 *
 * 映射关系（FS2 起）：red→p5 / yellow→p4 / blue·pink→p3 / custom→neutral。
 *   · 粉不是第四个频道，是 **P3 的换色皮**：走同一套 p3 结构，
 *     配色由 :root[data-theme="pink"] 覆盖 --p3r-* / --p3nav-* 变量族实现
 *     （P3 kit 的颜色全是带 fallback 的 CSS 变量，天生就是为换色留的口子）。
 *   · custom 是唯一的 neutral：无频道戏剧化的干净中性皮（斜界也在那边归零）。
 * 挂载时机与 data-theme 完全同步（store 三个写点），不单独持久化。
 */
import type { ThemeType } from '@/types';
import { pokePackForm } from '@/themepack/runtime';

export type UIChannel = 'p5' | 'p4' | 'p3' | 'neutral';

export const themeToChannel = (theme: ThemeType | undefined | null): UIChannel => {
  switch (theme) {
    case 'red': return 'p5';
    case 'yellow': return 'p4';
    case 'blue': return 'p3';
    case 'pink': return 'p3';
    default: return 'neutral';
  }
};

/**
 * 朴素界面（settings.plainUi）：主题色不动，频道一律当 neutral。蓝另外挂 data-classic（粉不挂，和黄、红一样用素的）——
 * 外壳（页头、标题、底栏、「接入」键）和首页、菜单照 V2.8.6 那版蓝色界面画，内容板套它的浅色斜切（components/classic）。
 * store 写皮肤的时候先告诉这里；themeToChannel 只管「这个颜色归哪个频道」，主题包借版式还用它。
 */
let plainOn = false;
export const setPlainUi = (on: boolean): void => { plainOn = on; };
/** 这套主题现在用哪个频道的画法 */
export const skinChannel = (theme: ThemeType | undefined | null): UIChannel => (plainOn ? 'neutral' : themeToChannel(theme));
const isClassic = (theme: ThemeType | undefined | null): boolean => plainOn && theme === 'blue';

/** 与 setAttribute('data-theme', …) 成对调用；neutral 时移除属性走 :root 缺省 */
export const applyUiChannel = (theme: ThemeType | undefined | null): void => {
  const channel = skinChannel(theme);
  document.documentElement.toggleAttribute('data-classic', isClassic(theme));
  if (channel === 'neutral') {
    document.documentElement.removeAttribute('data-ui-channel');
  } else if (document.documentElement.getAttribute('data-ui-channel') !== channel) {
    // 每次写库后都会重画一遍皮肤：值没变就别写，写了等于叫醒所有盯着这个属性的组件
    document.documentElement.setAttribute('data-ui-channel', channel);
  }
};

/** 当前频道（渲染期读取用；响应式场景请观察 html 属性变化或订阅 store 的 user.theme） */
export const currentChannel = (): UIChannel =>
  (document.documentElement.getAttribute('data-ui-channel') as UIChannel | null) ?? 'neutral';

/** 整屏幕布用哪套：旧蓝的外壳是蓝频道那套（见 useShellChannel），泼一片深蓝，不落黑幕 */
export const shellChannel = (): UIChannel => (document.documentElement.hasAttribute('data-classic') ? 'p3' : currentChannel());

/**
 * 全局 .dark class 的唯一闸门 —— 红频道（P5）铁律不响应夜间模式。
 *
 * 红主题的设置页已把夜间开关移除，但用户可能在别的主题开着夜间再切回红：
 * darkMode 设置仍是 true，若照旧把 .dark 挂上 <html>，Tailwind 的 dark: 变体
 * 就会在红频道整站点火（用户上报：星象页运势文字翻浅色）。
 * 所有想写 .dark 的写点（App 效应、store 的设置/加载/换肤）一律经过这里；
 * 依赖 data-ui-channel 已就位，因此必须在 applyUiChannel 之后调用。
 */
export const syncDarkClass = (darkMode: boolean): void => {
  document.documentElement.classList.toggle('dark', darkMode && currentChannel() !== 'p5');
  pokePackForm();
  noteSkin();
};

/**
 * 把这次的皮肤记在本机，下次打开时 index.html 在第一帧之前就挂上：以前读完库才知道是哪套，
 * 开屏关掉的人会先看到一下灰白、再跳成自己的颜色。键名和字段两处一致，改一处要改两处。
 */
let noted = '';
const noteSkin = (): void => {
  const d = document.documentElement, v = JSON.stringify({ t: d.getAttribute('data-theme') ?? '', c: d.getAttribute('data-ui-channel') ?? '', d: d.classList.contains('dark'), k: d.getAttribute('data-classic') != null });
  if (v === noted) return;
  noted = v;
  try { localStorage.setItem('velvet:skin.v1', v); } catch { /* 存不下就还是老样子 */ }
};
