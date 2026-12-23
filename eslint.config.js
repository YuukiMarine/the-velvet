// @ts-check
/**
 * ESLint（第 38 批 l 起）：只留「能抓到真问题」的规则，全库零报错才算过；风格类的一概不管（交给习惯和评审）。
 *
 *   · Hook 的调用规则（条件里 / 提前 return 之后调 Hook = 换一次渲染就崩）；
 *   · 老内核的正则禁区：后行断言 (?<= (?<!（全库）和 \p{…}（切泡模块）——不是跑起来才报错，是整个 chunk 解析失败、白屏；
 *   · 没用到的变量、能写 const 的 let、没意义的表达式语句这类「多半是手滑」的东西。
 *
 * warn 级的（依赖数组、any）只提示、不挡 CI。跑：npm run lint
 */
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

/** 后行断言：iOS 16.4 以前的 Safari / 老 WebView 不认，而且是「整个 chunk 解析失败」——全库禁用 */
const NO_LOOKBEHIND = [
  { selector: 'Literal[regex.pattern=/\\(\\?<[=!]/]', message: '正则后行断言 (?<= / (?<! 在 iOS 16.4 以前和老 WebView 上不支持，会让整个文件解析失败。换一种写法（先匹配，再判断前一个字符）。' },
  { selector: ':matches(NewExpression, CallExpression)[callee.name="RegExp"] > Literal[value=/\\(\\?<[=!]/]', message: 'new RegExp(…) 里也不能用后行断言（老内核运行时抛错）。' },
];
/** \p{…}：WebView 64 以前不认。切泡模块每条助手消息都要过，按仓库既有的纪律在那里禁用；别处的十来处是存量，暂不动 */
const NO_UNICODE_PROPERTY = [
  { selector: 'Literal[regex.pattern=/\\\\[pP]\\{/]', message: '\\p{…} Unicode 属性转义在老 WebView 上不支持（切泡模块的纪律：列出具体的码位范围）。' },
];

/**
 * Tailwind 的透明度只有 5 的倍数（/5 /10 … /95）：写成 bg-black/72 这种，类根本不生成，颜色悄悄没了
 * （第 38 批 cc：红皮肤的弹窗背后一直没压暗就是它）。要别的档位写方括号：bg-black/[0.72]。
 */
const OPACITY_STEP = '(^|[\\s:])(bg|text|border|from|via|to|ring|fill|stroke|divide|outline|shadow|caret|accent|decoration|placeholder)-[a-z][a-z0-9-]*\\x2F[0-9]*[1-46-9](?![0-9a-z.])';
const NO_ODD_OPACITY = [
  { selector: `Literal[value=/${OPACITY_STEP}/]`, message: 'Tailwind 的透明度只有 5 的倍数，这个类不会生成。改成 5 的倍数，或者写方括号（bg-black/[0.72]）。' },
  { selector: `TemplateElement[value.raw=/${OPACITY_STEP}/]`, message: 'Tailwind 的透明度只有 5 的倍数，这个类不会生成。改成 5 的倍数，或者写方括号（bg-black/[0.72]）。' },
];

export default tseslint.config(
  { ignores: ['dist/**', 'android/**', 'ios/**', 'node_modules/**', 'public/**', 'scripts/**', '*.config.*'] },
  { linterOptions: { reportUnusedDisableDirectives: 'off' } },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}', 'tests/**/*.ts'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      'no-restricted-syntax': ['error', ...NO_LOOKBEHIND, ...NO_ODD_OPACITY],
      // 字符类里多写一个反斜杠不是错，为它去动一批有单测盯着的正则不值当
      'no-useless-escape': 'off',
      // 文案里的全角空格 / 不换行空格是有意的排版，只管代码里的
      'no-irregular-whitespace': ['error', { skipStrings: true, skipTemplates: true, skipRegExps: true, skipJSXText: true, skipComments: true }],
      '@typescript-eslint/no-unused-vars': ['error', { args: 'after-used', argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
      '@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  {
    files: ['src/utils/navigatorBubbles.ts'],
    rules: { 'no-restricted-syntax': ['error', ...NO_LOOKBEHIND, ...NO_UNICODE_PROPERTY, ...NO_ODD_OPACITY] },
  },
  {
    // Hook 规则只看界面代码：测试里叫 use(...) 的辅助函数不是 Hook
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
);
