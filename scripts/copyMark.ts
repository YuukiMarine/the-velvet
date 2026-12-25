/**
 * 不是界面文件（.ts）里的句子：常量表、报错、提示语、现拼的话。
 *
 * 这种文件里 AI 提示词、关键词规则、存进数据库的字和给人看的话混在一起，机器分不清，所以一律不自动接。
 * 哪一段是给人看的，就在它前面的注释里写上 @copy，里面的中文全部接上：
 *
 *   // @copy
 *   export const TIPS = ['先喝口水', '走两步'];        → 每次取都是当下那一版（换了主题包立刻变）
 *   // @copy
 *   export const KINDS = [{ id: 'a', name: '总点数' }]; → name 换成现取的；id key kind type value 不动
 *   // @copy
 *   export const leftText = (n) => `还剩 ${n} 天`;      → 说出口的那一刻查
 *   // @copy
 *   async joinOrg() { … throw new Error('没加上') … }   → 报错也算
 *
 * 可以标在声明、类、对象里的一项、语句前面。比较、查找、当钥匙用的字（=== '…'、.includes('…')、case '…'）不动。
 * 同一段里有几句是发给 AI、写给服务器的，在那一句（或那个语句）前面写 @keep，它就原样留着：
 *
 *   // @keep
 *   const prompt = `把「${goal}」拆成几步`;
 *   await save({
 *     // @keep
 *     skill: '总攻击',
 *   });
 *
 * 三种情况会直接报错，免得悄悄出事：标了却什么也没接上；同一个变量又拿来显示又拿来比较；加载时就被别的表抄走（换了主题包它不会跟着变）。
 */
import type { NodePath, types as BabelTypes } from '@babel/core';

type Expr = BabelTypes.Expression;
type Node = BabelTypes.Node;
export interface MarkTools {
  /** '…' 或 `…${x}…` 换成查找；不是中文的原样返回 */
  say: (node: BabelTypes.StringLiteral | BabelTypes.TemplateLiteral) => Expr;
  /** 一列句子：取哪句查哪句 */
  list: (node: Expr) => Expr;
  /** 存在变量里的句子，用到的时候再查 */
  late: (node: Expr) => Expr;
  /** 只记进清单 */
  note: (node: Node | null | undefined) => void;
  /** 这些字段不是给人看的 */
  skip: ReadonlySet<string>;
  cjk: RegExp;
}

const MARK = /@copy(?![\w-])/;
const KEEP = /@keep(?![\w-])/;
const noted = (node: Node, re: RegExp): boolean => !!node.leadingComments?.some((c) => re.test(c.value));
/** 拿来查找、比对、拆开的 */
const TESTS = new Set(['includes', 'startsWith', 'endsWith', 'indexOf', 'lastIndexOf', 'split', 'match', 'matchAll', 'test', 'exec', 'has', 'get', 'delete', 'search', 'localeCompare', 'some', 'every', 'find', 'findIndex']);
/** 第一个参数是要找的字，第二个才是写进去的 */
const SWAPS = new Set(['replace', 'replaceAll']);
const HAND = new Set(['copyText', 'copyFill', 'copyTable', 't', '__copy', '__copyFill', '__copyAny', '__copyList', 'RegExp', 'Set', 'Map', 'Symbol']);

const nameOf = (t: typeof BabelTypes, node: Node | null | undefined): string => (t.isIdentifier(node) ? node.name : t.isStringLiteral(node) ? node.value : '');

export const copyMark = (t: typeof BabelTypes, program: NodePath<BabelTypes.Program>, file: string, { say, list, late, note, skip, cjk }: MarkTools): void => {
  const oops = (path: NodePath, why: string): never => { throw path.buildCodeFrameError(`@copy：${why}（${file}:${path.node.loc?.start.line ?? '?'}）`); };
  const bare = (node: Node | null | undefined): Node | null | undefined =>
    t.isTSAsExpression(node) || t.isTSSatisfiesExpression(node) || t.isParenthesizedExpression(node) || t.isTSNonNullExpression(node) ? bare(node.expression) : node;

  /** 顶层的别的声明把整张表抄走（展开、map、Object.values、new Map）：抄的是加载那一刻的字。只取 id、只数钥匙不算 */
  const copied = (ref: NodePath): boolean => {
    const up = ref.parentPath;
    if (!up) return false;
    if (up.isSpreadElement() || up.isNewExpression()) return true;
    if (up.isTSAsExpression() || up.isTSNonNullExpression() || up.isParenthesizedExpression()) return copied(up);
    if (up.isCallExpression() && up.node.callee !== ref.node) return t.isMemberExpression(up.node.callee) && /^(?:values|entries|assign|fromEntries|stringify|concat)$/.test(nameOf(t, up.node.callee.property));
    if (!up.isMemberExpression() || up.node.object !== ref.node) return false;
    const call = up.parentPath, name = nameOf(t, up.node.property);
    if (!call?.isCallExpression() || call.node.callee !== up.node) return up.node.computed && copied(up);
    if (name === 'filter' || name === 'slice' || name === 'find') return copied(call);
    if (!/^(?:map|flatMap|reduce|join)$/.test(name)) return false;
    const cb = call.node.arguments[0], body = t.isArrowFunctionExpression(cb) ? cb.body : null;
    return !(t.isMemberExpression(body) && skip.has(nameOf(t, body.property)));
  };

  /** 在这里被拿去比、去找、当钥匙 */
  const tested = (path: NodePath): boolean => {
    const up = path.parentPath;
    if (!up) return false;
    if (up.isParenthesizedExpression() || up.isTSAsExpression() || up.isTSNonNullExpression() || up.isTSSatisfiesExpression()) return tested(up);
    if (up.isBinaryExpression()) return up.node.operator !== '+' && !t.isNullLiteral(up.node.left) && !t.isNullLiteral(up.node.right) && nameOf(t, up.node.right) !== 'undefined' && nameOf(t, up.node.right) !== '';
    if (up.isSwitchStatement()) return true;
    if (up.isMemberExpression() || up.isOptionalMemberExpression()) {
      if (up.node.object !== path.node) return true;
      const call = up.parentPath;
      return (call?.isCallExpression() === true || call?.isOptionalCallExpression() === true) && call.node.callee === up.node && TESTS.has(nameOf(t, up.node.property));
    }
    return up.isCallExpression() && up.node.callee !== path.node && t.isMemberExpression(up.node.callee) && TESTS.has(nameOf(t, up.node.callee.property));
  };

  /** 这个位置上的字不是说给人听的 */
  const silent = (path: NodePath): boolean => {
    const up = path.parentPath;
    if (!up) return true;
    if (up.isParenthesizedExpression() || up.isTSAsExpression() || up.isTSNonNullExpression() || up.isTSSatisfiesExpression() || up.isLogicalExpression() || up.isTemplateLiteral() || up.isSpreadElement()) return silent(up);
    if (up.isConditionalExpression()) return up.node.test === path.node || silent(up);
    if (up.isBinaryExpression()) return up.node.operator !== '+' || silent(up);
    if (up.isSwitchCase() || up.isTaggedTemplateExpression() || up.isImportDeclaration() || up.isImportExpression() || up.isExportNamedDeclaration() || up.isTSType() || up.isTSEnumMember() || up.isDirective()) return true;
    if (up.isArrayExpression()) return silent(up);
    if (up.isMemberExpression() || up.isOptionalMemberExpression()) return up.node.object !== path.node || TESTS.has(nameOf(t, up.node.property));
    if (up.isObjectProperty()) return up.node.key === path.node || skip.has(nameOf(t, up.node.key));
    if (up.isCallExpression() || up.isNewExpression() || up.isOptionalCallExpression()) {
      const { callee } = up.node, at = (up.node.arguments as Node[]).indexOf(path.node);
      if (t.isIdentifier(callee)) return HAND.has(callee.name);
      if (t.isMemberExpression(callee) || t.isOptionalMemberExpression(callee)) {
        const name = nameOf(t, callee.property);
        return nameOf(t, callee.object) === 'console' || TESTS.has(name) || (SWAPS.has(name) && at === 0);
      }
      return false;
    }
    if (up.isVariableDeclarator() || (up.isAssignmentExpression() && up.node.right === path.node)) {
      const id = up.isVariableDeclarator() ? up.node.id : up.node.left;
      if (t.isIdentifier(id)) {
        const used = up.scope.getBinding(id.name)?.referencePaths.find(tested);
        if (used) oops(used, `「${id.name}」里的字又拿来显示又拿来比较，比较的地方请换成标志位`);
      }
    }
    return false;
  };

  /** 这一句，或者包着它的那一段，写了 @keep */
  const kept = (path: NodePath, root: NodePath): boolean => noted(path.node, KEEP) || (path !== root && !!path.parentPath && kept(path.parentPath, root));

  /** 一段会执行的代码：每一句在说出口的那一刻查 */
  const speak = (root: NodePath): number => {
    const todo: NodePath[] = [];
    const look = (p: NodePath) => {
      const text = p.isStringLiteral() ? p.node.value : p.isTemplateLiteral() ? p.node.quasis.map((q) => q.value.cooked ?? '').join('') : '';
      if (cjk.test(text) && !kept(p, root) && !silent(p)) todo.push(p);
    };
    look(root);
    root.traverse({ StringLiteral: look, TemplateLiteral: look });
    // 从里往外换：`…${late ? '过点了' : ''}…` 里面那句先换好，再当参数交给外面这句
    todo.reverse().forEach((p) => {
      const said = say(p.node as BabelTypes.StringLiteral);
      p.replaceWith(p.parentPath?.isJSXAttribute() && !t.isStringLiteral(said) ? t.jsxExpressionContainer(said) : said); // <X tail="…" /> 里的要套上花括号
      p.skip();
    });
    return todo.length;
  };

  /** 文件顶上的表：加载时只跑一次，所以里面的字要换成现取的 */
  const liven = (path: NodePath): number => {
    const node = bare(path.node);
    if (t.isFunction(node) || t.isClass(node)) return speak(path);
    if (t.isObjectExpression(node)) {
      const at = node === path.node ? path : (path.get('expression') as NodePath);
      if (at.node !== node) return liven(at);
      let n = 0;
      for (const p of at.get('properties') as NodePath[]) {
        if (p.isObjectMethod()) { n += speak(p); continue; }
        if (!p.isObjectProperty() || skip.has(nameOf(t, p.node.key)) || noted(p.node, KEEP)) continue;
        const value = p.get('value') as NodePath, inner = bare(p.node.value);
        if (t.isObjectExpression(inner) || t.isArrayExpression(inner) || t.isFunction(inner)) { n += liven(value); continue; }
        const said = speak(value);
        if (said) p.replaceWith(t.objectMethod('get', p.node.key as Expr, [], t.blockStatement([t.returnStatement(p.node.value as Expr)]), p.node.computed));
        n += said;
      }
      return n;
    }
    if (t.isArrayExpression(node)) {
      const at = node === path.node ? path : (path.get('expression') as NodePath);
      if (at.node !== node) return liven(at);
      let n = 0, words = 0;
      for (const e of at.get('elements') as NodePath[]) {
        const inner = bare(e.node);
        if (t.isObjectExpression(inner) || t.isArrayExpression(inner) || t.isFunction(inner)) n += liven(e);
        else if (e.node && cjk.test(e.toString())) { note(inner); words++; }
      }
      if (words) at.replaceWith(list(node));
      return n + words;
    }
    // Object.freeze([...])
    if (t.isCallExpression(node) && t.isMemberExpression(node.callee) && nameOf(t, node.callee.object) === 'Object' && nameOf(t, node.callee.property) === 'freeze') return liven((path.get('arguments') as NodePath[])[0]);
    return 0;
  };

  /** 写成一句话的常量：在用到它的地方查 */
  const oneLine = (id: BabelTypes.Identifier, init: NodePath, exported: boolean): number => {
    if (exported) oops(init, `「${id.name}」导出给别的文件用了，这里接不到；去掉 @copy，在显示的地方写 copyText(${id.name})`);
    const refs = init.scope.getBinding(id.name)?.referencePaths ?? [];
    note(init.node);
    refs.forEach((ref) => { if (tested(ref)) oops(ref, `「${id.name}」又拿来显示又拿来比较`); ref.replaceWith(late(ref.node as Expr)); });
    return refs.length;
  };

  const marked: NodePath[] = [];
  program.traverse({ enter(path) { if (noted(path.node, MARK)) { marked.push(path); path.skip(); } } });
  for (const path of marked) {
    let n = 0;
    const exported = path.isExportNamedDeclaration() || path.isExportDefaultDeclaration();
    const inner = exported ? (path.get('declaration') as NodePath) : path;
    if (inner.isVariableDeclaration() && inner.scope.path.isProgram()) for (const d of inner.get('declarations')) {
      const init = d.get('init') as NodePath, value = bare(init.node), { id } = d.node;
      if (!value) continue;
      if (t.isStringLiteral(value) || t.isTemplateLiteral(value)) { if (t.isIdentifier(id)) n += oneLine(id, init, exported); continue; }
      if (t.isIdentifier(id) && !t.isFunction(value)) {
        const early = d.scope.getBinding(id.name)?.referencePaths.find((ref) => ref.isIdentifier() && !ref.getFunctionParent() && copied(ref));
        if (early) oops(early, `「${id.name}」在加载时就被别处用掉了，那份不会跟着主题包变；改成用的时候再取`);
      }
      n += liven(init);
    } else n += speak(inner);
    if (!n) oops(path, '这里没有能接上的句子，把记号去掉');
  }
};
