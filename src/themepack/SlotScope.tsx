/**
 * 布局槽位：主题包可以让导航、首页、庆祝、战斗这几块各自借另一套形制（contract.ts 的 LAYOUT_SLOTS）。
 * 包在哪一块外面，里面的 useUiChannel() 读到的就是借来的频道；没指定就跟着整体走。
 */
import { useContext } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { ChannelScope, formAttr } from '@/ui/useUiChannel';
import { themeToChannel } from '@/ui/channel';
import type { LayoutSlot } from './contract';
import { usePackForm } from './runtime';

export const SlotScope = ({ slot, children }: { slot: LayoutSlot; children: ReactNode }) => {
  const form = usePackForm(slot);
  const outer = useContext(ChannelScope);
  const channel = form ? themeToChannel(form) : outer;
  // 有没有指定都留着这两层：试穿 / 退回时只换值，里面的组件不会被重新挂载。display:contents 不产生盒子，不影响排版
  return (
    <ChannelScope.Provider value={channel}>
      <div className="contents" data-form={formAttr(form ? channel : null)}>{children}</div>
    </ChannelScope.Provider>
  );
};

/** 给整个组件套上槽位（庆祝弹窗散在各页里挂着，在组件这头包一层就不用逐处改） */
export const inSlot = <P extends object>(slot: LayoutSlot, Inner: ComponentType<P>): ComponentType<P> => {
  const Wrapped = (props: P) => <SlotScope slot={slot}><Inner {...props} /></SlotScope>;
  Wrapped.displayName = `Slot(${slot})`;
  return Wrapped;
};
