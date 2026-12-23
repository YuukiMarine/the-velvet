/**
 * 页头右边那一两颗小键（同伴页的菜单和视图切换、据点的刷新和设置）。
 * 蓝 = 黑斜块青字，黄 = 深灰圆片荧光字，红 = 白纸黑边错开一点，自定义 = 圆片。样式在 head-key.css。
 */
import type { ReactNode } from 'react';
import { useUiChannel } from '@/ui/useUiChannel';
import './head-key.css';

export const HeadKey = ({ label, dot = false, spin = false, onTap, children }: { label: string; /** 有没看过的 */ dot?: boolean; /** 正在转（刷新中） */ spin?: boolean; onTap: () => void; children: ReactNode }) => {
  const channel = useUiChannel();
  return (
    <button type="button" className={`hk hk-${channel === 'neutral' ? 'p0' : channel}`} data-spin={spin || undefined} aria-label={label} title={label} onClick={onTap}>
      <span>{children}</span>{dot && <i aria-hidden />}
    </button>
  );
};
