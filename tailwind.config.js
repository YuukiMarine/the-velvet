import plugin from 'tailwindcss/plugin';
import palette from 'tailwindcss/colors';

/**
 * 可换肤的底座（主题包，见 src/themepack/contract.ts）。
 *
 * 全站的灰阶 / 色族 / 圆角 / 白底都走 --vt-* 变量，**变量缺省值就是 Tailwind 原值**：
 * 没装主题包时逐像素不变；装了主题包，运行时只要在 :root 上写这些变量，四百多个文件一起换色，不用逐页改。
 * 组件里照旧写 bg-white / text-gray-500 / rounded-2xl，不需要认识主题包。
 */
const THEMED_FAMILIES = [
  'gray', 'slate', 'red', 'orange', 'amber', 'yellow', 'green', 'emerald', 'teal',
  'cyan', 'sky', 'blue', 'indigo', 'violet', 'purple', 'pink', 'rose',
];
// 缺省值必须用**逗号、不带空格**的写法：Tailwind 要自己解析这串颜色去算渐变的透明端（from-x/60 → 同色 alpha 0），
// 带空格的 var() 缺省值它认不出来，会退成「透明白」——iOS 15.4 以前的渐变会因此泛白。主题包写变量时也用逗号。
const triplet = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',');
const themedColors = Object.fromEntries(
  THEMED_FAMILIES.map((family) => [
    family,
    Object.fromEntries(
      Object.entries(palette[family]).map(([shade, hex]) => [
        shade,
        `rgba(var(--vt-${family}-${shade},${triplet(hex)}),<alpha-value>)`,
      ]),
    ),
  ]),
);

/**
 * bg-white 有两种用法：不带透明度的是「卡片面」，跟着主题包走；带透明度的（bg-white/20）是压在彩色底上的
 * 一层白纱，必须一直是白的——跟着换成深色的话，横幅上的分隔和按钮就糊成一团。
 */
const surfaceWhite = ({ opacityVariable, opacityValue }) =>
  opacityVariable !== undefined
    ? `rgba(var(--vt-surface,255,255,255),var(${opacityVariable},1))`
    : `rgb(255 255 255 / ${opacityValue ?? 1})`;

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        ...themedColors,
        // rgb + <alpha-value> 形式才能让透明度修饰符类（bg-primary/10 等）生成；
        // 三元组变量见 index.css 主题块与 store 的 applyCustomThemeColor
        primary: 'rgb(var(--color-primary-rgb, 59 130 246) / <alpha-value>)',
        secondary: 'var(--color-secondary)',
        // 域色（固定身份、不跟主题；三元组见 index.css :root）。透明度修饰符可用，
        // 如 bg-battle/30。battle 取深紫主色；亮紫 / 渐变末端在内联样式里走 rgb(var(--...-rgb))。
        battle: 'rgb(var(--color-battle-rgb, 124 58 237) / <alpha-value>)',
        bond: 'rgb(var(--color-bond-rgb, 99 102 241) / <alpha-value>)',
        gold: 'rgb(var(--color-gold-rgb, 245 158 11) / <alpha-value>)',
      },
      backgroundColor: { white: surfaceWhite },
      // 不写颜色的 ring-2 用的默认色：Tailwind 拿它的时候不展开 <alpha-value>，得给一个写死的（就是原来的 blue-500）
      ringColor: { DEFAULT: palette.blue[500] },
      borderRadius: {
        md: 'var(--vt-r-md, 0.375rem)',
        lg: 'var(--vt-r-lg, 0.5rem)',
        xl: 'var(--vt-r-xl, 0.75rem)',
        '2xl': 'var(--vt-r-2xl, 1rem)',
        '3xl': 'var(--vt-r-3xl, 1.5rem)',
      },
      fontSize: {
        // 字号阶梯最低档（UI_AUDIT_V2.5.md §4.1）：eyebrow/徽章/计数专用，
        // 替换全站 text-[9px]/[10px]/[11px] 任意值
        '2xs': ['10px', { lineHeight: '14px' }],
      },
      animation: {
        'pulse-glow': 'pulse-glow 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        'pulse-glow': {
          '0%, 100%': { opacity: 1, boxShadow: '0 0 20px var(--color-primary)' },
          '50%': { opacity: 0.8, boxShadow: '0 0 40px var(--color-primary)' },
        },
      },
    },
  },
  plugins: [
    // 宽屏布局（左侧栏）只在 <html class="layout-wide"> 时生效（第 20 批 · iPad，src/ui/layoutMode.ts）：
    // iPad / 宽横屏可以在设置里关掉左侧栏，关掉后不管多宽都是手机布局。
    // 换布局的样式一律写 wide: / wide-lg:，别再写 md: / lg:——那样手机布局在宽窗口里会半截变成桌面样式。
    plugin(({ addVariant }) => {
      addVariant('wide', '@media (min-width: 768px) { :root.layout-wide & }');
      addVariant('wide-lg', '@media (min-width: 1024px) { :root.layout-wide & }');
    }),
  ],
}
