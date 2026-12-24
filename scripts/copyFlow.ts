/**
 * 文案接入的另一半：句子先存进变量、小函数或文件顶上的常量表，最后才拿去显示。顺着引用查，确认它只用来显示才接。
 *
 *   const say = late ? '过点了' : `还剩 ${n} 天`;  …  <p>{say}</p>        → 两句都接上
 *   const day = (d) => `${d.getDate()} 日`;         …  <b>{day(at)}</b>     → 接在返回的地方
 *   const TIPS = ['先喝口水', '走两步'];             …  <p>{TIPS[i]}</p>     → 接在取出来显示的地方
 *   const KINDS = [{ value: 'a', label: '总点数' }]; …  items={KINDS}        → label 换成现取的（get label()）
 *
 * 只要有一处引用在比较、查找、传给别的函数，变量和小函数就整个不接：宁可漏，不能把逻辑里的字换掉。
 */
import type { NodePath, types as BabelTypes } from '@babel/core';

type Expr = BabelTypes.Expression;
type Binding = NonNullable<ReturnType<NodePath['scope']['getBinding']>>;
export interface FlowTools {
  /** 显示位置上的表达式：把里面写死的中文包起来 */
  wrap: (node: Expr) => Expr;
  /** 包起来会不会有变化 */
  worth: (node: Expr) => boolean;
  /** 选项列表：把里面 label / hint 这类字段包起来 */
  wrapList: (node: BabelTypes.Node | null | undefined) => void;
  /** 从表里取出来的值，显示时再查 */
  late: (node: Expr) => Expr;
  /** 表里的句子：只记进清单 */
  noteTable: (node: BabelTypes.Node | null | undefined) => void;
  /** <style>、<script>、<code>：里面是代码，不是给人看的字 */
  isCode: (node: BabelTypes.Node) => boolean;
  textProps: ReadonlySet<string>;
  listProps: ReadonlySet<string>;
  cjk: RegExp;
}

/** 交给这些函数的字就是给人看的：报错、提示条 */
export const SINK = /^(?:set|show|flash|on)\w*(?:Error|Err|Msg|Message|Hint|Note|Told|Toast|Info|Notice|Fatal|Ask)$/;
/** 只量长短、不留下字的函数 */
const MEASURE = /^(?:fit|fitPx|fitName|fitSize|emOf|wordEm|serifEm|twoLines|fold|narrow|tailAt|latinFit|dialFit|nameRows)$/;
/** 属性里放它也没关系：拿来当钥匙、当随机种子 */
const HARMLESS = /^(?:key|seed|data-.*)$/;
const EACH = new Set(['map', 'flatMap', 'forEach']);
const PICK = new Set(['find', 'filter', 'slice', 'at', 'concat', 'reverse']);

export const copyFlow = (t: typeof BabelTypes, program: NodePath<BabelTypes.Program>, tools: FlowTools): void => {
  const { wrap, worth, wrapList, late, noteTable, isCode, textProps, listProps, cjk } = tools;
  const jobs: Array<() => void> = [];
  const busy = new Set<Binding>();

  const bare = (node: BabelTypes.Node | null | undefined): BabelTypes.Node | null | undefined =>
    t.isTSAsExpression(node) || t.isTSSatisfiesExpression(node) || t.isParenthesizedExpression(node) || t.isTSNonNullExpression(node) ? bare(node.expression) : node;
  const isExported = (path: NodePath): boolean => !!path.findParent((p) => p.isExportNamedDeclaration() || p.isExportDefaultDeclaration());
  const every = (b: Binding | undefined, ok: (ref: NodePath) => boolean): boolean => {
    if (!b || !b.referencePaths.length) return false;
    if (busy.has(b)) return true;
    busy.add(b);
    const all = b.referencePaths.every(ok);
    busy.delete(b);
    return all;
  };

  /** 数组字面量后面跟着 .filter(Boolean).join('·')：拼出来的那句 */
  const joined = (array: NodePath): NodePath | null => {
    const member = array.parentPath;
    if (!member?.isMemberExpression() || member.node.object !== array.node || !t.isIdentifier(member.node.property)) return null;
    const call = member.parentPath;
    if (!call?.isCallExpression() || call.node.callee !== member.node) return null;
    const { name } = member.node.property;
    return name === 'join' ? call : name === 'filter' ? joined(call) : null;
  };

  /** 这个位置上的值，是不是只拿来给人看 */
  const shown = (path: NodePath): boolean => {
    const up = path.parentPath;
    if (!up) return false;
    if (up.isJSXExpressionContainer()) {
      const host = up.parent;
      if (!t.isJSXAttribute(host)) return !isCode(host);
      const name = t.isJSXIdentifier(host.name) ? host.name.name : '';
      return textProps.has(name) || HARMLESS.test(name);
    }
    if (up.isTSAsExpression() || up.isTSNonNullExpression() || up.isParenthesizedExpression() || up.isTSSatisfiesExpression() || up.isTemplateLiteral()) return shown(up);
    if (up.isConditionalExpression()) return up.node.test === path.node || shown(up);
    if (up.isLogicalExpression()) return (up.node.operator === '&&' && up.node.left === path.node) || shown(up);
    if (up.isUnaryExpression({ operator: '!' })) return true;
    if (up.isBinaryExpression({ operator: '+' })) return shown(up);
    if (up.isMemberExpression() && up.node.object === path.node) return t.isIdentifier(up.node.property, { name: 'length' });
    if (up.isSpreadElement()) return up.parentPath?.isArrayExpression() === true && up.parentPath.parentPath?.isMemberExpression() === true;
    if (up.isArrayExpression()) { const line = joined(up); return !!line && shown(line); }
    if (up.isCallExpression()) {
      const { callee } = up.node;
      if (callee === path.node) return false;
      return t.isIdentifier(callee) && (SINK.test(callee.name) || MEASURE.test(callee.name));
    }
    if (up.isObjectProperty() && up.node.value === path.node && !up.node.computed && t.isIdentifier(up.node.key) && textProps.has(up.node.key.name)) return onView(up.parentPath);
    if (up.isVariableDeclarator() && up.node.init === path.node && t.isIdentifier(up.node.id)) return every(up.scope.getBinding(up.node.id.name), shown);
    if (up.isArrowFunctionExpression() && up.node.body === path.node) return calls(up);
    if (up.isReturnStatement()) { const f = up.getFunctionParent(); return !!f && calls(f); }
    return false;
  };

  /** 对象、数组写在哪儿：赋给变量、返回出去、当属性传、交给提示条的，里面的 label 一类就是给人看的；直接当参数传给别的函数的不算 */
  const onView = (path: NodePath | null | undefined): boolean => {
    const up = path?.parentPath;
    if (!path || !up) return false;
    if (up.isArrayExpression() || up.isSpreadElement() || up.isConditionalExpression() || up.isLogicalExpression() || up.isTSAsExpression() || up.isTSSatisfiesExpression() || up.isParenthesizedExpression() || up.isObjectExpression()) return onView(up);
    if (up.isObjectProperty()) return onView(up.parentPath);
    if (up.isMemberExpression()) return up.node.object === path.node;
    if (up.isCallExpression()) return t.isIdentifier(up.node.callee) && SINK.test(up.node.callee.name);
    return up.isVariableDeclarator() || up.isReturnStatement() || up.isArrowFunctionExpression() || up.isJSXExpressionContainer();
  };

  /** 小函数：没导出、每次都是当场调用，而且调出来的字都拿去显示 */
  const calls = (fn: NodePath<BabelTypes.Function>): boolean => {
    if (fn.node.async || fn.node.generator) return false;
    const host = fn.parentPath;
    // (() => { … })() 写在显示的地方
    if (host?.isCallExpression() && host.node.callee === fn.node) return shown(host);
    const id = fn.isFunctionDeclaration() ? fn.node.id : host?.isVariableDeclarator() && host.node.init === fn.node ? host.node.id : null;
    if (!t.isIdentifier(id) || isExported(fn)) return false;
    return every((fn.isFunctionDeclaration() ? fn.parentPath : fn).scope.getBinding(id.name), (ref) => ref.parentPath?.isCallExpression() === true && ref.parentPath.node.callee === ref.node && shown(ref.parentPath));
  };

  /** 整张表都是写死的字面量，里面有中文 */
  const isTable = (node: BabelTypes.Node | null | undefined): boolean => { const n = bare(node); return t.isArrayExpression(n) || t.isObjectExpression(n) || t.isStringLiteral(n) || (t.isTemplateLiteral(n) && !n.expressions.length); };

  /** 顺着表往下取：TABLE[k].word、TABLE.map((x) => …)、const x = TABLE[k]；取到能看见的地方就在那儿查 */
  const follow = (path: NodePath, hit: () => void): void => {
    let at: NodePath = path;
    for (;;) {
      const up: NodePath | null = at.parentPath;
      if (!up) return;
      if (up.isTSNonNullExpression() || up.isTSAsExpression() || up.isParenthesizedExpression()) { at = up; continue; }
      if ((up.isMemberExpression() || up.isOptionalMemberExpression()) && up.node.object === at.node) {
        const { property, computed } = up.node;
        const name = !computed && t.isIdentifier(property) ? property.name : '';
        const call = up.parentPath;
        if ((call?.isCallExpression() || call?.isOptionalCallExpression()) && call.node.callee === up.node) {
          if (EACH.has(name)) { each(call, hit); return; }
          if (!PICK.has(name)) return;
          at = call; continue;
        }
        // label 这类字段在表里已经换成现取的
        if (textProps.has(name) || name === 'length') return;
        at = up; continue;
      }
      if (up.isCallExpression() && t.isMemberExpression(up.node.callee) && t.isIdentifier(up.node.callee.object, { name: 'Object' }) && t.isIdentifier(up.node.callee.property) && /^(?:entries|values)$/.test(up.node.callee.property.name)) { at = up; continue; }
      if (up.isVariableDeclarator() && up.node.init === at.node) { names(up.get('id') as NodePath, (ref) => follow(ref, hit)); return; }
      break;
    }
    if (at.isExpression() && shown(at)) { hit(); jobs.push(() => { at.replaceWith(late(at.node as Expr)); }); }
  };
  const each = (call: NodePath, hit: () => void): void => {
    const cb = (call.get('arguments') as NodePath[])[0];
    if (!cb?.isArrowFunctionExpression() && !cb?.isFunctionExpression()) return;
    const first = (cb.get('params') as NodePath[])[0];
    if (first) names(first, (ref) => follow(ref, hit));
  };
  /** 拆开来接的名字：x、[a, b]、{ a, b: c } */
  const names = (pattern: NodePath, go: (ref: NodePath) => void): void => {
    if (pattern.isIdentifier()) pattern.scope.getBinding(pattern.node.name)?.referencePaths.forEach(go);
    else if (pattern.isArrayPattern()) (pattern.get('elements') as NodePath[]).forEach((e) => { if (e.node) names(e, go); });
    else if (pattern.isObjectPattern()) (pattern.get('properties') as NodePath[]).forEach((p) => {
      if (!p.isObjectProperty()) return;
      const key = t.isIdentifier(p.node.key) ? p.node.key.name : '';
      if (!textProps.has(key)) names(p.get('value') as NodePath, go);
    });
  };

  /** 常量表里的 label: '…' → get label() { return 查('…'); }：每次读都是当下那一版 */
  const lively = (node: BabelTypes.Node | null | undefined): void => {
    const n = bare(node);
    if (t.isArrayExpression(n)) n.elements.forEach(lively);
    else if (t.isObjectExpression(n)) n.properties.forEach((p, i) => {
      if (!t.isObjectProperty(p) || p.computed) return;
      const key = t.isIdentifier(p.key) ? p.key.name : '';
      if (textProps.has(key) && t.isExpression(p.value) && worth(p.value)) n.properties[i] = t.objectMethod('get', p.key as Expr, [], t.blockStatement([t.returnStatement(wrap(p.value))]));
      else lively(p.value);
    });
  };

  program.traverse({
    VariableDeclarator(path) {
      const { id, init } = path.node;
      if (!init || !t.isIdentifier(id)) return;
      const b = path.scope.getBinding(id.name);
      if (!b) return;
      if (b.scope.path.isProgram()) {
        if (b.kind !== 'const' || !isTable(init)) return;
        let used = false;
        b.referencePaths.forEach((ref) => follow(ref, () => { used = true; }));
        jobs.push(() => { if (used) noteTable(init); lively(init); });
        return;
      }
      if (!worth(init)) return;
      if (!every(b, shown)) return;
      // let：后来再赋的值也一起接
      const later = b.constantViolations.filter((v): v is NodePath<BabelTypes.AssignmentExpression> => v.isAssignmentExpression() && v.node.left.type === 'Identifier');
      if (later.length !== b.constantViolations.length) return;
      jobs.push(() => { path.node.init = wrap(init); later.forEach((v) => { v.node.right = wrap(v.node.right); }); });
    },
    ObjectExpression(path) {
      // 最外层那个对象、数组管里面的，别重复
      if (path.scope.path.isProgram() || !cjk.test(path.toString())) return;
      const outer = path.findParent((p) => !p.isArrayExpression() && !p.isObjectExpression() && !p.isObjectProperty() && !p.isSpreadElement() && !p.isConditionalExpression() && !p.isLogicalExpression() && !p.isTSAsExpression() && !p.isTSSatisfiesExpression() && !p.isParenthesizedExpression());
      const attr = outer?.isJSXExpressionContainer() && t.isJSXAttribute(outer.parent) && t.isJSXIdentifier(outer.parent.name) ? outer.parent.name.name : '';
      if (listProps.has(attr) || attr === 'style' || !onView(path)) return;
      jobs.push(() => wrapList(path.node));
    },
    Function(path) {
      if (path.isObjectMethod() || path.isClassMethod() || !cjk.test(path.toString())) return;
      const body = path.node.body;
      const ends: Array<[() => Expr, (e: Expr) => void]> = [];
      if (!t.isBlockStatement(body)) ends.push([() => path.node.body as Expr, (e) => { (path.node as BabelTypes.ArrowFunctionExpression).body = e; }]);
      else path.traverse({
        Function(inner) { inner.skip(); },
        ReturnStatement(r) { if (r.node.argument) ends.push([() => r.node.argument as Expr, (e) => { r.node.argument = e; }]); },
      });
      const say = ends.filter(([get]) => worth(get()));
      if (say.length && calls(path)) jobs.push(() => say.forEach(([get, set]) => set(wrap(get()))));
    },
  });
  jobs.forEach((job) => job());
};
