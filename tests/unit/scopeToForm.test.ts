import { describe, expect, it } from 'vitest';
import { formSelectors } from '../../scripts/scopeToForm.js';

describe('频道规则在「借来的那一块」里也生效', () => {
  it('根上的频道号换成最近的 data-form，昼夜条件留在根上', () => {
    expect(formSelectors(':root[data-ui-channel="p4"] :is(h1, h2)')).toEqual([':root [data-form="p4"] :is(h1, h2)']);
    expect(formSelectors(':root.dark[data-ui-channel="p4"] [class*="text-[#131313]"]')).toEqual([':root.dark [data-form="p4"] [class*="text-[#131313]"]']);
    expect(formSelectors(':root:not(.dark)[data-ui-channel="p3"] .p3-sea .bg-white')).toEqual([':root:not(.dark) [data-form="p3"] .p3-sea .bg-white']);
    expect(formSelectors(':root[data-ui-channel="p4"]:not(.dark) .x')).toEqual([':root:not(.dark) [data-form="p4"] .x']);
  });
  it('记账面板把两个标记写在同一个元素上，两种都要有', () => {
    expect(formSelectors(':root[data-ui-channel="p5"] .lk')).toEqual([':root [data-form="p5"] .lk', ':root [data-form="p5"].lk']);
    expect(formSelectors(':root[data-ui-channel="p5"] .lk-btn')).toHaveLength(1);
  });
  it('变量定义、整页规则、别的皮肤不用补', () => {
    for (const s of [':root[data-ui-channel="p4"]', ':root[data-ui-channel="p5"] body', ':root[data-theme="pink"] .x', '.p4-card', ':root:not([data-ui-channel="p3"]) .x']) expect(formSelectors(s)).toEqual([]);
  });
});
