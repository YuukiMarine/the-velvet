/**
 * 主题包打包：把一个文件夹（pack.json + 图片 / 字体 / 音效）校验一遍，打成能直接载入的单个文件。
 *
 *   npm run theme:pack -- 我的包              → 当前目录下的 <id>-<version>.velvet-theme.json
 *   npm run theme:pack -- 我的包 --out a.json  → 写到指定位置
 *   npm run theme:pack -- --new 我的包         → 从示例包起一份新的（--from guild 换一份示例）
 *   npm run theme:pack -- 我的包 --builtin     → 打进 App 自带（自己构建 App 的人用；再到 src/themepack/builtin/index.ts 登记一行）
 *
 * 校验用的就是 App 里载入时那一套（src/themepack/validate.ts），这里过了，App 里就装得上。
 */
import { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { validatePack } from '../src/themepack/validate';
import { PACK_FILE_SUFFIX } from '../src/themepack/contract';
import { zhCN } from '../src/i18n/zh-CN';
import { scanCopy } from './copyScan';
import { readPackFolder } from './packFolder';

/** 从哪份示例改起：theme-packs/ 里的文件夹名 */
const SAMPLES = readdirSync('theme-packs', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
const args = process.argv.slice(2).filter((a) => a !== '--');
const flag = (name: string): string | undefined => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
const fail = (lines: string[]): never => { console.error(lines.map((l) => `✗ ${l}`).join('\n')); process.exit(1); };

const fresh = flag('--new');
if (fresh) {
  if (existsSync(fresh)) fail([`${fresh} 已经存在`]);
  const from = flag('--from') ?? 'paper-lantern';
  if (!SAMPLES.includes(from)) fail([`没有「${from}」这份示例，有的是：${SAMPLES.join('、')}`]);
  cpSync(join('theme-packs', from), fresh, { recursive: true });
  const file = join(fresh, 'pack.json');
  const slug = basename(fresh).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'my-pack';
  writeFileSync(file, readFileSync(file, 'utf8').replace(/"id": "[^"]*"/, `"id": "my.${slug}"`));
  console.log(`✓ 建好了 ${fresh}\n  改 pack.json，然后：npm run theme:pack -- ${fresh}`);
  process.exit(0);
}

const out = flag('--out');
const dir = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
if (!dir) { console.log('用法：npm run theme:pack -- <文件夹> [--out 文件 | --builtin]\n      npm run theme:pack -- --new <新文件夹> [--from guild]'); process.exit(1); }

const { raw, errors: broken } = readPackFolder(dir!);
if (broken.length) fail(broken);
const builtin = args.includes('--builtin');
const report = validatePack(raw, { messages: zhCN, builtin });
if (!report.pack) fail(report.errors.map((e) => `${e.path ? `${e.path}：` : ''}${e.message}`));
const warnings = report.warnings.map((w) => `${w.path ? `${w.path}：` : ''}${w.message}`);
// 按原句改的文案：对不上原句就不会生效，趁打包先说一声
if (existsSync('src') && Object.keys(report.pack!.copy.source).length) {
  const known = new Set(scanCopy('src').map((h) => h.source));
  for (const s of Object.keys(report.pack!.copy.source)) if (!known.has(s)) warnings.push(`copy.source：界面上没有这一句「${s}」`);
}
const text = JSON.stringify(report.pack);
const target = out ?? (builtin ? `src/themepack/builtin/${basename(resolve(dir!))}.json` : `${report.pack!.id}-${report.pack!.version}${PACK_FILE_SUFFIX}`);
writeFileSync(target, builtin ? `${text}\n` : text);
for (const w of warnings) console.log(`! ${w}`);
console.log(`✓ ${target}（${(Buffer.byteLength(text) / 1024).toFixed(0)} KB${warnings.length ? `，${warnings.length} 条提示` : ''}）`);
