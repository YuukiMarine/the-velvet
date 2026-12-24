import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

// motion 一旦给元素动 x / y / scale / rotate / skew，就自己接管整条 transform，动完写成 none：
// 写在 style.transform 或 -translate-x-1/2 这类类名里的位移、斜切全被盖掉。提示条因此偏出过屏幕，开场的钟也偏到过右边。
// 正确写法：把位移也交给它，style={{ x: '-50%', skewX: -2 }}，几段会合成一条。
const ROOT = join(__dirname, '../..');
const MOVE = /^(x|y|z|scale|scaleX|scaleY|rotate|rotateX|rotateY|rotateZ|skewX|skewY)$/;
const STATES = /^(initial|animate|exit|whileTap|whileHover|whileInView|whileDrag|variants)$/;
const SHIFT = /(?:^|[\s"'`{])-?(?:translate|rotate|scale|skew)-[\w/[\].%-]+/;

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : []));

const clashes = (text: string, name = 'x.tsx') => {
  const sf = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX), out: string[] = [];
  const visit = (n: ts.Node): void => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && /^(motion|m)\./.test(n.tagName.getText(sf))) {
      let shifted = '', moves = false;
      for (const a of n.attributes.properties) {
        if (!ts.isJsxAttribute(a)) continue;
        const key = a.name.getText(sf), value = a.initializer?.getText(sf) ?? '';
        if (key === 'style' && /\btransform:/.test(value)) shifted = 'style.transform';
        if (key === 'className' && SHIFT.test(value)) shifted = value.match(SHIFT)![0].trim();
        if (key === 'drag' || (STATES.test(key) && [...value.matchAll(/\b([A-Za-z]+)\s*:/g)].some((m) => MOVE.test(m[1])))) moves = true;
      }
      if (shifted && moves) out.push(`${name}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${shifted}`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
};

describe('动画不盖掉写好的位移', () => {
  it('认得出会被盖掉的写法', () => {
    expect(clashes(`<motion.div className="left-1/2 -translate-x-1/2" initial={{ y: 24 }} animate={{ y: 0 }} />`)).toHaveLength(1);
    expect(clashes(`<motion.div style={{ transform: 'rotate(8deg)' }} animate={{ scale: 1 }} />`)).toHaveLength(1);
    expect(clashes(`<motion.div className="left-1/2 -translate-x-1/2" animate={{ opacity: 1 }} />`)).toHaveLength(0);
    expect(clashes(`<motion.div className="left-1/2" style={{ x: '-50%' }} animate={{ y: 0 }} />`)).toHaveLength(0);
  });

  it('全站没有这种写法', () => {
    expect(files(join(ROOT, 'src')).flatMap((f) => clashes(readFileSync(f, 'utf8'), relative(ROOT, f).split('\\').join('/')))).toEqual([]);
  });
});
