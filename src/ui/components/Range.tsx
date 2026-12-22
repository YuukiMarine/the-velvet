/** 滑条：原生 range + 填满的比例。三个频道的样子在 ui/forms.css（.v-range） */
import type { CSSProperties, InputHTMLAttributes } from 'react';

export const Range = ({ value, min = 0, max = 100, className = '', style, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) => {
  const lo = Number(min), hi = Number(max), at = hi > lo ? ((Number(value) - lo) / (hi - lo)) * 100 : 0;
  return <input {...rest} type="range" min={min} max={max} value={value} className={`v-range ${className}`} style={{ ...style, ['--fill']: `${Math.max(0, Math.min(100, at)).toFixed(1)}%` } as CSSProperties} />;
};
