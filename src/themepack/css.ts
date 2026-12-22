/**
 * 主题包 → CSS 文本。
 *
 * 作者只写十来个颜色角色，这里推出全站在用的灰阶、色族、圆角、阴影变量（tailwind.config.js 里那批 --vt-*），
 * 再把既有的 --color-* / --ui-* 一并接上。输出里的每个值都来自校验过的字段，不拼用户的原始字符串。
 */
import type { ColorRole, ColorSet, PaletteFamily, ThemePack } from './contract';
import { COLOR_ROLES, DOMAINS, PARTS } from './contract';
import { bestOn, commaTriplet, contrast, mix, ramp, readable, spaceTriplet } from './color';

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
    danger: set.danger ?? '#c8321f',
    ok: set.ok ?? '#16825d',
  };
};

/** 夜间没单独写：用同一套主色配一套由正文色压出来的深底 */
export const darkSetOf = (pack: Pick<ThemePack, 'colors'>): ColorSet => {
  if (pack.colors.dark) return pack.colors.dark;
  const { ink, accent, surface } = pack.colors.light;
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
const RADII: Record<string, number> = { md: 0.5, lg: 0.7, xl: 1, '2xl': 1.3, '3xl': 1.9 };

const block = (selector: string, decls: string[]): string => `${selector}{${decls.join(';')}}`;

const modeVars = (set: ColorSet, dark: boolean): string[] => {
  const r = resolveRoles(set);
  const gray = dark ? grayDark(r) : grayLight(r);
  return [
    // !important：自定义主题色是写在 <html style> 上的内联变量，不加就压不住它
    `--color-primary:${r.accent}!important`,
    `--color-primary-rgb:${spaceTriplet(r.accent)}!important`,
    `--color-secondary:${r.accent2}!important`,
    `--ui-bg:${r.stage}`, `--ui-surface:${r.surface}`, `--ui-surface-ink:${r.ink}`, `--ui-paper:${r.surface}`,
    `--ui-ink:${r.ink}`, `--ui-muted:${r.muted}`, `--ui-line:${r.line}`, `--ui-danger:${r.danger}`,
    ...(Object.keys(COLOR_ROLES) as ColorRole[]).map((k) => `--vt-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}-hex:${r[k]}`),
    // 夜间的 bg-white 只剩「没写夜间变体的白块」，它上面的字是 text-gray-900（夜间 = 舞台色），所以要给亮的
    `--vt-surface:${commaTriplet(dark ? r.ink : r.surface)}`,
    ...Object.entries(gray).map(([shade, hex]) => `--vt-gray-${shade}:${commaTriplet(hex)}`),
  ];
};

export const ROOT = ':root[data-theme-pack][data-theme-pack]';

export const compilePackCss = (pack: ThemePack): string => {
  const shared: string[] = [];
  for (const [family, base] of Object.entries(pack.palette) as [PaletteFamily, string][]) {
    for (const [shade, hex] of Object.entries(ramp(base))) shared.push(`--vt-${family}-${shade}:${commaTriplet(hex)}`);
  }
  for (const d of DOMAINS) {
    const c = pack.domains[d];
    if (!c) continue;
    shared.push(`--color-${d}-rgb:${spaceTriplet(c)}`);
    if (d !== 'gold') shared.push(`--color-${d}-bright-rgb:${spaceTriplet(mix(c, '#ffffff', 0.22))}`);
    if (d === 'battle') shared.push(`--color-battle-indigo-rgb:${spaceTriplet(mix(c, '#000000', 0.18))}`);
  }
  for (const [name, k] of Object.entries(RADII)) shared.push(`--vt-r-${name}:${Math.round(pack.shape.radius * k * 10) / 10}px`);
  shared.push(`--ui-radius:${pack.shape.radius}px`, `--vt-speed:${pack.motion.speed}`);
  // 包里的字体排最前，缺的字（多半是中文）按原来的顺序往后落
  const { body, display, numeral } = pack.assets.fonts;
  const sans = `'Velvet Sans SC','PingFang SC','Microsoft YaHei',sans-serif`, black = `'Noto Sans SC Black',${sans}`;
  shared.push(`--vt-display-stack:${display ? `'vt-display',` : ''}${black}`, `--vt-numeral-stack:${numeral ? `'vt-numeral',` : ''}${display ? `'vt-display',` : ''}${black}`);

  const light = resolveRoles(pack.colors.light), dark = resolveRoles(darkSetOf(pack));
  const shadowRule = (ink: string) => `--tw-shadow:${SHADOWS[pack.shape.shadow](ink)}`;
  const shadowSel = ':is(.shadow-sm,.shadow,.shadow-md,.shadow-lg,.shadow-xl,.shadow-2xl)';
  const out = [
    block(ROOT, [...modeVars(pack.colors.light, false), ...shared]),
    block(`${ROOT}.dark`, modeVars(darkSetOf(pack), true)),
    block(`${ROOT} ${shadowSel}`, [shadowRule(light.ink)]),
    block(`${ROOT}.dark ${shadowSel}`, [shadowRule(mix(dark.stage, '#000000', 0.6))]),
    // 主色块上写死 text-white 的按钮：主色偏亮时白字看不清，换成算好的那个字色
    block(`${ROOT} .bg-primary.text-white`, ['color:var(--vt-on-accent-hex)']),
    ...(body ? [block(`${ROOT} body`, [`font-family:'vt-body',${sans}`])] : []),
    ...(display ? [block(`${ROOT} .font-black`, ['font-family:var(--vt-display-stack)'])] : []),
    // 数字字体只给大数字用：窄粗的展示体缩到小字就糊成一团
    ...(numeral ? [block(`${ROOT} .tabular-nums:is(.text-xl,.text-2xl,.text-3xl,.text-4xl,.text-5xl,.text-6xl)`, ['font-family:var(--vt-numeral-stack)'])] : []),
    block(`${ROOT} :is(h1,h2,h3)`, [
      'font-family:var(--vt-display-stack)',
      `letter-spacing:${pack.type.displayTracking}em`,
      ...(pack.type.displayItalic ? ['font-style:italic'] : []),
    ]),
    block(`${ROOT} :is(h1,h2)`, [`font-weight:${pack.type.displayWeight}`]),
  ];
  for (const [part, decls] of Object.entries(pack.parts)) {
    const target = PARTS[part];
    if (target) out.push(block(`${ROOT} ${target.selector}`, Object.entries(decls).map(([k, v]) => `${k}:${v}`)));
  }
  return out.join('\n');
};
