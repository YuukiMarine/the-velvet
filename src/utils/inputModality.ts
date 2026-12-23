/**
 * 上一次操作是键盘还是手指 / 鼠标，以及它是什么时候按下去的。
 * 弹窗打开时要不要亮出焦点框、选项光标跟不跟焦点走，都看它——浏览器自己的 :focus-visible 对「脚本挪的焦点」
 * 各家判断不一样：iOS 点按钮不会让按钮拿到焦点，弹窗一开就把第一颗按钮亮成了选中。
 */
let byKey = false;
/** 最近一次按下 / 最近一次有动静（按下、按住连发、松开） */
let downAt = -1e9, lastAt = -1e9;
if (typeof document !== 'undefined') {
  const on = (type: string, f: (e: Event) => void) => document.addEventListener(type, f, { capture: true, passive: true });
  on('keydown', (e) => {
    const k = e as KeyboardEvent;
    if (!k.metaKey && !k.ctrlKey && !k.altKey) byKey = true;
    lastAt = performance.now();
    if (!k.repeat) downAt = lastAt;
  });
  on('pointerdown', () => { byKey = false; downAt = lastAt = performance.now(); });
  for (const up of ['pointerup', 'pointercancel', 'keyup']) on(up, () => { lastAt = performance.now(); });
}
export const lastInputByKey = (): boolean => byKey;

/**
 * 这次点击是不是「since 之前就按下去的那一下」带出来的。
 * 松手 / 按下回车的那一刻就开了弹窗时，浏览器紧接着还会补一次 click，落点已经是刚出现的遮罩或者弹窗里的第一颗按钮：
 * 看着就是「点了没反应」（开了又被自己关掉），换成确认框就成了直接确认。
 * 读屏的点击前面没有按下的动作，离上一次动静也早，不会被算进来。
 */
export const strayClick = (since: number): boolean => downAt < since && performance.now() - lastAt < 400;
