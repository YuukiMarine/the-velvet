/**
 * 文案自动接入（Babel 插件，vite.config.ts 里挂在 react() 上）。
 *
 * 全 App 有一万多行写死的中文，一条条搬进词典不现实。这里在构建时把**只用来显示**的那些位置包上一层查找：
 *   · JSX 里直接写的字；
 *   · 白名单属性（placeholder / aria-label / title / label…）；
 *   · 选项列表（items / options / actions…）里直接写出来的 label、hint；
 *   · 上面几处里的三元、&&、模板字符串。
 * 别的字符串一律不碰——分类名、关键词规则、AI 提示词、存进数据库的字都是逻辑的一部分，换了会出错。
 * 那些要改名的话，手动搬进 src/i18n/zh-CN.ts，用 t('键') 取。
 *
 * 手写的 copyText('…') / copyFill('…') / copyTable({…}) 本来就会换，插件不动它们，只把里面的句子记进清单。
 *
 * 扫描脚本（scripts/copyScan.ts）用同一个插件收集原句，所以「能改哪些」和「真的会改哪些」永远一致。
 */
import type { NodePath, PluginObj, types as BabelTypes } from '@babel/core';

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
/** 只做显示用的属性名 */
const TEXT_PROPS = new Set([
  'placeholder', 'aria-label', 'ariaLabel', 'title', 'alt', 'label', 'desc', 'description', 'hint', 'subtitle', 'sub', 'meta', 'note', 'tip',
  'caption', 'eyebrow', 'heading', 'message', 'confirmText', 'cancelText', 'confirmLabel', 'cancelLabel', 'emptyText', 'emptyTitle', 'emptyHint',
  'ok', 'cancel', 'aria', 'text', 'unit', 'lo', 'hi', 'none', 'empty', 'verb', 'zh', 'busyLabel', 'goLabel', 'addLabel', 'proposeLabel', 'faceLabel',
  'addPlaceholder', 'notePlaceholder', 'messagePlaceholder',
]);
/** 值是「一项或一列选项」的属性：里面的 label / hint 只拿来显示，选中的是 value、key */
const LIST_PROPS = new Set(['items', 'options', 'actions', 'act', 'off', 'side', 'second']);
/** 手写的查找函数（@/i18n 里的，别的文件自己起的同名函数不算） */
const BY_HAND = new Set(['copyText', 'copyFill', 'copyTable']);
/** copyTable 的表里这些字段不是给人看的 */
const TABLE_SKIP = new Set(['id', 'key', 'keys', 'kind', 'type', 'value']);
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

  /** 选项列表：顺着数组、对象、三元往下找 label / hint，函数里面不进 */
  const wrapList = (node: BabelTypes.Node | null | undefined): void => {
    if (!node) return;
    if (t.isArrayExpression(node)) node.elements.forEach(wrapList);
    else if (t.isSpreadElement(node)) wrapList(node.argument);
    else if (t.isConditionalExpression(node)) { wrapList(node.consequent); wrapList(node.alternate); }
    else if (t.isLogicalExpression(node)) wrapList(node.right);
    else if (t.isParenthesizedExpression(node)) wrapList(node.expression);
    else if (t.isObjectExpression(node)) for (const p of node.properties) {
      if (t.isObjectProperty(p) && !p.computed && t.isIdentifier(p.key) && TEXT_PROPS.has(p.key.name) && t.isExpression(p.value)) p.value = wrap(p.value);
    }
  };

  const hit = (source: string, node: BabelTypes.Node) => { if (CJK.test(source)) options.onHit?.({ source, file, line: node.loc?.start.line ?? 0 }); };
  /** 手写调用里的句子：只记，不改 */
  const note = (node: BabelTypes.Node | null | undefined): void => {
    if (!node) return;
    if (t.isStringLiteral(node)) hit(node.value, node);
    else if (t.isTemplateLiteral(node) && !node.expressions.length) hit(node.quasis[0].value.cooked ?? '', node);
    else if (t.isConditionalExpression(node)) { note(node.consequent); note(node.alternate); }
    else if (t.isLogicalExpression(node)) { note(node.left); note(node.right); }
  };
  const noteTable = (node: BabelTypes.Node | null | undefined): void => {
    if (!node) return;
    if (t.isArrayExpression(node)) node.elements.forEach(noteTable);
    else if (t.isObjectExpression(node)) for (const p of node.properties) {
      if (!t.isObjectProperty(p)) continue;
      const key = t.isIdentifier(p.key) ? p.key.name : t.isStringLiteral(p.key) ? p.key.value : '';
      if (!TABLE_SKIP.has(key)) noteTable(p.value);
    }
    // 带参数的函数会把人名、数字拼进句子，那种不按整句查
    else if (t.isArrowFunctionExpression(node)) { if (!node.params.length) noteTable(node.body); }
    else if (t.isTSAsExpression(node) || t.isTSSatisfiesExpression(node) || t.isParenthesizedExpression(node)) noteTable(node.expression);
    else note(node);
  };

  const mergeChildren = (path: NodePath<BabelTypes.JSXElement>): boolean => {
    const name = path.node.openingElement.name;
    // 只合并原生标签：自定义组件可能会数子节点或要求 children 是字符串
    if (!t.isJSXIdentifier(name) || !/^[a-z]/.test(name.name) || TEXT_ONLY_TAGS.has(name.name)) return false;
    // 没有写死的字、或只有字没有别的：不用合并。先看清楚再动手——wrap() 会记一笔，合不成就多记了
    const { children } = path.node;
    if (!children.some((c) => t.isJSXText(c) && CJK.test(cleanJsxText(c.value)))) return false;
    if (children.some((c) => t.isJSXSpreadChild(c) || (t.isJSXText(c) && /\{\d+\}/.test(c.value)))) return false;
    // {' '} 和注释不算「夹着东西」
    const holes = children.filter((c) => t.isJSXElement(c) || t.isJSXFragment(c) || (t.isJSXExpressionContainer(c) && !t.isJSXEmptyExpression(c.expression) && !(t.isStringLiteral(c.expression) && !CJK.test(c.expression.value))));
    if (!holes.length) return false;
    let template = '';
    const args: BabelTypes.Expression[] = [];
    for (const child of children) {
      if (t.isJSXText(child)) { template += cleanJsxText(child.value); continue; }
      if (t.isJSXExpressionContainer(child)) {
        if (t.isJSXEmptyExpression(child.expression)) continue;
        // {' '} 这种占位空格直接并进句子
        if (t.isStringLiteral(child.expression) && !CJK.test(child.expression.value)) { template += child.expression.value; continue; }
        template += `{${args.length}}`; args.push(wrap(child.expression)); continue;
      }
      if (t.isJSXElement(child) || t.isJSXFragment(child)) { template += `{${args.length}}`; args.push(child); }
    }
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
        const attr = t.isJSXAttribute(parent) && t.isJSXIdentifier(parent.name) ? parent.name.name : '';
        if (t.isJSXElement(parent) || t.isJSXFragment(parent) || TEXT_PROPS.has(attr)) path.node.expression = wrap(expression);
        else if (LIST_PROPS.has(attr)) wrapList(expression);
      },
      /** 组件自带的缺省字：({ title = '确认操作' })。缺省值每次渲染都会重取，换了文案立刻生效 */
      AssignmentPattern(path) {
        const { parent, parentPath } = path;
        if (!t.isObjectProperty(parent) || !t.isIdentifier(parent.key) || !TEXT_PROPS.has(parent.key.name)) return;
        const pattern = parentPath?.parentPath;
        if (pattern?.isObjectPattern() && pattern.listKey === 'params') path.node.right = wrap(path.node.right);
      },
      CallExpression(path) {
        const { callee, arguments: args } = path.node;
        if (!t.isIdentifier(callee) || !BY_HAND.has(callee.name)) return;
        const from = path.scope.getBinding(callee.name)?.path.parent;
        if (!t.isImportDeclaration(from) || !/(^@\/i18n\/|\/i18n\/|^\.\/)(core|source)$/.test(from.source.value)) return;
        (callee.name === 'copyTable' ? noteTable : note)(args[0]);
      },
      JSXAttribute(path) {
        const { name, value } = path.node;
        if (!t.isJSXIdentifier(name) || !TEXT_PROPS.has(name.name) || !t.isStringLiteral(value) || !usable(value.value)) return;
        path.node.value = t.jsxExpressionContainer(call('__copy', value.value, [], path.node.loc?.start.line ?? 0));
      },
    },
  };
}
