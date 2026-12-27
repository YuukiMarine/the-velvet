/**
 * 页面自己滚，外壳（#root）不滚：每页一块屏，各滚各的（transition/PageSwitcher.tsx）。
 * 几页同时在，所以别去 document 上找「那个」滚动容器——从自己身上往外找。
 */
/** el 在哪一页里滚；不在页里（弹窗、侧栏）就是屏上那一页 */
export const pageScroller = (el?: Element | null): HTMLElement | null =>
  el?.closest<HTMLElement>('[data-screen]') ?? document.querySelector<HTMLElement>('[data-screen="next"], [data-screen="live"]');
