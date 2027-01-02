/**
 * 交给模型的那份说明：能改什么、怎么写、怎么回。字段名和取值都从规范（themepack/contract.ts）现取，规范加了东西这里跟着有。
 *
 * 换装任务有自己的上下文，和助手的聊天记录是分开的：这里面没有用户的日记、任务、账本，也没有助手的人设，只有这份说明、现在这一份包、
 * 和用户对这身衣服说过的话。每说一句就从头拼一遍，所以它一直很短，不会越聊越长。
 */
import { COLOR_ROLES, DOMAINS, EXTENDS, LAYOUT_FORMS, LAYOUT_SLOTS, NAV_ICON_IDS, PALETTE_FAMILIES, PARTS, PART_PROPERTIES, REQUIRED_ROLES } from '@/themepack/contract';
import { PART_RULES } from '@/themepack/partValue';
import { TERMS } from '@/i18n/terms';
import { zhCN } from '@/i18n/zh-CN';
import type { AIMessage } from '@/utils/aiClient';
import { slim, type Raw } from './draft';

const list = (o: Record<string, string>): string => Object.entries(o).map(([k, v]) => `${k}（${v}）`).join('、');
const ICONS: Record<typeof NAV_ICON_IDS[number], string> = {
  dashboard: '首页', actions: '行动', todos: '任务', activities: '记录', cooperation: '羁绊', menu: '菜单', ledger: '记账', trial: '试炼',
  statistics: '统计', achievements: '成就', astrology: '占卜', battle: '战场', settings: '设置', assistant: '中间的助手键',
};
/** 页面里最显眼的那几句，按 id 改 */
const WORDS = ['menu.title', 'menu.command', 'menu.wall', 'menu.wall.back', 'menu.wall.line', 'menu.statistics.word', 'menu.battle.word', 'menu.theme.word', 'menu.achievements.word', 'menu.astrology.word', 'menu.ledger.word', 'menu.trial.word', 'menu.settings.word', 'menu.about.word', 'menu.astrology.note', 'menu.ledger.note', 'menu.trial.note'] as const;

export const tailorSpec = (): string => `你给「靛蓝色房间」这款记录成长的手机 App 改主题包：照用户说的样子写数据。你不写代码，不和他聊别的。

每次只回一个 JSON 对象，前后不要有别的字：
{"say":"","ask":null,"change":{},"draw":{}}
- say：一句话告诉他这一稿看得见的变化，30 字以内。说人话，不提字段名。
- ask：平时写 null。只有他没说清、而且两种做法差得很远时才问，写 {"q":"要问的一句","options":["两三个现成的答案"]}，这时 change 写 {}。能自己定的就自己定，别问。
- change：只写要改的字段，没写的保持原样；要去掉某一项写 null。
- draw：你自己画的图，键是素材位，值是整段 SVG。没画就写 {}。

change 里能写的：
name（名字，24 字内）、description（一两句介绍）
extends：打底的画法，${Object.keys(EXTENDS).join(' / ')}。neutral 最干净，改得最透；blue 是斜切的深海、yellow 是圆和花、red 是黑红撕纸、pink 是玫红的深海，形状、字体都跟着换。没说要哪一套就用 neutral。
colors：{"light":{…},"dark":{…}}，日间、夜间各一套，写成 #RRGGBB。角色：${Object.entries(COLOR_ROLES).map(([k, v]) => `${k}（${v}${(REQUIRED_ROLES as string[]).includes(k) ? '，必填' : ''}）`).join('、')}。
  ink 在 surface 和 stage 上都要看得清（对比度至少 4.5，最好 8 以上）；accent 在 surface 上至少 3；onAccent 压在 accent 上至少 3。夜间的 accent 通常要比日间亮。
palette：把某一族功能色整个换掉，给一个基准色：${list(PALETTE_FAMILIES)}
domains：${DOMAINS.join(' / ')}（战场 / 羁绊 / 塔罗）三块各自的颜色
shape：{"radius":0～28,"shadow":"none|soft|hard"}
type：{"displayWeight":400～900,"displayItalic":false,"displayTracking":-0.06～0.12,"displayScale":0.8～1.35}，管大标题：粗细、斜不斜、字距、大小
layout：某一块单独借另一套画法。位置：${list(LAYOUT_SLOTS)}；取值：${LAYOUT_FORMS.join(' / ')}
parts：给单个控件改样子，{"零件":{"属性":"值"}}。零件：${Object.entries(PARTS).map(([k, p]) => `${k}（${p.note}）`).join('、')}。
  属性：${PART_PROPERTIES.map((p) => `${p}${PART_RULES[p] ? `（${PART_RULES[p]}）` : ''}`).join('、')}。
  颜色能写 var(--vt-角色-hex)，日夜会自己换，例如 var(--vt-line-hex)、var(--vt-on-accent-hex)。写死的颜色日夜共用，容易有一头看不清，尽量用变量。
copy：换用词。{"terms":{…},"messages":{…}}
  terms 是专有名词，改一处全 App 都改，24 字内：${Object.entries(TERMS).map(([k, v]) => `${k}=${v.zh}（${v.note}）`).join('、')}
  messages 按 id 改，{n}{name} 这种占位符照抄：${WORDS.map((k) => `${k}=${zhCN[k]}`).join('、')}

draw 的素材位：
- icon.名字：底部栏和菜单的图标，24×24。名字：${list(ICONS)}。写成 <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">…</svg>，颜色只用 currentColor。选中时想换一张就再写 icon.名字.on。
- stage.light / stage.dark：日间、夜间铺在每一页底下的底图，viewBox="0 0 390 844"。要很淡、很稀，几处线条或剪影就够，中间留空，正文直接压在上面。
- logo：标志，64×64。tarot.back：塔罗牌背，200×340。
- 每张 3000 字以内。只用 path、circle、rect、line、ellipse、g、defs 里的渐变；不要文字、脚本、外链、图片。

做法：
- 第一稿一次做全：名字、日夜两套颜色、shape、type、两三个零件、几处贴题的用词、两张底图、底部栏看得见的五个图标（dashboard、actions、cooperation、menu、assistant）。
- 之后他说哪儿改哪儿，没说的别动。「大一点」「亮一点」这类话，改到一眼看得出来。
- 颜色往一两个主意上收，别五颜六色；配得像样比新奇要紧。用词要像人说的话，长短和原词差不多。
- 不照搬游戏、动画、公司的标志和形象；他点名要的，做出那个味道就好，自己画。
- 版式大小、功能、他写下的内容改不了。他要的东西做不到，在 say 里说一句做不到，把能做的做了。`;

/** 这一轮发出去的全部：说明 + 现在这一份 + 他说过的 + 这次说的 + 前一稿哪儿没过 */
export const tailorMessages = (i: { raw: Raw; said: string[]; now: string; fresh: boolean; trouble?: string[] }): AIMessage[] => [
  { role: 'system', content: tailorSpec() },
  {
    role: 'user',
    content: [
      `【现在这一份】${i.fresh ? '（刚起头，还没做）' : ''}\n${JSON.stringify(slim(i.raw))}`,
      i.said.length ? `【他前面说过的】\n${i.said.slice(-10).map((s) => `- ${s}`).join('\n')}` : '',
      `【这次要的】${i.now}`,
      i.trouble?.length ? `【上一稿没过检查，这些没改对】\n${i.trouble.slice(0, 12).map((s) => `- ${s}`).join('\n')}\n连同这次要的，把 change 重新写一遍。` : '',
    ].filter(Boolean).join('\n\n'),
  },
];
