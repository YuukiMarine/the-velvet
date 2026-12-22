/**
 * 图标位：主题包给了这一格的图就画包里的，没给就画原来的。
 * SVG 里写了 currentColor 的按遮罩画，颜色跟着所在位置走（选中 / 未选中、昼夜都不用另外出图）；别的图按原样显示。
 */
import type { ReactNode } from 'react';
import { packTinted, usePackImage } from '@/themepack/runtime';

export const PackGlyph = ({ slot, on = false, className = 'h-6 w-6', children }: {
  /** 素材名（contract.ts 的 IMAGE_SLOTS），例如 icon.menu */
  slot: string;
  /** 选中态：包里有 <slot>.on 就换那张 */
  on?: boolean;
  className?: string;
  children: ReactNode;
}) => {
  const base = usePackImage(slot);
  const active = usePackImage(`${slot}.on`);
  const useOn = on && !!active;
  const url = useOn ? active : base;
  if (!url) return <>{children}</>;
  if (!packTinted(useOn ? `${slot}.on` : slot)) {
    return <img src={url} alt="" aria-hidden draggable={false} className={`${className} pointer-events-none object-contain`} />;
  }
  const mask = `url("${url}") center / contain no-repeat`;
  return <span aria-hidden className={`${className} inline-block`} style={{ background: 'currentColor', mask, WebkitMask: mask }} />;
};
