/**
 * useUiChannel —— 订阅 <html data-ui-channel> 的响应式频道值。
 *
 * 频道由 store 在 data-theme 写点同步挂载（src/ui/channel.ts）；原语组件用本 hook
 * 自动继承当前频道，也可被显式 channel prop 覆盖（见各 Persona* 组件）。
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
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ui-channel'] });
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
