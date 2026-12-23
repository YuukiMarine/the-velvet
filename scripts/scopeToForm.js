/**
 * 频道皮里挂在根上的规则（:root[data-ui-channel="p4"] .xx），同时对「借来这套形制的那一块」生效（[data-form="p4"] .xx）。
 *
 * 主题包可以只借一处：底部栏用黄频道的画法、弹窗用红频道的。那一处外面包着 data-form，但根上的频道号还是包自己的，
 * 所以每条规则都得有两种写法。两种都手写，漏一条就是夜间黑底黑字；放在构建里自动补，写样式的人不用操心。
 */
const HEAD = /^:root((?:\.dark|:not\(\.dark\))*)\[data-ui-channel="(p[345])"\]((?:\.dark|:not\(\.dark\))*)\s+(?![>+~])(.+)$/s;

/** 一条选择器在借用场景下的写法；没有就返回空 */
export const formSelectors = (selector) => {
  const m = HEAD.exec(selector.trim());
  if (!m || /^(?:body|html|#root)\b/.test(m[4])) return [];
  const here = `:root${m[1]}${m[3]} [data-form="${m[2]}"]`;
  // 记账的选择面板把 .lk 和 data-form 写在同一个元素上
  return [`${here} ${m[4]}`, ...(/^\.lk(?![\w-])/.test(m[4]) ? [`${here}${m[4]}`] : [])];
};

/**
 * 反过来的一份：弹窗零件（.vf-*，ui/dialog/parts.css）的黄、红皮，直接放在页面上时也要有。
 * 页面上没有 data-form，认根上的频道号；外面套着 data-form 的一律不碰，免得漏进借了别的形制的弹窗。
 * 蓝频道不走这条：抽屉里是深蓝面板，页面上是白卡，两边的零件是两种画法，页面那份在 parts.css 里手写。
 */
const PART = /^(:root\.dark )?\[data-form="(p[45])"\] (\.vf(?![a-z]).*|:is\(\.vf-.*)$/s;
export const pageSelector = (selector) => {
  const m = PART.exec(selector.trim());
  if (!m) return null;
  const [body, tail = ''] = m[3].split(/(?=::)/);
  return `${m[1] ? ':root.dark' : ''}[data-ui-channel="${m[2]}"] ${body}:not([data-form] *)${tail}`;
};

const scopeToForm = () => ({
  postcssPlugin: 'vt-scope-to-form',
  OnceExit(root) {
    root.walkRules(/\[data-ui-channel="p[345]"\]/, (rule) => {
      const extra = rule.selectors.flatMap(formSelectors);
      if (extra.length) rule.selectors = [...rule.selectors, ...extra];
    });
    root.walkRules(/\[data-form="p[45]"\] (?:\.vf|:is\(\.vf)/, (rule) => {
      const extra = rule.selectors.map(pageSelector).filter(Boolean);
      if (extra.length) rule.selectors = [...rule.selectors, ...extra];
    });
  },
});
scopeToForm.postcss = true;
export default scopeToForm;
