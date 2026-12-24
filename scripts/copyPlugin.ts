/**
 * 文案自动接入（Babel 插件，vite.config.ts 里挂在 react() 上）。
 *
 * 全 App 有一万多行写死的中文，一条条搬进词典不现实。这里在构建时把**只用来显示**的那些位置包上一层查找：
 *   · JSX 里直接写的字；
 *   · 白名单属性（placeholder / aria-label / title / label…）；
 *   · 选项列表（items / options / actions…）里直接写出来的 label、hint；
 *   · 交给提示条、报错的字（setError('…')、showLkToast({ text: '…' })）；
 *   · 先存进变量、小函数、文件顶上的常量表，最后只拿来显示的字（顺着引用查，见 copyFlow.ts）；
 *   · 上面几处里的三元、&&、模板字符串、['…', '…'].join()；
 *   · 直接写在界面上的英文大字（RANK、TAKE YOUR TIME、SP）：换 IP 时它们也得能换。
 * 别的字符串一律不碰——分类名、关键词规则、AI 提示词、存进数据库的字都是逻辑的一部分，换了会出错。
 * 不是界面文件（.ts）里给人看的话，在那段前面的注释里写 @copy（见 copyMark.ts）；或者搬进 src/i18n/zh-CN.ts，用 t('键') 取。
 *
 * 手写的 copyText('…') / copyFill('…') / copyTable({…}) 本来就会换，插件不动它们，只把里面的句子记进清单。
 *
 * 扫描脚本（scripts/copyScan.ts）用同一个插件收集原句，所以「能改哪些」和「真的会改哪些」永远一致。
 */
import type { NodePath, PluginObj, types as BabelTypes } from '@babel/core';
import { copyFlow, SINK } from './copyFlow';
import { copyMark } from './copyMark';

const CJK = /[\u3400-\u9fff\uf900-\ufaff]/;
/** 算得上「一个词」的英文：全大写的，或者首字母大写、三个字母以上的（等级的 Lv 例外，也算） */
const WORD = /[A-Z]{2,}|[A-Z][a-z]{2,}|\bLv\b/;
/** 英文字只认界面上直接写的，和这几个属性 */
const WORD_PROPS = new Set(['word', 'ghost', 'text', 'heading', 'shout', 'en']);
/** 常量表里的英文只认这几个字段，和整张都是英文字的小表：别的多半是 id、关键词 */
const WORD_KEYS = new Set(['word', 'ghost', 'en', 'nameEn']);
/** 只做显示用的属性名 */
const TEXT_PROPS = new Set([
  'placeholder', 'aria-label', 'ariaLabel', 'title', 'alt', 'label', 'desc', 'description', 'hint', 'subtitle', 'sub', 'meta', 'note', 'tip',
  'caption', 'eyebrow', 'heading', 'message', 'confirmText', 'cancelText', 'confirmLabel', 'cancelLabel', 'emptyText', 'emptyTitle', 'emptyHint',
  'ok', 'cancel', 'aria', 'text', 'unit', 'lo', 'hi', 'none', 'empty', 'verb', 'zh', 'busyLabel', 'goLabel', 'addLabel', 'proposeLabel', 'faceLabel',
  'addPlaceholder', 'notePlaceholder', 'messagePlaceholder', 'word', 'tag', 'now', 'place', 'detail', 'defaultLabel', 'action', 'question', 'answer', 'intro', 'decline',
]);
/** 值是「一项或一列选项」的属性：里面的 label / hint 只拿来显示，选中的是 value、key */
const LIST_PROPS = new Set(['items', 'options', 'actions', 'act', 'off', 'side', 'second']);
/** 手写的查找函数（@/i18n 里的，别的文件自己起的同名函数不算） */
const BY_HAND = new Set(['copyText', 'copyFill', 'copyTable']);
/** copyTable 的表里这些字段不是给人看的 */
const TABLE_SKIP = new Set(['id', 'key', 'keys', 'kind', 'type', 'value', 'scope']);
/** 里面是代码，不是给人看的字 */
const CODE_TAGS = new Set(['style', 'script', 'code']);
/** 这些标签的子节点必须是纯文字，不能合并成片段 */
const TEXT_ONLY_TAGS = new Set(['option', 'title', 'textarea', 'style', 'script', 'text', 'tspan', 'textPath']);
/** 自己写的组件里，只把 children 原样放进去的那几个：句子照样整句合。别的组件可能要数子节点，或者要求 children 是字符串 */
const PLAIN_PARTS = new Set(['Say', 'LkHint', 'MiniTag', 'AltButton', 'LkBtn', 'Note', 'Notice', 'Murmur', 'Rule', 'Lead', 'LinkValue', 'RiteHint', 'P5Chip', 'Btn', 'TowerChip']);
const HELPERS = ['__copy', '__copyFill', '__copyNodes', '__copyAny', '__copyList'] as const;
type Helper = typeof HELPERS[number];

export interface CopyHit { source: string; file: string; line: number }
export interface CopyPluginOptions { onHit?: (hit: CopyHit) => void }

/** 中文字和全角标点 */
const WIDE_END = /[\u2014\u2026\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]$/, WIDE_START = /^[\u2014\u2026\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef]/;
/** React 对 JSX 文字的空白规则：行首行尾的空白连同换行去掉，中间的行用一个空格接起来。
    中文接中文不加这个空格：源码里为了好看折的行，不该让句号后面多出一块空 */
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
    if (WIDE_END.test(out.trimEnd()) && WIDE_START.test(s)) out = out.trimEnd();
    if (i !== last) s += ' ';
    out += s;
  });
  return out;
};

export default function copyPlugin({ types: t }: { types: typeof BabelTypes }, options: CopyPluginOptions = {}): PluginObj {
  let used = new Set<Helper>();
  let file = '';
  /** .ts：只接标了 @copy 的和手写的 */
  let plain = false;
  /** 只试一下包不包得上，不记也不改 */
  let trying = 0;
  let tried = 0;
  const call = (helper: Helper, source: string, args: BabelTypes.Expression[], line: number) => {
    if (trying) tried++;
    else { used.add(helper); options.onHit?.({ source, file, line }); }
    return t.callExpression(t.identifier(helper), [t.stringLiteral(source), ...args]);
  };
  /** 正在看的是界面上直接写的字（不是顺着变量找来的）：英文词也接 */
  let direct = false;
  /** 原文里本来就有 {0} 这种字样的不接（全库没有，防以后撞上） */
  const usable = (s: string) => (CJK.test(s) || (direct && WORD.test(s) && !/\bserif\b/.test(s))) && !/\{\d+\}/.test(s); // 字体名那一串不算字
  const asWritten = <T>(run: () => T): T => { direct = true; try { return run(); } finally { direct = false; } };
  const isCode = (node: BabelTypes.Node) => t.isJSXElement(node) && t.isJSXIdentifier(node.openingElement.name) && CODE_TAGS.has(node.openingElement.name.name);

  /** 显示位置上的表达式：把里面写死的中文包起来，别的原样返回 */
  const wrap = (node: BabelTypes.Expression): BabelTypes.Expression => {
    const line = node.loc?.start.line ?? 0;
    if (t.isStringLiteral(node)) return usable(node.value) ? call('__copy', node.value, [], line) : node;
    if (t.isTemplateLiteral(node)) {
      const text = node.quasis.map((q) => q.value.cooked ?? '');
      // 夹在里面的 ${late ? '过点了' : ''} 也是显示的
      const holes = (node.expressions as BabelTypes.Expression[]).map(wrap);
      if (!usable(text.join(''))) return holes.some((h, i) => h !== node.expressions[i]) ? t.templateLiteral(node.quasis, holes) : node;
      if (!holes.length) return call('__copy', text[0], [], line);
      return call('__copyFill', text.map((s, i) => (i ? `{${i - 1}}${s}` : s)).join(''), holes, line);
    }
    // 没有要包的就把原来那个节点还回去：外面靠它认得「动没动过」
    if (t.isConditionalExpression(node)) {
      const yes = wrap(node.consequent), no = wrap(node.alternate);
      return yes === node.consequent && no === node.alternate ? node : t.conditionalExpression(node.test, yes, no);
    }
    if (t.isLogicalExpression(node)) {
      const left = node.operator === '&&' ? node.left : wrap(node.left), right = wrap(node.right);
      return left === node.left && right === node.right ? node : t.logicalExpression(node.operator, left, right);
    }
    if (t.isBinaryExpression(node, { operator: '+' }) && t.isExpression(node.left)) {
      const left = wrap(node.left), right = wrap(node.right);
      return left === node.left && right === node.right ? node : t.binaryExpression('+', left, right);
    }
    if (t.isParenthesizedExpression(node) || t.isTSAsExpression(node) || t.isTSNonNullExpression(node)) {
      const inner = wrap(node.expression);
      return inner === node.expression ? node : inner;
    }
    // ['记了 3 条', late && '过点了'].filter(Boolean).join(' · ')
    if (t.isCallExpression(node) && t.isMemberExpression(node.callee) && t.isIdentifier(node.callee.property) && /^(?:join|filter)$/.test(node.callee.property.name) && t.isExpression(node.callee.object)) {
      const inside = wrapItems(node.callee.object);
      return inside === node.callee.object ? node : t.callExpression(t.memberExpression(inside, node.callee.property), node.arguments);
    }
    // { a: '甲', b: '乙' }[kind]、['甲', '乙'][i]
    if (t.isMemberExpression(node) && node.computed && t.isExpression(node.object)) {
      const inside = wrapItems(node.object);
      return inside === node.object ? node : t.memberExpression(inside, node.property as BabelTypes.Expression, true);
    }
    return node;
  };
  /** 当场写出来、当场取走的一组字 */
  const wrapItems = (node: BabelTypes.Expression): BabelTypes.Expression => {
    if (t.isParenthesizedExpression(node) || t.isTSAsExpression(node)) return wrapItems(node.expression);
    if (t.isArrayExpression(node)) {
      const next = node.elements.map((e) => (t.isExpression(e) ? wrap(e) : e));
      return next.some((e, i) => e !== node.elements[i]) ? t.arrayExpression(next) : node;
    }
    if (t.isObjectExpression(node)) {
      let changed = false;
      const next = node.properties.map((p) => {
        if (!t.isObjectProperty(p) || !t.isExpression(p.value)) return p;
        const value = wrap(p.value);
        if (value === p.value) return p;
        changed = true;
        return t.objectProperty(p.key, value, p.computed);
      });
      return changed ? t.objectExpression(next) : node;
    }
    if (t.isCallExpression(node)) return wrap(node);
    return node;
  };
  const worth = (node: BabelTypes.Expression): boolean => {
    const before = tried;
    trying++; wrap(node); trying--;
    return tried > before;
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

  const hit = (source: string, node: BabelTypes.Node, latin: boolean) => { if (CJK.test(source) || (latin && WORD.test(source))) options.onHit?.({ source, file, line: node.loc?.start.line ?? 0 }); };
  /** 手写调用里的句子：只记，不改 */
  const note = (node: BabelTypes.Node | null | undefined, latin = true): void => {
    if (!node) return;
    if (t.isStringLiteral(node)) hit(node.value, node, latin);
    else if (t.isTemplateLiteral(node) && !node.expressions.length) hit(node.quasis[0].value.cooked ?? '', node, latin);
    else if (t.isConditionalExpression(node)) { note(node.consequent, latin); note(node.alternate, latin); }
    else if (t.isLogicalExpression(node)) { note(node.left, latin); note(node.right, latin); }
  };
  const noteTable = (node: BabelTypes.Node | null | undefined, latin = false): void => {
    if (!node) return;
    if (t.isArrayExpression(node)) node.elements.forEach((e) => noteTable(e, latin));
    else if (t.isObjectExpression(node)) {
      const words = node.properties.every((p) => t.isObjectProperty(p) && t.isStringLiteral(p.value) && !CJK.test(p.value.value));
      for (const p of node.properties) {
        if (!t.isObjectProperty(p)) continue;
        const key = t.isIdentifier(p.key) ? p.key.name : t.isStringLiteral(p.key) ? p.key.value : '';
        if (!TABLE_SKIP.has(key)) noteTable(p.value, words || WORD_KEYS.has(key));
      }
    }
    // 带参数的函数会把人名、数字拼进句子，那种不按整句查
    else if (t.isArrowFunctionExpression(node)) { if (!node.params.length) noteTable(node.body, latin); }
    else if (t.isTSAsExpression(node) || t.isTSSatisfiesExpression(node) || t.isParenthesizedExpression(node)) noteTable(node.expression, latin);
    else note(node, latin);
  };

  /** 夹着数字、小标签的一句话合成一整句：译者看到的是「还可 {0} 张」，不是「还可 」和「 张」两截 */
  const mergeChildren = (path: NodePath<BabelTypes.JSXElement | BabelTypes.JSXFragment>): boolean => {
    if (t.isJSXElement(path.node)) {
      const name = path.node.openingElement.name;
      const own = t.isJSXIdentifier(name) && (/^[a-z]/.test(name.name) ? !TEXT_ONLY_TAGS.has(name.name) && !CODE_TAGS.has(name.name) : PLAIN_PARTS.has(name.name));
      const moving = t.isJSXMemberExpression(name) && t.isJSXIdentifier(name.object, { name: 'motion' }) && !TEXT_ONLY_TAGS.has(name.property.name);
      if (!own && !moving) return false;
    }
    // 没有写死的字、或只有字没有别的：不用合并。先看清楚再动手——wrap() 会记一笔，合不成就多记了
    const { children } = path.node;
    if (!children.some((c) => t.isJSXText(c) && (CJK.test(cleanJsxText(c.value)) || WORD.test(c.value)))) return false;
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
        const { expression } = child;
        template += `{${args.length}}`; args.push(asWritten(() => wrap(expression))); continue;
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
        enter(path, state) {
          used = new Set();
          file = (state.filename ?? '').replace(/\\/g, '/').replace(/^.*?\/(?=src\/)/, '');
          plain = /\.ts$/.test(file);
          const late = (node: BabelTypes.Expression) => { used.add('__copyAny'); return t.callExpression(t.identifier('__copyAny'), [node]); };
          copyMark(t, path, file, {
            late, note, skip: TABLE_SKIP, cjk: CJK,
            list: (node) => { used.add('__copyList'); return t.callExpression(t.identifier('__copyList'), [node]); },
            say: (node) => {
              const text = t.isStringLiteral(node) ? [node.value] : node.quasis.map((q) => q.value.cooked ?? '');
              if (!usable(text.join(''))) return node;
              return text.length === 1 ? call('__copy', text[0], [], node.loc?.start.line ?? 0)
                : call('__copyFill', text.map((s, i) => (i ? `{${i - 1}}${s}` : s)).join(''), (node as BabelTypes.TemplateLiteral).expressions as BabelTypes.Expression[], node.loc?.start.line ?? 0);
            },
          });
          if (!plain) copyFlow(t, path, { wrap, worth, wrapList, noteTable, late, isCode, textProps: TEXT_PROPS, listProps: LIST_PROPS, cjk: CJK });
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
      JSXFragment(path) { mergeChildren(path); },
      JSXText(path) {
        const s = cleanJsxText(path.node.value);
        if (isCode(path.parent) || !asWritten(() => usable(s))) return;
        path.replaceWith(t.jsxExpressionContainer(call('__copy', s, [], path.node.loc?.start.line ?? 0)));
      },
      JSXExpressionContainer(path) {
        const { expression } = path.node;
        if (t.isJSXEmptyExpression(expression)) return;
        const parent = path.parent;
        const attr = t.isJSXAttribute(parent) && t.isJSXIdentifier(parent.name) ? parent.name.name : '';
        if (isCode(parent)) return;
        if (t.isJSXElement(parent) || t.isJSXFragment(parent) || WORD_PROPS.has(attr)) path.node.expression = asWritten(() => wrap(expression));
        else if (attr === 'words') path.node.expression = asWritten(() => wrapItems(expression)); // 页头背后的大字，一行一个词
        else if (TEXT_PROPS.has(attr)) path.node.expression = wrap(expression);
        else if (LIST_PROPS.has(attr)) wrapList(expression);
      },
      /** 组件自带的缺省字：({ title = '确认操作' })。缺省值每次渲染都会重取，换了文案立刻生效 */
      AssignmentPattern(path) {
        const { parent, parentPath } = path;
        if (plain || !t.isObjectProperty(parent) || !t.isIdentifier(parent.key) || !TEXT_PROPS.has(parent.key.name)) return;
        const pattern = parentPath?.parentPath;
        if (pattern?.isObjectPattern() && pattern.listKey === 'params') path.node.right = wrap(path.node.right);
      },
      CallExpression(path) {
        const { callee, arguments: args } = path.node;
        if (!t.isIdentifier(callee)) return;
        if (!plain && SINK.test(callee.name)) { path.node.arguments = args.map((a) => (t.isExpression(a) ? wrap(a) : a)); return; }
        if (!BY_HAND.has(callee.name)) return;
        const from = path.scope.getBinding(callee.name)?.path.parent;
        if (!t.isImportDeclaration(from) || !/(^@\/i18n\/|\/i18n\/|^\.\/)(core|source)$/.test(from.source.value)) return;
        if (callee.name === 'copyTable') noteTable(args[0]); else note(args[0]);
      },
      JSXAttribute(path) {
        const { name, value } = path.node;
        if (!t.isJSXIdentifier(name) || !t.isStringLiteral(value)) return;
        const word = WORD_PROPS.has(name.name);
        if (!(word || TEXT_PROPS.has(name.name)) || !(word ? asWritten(() => usable(value.value)) : usable(value.value))) return;
        path.node.value = t.jsxExpressionContainer(call('__copy', value.value, [], path.node.loc?.start.line ?? 0));
      },
    },
  };
}
