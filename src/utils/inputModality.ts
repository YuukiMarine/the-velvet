/**
 * 上一次操作是键盘还是手指 / 鼠标。
 * 弹窗打开时要不要亮出焦点框、选项光标跟不跟焦点走，都看它——浏览器自己的 :focus-visible 对「脚本挪的焦点」
 * 各家判断不一样：iOS 点按钮不会让按钮拿到焦点，弹窗一开就把第一颗按钮亮成了选中。
 */
let byKey = false;
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && !e.altKey) byKey = true; }, true);
  document.addEventListener('pointerdown', () => { byKey = false; }, true);
}
export const lastInputByKey = (): boolean => byKey;
