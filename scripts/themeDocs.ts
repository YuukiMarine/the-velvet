/**
 * 主题包文档里的表格和编辑器校验文件，都从规范本身生成（src/themepack/contract.ts、i18n 的词表），不另抄一份。
 *
 *   npm run theme:docs     改了规范、品牌词或 id 文案之后跑一次（tests/unit/themeGenerated.test.ts 会比对，忘了跑会红）
 *
 * public/theme-pack/index.html 里 <!-- auto:名字 --> 到 <!-- /auto --> 之间归这里填，其余是手写的。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  COLOR_ROLES, DOMAINS, EXTENDS, FONT_SLOTS, IMAGE_SLOTS, LAYOUT_FORMS, LAYOUT_SLOTS, LIMITS, NAV_ICON_IDS, PACK_FORMAT, PALETTE_FAMILIES, PARTS, PART_PROPERTIES, REQUIRED_ROLES, SOUND_SLOTS, TAROT_MAJORS,
} from '../src/themepack/contract';
import { PART_RULES } from '../src/themepack/partValue';
import { TERMS } from '../src/i18n/terms';
import { zhCN } from '../src/i18n/zh-CN';

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const code = (s: string): string => `<code>${esc(s)}</code>`;
const mb = (n: number): string => `${Number((n / 1048576).toFixed(1))} MB`;
const table = (head: string[], rows: string[][]): string =>
  `<div class="scroll"><table><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>\n${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('\n')}\n</tbody></table></div>`;

const DOMAIN_NOTES: Record<typeof DOMAINS[number], string> = { battle: '战场', bond: '羁绊', gold: '塔罗、成就用的金色' };
const FONT_NOTES: Record<typeof FONT_SLOTS[number], string> = { display: '各页大标题和加粗的大字，也管菜单、战斗、庆祝画面里那些英文大字。西文比原来那款宽的话会自动缩一点，版面不会被顶开', body: '正文', numeral: '大号数字，不给就跟 display' };
const SOUND_NOTES: Record<typeof SOUND_SLOTS[number], string> = { theme_switch: '换主题', nav: '点底部栏', success: '完成一件事', level: '升级' };
const NAV_NOTES: Record<typeof NAV_ICON_IDS[number], string> = {
  dashboard: '首页', actions: '行动', todos: '任务', activities: '记录', cooperation: '羁绊', menu: '菜单', ledger: '记账', trial: '试炼',
  statistics: '统计', achievements: '成就', astrology: '占卜', battle: '战场', settings: '设置', assistant: '中间的助手键',
};

/** 名字 → 填进文档的 HTML */
export const sections = (): Record<string, string> => ({
  roles: table(['角色', '管什么'], Object.entries(COLOR_ROLES).map(([k, note]) => [code(k), `${note}${(REQUIRED_ROLES as string[]).includes(k) ? '（<b>必填</b>）' : ''}`])),
  palette: table(['色族', '管什么'], Object.entries(PALETTE_FAMILIES).map(([k, note]) => [code(k), note])),
  domains: table(['域', '管什么'], DOMAINS.map((k) => [code(k), DOMAIN_NOTES[k]])),
  layout: table(['槽位', '管哪一块'], Object.entries(LAYOUT_SLOTS).map(([k, note]) => [code(k), note])),
  forms: LAYOUT_FORMS.map(code).join('、'),
  parts: table(['零件', '是什么'], Object.entries(PARTS).map(([k, p]) => [code(k), p.note])),
  props: table(['属性', '限制'], PART_PROPERTIES.map((k) => [code(k), esc(PART_RULES[k] ?? '')])),
  icons: table(['图标位', '在哪'], NAV_ICON_IDS.map((k) => [code(`icon.${k}`), NAV_NOTES[k]])),
  tarot: TAROT_MAJORS.map((k) => code(`tarot.${k}`)).join('、'),
  fonts: table(['字体位', '用在哪'], FONT_SLOTS.map((k) => [code(k), FONT_NOTES[k]])),
  sounds: table(['音效位', '什么时候响'], SOUND_SLOTS.map((k) => [code(k), SOUND_NOTES[k]])),
  limits: table(['项目', '上限'], [
    ['整个包', mb(LIMITS.total)], ['单张图', mb(LIMITS.image)], ['单个字体', mb(LIMITS.font)], ['单段音效', mb(LIMITS.sound)],
    ['单条文案', `${LIMITS.copyText} 字`], ['文案条数', `${LIMITS.copyEntries} 条`],
  ]),
  terms: table(['id', '原来叫', '是什么'], Object.entries(TERMS).map(([k, v]) => [code(k), esc(v.zh), esc(v.note)])),
  messages: table(['id', '原文'], Object.entries(zhCN).map(([k, v]) => [code(k), esc(v).replace(/\n/g, '<br>')])),
});

/** 编辑器用的 JSON Schema：pack.json 第一行写上 $schema，字段名和取值就有提示 */
export const schema = (): object => {
  const hex = { type: 'string', pattern: '^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$' };
  const text = (description: string, maxLength: number) => ({ type: 'string', description, maxLength });
  const only = (properties: Record<string, object>, required: string[] = []) => ({ type: 'object', properties, additionalProperties: false, ...(required.length ? { required } : {}) });
  const each = (keys: readonly string[], value: (k: string) => object) => only(Object.fromEntries(keys.map((k) => [k, value(k)])));
  const colors = only(Object.fromEntries(Object.entries(COLOR_ROLES).map(([k, description]) => [k, { ...hex, description }])), REQUIRED_ROLES);
  const file = (description: string) => ({ type: 'string', description });
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: '靛蓝色房间 · 主题包',
    ...only({
      $schema: { type: 'string' },
      format: { const: PACK_FORMAT, description: '格式版本' },
      id: { type: 'string', maxLength: 64, pattern: '^[a-z0-9]+(-[a-z0-9]+)*(\\.[a-z0-9]+(-[a-z0-9]+)*)+$', description: '作者.包名，全小写，例如 lin.paper-lantern' },
      name: text('显示的名字', 24), version: { type: 'string', pattern: '^\\d{1,4}\\.\\d{1,4}\\.\\d{1,4}$', description: '例如 1.0.0' },
      author: text('作者', 40), license: text('素材授权：自己做的，还是按什么许可用的', 200), description: text('一两句介绍', 200),
      homepage: { type: 'string', pattern: '^https://' },
      extends: { enum: Object.keys(EXTENDS), description: '打底：neutral 干净，其余连同那套频道的形制一起拿来', default: 'neutral' },
      colors: only({ light: colors, dark: colors }, ['light']),
      palette: each(Object.keys(PALETTE_FAMILIES), (k) => ({ ...hex, description: (PALETTE_FAMILIES as Record<string, string>)[k] })),
      domains: each(DOMAINS, (k) => ({ ...hex, description: DOMAIN_NOTES[k as typeof DOMAINS[number]] })),
      shape: only({ radius: { type: 'number', minimum: 0, maximum: 28, default: 12 }, shadow: { enum: ['none', 'soft', 'hard'], default: 'soft' } }),
      type: only({
        displayWeight: { type: 'number', minimum: 400, maximum: 900, default: 900 }, displayItalic: { type: 'boolean', default: false },
        displayTracking: { type: 'number', minimum: -0.06, maximum: 0.12, default: 0 },
        displayScale: { type: 'number', minimum: 0.8, maximum: 1.35, default: 1, description: '各页大标题放大、缩小到几倍' },
      }),
      layout: each(Object.keys(LAYOUT_SLOTS), (k) => ({ enum: [...LAYOUT_FORMS], default: 'base', description: (LAYOUT_SLOTS as Record<string, string>)[k] })),
      parts: each(Object.keys(PARTS), (k) => ({ description: PARTS[k].note, ...each(PART_PROPERTIES, (p) => ({ type: 'string', maxLength: LIMITS.partValue, ...(PART_RULES[p] ? { description: PART_RULES[p] } : {}) })) })),
      copy: only({
        terms: each(Object.keys(TERMS), (k) => text(`原来叫「${TERMS[k].zh}」：${TERMS[k].note}`, 24)),
        messages: each(Object.keys(zhCN), (k) => text(`原文：${(zhCN as Record<string, string>)[k]}`, LIMITS.copyText)),
        source: { type: 'object', description: '键是界面上的原句，值是要显示的', additionalProperties: { type: 'string', maxLength: LIMITS.copyText } },
      }),
      assets: only({
        images: each(IMAGE_SLOTS, () => file('图片的相对路径')), fonts: each(FONT_SLOTS, (k) => file(FONT_NOTES[k as typeof FONT_SLOTS[number]])),
        sounds: each(SOUND_SLOTS, (k) => file(SOUND_NOTES[k as typeof SOUND_SLOTS[number]])),
      }),
    }, ['format', 'id', 'name', 'version', 'author', 'license']),
    // 频道打底可以不写颜色，neutral（也是缺省）必须写
    if: { properties: { extends: { enum: Object.keys(EXTENDS).filter((k) => k !== 'neutral') } }, required: ['extends'] },
    else: { required: ['colors'] },
  };
};

export const HTML_FILE = 'public/theme-pack/index.html', SCHEMA_FILE = 'public/theme-pack/schema.json';
export const fill = (html: string): string => {
  const all = sections();
  return html.replace(/(<!-- auto:([a-z]+) -->)[\s\S]*?(<!-- \/auto -->)/g, (_, open: string, name: string, close: string) => {
    if (!(name in all)) throw new Error(`文档里要的「${name}」没有对应的内容`);
    return `${open}${all[name]}${close}`;
  });
};
export const schemaText = (): string => `${JSON.stringify(schema(), null, 1)}\n`;

if (!process.env.VITEST) {
  writeFileSync(HTML_FILE, fill(readFileSync(HTML_FILE, 'utf8')));
  writeFileSync(SCHEMA_FILE, schemaText());
  console.log(`✓ ${HTML_FILE}\n✓ ${SCHEMA_FILE}`);
}
