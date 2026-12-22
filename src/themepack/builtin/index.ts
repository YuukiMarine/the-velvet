/**
 * 随 App 带的主题包。源文件在 theme-packs/<名字>/，改完跑 npm run theme:pack -- theme-packs/<名字> --builtin 重新生成这里的 JSON
 * （单测会核对两边一致）。内容按需加载：没打开过「主题包」的人不下载。
 */
import type { ThemePack } from '../contract';

export interface BuiltinPack { id: string; load: () => Promise<ThemePack> }

export const BUILTIN_PACKS: BuiltinPack[] = [
  { id: 'velvet.paper-lantern', load: () => import('./paper-lantern.json').then((m) => m.default as unknown as ThemePack) },
];
