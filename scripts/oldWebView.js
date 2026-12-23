/**
 * 老内核兜底，构建时自动补上。
 *
 * 安卓的系统 WebView 常年停在旧版，而这里的样式用到了几样比较新的写法。写样式的人照常写就行，这一步按下面四条补一份老内核认得的：
 *
 * - dvh（108 起）：同一条声明前面先放一份 vh。
 * - color-mix（111 起）：前面先放占比大的那一色。
 * - overflow: clip（90 起）：前面先放 hidden。
 * - 描边字（123 起）：再往前的内核不认 HTML 文字上的 paint-order，描边会盖住字，笔画糊成一块。
 *   根上带 data-flat-stroke（index.html 按内核版本加）时，改用一圈投影当描边。
 *   同一条规则里又描边又有 text-shadow 的，新内核也走投影：字芯自己的投影会压在描边上，边上露出一条杂色。
 *
 * 自定义属性什么值都收，「前面先放一份」对它没用：默认值写老的，认得新写法的内核再由 @supports 盖过去。
 * 其余太新、又没法自动补的写法（:has、单独的 translate / rotate / scale …）只许用在缺了也不碍事的地方，tests/unit/oldWebView.test.ts 盯着。
 */

/** 按最外层的分隔符切开（括号里的不算） */
export const splitTop = (text, sep) => {
  const out = [''];
  let depth = 0;
  for (const c of text) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (depth === 0 && (sep === ' ' ? /\s/.test(c) : c === sep)) { if (out[out.length - 1] !== '' || sep !== ' ') out.push(''); } else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim()).filter((s, i, a) => s !== '' || a.length === 1);
};

/** color-mix(in srgb, A 40%, B) → 占比大的那一色；另一头是 transparent 而且占大半，就干脆不画 */
export const withoutMix = (value) => {
  const at = value.indexOf('color-mix(');
  if (at < 0) return value;
  let depth = 0, end = at + 9;
  for (; end < value.length; end++) { if (value[end] === '(') depth++; if (value[end] === ')' && --depth === 0) break; }
  const [, a = '', b = ''] = splitTop(value.slice(at + 10, end), ',');
  const pct = /\s([\d.]+)%$/;
  const own = pct.exec(a), other = pct.exec(b);
  const share = own ? Number(own[1]) : other ? 100 - Number(other[1]) : 50;
  const pick = (share >= 50 ? a : b).replace(pct, '');
  return withoutMix(value.slice(0, at) + pick + value.slice(end + 1));
};

const NEWER = [
  { has: /\ddvh\b/, old: (v) => v.replace(/(\d)dvh\b/g, '$1vh'), supports: '(height: 1dvh)' },
  { has: /color-mix\(/, old: withoutMix, supports: '(color: color-mix(in srgb, red, red))' },
];

/* ── 描边字 ── */
const half = (w, k) => (/^[\d.]+px$/.test(w) ? `${Number((parseFloat(w) / 2 * k).toFixed(2))}px` : `calc((${w}) * ${Number((k / 2).toFixed(3))})`);
const plus = (a, b) => (/^-?0(px)?$/.test(b) ? a : /^-?[\d.]+px$/.test(a) && /^-?[\d.]+px$/.test(b) ? `${Number((parseFloat(a) + parseFloat(b)).toFixed(2))}px` : `calc(${a} + ${b})`);
/** 绕一圈的投影：半径是描边宽度的一半（描边有一半压在字里面） */
const ring = (width, color, n, from = ['0px', '0px'], k = 1) => Array.from({ length: n }, (_, i) => {
  const t = i / n * Math.PI * 2;
  return `${plus(half(width, Math.cos(t) * k), from[0])} ${plus(half(width, Math.sin(t) * k), from[1])} 0 ${color}`;
});
/** 描边字换成投影以后的 text-shadow；原来就有的投影跟着加粗 */
export const flatStroke = (stroke, shadow) => {
  const [width, ...rest] = splitTop(stroke, ' ');
  const color = rest.join(' ') || 'currentColor';
  const px = /^[\d.]+px$/.test(width) ? parseFloat(width) : 8;
  const own = shadow && shadow !== 'none' ? splitTop(shadow, ',') : [];
  return [
    ...ring(width, color, px <= 6 ? 8 : px <= 10 ? 12 : 20),
    // 描边很粗时细笔画盖不满中间，再垫一圈小的
    ...(px > 8 ? ring(width, color, 8, undefined, 0.5) : []),
    ...own.flatMap((s) => {
      const [x, y, blur, ...c] = splitTop(s, ' ');
      return blur === '0' && c.length ? ring(width, c.join(' '), own.length > 2 ? 4 : 8, [x, y]) : [s];
    }),
  ].join(', ');
};
/** 在选择器的根上加一个条件 */
export const onRoot = (selector, flag) => {
  const m = /^(:root|html)(?![\w-])/.exec(selector);
  return m ? `${m[1]}${flag}${selector.slice(m[1].length)}` : `:root${flag} ${selector}`;
};

const inside = (node, name, test) => { for (let p = node.parent; p; p = p.parent) if (p.type === 'atrule' && p.name === name && (!test || test.test(p.params))) return true; return false; };

const oldWebView = () => ({
  postcssPlugin: 'vt-old-webview',
  OnceExit(root, { Rule, AtRule, Declaration }) {
    for (const { has, old, supports } of NEWER) {
      const rules = [];
      root.walkRules((rule) => { if (!inside(rule, 'supports', has) && rule.some((d) => d.type === 'decl' && has.test(d.value))) rules.push(rule); });
      for (const rule of rules) {
        const newer = [];
        rule.each((d) => {
          if (d.type !== 'decl' || !has.test(d.value)) return;
          if (d.prop.startsWith('--')) { newer.push(d.clone()); d.value = old(d.value); return; }
          const before = d.prev();
          if (!(before?.type === 'decl' && before.prop === d.prop)) d.before(d.clone({ value: old(d.value) }));
        });
        if (newer.length) {
          const block = new AtRule({ name: 'supports', params: supports, source: rule.source });
          block.append(new Rule({ selector: rule.selector, nodes: newer, source: rule.source }));
          rule.after(block);
        }
      }
    }
    root.walkDecls(/^overflow(-[xy])?$/, (d) => { if (d.value === 'clip' && d.prev()?.prop !== d.prop) d.before(d.clone({ value: 'hidden' })); });

    const outlined = [];
    root.walkDecls('paint-order', (d) => { if (/^stroke/.test(d.value) && d.parent.type === 'rule' && !inside(d.parent, 'keyframes')) outlined.push(d.parent); });
    for (const rule of outlined) {
      let stroke = null, shadow = null;
      rule.each((d) => { if (d.type !== 'decl') return; if (d.prop === '-webkit-text-stroke') stroke = d.value; if (d.prop === 'text-shadow') shadow = d.value; });
      if (!stroke) continue; // 图形里的字（SVG）老内核也认
      if (shadow && shadow !== 'none') {
        rule.each((d) => { if (d.type === 'decl' && /^(paint-order|-webkit-text-stroke)$/.test(d.prop)) d.remove(); });
        rule.walkDecls('text-shadow', (d) => { d.value = flatStroke(stroke, shadow); });
        continue;
      }
      rule.after(new Rule({
        selectors: rule.selectors.map((s) => onRoot(s, '[data-flat-stroke]')), source: rule.source,
        nodes: [new Declaration({ prop: '-webkit-text-stroke-width', value: '0' }), new Declaration({ prop: 'text-shadow', value: flatStroke(stroke, null) })],
      }));
    }
  },
});
oldWebView.postcss = true;
export default oldWebView;
