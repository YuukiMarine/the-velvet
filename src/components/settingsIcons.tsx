/** 相机、话筒、图片三个线图标：和底导同一种画法（24 格、描边 1.8、圆头），颜色跟着文字走。设置页自己那套在 pages/settings/glyph.tsx */

import type { ReactNode } from 'react';

export interface SettingsIconProps {
  className?: string;
}

const Base = ({ className = 'w-5 h-5', children }: SettingsIconProps & { children: ReactNode }) => (
  <svg
    viewBox="0 0 24 24"
    className={className}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

/** 相机（聊天发图 / 拍摄入口） */
export const CameraIcon = (p: SettingsIconProps) => (
  <Base {...p}>
    <path d="M4 8.2A1.7 1.7 0 015.7 6.5h2.1l1.3-2h5.8l1.3 2h2.1A1.7 1.7 0 0120 8.2v9.1a1.7 1.7 0 01-1.7 1.7H5.7A1.7 1.7 0 014 17.3V8.2z" />
    <circle cx="12" cy="12.4" r="3.4" />
  </Base>
);

/** 话筒（听觉档） */
export const MicIcon = (p: SettingsIconProps) => (
  <Base {...p}>
    <rect x="9.4" y="3.4" width="5.2" height="10" rx="2.6" />
    <path d="M6.4 11.5a5.6 5.6 0 0011.2 0M12 17.2v3M9.2 20.2h5.6" />
  </Base>
);

/** 图片 */
export const ImageIcon = (p: SettingsIconProps) => (
  <Base {...p}>
    <rect x="3.5" y="5" width="17" height="14" rx="2" />
    <circle cx="8.6" cy="9.6" r="1.3" fill="currentColor" stroke="none" />
    <path d="M5.5 17l4.4-4.6 3.1 3.2 2.4-2.4 3.1 3.4" />
  </Base>
);
