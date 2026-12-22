/**
 * 文案自动接入（Babel 插件，vite.config.ts 里挂在 react() 上）。
 *
 * 全 App 有一万多行写死的中文，一条条搬进词典不现实。这里在构建时把**只用来显示**的那些位置包上一层查找：
 *   · JSX 里直接写的字；
 *   · 白名单属性（placeholder / aria-label / title / label…）；
 *   · 上面两处里的三元、&&、模板字符串。
 * 别的字符串一律不碰——分类名、关键词规则、AI 提示词、存进数据库的字都是逻辑的一部分，换了会出错。
 * 那些要改名的话，手动搬进 src/i18n/zh-CN.ts，用 t('键') 取。
 *
 * 扫描脚本（scripts/copyScan.ts）用同一个插件收集原句，所以「能改哪些」和「真的会改哪些」永远一致。
 */
import type { NodePath, PluginObj, types as BabelTypes } from '@babel/core';

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
/** 只做显示用的属性名 */
const TEXT_PROPS = new Set([
  'placeholder', 'aria-label', 'ariaLabel', 'title', 'alt', 'label', 'desc', 'description', 'hint', 'subtitle', 'sub', 'meta', 'note', 'tip',
  'caption', 'eyebrow', 'heading', 'message', 'confirmText', 'cancelText', 'confirmLabel', 'cancelLabel', 'emptyText', 'emptyTitle', 'emptyHint',
]);
/** 这些标签的子节点必须是纯文字，不能合并成片段 */
const TEXT_ONLY_TAGS = new Set(['option', 'title', 'textarea', 'style', 'script', 'text', 'tspan', 'textPath']);
const HELPERS = ['__copy', '__copyFill', '__copyNodes'] as const;
type Helper = typeof HELPERS[number];

export interface CopyHit { source: string; file: string; line: number }
export interface CopyPluginOptions { onHit?: (hit: CopyHit) => void }

/** React 对 JSX 文字的空白规则：行首行尾的空白连同换行去掉，中间的行用一个空格接起来 */
export const cleanJsxText = (raw: string): string => {
  const lines = raw.split(/\r\n|\n|\r/);
  let last = 0;
  lines.forEach((l, i) => { if (/[^ \t]/.test(l)) last = i; });
  let out = '';
  lines.forEach((l, i) => {
    let s = l.replace(/\t/g, ' ');
    if (i !== 0) s = s.replace(/^ +/, '');
    if (i !== lines.length - 1) s = s.replace(/ +$/, '');
    if (!s) return;
    if (i !== last) s += ' ';
    out += s;
  });
  return out;
};

export default function copyPlugin({ types: t }: { types: typeof BabelTypes }, options: CopyPluginOptions = {}): PluginObj {
  let used = new Set<Helper>();
  let file = '';
  const call = (helper: Helper, source: string, args: BabelTypes.Expression[], line: number) => {
    used.add(helper);
    options.onHit?.({ source, file, line });
    return t.callExpression(t.identifier(helper), [t.stringLiteral(source), ...args]);
  };
  /** 原文里本来就有 {0} 这种字样的不接（全库没有，防以后撞上） */
  const usable = (s: string) => CJK.test(s) && !/\{\d+\}/.test(s);

  /** 显示位置上的表达式：把里面写死的中文包起来，别的原样返回 */
  const wrap = (node: BabelTypes.Expression): BabelTypes.Expression => {
    const line = node.loc?.start.line ?? 0;
    if (t.isStringLiteral(node)) return usable(node.value) ? call('__copy', node.value, [], line) : node;
    if (t.isTemplateLiteral(node)) {
      const text = node.quasis.map((q) => q.value.cooked ?? '');
      if (!usable(text.join(''))) return node;
      if (!node.expressions.length) return call('__copy', text[0], [], line);
      return call('__copyFill', text.map((s, i) => (i ? `{${i - 1}}${s}` : s)).join(''), node.expressions as BabelTypes.Expression[], line);
    }
    if (t.isConditionalExpression(node)) return t.conditionalExpression(node.test, wrap(node.consequent), wrap(node.alternate));
    if (t.isLogicalExpression(node)) return t.logicalExpression(node.operator, node.operator === '&&' ? node.left : wrap(node.left), wrap(node.right));
    if (t.isParenthesizedExpression(node)) return wrap(node.expression);
    return node;
  };

  const mergeChildren = (path: NodePath<BabelTypes.JSXElement>): boolean => {
    const name = path.node.openingElement.name;
    // 只合并原生标签：自定义组件可能会数子节点或要求 children 是字符串
    if (!t.isJSXIdentifier(name) || !/^[a-z]/.test(name.name) || TEXT_ONLY_TAGS.has(name.name)) return false;
    let template = '';
    let texts = 0;
    const args: BabelTypes.Expression[] = [];
    for (const child of path.node.children) {
      if (t.isJSXText(child)) { const s = cleanJsxText(child.value); if (CJK.test(s)) texts++; template += s; continue; }
      if (t.isJSXExpressionContainer(child)) {
        if (t.isJSXEmptyExpression(child.expression)) continue;
        // {' '} 这种占位空格直接并进句子
        if (t.isStringLiteral(child.expression) && !CJK.test(child.expression.value)) { template += child.expression.value; continue; }
        template += `{${args.length}}`; args.push(wrap(child.expression)); continue;
      }
      if (t.isJSXElement(child) || t.isJSXFragment(child)) { template += `{${args.length}}`; args.push(child); continue; }
      return false;
    }
    if (!texts || !args.length || /\{\d+\}/.test(path.node.children.filter((c) => t.isJSXText(c)).map((c) => (c as BabelTypes.JSXText).value).join(''))) return false;
    path.node.children = [t.jsxExpressionContainer(call('__copyNodes', template, args, path.node.loc?.start.line ?? 0))];
    return true;
  };

  return {
    name: 'velvet-copy',
    visitor: {
      Program: {
        enter(_path, state) {
          used = new Set();
          file = (state.filename ?? '').replace(/\\/g, '/').replace(/^.*?\/(?=src\/)/, '');
        },
        exit(path) {
          if (!used.size) return;
          path.unshiftContainer('body', t.importDeclaration(
            HELPERS.filter((h) => used.has(h)).map((h) => t.importSpecifier(t.identifier(h), t.identifier(h))),
            t.stringLiteral('@/i18n/source'),
          ));
        },
      },
      JSXElement(path) { mergeChildren(path); },
      JSXText(path) {
        const s = cleanJsxText(path.node.value);
        if (!usable(s)) return;
        path.replaceWith(t.jsxExpressionContainer(call('__copy', s, [], path.node.loc?.start.line ?? 0)));
      },
      JSXExpressionContainer(path) {
        const { expression } = path.node;
        if (t.isJSXEmptyExpression(expression)) return;
        const parent = path.parent;
        const shown = t.isJSXElement(parent) || t.isJSXFragment(parent)
          || (t.isJSXAttribute(parent) && t.isJSXIdentifier(parent.name) && TEXT_PROPS.has(parent.name.name));
        if (shown) path.node.expression = wrap(expression);
      },
      JSXAttribute(path) {
        const { name, value } = path.node;
        if (!t.isJSXIdentifier(name) || !TEXT_PROPS.has(name.name) || !t.isStringLiteral(value) || !usable(value.value)) return;
        path.node.value = t.jsxExpressionContainer(call('__copy', value.value, [], path.node.loc?.start.line ?? 0));
      },
    },
  };
}
