/**
 * 主题包规范（公开接口，format 1）。
 *
 * 这份文件就是给主题作者的「合同」：能换什么、叫什么名字、多大为止，全在这里。校验（validate.ts）、编译（css.ts）、
 * 编辑器提示用的 JSON Schema 和公开文档（public/theme-pack/）都从这里取，不另写一份。
 *
 * 一份包有两半：长相（颜色、画法、图、字体、音效、用词）和用法（怎么排、手感、手势、流程、小卡片、一整套说法），各有各的开关。
 *
 * 三条不变的规矩：
 *   1. 主题包是**数据，不是代码**。没有脚本、没有自由 CSS、没有外链——App 里有用户的日记、账本和 AI Key，
 *      而且 App Store 不允许下载会改变功能的代码。想改功能请走分叉。
 *   2. 接口只加不改。字段改名 / 删除 = format 加一，旧包由 migrate 接住；认不出的字段忽略并给提示，不报错。
 *   3. 坏包不能把 App 弄坏。缺的颜色自己推导、对比度不够就拒收，装上以后随时退得回来（见 runtime.ts）。
 */
import type { AttributeId, ThemeType } from '@/types';

export const PACK_FORMAT = 1;
/** 分发用的单文件后缀（作者平时在文件夹里写，用 npm run theme:pack 打成一个文件） */
export const PACK_FILE_SUFFIX = '.velvet-theme.json';
/** 官方内置包的 id 前缀，导入的包不许用 */
export const RESERVED_PREFIX = 'velvet.';

export const LIMITS = {
  /** 整个包（字节，按文件大小算） */
  total: 24 * 1024 * 1024,
  image: 4 * 1024 * 1024,
  font: 8 * 1024 * 1024,
  sound: 1536 * 1024,
  /** 单条文案（字数） */
  copyText: 400,
  copyEntries: 20000,
  /** 做法：最多几句、一句多长 */
  makingSaid: 40,
  makingText: 300,
  partValue: 300,
} as const;

// ── 颜色 ─────────────────────────────────────────────────────────────────────
/** 颜色角色：前四个必填，其余不写就按必填的推导 */
export const COLOR_ROLES = {
  stage: '页面底色',
  surface: '卡片 / 弹窗的面',
  ink: '正文与标题',
  accent: '主色：主按钮、选中、进度',
  sunken: '凹下去的面：输入框、次级按钮、卡片里的分块',
  muted: '次级文字',
  faint: '说明小字',
  line: '分隔线与描边',
  onAccent: '压在主色上的字',
  accent2: '第二强调色',
  danger: '删除、警告（连同整族红）',
  ok: '完成、正常（连同整族绿）',
} as const;
export type ColorRole = keyof typeof COLOR_ROLES;
export const REQUIRED_ROLES: ColorRole[] = ['stage', 'surface', 'ink', 'accent'];
export type ColorSet = Partial<Record<ColorRole, string>>;

/** 可整族换掉的功能色（给一个基准色，11 档自动推导）。右边是它在 App 里管什么 */
export const PALETTE_FAMILIES = {
  blue: '提示、信息', sky: '天气、浅提示', cyan: '点缀', teal: '点缀', emerald: '收入、完成', green: '完成',
  yellow: '高亮', amber: '重要标记、塔罗、成就', orange: '点缀', red: '删除、支出', rose: '支出、爱心',
  pink: '点缀', purple: '羁绊、技能', violet: '战场', indigo: '羁绊', slate: '低等级',
} as const;
export type PaletteFamily = keyof typeof PALETTE_FAMILIES;

/** 三块「域色」：战场 / 羁绊 / 塔罗 */
export const DOMAINS = ['battle', 'bond', 'gold'] as const;
export type Domain = typeof DOMAINS[number];

// ── 布局槽位 ─────────────────────────────────────────────────────────────────
/**
 * App 自带四套形制（neutral 干净 / blue 斜切水面 / yellow 圆与彩虹 / red 撕纸黑红）。extends 定整体用哪一套，
 * 这里可以让某一块单独换一套：比如整体 neutral、菜单和弹窗用 red 的撕纸——颜色仍然是包自己的。
 */
export const LAYOUT_SLOTS = {
  home: '首页',
  nav: '底部栏与左侧栏',
  menu: '菜单页',
  dialog: '弹窗、抽屉、确认框与表单',
  transition: '换页转场',
  celebrate: '完成 / 升级 / 解锁的庆祝',
  battle: '战斗画面',
} as const;
export type LayoutSlot = keyof typeof LAYOUT_SLOTS;
/** base = 跟着 extends 走 */
export const LAYOUT_FORMS = ['base', 'neutral', 'blue', 'yellow', 'red'] as const;
export type LayoutForm = typeof LAYOUT_FORMS[number];
export type LayoutSpec = Partial<Record<LayoutSlot, LayoutForm>>;

// ── 零件（给单个控件改样子，不写选择器） ──────────────────────────────────────
/**
 * 零件名是公开接口；右边的选择器是内部实现，页面改了类名由我们改这里，主题包不用动。
 * 只收「长相」，不收显隐 / 定位 / 点击穿透——免得一份包把删除确认藏起来或盖住。
 */
export const PARTS: Record<string, { note: string; /** 平时垫在什么颜色上：查字看不看得清用 */ on: ColorRole; selector: string; /** 样子写在元素自己身上的，要压过去 */ loud?: boolean }> = {
  card: { note: '卡片', on: 'surface', selector: ':is(.bg-white:is(.rounded-xl,.rounded-2xl,.rounded-3xl):not(button),.cg0 :is(.cg-tile,.cg-head)>.cg-bg,.cg0 .cg-card,.cg0 .cg-find>label,.rt-p0,.me-root[data-card])' },
  'card.sunken': { note: '卡片里的分块', on: 'sunken', selector: ':is(.bg-gray-50,.bg-gray-100):is(.rounded-lg,.rounded-xl,.rounded-2xl):not(button)' },
  'button.primary': { note: '主按钮', on: 'accent', selector: ':is(button,a).bg-primary' },
  'button.secondary': { note: '次级按钮', on: 'sunken', selector: 'button:is(.bg-gray-100,.bg-gray-200)' },
  input: { note: '输入框', on: 'sunken', selector: ':is(input:not([data-plain]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]),textarea,select)' },
  dialog: { note: '弹窗', on: 'surface', selector: '[role="dialog"] .bg-white:is(.rounded-2xl,.rounded-3xl)' },
  nav: { note: '底部栏', on: 'surface', selector: '[data-vt="nav"]' },
  'nav.item': { note: '底部栏的一格', on: 'surface', selector: '[data-vt="nav-item"]' },
  'nav.item.active': { note: '底部栏选中的那格', on: 'surface', selector: '[data-vt="nav-item"][aria-current="page"]' },
  'nav.center': { note: '底部栏中间的助手键', on: 'accent', selector: '[data-vt="nav-center"]' },
  title: { note: '各页大标题', on: 'stage', selector: '[data-vt="title"]' },
  'title.sub': { note: '大标题下的小注', on: 'stage', selector: '[data-vt="title-sub"]' },
  level: { note: '等级徽章（LV 那一枚，平时按等级分色）', on: 'accent', selector: '[data-vt="level"]', loud: true },
};

export const PART_PROPERTIES = [
  'background', 'background-color', 'color', 'border', 'border-color', 'border-width', 'border-style',
  'border-radius', 'box-shadow', 'clip-path', 'font-weight', 'font-style', 'letter-spacing', 'text-transform',
  'font-family', 'transform', 'filter',
] as const;

// ── 素材 ─────────────────────────────────────────────────────────────────────
export const NAV_ICON_IDS = ['dashboard', 'actions', 'todos', 'activities', 'cooperation', 'menu', 'ledger', 'trial', 'statistics', 'achievements', 'astrology', 'battle', 'settings', 'assistant'] as const;
export const TAROT_MAJORS = [
  'fool', 'magician', 'high_priestess', 'empress', 'emperor', 'hierophant', 'lovers', 'chariot', 'strength', 'hermit', 'wheel_of_fortune',
  'justice', 'hanged_man', 'death', 'temperance', 'devil', 'tower', 'star', 'moon', 'sun', 'judgement', 'world',
] as const;
export const IMAGE_SLOTS: string[] = [
  'stage.light', 'stage.dark', 'logo',
  // 主角，背景透明。默认是三件东西：蓝频道玻璃蝶、黄频道戴眼镜的老电视、红频道短刀；给了图就都换成包里的人。
  // bust = 庆祝、总攻击、眼神特写里的半身，约 480×570；menu = 菜单页左边的那个，竖图，约 400×900；stand = 战场门口和战斗里站着的全身，约 300×480
  'hero.bust', 'hero.menu', 'hero.stand',
  // icon.menu 是平时的样子，icon.menu.on 是选中时的（不给就两种状态同一张）
  ...NAV_ICON_IDS.flatMap((id) => [`icon.${id}`, `icon.${id}.on`]),
  'tarot.back', ...TAROT_MAJORS.map((id) => `tarot.${id}`),
];
export const FONT_SLOTS = ['display', 'body', 'numeral'] as const;
export type FontSlot = typeof FONT_SLOTS[number];
/** 随 App 带的两款字，点名就能用，不用放进包里 */
export const OWN_FONTS = { serif: '宋体', round: '圆体' } as const;
export type OwnFont = keyof typeof OWN_FONTS;
export const SOUND_SLOTS = ['theme_switch', 'nav', 'success', 'level'] as const;
export type SoundSlot = typeof SOUND_SLOTS[number];

export const IMAGE_MIME = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml'];
export const FONT_MIME = ['font/woff2', 'font/woff', 'font/ttf', 'font/otf'];
export const SOUND_MIME = ['audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/mp4', 'audio/webm'];

// ── 用法 ─────────────────────────────────────────────────────────────────────
/**
 * 用法也是数据：只能从下面列好的名字里挑，写不了逻辑。用户自己在设置里排过的，永远比包优先；
 * 设置、主题、关于这几个入口收不起来，删除确认、备份、账号和密钥不归它管。
 */
/** 首页能放的几块。写进 flow.home 的才放，按写的先后排；不写就是原来的首页 */
export const HOME_BLOCKS = {
  year: '年终总结（十二月底到一月底才有）', greet: '问候、今日进度和置顶的目标', routine: '流程：这会儿该走的那几步', next: '下一件：只放轮到的那一件任务', line: '写一句：当场记一条',
  today: '今日任务', rites: '今日仪式：星象、战场、试炼、一年前的今天', growth: '人格星象和几格统计',
} as const;
export type HomeBlock = keyof typeof HOME_BLOCKS;

/** 菜单里的入口 */
export const MENU_ITEMS = { statistics: '统计', battle: '战场', theme: '主题', achievements: '成就 · 技能', astrology: '占卜', ledger: '记账', trial: '试炼', settings: '设置', about: '关于' } as const;
export type MenuItem = keyof typeof MENU_ITEMS;
/** 收不起来的：不然换不回去、找不到设置 */
export const MENU_KEEP: readonly MenuItem[] = ['theme', 'settings', 'about'];

/** 能去的页：底部栏、转盘、打开先到哪页、卡片上的按钮都从这里挑 */
export const FLOW_PAGES = {
  dashboard: '首页', actions: '行动', todos: '任务', activities: '记录', cooperation: '羁绊', menu: '菜单', ledger: '记账', trial: '试炼', statistics: '统计', achievements: '成就', astrology: '占卜', battle: '战场', settings: '设置',
} as const;
export type FlowPage = keyof typeof FLOW_PAGES;
/** 转盘七格 */
export const WHEEL_SIZE = 7;
/** 底部栏三格（首页和助手固定） */
export const NAV_SIZE = 3;

/** 按一下能做的事；另外 go.页名 = 去那一页 */
export const ACTS = { assistant: '打开助手', record: '写一条记录', todo: '加一件任务', ledger: '记一笔账', trial: '去开一场试炼', tarot: '去抽今天的牌', wheel: '打开转盘' } as const;
export type Act = keyof typeof ACTS | `go.${FlowPage}`;

/** 任务往左、往右划做什么 */
export const SWIPES = { none: '不做', done: '完成', later: '挪到明天（每天都做的不能挪）', star: '标成重要', more: '打开更多' } as const;
export type Swipe = keyof typeof SWIPES;
export const CELEBRATE = { full: '整屏的庆祝', small: '只出一小条' } as const;
export type Celebrate = keyof typeof CELEBRATE;
export const HAPTICS = { normal: '轻轻一下', strong: '重一点', off: '不震' } as const;
export type Haptics = keyof typeof HAPTICS;
/** 一件事响哪套的声音。包里自己带了音效（assets.sounds）的听自己的 */
export const SOUND_FROM = { off: '不响', blue: '蓝色那套', pink: '粉色那套', yellow: '黄色那套', red: '红色那套' } as const;
export type SoundFrom = keyof typeof SOUND_FROM;

/** 流程里的一步。做没做完 App 自己看，不用点「完成」 */
export const STEPS = { tarot: '抽今天的牌', today: '做掉一件今天的任务', record: '写一条记录', ledger: '记今天的账', trial: '走一场试炼', assistant: '和助手说一句', plan: '给明天加一件任务' } as const;
export type Step = keyof typeof STEPS;
export interface Routine {
  id: string; name: string;
  /** 什么时候出来：HH:MM，to 比 from 早就是跨过零点 */
  from: string; to: string;
  /** say = 这一步换个说法 */
  steps: Array<{ do: Step; say?: string }>;
  /** 走完以后的一句 */
  done?: string;
}

/** 小卡片上能显示的数 */
export const FACTS = {
  'today.total': '今天一共几件任务', 'today.done': '今天做完几件', 'today.left': '今天还剩几件', streak: '连续记录几天', points: '总点数', level: '总等级',
  'records.today': '今天记了几条', 'records.week': '这七天记了几条', 'records.total': '一共记了几条', 'trial.today': '今天专注了几分钟', 'ledger.today': '今天花了多少', 'ledger.month': '这一期花了多少', 'ledger.left': '预算还剩多少',
  'goal.days': '置顶目标还剩几天', mates: '几位同伴', 'level.knowledge': '第一项属性的等级', 'level.guts': '第二项属性的等级', 'level.dexterity': '第三项属性的等级', 'level.kindness': '第四项属性的等级', 'level.charm': '第五项属性的等级',
} as const;
export type Fact = keyof typeof FACTS;
export const CARD_LISTS = { todos: '今天还没做的任务', records: '最近的记录' } as const;
export type CardList = keyof typeof CARD_LISTS;
/** 卡片里的一行，五种里挑一种 */
export type CardRow =
  /** 一句话，能夹 {today.left} 这样的数 */ | { text: string }
  /** 一个大数字 */ | { num: Fact; label?: string; unit?: string }
  /** 一根进度条 */ | { bar: Fact; of: Fact | number; label?: string }
  /** 几个按钮 */ | { buttons: Array<{ label: string; do: Act }> }
  /** 现成的几行 */ | { list: CardList; n?: number };
export interface PackCard { id: string; title?: string; rows: CardRow[]; /** 点整张卡 */ tap?: Act }

export interface PackFlow {
  /** HOME_BLOCKS 里的名字，或 card.卡片的 id */
  home?: string[];
  /** 菜单的先后；没写到的接在后面 */
  menu?: MenuItem[];
  /** 收起来的入口：菜单、转盘、今日仪式里都不出现。功能还在，设置里能放回来 */
  hide?: MenuItem[];
  wheel?: Array<FlowPage | 'assistant'>;
  nav?: FlowPage[];
  /** 打开先到哪页 */
  start?: FlowPage;
  /** 换页、展开的快慢：1 = 原来，0.5 = 快一倍，0 = 没有动画、点了就到 */
  pace?: number;
  celebrate?: Celebrate;
  haptics?: Haptics;
  /** 每件事响什么声：theme_switch / nav / success / level */
  sounds?: Partial<Record<SoundSlot, SoundFrom>>;
  /** 底部中间的键点一下做什么；不是助手的话，助手换到转盘上 */
  center?: Act;
  swipe?: { left?: Swipe; right?: Swipe };
  routines?: Routine[];
  cards?: PackCard[];
}
/** 条数和字数 */
export const FLOW_LIMITS = { cards: 8, cardRows: 6, buttons: 4, routines: 4, steps: 6, title: 16, text: 80, label: 12, unit: 4, step: 24 } as const;

/** 一整套说法：会改到用户自己的设置，所以套用前逐样问，随时换得回来 */
export const VOICE_ATTRS: readonly AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
export interface PackVoice {
  /** 五维各叫什么 */
  attributes?: Partial<Record<AttributeId, string>>;
  /** 每一级的称号，从 1 级起 */
  levels?: Partial<Record<AttributeId, string[]>>;
  /** 内置成就的名字和说明，按成就 id */
  achievements?: Record<string, { title?: string; text?: string }>;
  /** 助手的一个新人格：加进人格列表并换过去，原来的都还在 */
  persona?: { name: string; text: string; /** 打招呼的几句 */ hello?: string[] };
}
/** 称号在 App 里一直是四个字以内 */
export const VOICE_LIMITS = { attribute: 6, level: 4, levels: 10, achievementTitle: 24, achievementText: 80, personaName: 12, personaText: 1200, hello: 5, helloText: 60 } as const;

// ── 整包 ─────────────────────────────────────────────────────────────────────
export const EXTENDS = { neutral: 'custom', blue: 'blue', yellow: 'yellow', red: 'red', pink: 'pink' } as const satisfies Record<string, ThemeType>;
export type ExtendsId = keyof typeof EXTENDS;

export interface PackColors { light: ColorSet; dark?: ColorSet }

export interface PackCopy {
  /** 品牌词：一处改，全 App 的界面文案跟着改（id 见 i18n/terms.ts） */
  terms: Record<string, string>;
  /** 按 id 改（i18n/zh-CN.ts 里的键） */
  messages: Record<string, string>;
  /** 按原句改：键是界面上的中文原句（全部原句见 public/theme-pack/strings.json） */
  source: Record<string, string>;
}

/** 做法：当初怎么跟 Agent 说的。别人拿到包，能照着接着改；导出前会问带不带 */
export interface PackMaking {
  /** 从哪一份改来的：名字（作者） */
  from?: string;
  /** 说过的话，按先后 */
  said: string[];
}

export interface ThemePack {
  format: 1;
  /** 作者.包名，全小写，例如 lin.paper-lantern */
  id: string;
  name: string;
  version: string;
  author: string;
  /** 素材授权说明（必填：写清楚素材是自己做的、还是按什么许可用的） */
  license: string;
  description: string;
  homepage?: string;
  /** 以哪套现有皮肤打底：neutral 最干净，改得最透 */
  extends: ExtendsId;
  /** null = 作者没写：频道打底的包保持那套频道原来的颜色（neutral 打底必须写） */
  colors: PackColors | null;
  palette: Partial<Record<PaletteFamily, string>>;
  domains: Partial<Record<Domain, string>>;
  /** pill：小标签、圆按钮、开关这些圆头的，round 照圆，square 一起切方（像素、票据那种） */
  shape: { radius: number; shadow: 'none' | 'soft' | 'hard'; pill?: 'square' };
  /** displayScale：各页大标题放大、缩小到几倍；noFakeBold：包里的字只有一种粗细，粗体不让系统描粗（像素字一描就糊） */
  type: { displayWeight: number; displayItalic: boolean; displayTracking: number; displayScale: number; noFakeBold?: boolean };
  layout: LayoutSpec;
  parts: Record<string, Record<string, string>>;
  copy: PackCopy;
  assets: {
    images: Record<string, string>;
    fonts: Partial<Record<FontSlot, string>>;
    sounds: Partial<Record<SoundSlot, string>>;
  };
  making?: PackMaking;
  flow?: PackFlow;
  voice?: PackVoice;
}
