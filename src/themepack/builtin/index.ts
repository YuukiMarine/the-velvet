/**
 * 随 App 带的主题包。源文件在 theme-packs/<名字>/，改完跑 npm run theme:pack -- theme-packs/<名字> --builtin 重新生成这里的 JSON
 * （单测会核对两边一致）。内容按需加载：没打开过「主题包」的人不下载。
 */
import type { ThemePack } from '../contract';

export interface BuiltinPack { id: string; load: () => Promise<ThemePack> }

export const BUILTIN_PACKS: BuiltinPack[] = [
  // 只换长相
  { id: 'velvet.paper-lantern', load: () => import('./paper-lantern.json').then((m) => m.default as unknown as ThemePack) },
  // 换手感：换页没有动画，点了就到
  { id: 'velvet.handheld', load: () => import('./handheld.json').then((m) => m.default as unknown as ThemePack) },
  // 换一整套说法：五维变五门学科，试炼是自习
  { id: 'velvet.library', load: () => import('./library.json').then((m) => m.default as unknown as ThemePack) },
  // 换做事的办法：一次只看一张委托，往右划交差
  { id: 'velvet.guild', load: () => import('./guild.json').then((m) => m.default as unknown as ThemePack) },
];
