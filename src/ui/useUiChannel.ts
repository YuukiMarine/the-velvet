/**
 * useUiChannel —— 订阅 <html data-ui-channel> 的响应式频道值。
 *
 * 频道由 store 在 data-theme 写点同步挂载（src/ui/channel.ts）；原语组件用本 hook
 * 自动继承当前频道。
 * 用 useSyncExternalStore + MutationObserver：与页面里既有的 data-theme 观察者
 * 同一套模式，但集中一处、去重订阅。
 *
 * 主题包可以让某一处（弹窗、导航……）借用另一个频道的画法：那一处用 <ChannelScope.Provider value> 包起来，
 * 里面的组件读到的就是借来的频道，不用一个个传参。
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import type { UIChannel } from './channel';

const subscribe = (onChange: () => void) => {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ui-channel', 'data-classic'] });
  return () => obs.disconnect();
};

const getSnapshot = (): UIChannel =>
  (document.documentElement.getAttribute('data-ui-channel') as UIChannel | null) ?? 'neutral';

export const ChannelScope = createContext<UIChannel | null>(null);

/** 借来的频道写在 DOM 上的样子：表单皮（ui/forms.css）和主题包的配色都认最近的这个属性 */
export const formAttr = (channel: UIChannel | null): string | undefined =>
  channel ? (channel === 'neutral' ? 'plain' : channel) : undefined;

export const useUiChannel = (): UIChannel => {
  const scoped = useContext(ChannelScope);
  const root = useSyncExternalStore(subscribe, getSnapshot);
  return scoped ?? root;
};

const getClassic = (): boolean => document.documentElement.hasAttribute('data-classic');
/** 朴素界面 + 蓝：照 V2.8.6 那版蓝色界面画（ui/channel 的 isClassic）。圈在别的频道里的不算 */
export const useClassic = (): boolean => { const scoped = useContext(ChannelScope), on = useSyncExternalStore(subscribe, getClassic); return on && scoped === null; };
/** 外壳件（页头、标题、底栏、右下角那颗键）用哪套：上一版蓝色的外壳和现在的蓝是同一套，里面的内容板才是素的 */
export const useShellChannel = (): UIChannel => { const channel = useUiChannel(); return useClassic() ? 'p3' : channel; };

/** 页面上自带底色的一整块板（技能表、图鉴）：里面的按钮、圆片按弹窗那套画。蓝频道的弹窗是深蓝底，字和控件一起走深色 */
export const boardProps = (channel: UIChannel, className: string): { className: string; 'data-form'?: string } => ({
  className: channel === 'p3' ? `${className} p3-sea dark` : className,
  'data-form': formAttr(channel),
});
