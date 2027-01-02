/** 读一个主题包文件夹：pack.json 里写的相对路径换成内嵌素材。打包命令和单测共用 */
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { FONT_SLOTS, OWN_FONTS } from '../src/themepack/contract';

const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.webm': 'audio/webm',
};

export interface FolderPack { raw: Record<string, unknown>; errors: string[] }

export const readPackFolder = (dir: string): FolderPack => {
  const root = resolve(dir), file = join(root, 'pack.json'), errors: string[] = [];
  if (!existsSync(file)) return { raw: {}, errors: [`${dir} 里没有 pack.json`] };
  let raw: Record<string, unknown>;
  try { raw = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as Record<string, unknown>; }
  catch (e) { return { raw: {}, errors: [`pack.json 不是合法的 JSON：${e instanceof Error ? e.message : String(e)}`] }; }
  const assets = raw.assets as Record<string, Record<string, unknown>> | undefined;
  for (const [kind, slots] of Object.entries(assets ?? {})) {
    for (const [slot, value] of Object.entries(slots ?? {})) {
      if (typeof value !== 'string' || value.startsWith('data:')) continue;
      // "body": "display" = 和 display 用同一份字体，"serif" = App 自带的宋体：都不是文件名
      if (kind === 'fonts' && [...FONT_SLOTS, ...Object.keys(OWN_FONTS)].includes(value)) continue;
      const where = `assets.${kind}.${slot}`, path = resolve(root, value);
      if (!path.startsWith(root + sep)) { errors.push(`${where}：只能用这个文件夹里面的文件`); continue; }
      const mime = MIME[extname(path).toLowerCase()];
      if (!mime) { errors.push(`${where}：不认识的文件类型 ${extname(path) || value}`); continue; }
      if (!existsSync(path)) { errors.push(`${where}：找不到 ${value}`); continue; }
      slots[slot] = `data:${mime};base64,${readFileSync(path).toString('base64')}`;
    }
  }
  delete raw.$schema;
  return { raw, errors };
};
