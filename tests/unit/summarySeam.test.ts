import { describe, expect, it } from 'vitest';
import { renderMarkdown } from '@/utils/markdown';
import { joinSeam, trimSeam } from '@/utils/summaryAI';

/** 信写到一半断了、从断处接着写（第 38 批 dd） */
describe('接着写：接缝', () => {
  const table = '| 项目 | 上一周 | 这一周 |\n| --- | ---: | ---: |\n';

  it('断在表格里：没写完的那行丢掉，接上来的行还在同一张表里', () => {
    const seed = trimSeam(`${table}| 记下 | 15 条 | 2`);
    expect(seed).toBe(table);
    for (const rest of ['| 记下 | 15 条 | 23 条 |\n', '\n| 记下 | 15 条 | 23 条 |\n', '\n\n  | 记下 | 15 条 | 23 条 |\n']) {
      const html = renderMarkdown(joinSeam(seed, rest));
      expect(html.match(/<tr>/g)?.length).toBe(2);
      expect(html).not.toContain('| 记下');
    }
  });

  it('不是表格就原样接，空行留着', () => {
    expect(joinSeam('第一段。\n', '\n第二段。')).toBe('第一段。\n\n第二段。');
    expect(joinSeam(table, '\n表格后面的话。')).toBe(`${table}\n表格后面的话。`);
    expect(joinSeam('', '\n| 甲 | 乙 |')).toBe('\n| 甲 | 乙 |');
  });
});
