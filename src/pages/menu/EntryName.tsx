/** 主菜单里写在大字旁边的入口名。主题包和别的语言会把它换长：先缩字，再折成两行，不伸出屏幕 */
import type { CSSProperties, ReactNode } from 'react';
import { trim, twoLines } from '@/components/cheer/fit';

/** room = 从名字起笔到屏幕边还剩多宽，size = 平时几号字（都是稿子像素） */
export const EntryName = ({ className, name, badge, room, size }: { className: string; name: string; badge?: ReactNode; room: number; size: number }) => {
  const width = room - (badge ? 24 : 0);
  const { px, rows } = twoLines(name, { width, size, min: 10, two: 12 }) ?? { px: 10, rows: [trim(name, Math.max(3, width / 10))] };
  return (
    <span className={className} data-two={rows.length > 1 || undefined} style={{ '--n': px } as CSSProperties}>
      {rows.length > 1 ? <span style={{ lineHeight: 1.15 }}>{rows[0]}<br />{rows[1]}</span> : rows[0]}{badge}
    </span>
  );
};
