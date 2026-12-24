/**
 * 英文还差哪些：npm run i18n:todo [-- 路径里的一段]
 *
 * 清单是 JSON，打在标准输出，接到文件里就能交给译的人（npm run -s i18n:todo -- pages/Ledger > ledger.json）；
 * 数目打在标准错误，不会混进文件。译好的按 id 填进 src/i18n/en.ts，按原句填进 src/i18n/en.source.ts。
 */
import { groupHits, scanCopy } from './copyScan';
import { en } from '../src/i18n/en';
import { enSource } from '../src/i18n/en.source';
import { zhCN } from '../src/i18n/zh-CN';

const part = process.argv.slice(2).filter((a) => a !== '--')[0] ?? '';
const all = groupHits(scanCopy('src').filter((h) => h.file.includes(part)), '').files;
const source = Object.fromEntries(Object.entries(all).map(([f, list]) => [f, list.filter((s) => !(s in enSource))]).filter(([, list]) => list.length));
const messages = part ? {} : Object.fromEntries(Object.entries(zhCN).filter(([k]) => !(k in en)));
console.log(JSON.stringify({ messages, source }, null, 1));

const total = new Set(Object.values(all).flat()), left = new Set(Object.values(source).flat());
console.error(`按原句：${total.size - left.size} / ${total.size} 已译${part ? `（路径带「${part}」的）` : `；按 id：${Object.keys(en).length} / ${Object.keys(zhCN).length} 已译`}`);
