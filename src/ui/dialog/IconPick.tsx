/**
 * 挑一个图标：常用的画好的图形排成格子，最后一格自己填一个表情。存进数据里的仍是那个表情字符，
 * 认得的显示成图形、跟着频道的颜色走（ui/Mark.tsx），自己填的照原样显示。
 */
import { useState } from 'react';
import { IconMark, markOf } from '@/ui/Mark';
import { ICON_SET } from './iconSet';

export const IconPick = ({ value, onChange, label = '图标', icons = ICON_SET }: { value: string; onChange: (icon: string) => void; label?: string; icons?: string[] }) => {
  const bare = value.replace(/\uFE0F/g, '').trim(), inSet = icons.includes(bare);
  const [own, setOwn] = useState(!!bare && !inSet && !markOf(bare));
  return (
    <div className="vf-icons">
      <div role="group" aria-label={label} className="vf-chips" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
        {icons.map((x) => <button key={x} type="button" className="vf-chip" aria-label={x} aria-pressed={!own && bare === x} onClick={() => { setOwn(false); onChange(x); }}><IconMark icon={x} size={19} /></button>)}
        <button type="button" className="vf-chip" aria-label="自己填一个" aria-pressed={own} onClick={() => { setOwn(true); if (inSet) onChange(''); }}>…</button>
      </div>
      {own && <input type="text" value={value} aria-label="自己填一个" placeholder="填一个表情" onChange={(e) => onChange(e.target.value)} className="w-full px-3 py-2" autoFocus />}
    </div>
  );
};
