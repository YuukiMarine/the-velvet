/**
 * 主题包 → CSS 文本。
 *
 * 作者只写十来个颜色角色，这里推出全站在用的灰阶、色族、圆角、阴影变量（tailwind.config.js 里那批 --vt-*），
 * 再把既有的 --color-* / --ui-* 一并接上。输出里的每个值都来自校验过的字段，不拼用户的原始字符串。
 */
import type { ColorRole, ColorSet, ExtendsId, FontSlot, PackColors, PaletteFamily, ThemePack } from './contract';
import { COLOR_ROLES, DOMAINS, PARTS } from './contract';
import { DANGER, bestOn, commaTriplet, contrast, isDark, mix, ramp, readable, spaceTriplet } from './color';
import { formCss } from './recolor';
import type { Form } from './recolor';
import type { FORM_PALETTE } from './formPalette';

export type Roles = Record<ColorRole, string>;

/** 把没写的颜色角色补齐。小字永远保证看得清：muted ≥ 4.5、faint ≥ 4 */
export const resolveRoles = (set: ColorSet): Roles => {
  const stage = set.stage!, surface = set.surface!, ink = set.ink!, accent = set.accent!;
  return {
    stage, surface, ink, accent,
    sunken: set.sunken ?? mix(surface, ink, 0.07),
    muted: readable(set.muted ?? mix(ink, surface, 0.34), surface, ink, 4.5),
    faint: readable(set.faint ?? mix(ink, surface, 0.46), surface, ink, 4),
    line: set.line ?? mix(surface, ink, 0.17),
    onAccent: set.onAccent ?? bestOn(accent, ['#ffffff', ink, stage]),
    accent2: set.accent2 ?? mix(accent, ink, 0.3),
    danger: set.danger ?? DANGER,
    ok: set.ok ?? '#16825d',
  };
};

/** 夜间没单独写：用同一套主色配一套由正文色压出来的深底 */
export const darkSetOf = (colors: PackColors): ColorSet => {
  if (colors.dark) return colors.dark;
  const { ink, accent, surface, stage: day } = colors.light;
  // 日间那套本来就是深底浅字：夜间照用
  if (isDark(day!)) return colors.light;
  const stage = mix(ink!, '#000000', 0.42);
  const face = mix(stage, '#ffffff', 0.07);
  const text = contrast(surface!, face) >= 9 ? surface! : mix(surface!, '#ffffff', 0.6);
  return { stage, surface: face, ink: text, accent: readable(accent!, face, '#ffffff', 4.5) };
};

/**
 * 灰阶。日间：900 是字、50～200 是面和线；夜间反过来，900 / 800 是面、100 是字——
 * 页面里写的就是 `bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100`。
 */
const grayLight = (r: Roles): Record<string, string> => ({
  50: mix(r.surface, r.sunken, 0.5), 100: r.sunken, 200: r.line, 300: mix(r.line, r.ink, 0.2),
  400: r.faint, 500: r.muted, 600: mix(r.muted, r.ink, 0.35), 700: mix(r.muted, r.ink, 0.6),
  800: mix(r.muted, r.ink, 0.82), 900: r.ink, 950: mix(r.ink, '#000000', 0.25),
});
const grayDark = (r: Roles): Record<string, string> => ({
  950: mix(r.stage, '#000000', 0.35), 900: r.stage, 800: r.surface, 700: r.line, 600: mix(r.line, r.ink, 0.2),
  500: r.faint, 400: r.muted, 300: mix(r.muted, r.ink, 0.45), 200: mix(r.muted, r.ink, 0.72), 100: r.ink, 50: mix(r.ink, '#ffffff', 0.4),
});

const SHADOWS: Record<ThemePack['shape']['shadow'], (ink: string) => string> = {
  none: () => '0 0 transparent',
  soft: (ink) => `0 6px 18px rgba(${commaTriplet(ink)},0.1)`,
  hard: (ink) => `3px 4px 0 rgba(${commaTriplet(ink)},0.9)`,
};
const STATE_FAMILIES = { danger: ['red', 'rose'], ok: ['green', 'emerald'] } as const;
const RADII: Record<string, number> = { md: 0.5, lg: 0.7, xl: 1, '2xl': 1.3, '3xl': 1.9 };

const block = (selector: string, decls: string[]): string => `${selector}{${decls.join(';')}}`;

const modeVars = (set: ColorSet, dark: boolean): string[] => {
  const r = resolveRoles(set);
  const gray = dark ? grayDark(r) : grayLight(r);
  return [
    // !important：自定义主题色是写在 <html style> 上的内联变量，不加就压不住它
    `--color-primary:${r.accent}!important`,
    `--color-primary-rgb:${spaceTriplet(r.accent)}!important`,
    `--color-primary-list:${commaTriplet(r.accent)}!important`,
    `--color-secondary:${r.accent2}!important`,
    `--ui-bg:${r.stage}`, `--ui-surface:${r.surface}`, `--ui-surface-ink:${r.ink}`, `--ui-paper:${r.surface}`,
    `--ui-ink:${r.ink}`, `--ui-muted:${r.muted}`, `--ui-line:${r.line}`, `--ui-danger:${r.danger}`,
    ...(Object.keys(COLOR_ROLES) as ColorRole[]).map((k) => `--vt-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}-hex:${r[k]}`),
    // 夜间的 bg-white 只剩「没写夜间变体的白块」，它上面的字是 text-gray-900（夜间 = 舞台色），所以要给亮的
    `--vt-surface:${commaTriplet(dark ? r.ink : r.surface)}`,
    // 首页问候卡：上面固定压白字，所以底色要够深
    `--vt-hero:${readable(dark ? mix(r.surface, r.accent, 0.24) : mix(r.accent, r.ink, 0.3), '#ffffff', '#000000', 6)}`,
    `--vt-hero-bar:${mix(r.accent2, '#ffffff', 0.35)}`,
    ...Object.entries(gray).map(([shade, hex]) => `--vt-gray-${shade}:${commaTriplet(hex)}`),
  ];
};

/** 属性选择器重复三次是为了压过各频道最具体的那条（:root.dark[data-theme] .p3-sea[data-form]） */
export const ROOT = ':root[data-theme-pack][data-theme-pack][data-theme-pack]';

const FORM_OF: Record<ExtendsId, Form | null> = { neutral: null, blue: 'p3', pink: 'p3', yellow: 'p4', red: 'p5' };
export const ownForm = (pack: Pick<ThemePack, 'extends'>): Form | null => FORM_OF[pack.extends];
/** 除了打底的那套，布局槽位里还借了哪几套 */
export const borrowedForms = (pack: Pick<ThemePack, 'extends' | 'layout'>): Form[] =>
  [...new Set(Object.values(pack.layout).map((f) => (f && f !== 'base' ? FORM_OF[f] : null)))].filter((f): f is Form => !!f && f !== ownForm(pack));

/**
 * 频道形制里画好的大字（PERSONA、WEAK!、日期）点名要的是自带的那几款字库，换不换展示字体它们都不知道。
 * 包里给了字体，就用同样的名字再登记一份：后登记的排在前面，那些字跟着换；包里没有的字，还落回自带的。
 * 字重要和 index.css 里那几条 @font-face 写得一样，浏览器才当成同一款来合并。
 */
export const FONT_ALIASES: Record<FontSlot, Record<string, string>> = {
  display: { 'Velvet Blue Display': '400', 'Velvet Yellow Display': '400', 'Velvet Red Slab': '400', 'Velvet Red Narrow': '400', 'Velvet Red Fat': '400' },
  numeral: { 'Velvet Yellow Number': '400 700', 'Velvet Yellow Flare': '700' },
  body: {},
};
/** 上面这几款字平均一个字多宽（em）：标题字量的是大写加数字，数字款只量数字。包里的字更宽就按比例缩，免得顶出原来的位置；更窄的不放大 */
export const ALIAS_WIDTH: Record<string, number> = {
  'Velvet Blue Display': 0.676, 'Velvet Yellow Display': 0.646, 'Velvet Red Slab': 0.749, 'Velvet Red Narrow': 0.475, 'Velvet Red Fat': 0.747,
  'Velvet Yellow Number': 0.636, 'Velvet Yellow Flare': 0.514,
};

/** forms：三套形制的颜色表，用到频道形制时才需要（runtime 按需加载，不进主包） */
export const compilePackCss = (pack: ThemePack, forms?: typeof FORM_PALETTE): string => {
  const own = ownForm(pack);
  const shared: string[] = [];
  // 干净打底的包：战场、羁绊没单独给色就跟主色走，那两处按钮用的靛 / 紫 / 堇也一起（频道形制自己有画法，不动）
  // 频道打底、又没写颜色的包：那套频道原来什么样就什么样，下面用到 colors 的都是 neutral 或写了颜色的
  const colors: PackColors = pack.colors ?? { light: {} };
  const accent = colors.light.accent!, bond = pack.domains.bond ?? accent, battle = pack.domains.battle ?? accent;
  const palette: ThemePack['palette'] = own ? pack.palette : { indigo: bond, purple: bond, violet: battle, ...pack.palette };
  const family = (name: string, base: string): string[] => Object.entries(ramp(base)).map(([shade, hex]) => `--vt-${name}-${shade}:${commaTriplet(hex)}`);
  // 写了删除色 / 完成色，页面里的整族红、绿跟着换；palette 里点了名的听 palette 的
  const states = (set: ColorSet): string[] => (['danger', 'ok'] as const).flatMap((k) =>
    (set[k] ? STATE_FAMILIES[k].filter((f) => !palette[f]).flatMap((f) => family(f, set[k]!)) : []));
  for (const [name, base] of Object.entries(palette) as [PaletteFamily, string][]) shared.push(...family(name, base));
  shared.push(...states(colors.light));
  const nightStates = states(colors.dark ?? {});
  for (const d of DOMAINS) {
    // 塔罗的金不动；频道打底时战场跟着那套频道走，黄、红的战场色本来就是频道主色那一族，包改了主色它也得跟
    const c = pack.domains[d] ?? (d === 'gold' ? null : own ? (d === 'battle' && own !== 'p3' && pack.colors ? accent : null) : accent);
    if (!c) continue;
    shared.push(`--color-${d}-rgb:${spaceTriplet(c)}`);
    if (d !== 'gold') shared.push(`--color-${d}-bright-rgb:${spaceTriplet(mix(c, '#ffffff', 0.22))}`);
    if (d === 'battle') shared.push(`--color-battle-indigo-rgb:${spaceTriplet(mix(c, '#000000', 0.18))}`);
  }
  for (const [name, k] of Object.entries(RADII)) shared.push(`--vt-r-${name}:${Math.round(pack.shape.radius * k * 10) / 10}px`);
  shared.push(`--ui-radius:${pack.shape.radius}px`);
  const square = pack.shape.pill === 'square';
  if (square) shared.push('--vt-pill:0px');
  // 干净的那套和几套频道共用的圆角：只有干净打底时才跟着包走，频道的形制一动不动
  if (!own) for (const [name, k] of Object.entries(RADII)) shared.push(`--vt-n-${name}:${Math.round(pack.shape.radius * k * 10) / 10}px`);
  // 战场的底平时是一片深紫；包给了战场色，就换成那个颜色沉下去的样子
  if (!own && pack.domains.battle) shared.push(`--vt-void-1:${mix(battle, '#000000', 0.8)}`, `--vt-void-2:${mix(battle, '#000000', 0.62)}`, `--vt-void-3:${mix(battle, '#000000', 0.9)}`, `--vt-void-ring:rgba(${commaTriplet(battle)},.16)`, `--vt-void-glow:rgba(${commaTriplet(battle)},.2)`);
  // 包里的字体排最前，缺的字（多半是中文）按原来的顺序往后落
  const { body, display, numeral } = pack.assets.fonts;
  const sans = `'Velvet Sans SC','PingFang SC','Microsoft YaHei',sans-serif`, black = `'Noto Sans SC Black',${sans}`;
  shared.push(`--vt-display-stack:${display ? `'vt-display',` : ''}${black}`, `--vt-numeral-stack:${numeral ? `'vt-numeral',` : ''}${display ? `'vt-display',` : ''}${black}`);

  const shadowRule = (ink: string) => `--tw-shadow:${SHADOWS[pack.shape.shadow](ink)}`;
  const shadowSel = ':is(.shadow-sm,.shadow,.shadow-md,.shadow-lg,.shadow-xl,.shadow-2xl)';
  const { displayWeight, displayItalic, displayTracking, displayScale = 1 } = pack.type;
  const out = [
    ...(own ? [
      // 整体就是某个频道的形制：灰阶和卡片面沿用那套皮自己的，只换色相（见 recolor.ts）
      block(ROOT, shared),
      ...(nightStates.length ? [block(`${ROOT}.dark`, nightStates)] : []),
      ...(pack.colors ? formCss(own, forms?.[own] ?? [], pack.colors, ROOT, false) : []),
      ...(pack.shape.shadow === 'soft' ? [] : [block(`${ROOT} ${shadowSel}`, [shadowRule('#050505')])]),
    ] : [
      block(ROOT, [...modeVars(colors.light, false), ...shared]),
      // 白天也有几块一直是暗的（助手的聊天窗、压在暗场景上的弹窗）：里面用夜间那套，不然是日间的深色字写在黑底上
      block(`${ROOT}.dark,${ROOT} :is(.dark,.vt-night)`, [...modeVars(darkSetOf(colors), true), ...nightStates]),
      block(`${ROOT} ${shadowSel}`, [shadowRule(colors.light.ink!)]),
      block(`${ROOT}.dark ${shadowSel}`, [shadowRule(mix(darkSetOf(colors).stage!, '#000000', 0.6))]),
      // 主色块上写死 text-white 的按钮：主色偏亮时白字看不清，换成算好的那个字色
      block(`${ROOT} .bg-primary.text-white`, ['color:var(--vt-on-accent-hex)']),
    ]),
    ...borrowedForms(pack).flatMap((f) => formCss(f, forms?.[f] ?? [], pack.colors, ROOT, true)),
    ...(body ? [block(`${ROOT} body`, [`font-family:'vt-body',${sans}`])] : []),
    ...(display ? [block(`${ROOT} .font-black`, ['font-family:var(--vt-display-stack)'])] : []),
    // 数字字体只给大数字用：窄粗的展示体缩到小字就糊成一团
    ...(numeral ? [block(`${ROOT} .tabular-nums:is(.text-xl,.text-2xl,.text-3xl,.text-4xl,.text-5xl,.text-6xl)`, ['font-family:var(--vt-numeral-stack)'])] : []),
    // 频道形制的标题字体、字距是它长相的一部分：包里没给展示字体、没改字距就不碰
    ...(!own || display || displayTracking || displayItalic ? [block(`${ROOT} :is(h1,h2,h3)`, [
      ...(!own || display ? ['font-family:var(--vt-display-stack)'] : []),
      ...(!own || displayTracking ? [`letter-spacing:${displayTracking}em`] : []),
      ...(displayItalic ? ['font-style:italic'] : []),
    ])] : []),
    ...(own ? [] : [block(`${ROOT} :is(h1,h2)`, [`font-weight:${displayWeight}`])]),
    // 转圈的那种还是圆的，方了看不出在转
    ...(square ? [block(`${ROOT} .rounded-full:not(.animate-spin)`, ['border-radius:0'])] : []),
    // 各页大标题连同它占的地方一起放大缩小：几套形制的字号各写各的，用 zoom 才一视同仁
    ...(displayScale === 1 ? [] : [block(`${ROOT} [data-vt="title"]`, [`zoom:${displayScale}`])]),
  ];
  for (const [part, decls] of Object.entries(pack.parts)) {
    const target = PARTS[part];
    if (target) out.push(block(`${ROOT} ${target.selector}`, Object.entries(decls).map(([k, v]) => `${k}:${v}${target.loud ? '!important' : ''}`)));
  }
  return out.join('\n');
};
