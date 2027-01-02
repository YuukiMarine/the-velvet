/**
 * 主题包文档里的表格和编辑器校验文件，都从规范本身生成（src/themepack/contract.ts、i18n 的词表），不另抄一份。
 *
 *   npm run theme:docs     改了规范、品牌词或 id 文案之后跑一次（tests/unit/themeGenerated.test.ts 会比对，忘了跑会红）
 *
 * public/theme-pack/index.html 里 <!-- auto:名字 --> 到 <!-- /auto --> 之间归这里填，其余是手写的。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  OWN_FONTS, ACTS, CARD_LISTS, CELEBRATE, FACTS, FLOW_LIMITS, FLOW_PAGES, HAPTICS, HOME_BLOCKS, MENU_ITEMS, MENU_KEEP, NAV_SIZE, SOUND_FROM, STEPS, SWIPES, VOICE_ATTRS, VOICE_LIMITS, WHEEL_SIZE,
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
  ownfonts: Object.entries(OWN_FONTS).map(([k, n]) => `${code(k)} ${n}`).join('、'),
  fonts: table(['字体位', '用在哪'], FONT_SLOTS.map((k) => [code(k), FONT_NOTES[k]])),
  sounds: table(['音效位', '什么时候响'], SOUND_SLOTS.map((k) => [code(k), SOUND_NOTES[k]])),
  limits: table(['项目', '上限'], [
    ['整个包', mb(LIMITS.total)], ['单张图', mb(LIMITS.image)], ['单个字体', mb(LIMITS.font)], ['单段音效', mb(LIMITS.sound)],
    ['单条文案', `${LIMITS.copyText} 字`], ['文案条数', `${LIMITS.copyEntries} 条`],
  ]),
  // ── 用法 ──
  blocks: table(['写法', '是什么'], [...Object.entries(HOME_BLOCKS).map(([k, note]) => [code(k), note]), [code('card.卡片的 id'), '自己拼的小卡片']]),
  menuitems: Object.entries(MENU_ITEMS).map(([k, note]) => `${code(k)} ${note}`).join('、'),
  pages: Object.entries(FLOW_PAGES).map(([k, note]) => `${code(k)} ${note}`).join('、'),
  acts: table(['写法', '按下去'], [...Object.entries(ACTS).map(([k, note]) => [code(k), note]), [code('go.页名'), `去那一页，例如 ${code('go.ledger')}`]]),
  feel: table(['字段', '能写什么'], [
    [code('pace'), '换页、弹窗的快慢。1 是原来，0.5 快一倍，0 没有动画、点了就到；最大 2'],
    [code('celebrate'), Object.entries(CELEBRATE).map(([k, n]) => `${code(k)} ${n}`).join('、')],
    [code('haptics'), Object.entries(HAPTICS).map(([k, n]) => `${code(k)} ${n}`).join('、')],
    [code('sounds'), `${SOUND_SLOTS.map((k) => code(k)).join('、')}，各写 ${Object.entries(SOUND_FROM).map(([k, n]) => `${code(k)} ${n}`).join('、')}`],
    [code('center'), '底部中间的键点一下做什么，见下面的动作表。不是 assistant 的话，助手会挪到转盘上'],
    [`${code('swipe.left')}、${code('swipe.right')}`, Object.entries(SWIPES).map(([k, n]) => `${code(k)} ${n}`).join('、')],
  ]),
  steps: table(['写法', '怎么算做完'], Object.entries(STEPS).map(([k, note]) => [code(k), note])),
  facts: table(['写法', '是什么'], Object.entries(FACTS).map(([k, note]) => [code(k), note])),
  flowlimits: `小卡片最多 ${FLOW_LIMITS.cards} 张，每张 ${FLOW_LIMITS.cardRows} 行，一行最多 ${FLOW_LIMITS.buttons} 个按钮；流程最多 ${FLOW_LIMITS.routines} 份，每份 ${FLOW_LIMITS.steps} 步。标题 ${FLOW_LIMITS.title} 字，一句话 ${FLOW_LIMITS.text} 字，键上和数字下面 ${FLOW_LIMITS.label} 字，单位 ${FLOW_LIMITS.unit} 字。`,
  voicelimits: table(['写什么', '限制'], [
    [code('attributes'), `五维各叫什么，${VOICE_ATTRS.map(code).join('、')}，每个最多 ${VOICE_LIMITS.attribute} 字`],
    [code('levels'), `每一级的称号，从 1 级起，最多 ${VOICE_LIMITS.levels} 级，每个最多 ${VOICE_LIMITS.level} 字。没写到的级数照原来的`],
    [code('achievements'), `内置成就的名字（最多 ${VOICE_LIMITS.achievementTitle} 字）和说明（最多 ${VOICE_LIMITS.achievementText} 字）`],
    [code('persona'), `助手的一个新人格：名字最多 ${VOICE_LIMITS.personaName} 字，设定最多 ${VOICE_LIMITS.personaText} 字，打招呼的话最多 ${VOICE_LIMITS.hello} 句`],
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
  const pick = (t: Record<string, unknown>) => ({ enum: Object.keys(t) });
  const act = { anyOf: [pick(ACTS), { enum: Object.keys(FLOW_PAGES).map((p) => `go.${p}`) }] };
  const id = { type: 'string', maxLength: 32, pattern: '^[a-z0-9]+(-[a-z0-9]+)*$' }, clock = { type: 'string', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' };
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
      shape: only({ radius: { type: 'number', minimum: 0, maximum: 28, default: 12 }, shadow: { enum: ['none', 'soft', 'hard'], default: 'soft' }, pill: { enum: ['round', 'square'], default: 'round', description: '小标签、圆按钮、开关这些圆头的，要不要一起切方' } }),
      type: only({
        displayWeight: { type: 'number', minimum: 400, maximum: 900, default: 900 }, displayItalic: { type: 'boolean', default: false },
        displayTracking: { type: 'number', minimum: -0.06, maximum: 0.12, default: 0 },
        displayScale: { type: 'number', minimum: 0.8, maximum: 1.35, default: 1, description: '各页大标题放大、缩小到几倍' },
        noFakeBold: { type: 'boolean', default: false, description: '包里的字只有一种粗细，粗体不让系统描粗（像素字一描就糊）' },
      }),
      layout: each(Object.keys(LAYOUT_SLOTS), (k) => ({ enum: [...LAYOUT_FORMS], default: 'base', description: (LAYOUT_SLOTS as Record<string, string>)[k] })),
      parts: each(Object.keys(PARTS), (k) => ({ description: PARTS[k].note, ...each(PART_PROPERTIES, (p) => ({ type: 'string', maxLength: LIMITS.partValue, ...(PART_RULES[p] ? { description: PART_RULES[p] } : {}) })) })),
      copy: only({
        terms: each(Object.keys(TERMS), (k) => text(`原来叫「${TERMS[k].zh}」：${TERMS[k].note}`, 24)),
        messages: each(Object.keys(zhCN), (k) => text(`原文：${(zhCN as Record<string, string>)[k]}`, LIMITS.copyText)),
        source: { type: 'object', description: '键是界面上的原句，值是要显示的', additionalProperties: { type: 'string', maxLength: LIMITS.copyText } },
      }),
      assets: only({
        images: each(IMAGE_SLOTS, () => file('图片的相对路径')), fonts: each(FONT_SLOTS, (k) => file(`${FONT_NOTES[k as typeof FONT_SLOTS[number]]}。和另一个位用同一款，就写那个位的名字；App 自带的写 ${Object.keys(OWN_FONTS).join('、')}`)),
        sounds: each(SOUND_SLOTS, (k) => file(SOUND_NOTES[k as typeof SOUND_SLOTS[number]])),
      }),
      making: only({ from: text('从哪份改来的', 80), said: { type: 'array', items: text('说过的一句话', LIMITS.makingText), maxItems: LIMITS.makingSaid } }),
      flow: only({
        home: { type: 'array', items: { anyOf: [pick(HOME_BLOCKS), { type: 'string', pattern: '^card\\.[a-z0-9]+(-[a-z0-9]+)*$' }] }, description: '首页放哪几块、先后' },
        menu: { type: 'array', items: pick(MENU_ITEMS), description: '菜单的先后，没写到的接在后面' },
        hide: { type: 'array', items: { enum: Object.keys(MENU_ITEMS).filter((k) => !(MENU_KEEP as readonly string[]).includes(k)) }, description: '收起来的入口' },
        wheel: { type: 'array', items: { enum: [...Object.keys(FLOW_PAGES), 'assistant'] }, maxItems: WHEEL_SIZE }, nav: { type: 'array', items: { enum: Object.keys(FLOW_PAGES).filter((k) => k !== 'dashboard') }, maxItems: NAV_SIZE },
        start: { ...pick(FLOW_PAGES), description: '打开先到哪页' }, pace: { type: 'number', minimum: 0, maximum: 2, default: 1, description: '快慢：1 原来，0.5 快一倍，0 点了就到' },
        celebrate: pick(CELEBRATE), haptics: pick(HAPTICS), sounds: each(SOUND_SLOTS, () => pick(SOUND_FROM)), center: { ...act, description: '底部中间的键点一下做什么' }, swipe: only({ left: pick(SWIPES), right: pick(SWIPES) }),
        routines: { type: 'array', maxItems: FLOW_LIMITS.routines, items: only({ id, name: text('叫什么', FLOW_LIMITS.title), from: clock, to: clock, steps: { type: 'array', maxItems: FLOW_LIMITS.steps, items: { anyOf: [pick(STEPS), only({ do: pick(STEPS), say: text('换个说法', FLOW_LIMITS.step) }, ['do'])] } }, done: text('走完以后的一句', FLOW_LIMITS.text) }, ['id', 'name', 'from', 'to', 'steps']) },
        cards: { type: 'array', maxItems: FLOW_LIMITS.cards, items: only({ id, title: text('标题', FLOW_LIMITS.title), tap: act, rows: { type: 'array', maxItems: FLOW_LIMITS.cardRows, items: { anyOf: [
          only({ text: text('一句话，能夹 {today.left} 这样的数', FLOW_LIMITS.text) }, ['text']),
          only({ num: pick(FACTS), label: text('数字下面写什么', FLOW_LIMITS.label), unit: text('单位', FLOW_LIMITS.unit) }, ['num']),
          only({ bar: pick(FACTS), of: { anyOf: [pick(FACTS), { type: 'number', exclusiveMinimum: 0 }] }, label: text('叫什么', FLOW_LIMITS.label) }, ['bar', 'of']),
          only({ buttons: { type: 'array', maxItems: FLOW_LIMITS.buttons, items: only({ label: text('键上写什么', FLOW_LIMITS.label), do: act }, ['label', 'do']) } }, ['buttons']),
          only({ list: pick(CARD_LISTS), n: { type: 'number', minimum: 1, maximum: 5 } }, ['list']),
        ] } } }, ['id', 'rows']) },
      }),
      voice: only({
        attributes: each(VOICE_ATTRS, () => text('这一项叫什么', VOICE_LIMITS.attribute)),
        levels: each(VOICE_ATTRS, () => ({ type: 'array', maxItems: VOICE_LIMITS.levels, items: text('这一级的称号', VOICE_LIMITS.level) })),
        achievements: { type: 'object', description: '内置成就的 id → 名字和说明', additionalProperties: only({ title: text('名字', VOICE_LIMITS.achievementTitle), text: text('说明', VOICE_LIMITS.achievementText) }) },
        persona: only({ name: text('名字', VOICE_LIMITS.personaName), text: text('设定', VOICE_LIMITS.personaText), hello: { type: 'array', maxItems: VOICE_LIMITS.hello, items: text('打招呼的一句', VOICE_LIMITS.helloText) } }, ['name', 'text']),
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
