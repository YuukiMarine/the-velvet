/** 生成出来的文件要和源头对得上：改了源头忘了跑命令，这里会红 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTE_FILE, collectFormPalette, renderFormPalette } from '../../scripts/formPalette';
import { HTML_FILE, SCHEMA_FILE, fill, schemaText } from '../../scripts/themeDocs';

describe('生成的文件没有过期', () => {
  it('频道颜色表：npm run theme:palette', () => {
    // 比整份文字，不逐项 diff：差一个颜色也要知道，但不用打印一千行
    expect(renderFormPalette(collectFormPalette('src')) === readFileSync(PALETTE_FILE, 'utf8'), '跑一次 npm run theme:palette').toBe(true);
  });
  it('主题包文档和校验文件：npm run theme:docs', () => {
    const html = readFileSync(HTML_FILE, 'utf8');
    expect(fill(html) === html, '跑一次 npm run theme:docs').toBe(true);
    expect(schemaText() === readFileSync(SCHEMA_FILE, 'utf8'), '跑一次 npm run theme:docs').toBe(true);
  });
  it('文档的目录和小节一一对应，表格都填上了', () => {
    const html = readFileSync(HTML_FILE, 'utf8');
    const ids = [...html.matchAll(/<h2 id="([a-z]+)"/g)].map((m) => m[1]);
    expect([...html.matchAll(/<li><a href="#([a-z]+)"/g)].map((m) => m[1])).toEqual(ids);
    expect(html).not.toMatch(/<!-- auto:[a-z]+ --><!-- \/auto -->/);
  });
});
