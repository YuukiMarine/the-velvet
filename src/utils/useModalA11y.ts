import { useEffect, useRef } from 'react';
import { lastInputByKey, strayClick } from '@/utils/inputModality';

/**
 * 在 Modal 打开期间：
 *   1. 监听 keydown，按 Esc 自动调用 onClose（enabled=false 时禁用）
 *   2. 在 container 内实现简单焦点陷阱（Tab / Shift+Tab 轮转可聚焦元素）
 *   3. 返回一个 ref，挂到对话框最外层容器上
 *
 * 与其他 Modal 的现有开/关动画完全独立，不改动画、不改 DOM 结构，
 * 只增强键盘可达性与屏幕阅读器语义。
 *
 * 叠层语义：模块级栈记录打开顺序，**只有栈顶实例消费 ESC 与 Tab 陷阱**——
 * 否则二段确认（ConfirmDialog 叠在 SheetModal 上）时一次 ESC 会同时触发
 * 两层的 document keydown 监听，把两层一起关掉；下层的焦点陷阱也会和
 * 顶层抢 Tab。onClose / options 经 ref 取最新值，deps 只有 [isOpen]，
 * 保证栈顺序不被重渲染打乱（与 useBackHandler 同一套约定）。
 */

/** 打开顺序栈。prev = 这层关掉以后焦点该还给谁 */
interface Layer { root: HTMLElement | null; prev: HTMLElement | null }
const a11yStack: Layer[] = [];

const FOCUSABLE = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
/** 焦点停在弹窗本体上（不落在某个控件上） */
const focusRoot = (root: HTMLElement) => {
  if (!root.hasAttribute('tabindex')) root.setAttribute('tabindex', '-1');
  root.focus({ preventScroll: true });
};

export function useModalA11y(
  isOpen: boolean,
  onClose: () => void,
  options: { closeOnEscape?: boolean; trapFocus?: boolean } = {},
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (!isOpen) return;

    // 打开前的焦点，关闭时归还（嵌套弹窗逐层退栈逐层交还）
    const layer: Layer = { root: containerRef.current, prev: document.activeElement as HTMLElement | null };
    a11yStack.push(layer);

    // 打开时把焦点移进对话框（WCAG：模态打开焦点应入内）。
    // 仅当焦点尚未在容器内才移动——保住 autoFocus 输入框（它在挂载时已同步聚焦、落在容器内）。
    //
    // preventScroll 必带：入场动画期间弹窗本体常在屏外（如 P3 斜带 cut-in 从 x:110% 滑入），
    // 默认 focus() 会让浏览器把那个屏外按钮"滚进视口"——遮罩是 fixed + overflow-hidden，
    // 仍可被程序化设 scrollLeft，于是整层内容被滚偏（用户上报"稍微向左错位"）；退场时内容
    // 缩回、scrollLeft 被钳回 0，看起来就是"消失前向右抽一下"。归还焦点同理（防页面跳动）。
    const root = containerRef.current;
    if (root && !root.contains(document.activeElement)) {
      // 手指点开的：焦点只进到弹窗容器，不落在第一个控件上——否则第一格要是输入框，安卓会直接把键盘弹起来，
      // 第一颗按钮也会平白带着焦点框。键盘操作的才直接落到第一个控件。
      const target = lastInputByKey() ? root.querySelector<HTMLElement>(FOCUSABLE) : null;
      if (target) target.focus({ preventScroll: true });
      else focusRoot(root);
    }
    // 打开之前就按下去的那一下（松手翻牌、长按出菜单、onKeyDown 里的回车），它带出来的 click 不算点在弹窗上
    const openedAt = performance.now();
    const swallow = (e: MouseEvent) => { if (e.isTrusted && strayClick(openedAt)) { e.preventDefault(); e.stopPropagation(); } };
    document.addEventListener('click', swallow, true);

    const handleKey = (e: KeyboardEvent) => {
      // 非栈顶实例不消费：ESC 与焦点陷阱都只属于最上层弹窗
      if (a11yStack[a11yStack.length - 1] !== layer) return;
      const { closeOnEscape = true, trapFocus = true } = optionsRef.current;
      if (e.key === 'Escape' && closeOnEscape) {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (!trapFocus || e.key !== 'Tab') return;
      const root = containerRef.current;
      if (!root) return;
      const stops = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.getClientRects().length > 0);
      // 这一段一颗按钮都没有（放动画、等生成）：没处可停，原地吃掉，别漏到底下看不见的页面
      if (stops.length === 0) { e.preventDefault(); focusRoot(root); return; }
      const first = stops[0], last = stops[stops.length - 1];
      const active = document.activeElement as HTMLElement | null;
      // 刚按过的按钮随画面换掉了，焦点会掉回 body；停在弹窗本体上往回退也会退到外面。都收回来
      const inside = !!active && active !== root && root.contains(active);
      if (!inside || active === (e.shiftKey ? first : last)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
    };

    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('click', swallow, true);
      const idx = a11yStack.lastIndexOf(layer);
      const above = a11yStack[idx + 1];
      if (idx !== -1) a11yStack.splice(idx, 1);
      // 上面还叠着一层：一次点击把两层都关掉时，下层先收尾，这时焦点还在上层手里。
      // 该还给谁一并交给上层——它记着的是这层里的按钮，马上就要消失了
      if (above) {
        if (!above.prev || !above.prev.isConnected || root?.contains(above.prev)) above.prev = layer.prev;
        return;
      }
      // 关闭时把焦点交还给打开前的元素（仍在文档内才还）——避免键盘/读屏丢失定位。
      // 关的同时别处已经拿到焦点的不抢：动作单点「改」，底下的输入框正在自动聚焦
      const now = document.activeElement;
      if (now && now !== document.body && root && !root.contains(now)) return;
      const prev = layer.prev;
      if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus({ preventScroll: true });
    };
  }, [isOpen]);

  return containerRef;
}
