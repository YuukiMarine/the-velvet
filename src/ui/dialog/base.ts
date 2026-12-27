/**
 * 弹层共用的底子。SheetModal / ConfirmDialog 都从这里拿行为，画法各频道自己管。
 *
 * 新写弹窗不要再自己铺 `fixed inset-0`：用 SheetModal（表单、列表、详情）或 ConfirmDialog（一句话加两三个选项）。
 * 两者已经带好了：挂到 body、焦点陷阱、ESC / 安卓返回键、键盘避让、报一声「有弹层开着」、三个频道的皮。
 */
import { useEffect, useRef } from 'react';
import { useBackHandler } from '@/utils/useBackHandler';
import { useModalA11y } from '@/utils/useModalA11y';
import { useKeyboardInset } from '@/utils/useKeyboardInset';
import { useOverlayPresence } from '@/ui/overlayPause';
import { useUiChannel } from '@/ui/useUiChannel';
import { themeToChannel, type UIChannel } from '@/ui/channel';
import { usePackForm } from '@/themepack/runtime';

export const useDialogBase = (open: boolean, onClose: () => void, busy = false) => {
  useOverlayPresence(open);
  const ref = useModalA11y(open, onClose, { closeOnEscape: !busy });
  useBackHandler(open, () => { if (!busy) onClose(); });
  /**
   * 键盘避让（第 22 批，细节见 useKeyboardInset）：按键盘高度给遮罩容器加一段底部留白，抽屉贴着键盘顶边，正文超出就内部滚。
   * 遮罩本身仍铺满整屏——第一版把容器整个缩到键盘上方，容器外面没有遮罩，输入法那条半透明工具条就把底下的
   * 日历透出来了（用户看截图发现）。桌面浏览器 visualViewport 不变，等于没这段；键盘收起 inset 归零也回到整屏。
   */
  const kb = useKeyboardInset(open);
  /**
   * iOS 键盘留下的文档偏移（第 22 批 · 用户反馈「点空白处退出后，再点 + 面板不在原位」）：
   * 页面都在 #root 里滚、html/body 本身 overflow:hidden，文档层的 scrollY 应恒为 0。可 WKWebView 的键盘
   * 弹起时会把**整个文档**滚上去让输入框露出来；点遮罩关闭，键盘收了、这段滚动量却留着 → 下次 fixed 抽屉按
   * 偏掉的视口定位，看起来往上跑了。关闭时先让输入框失焦（键盘开始收），隔一拍、再隔一拍把文档滚回 0。
   * **打开时不能归零**：autoFocus 的输入框一挂载 WebKit 就把文档滚上去让它露出键盘，这时再归零会把抽屉
   * 又压回键盘底下（模拟器实测）——首次打开本来就靠这一下滚动才看得见输入框。
   */
  const opened = useRef(false);
  useEffect(() => {
    if (open) { opened.current = true; return; }
    if (!opened.current) return;
    const reset = () => {
      if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
      if (document.documentElement.scrollTop) document.documentElement.scrollTop = 0;
      if (document.body.scrollTop) document.body.scrollTop = 0;
    };
    const active = document.activeElement as HTMLElement | null;
    if (active && ref.current?.contains(active)) active.blur();
    const t1 = window.setTimeout(reset, 80), t2 = window.setTimeout(reset, 420);
    return () => { window.clearTimeout(t1); window.clearTimeout(t2); };
  }, [open, ref]);
  return { ref, kb };
};

/** 弹窗用哪套画法：主题包可以单独给弹窗指定一套，没指定就跟着当前频道；plain = 必须用素的那套（嵌在别的演出里时） */
export const useDialogSkin = (plain = false): UIChannel => {
  const form = usePackForm('dialog');
  const channel = useUiChannel();
  return plain ? 'neutral' : form ? themeToChannel(form) : channel;
};
