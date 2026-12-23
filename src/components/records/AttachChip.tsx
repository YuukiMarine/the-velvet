/** 输入框底边那排附件小按钮：蓝斜切、黄奶油描边、红黑条纸字、自定义灰胶囊 */
import type { ReactNode } from 'react';
import { slantClip } from '@/components/p3r/kit';
import { P5R, P5_FONT, roughSlant } from '@/components/p5r/kit';
import { useUiChannel } from '@/ui/useUiChannel';

export const AttachChip = ({ icon, label, onClick, disabled, active, seed = 31 }: { icon: ReactNode; label: string; onClick: () => void; disabled?: boolean; active?: boolean; seed?: number }) => {
  const ch = useUiChannel(), base = 'inline-flex min-h-[30px] items-center gap-1.5 whitespace-nowrap px-3 text-[11px] font-bold leading-none transition-transform active:scale-95 disabled:opacity-50';
  if (ch === 'p3') return <button type="button" data-plain onClick={onClick} disabled={disabled} className={base} style={{ clipPath: slantClip(6), background: active ? 'var(--p3r-magenta, #e91067)' : 'var(--p3r-solid)', color: '#ffffff' }}>{icon}{label}</button>;
  if (ch === 'p4') return <button type="button" data-plain onClick={onClick} disabled={disabled} className={`${base} rounded-full`} style={{ background: active ? 'var(--p4-ink, #131313)' : '#fff1a8', color: active ? '#fff1a8' : 'var(--p4-ink, #131313)', border: '1.5px solid var(--p4-ink, #131313)' }}>{icon}{label}</button>;
  if (ch === 'p5') return (
    <button type="button" data-plain onClick={onClick} disabled={disabled} className={`${base} relative`} style={{ fontFamily: P5_FONT }}>
      <span aria-hidden className="absolute inset-0" style={{ background: active ? P5R.red : P5R.ink, clipPath: roughSlant(seed, 10, 2) }} />
      <span className="relative inline-flex items-center gap-1.5" style={{ color: P5R.paper }}>{icon}{label}</span>
    </button>
  );
  return <button type="button" data-plain onClick={onClick} disabled={disabled} className={`${base} rounded-full ${active ? 'bg-primary text-white' : 'bg-black/[0.06] text-gray-600 dark:bg-white/10 dark:text-gray-300'}`}>{icon}{label}</button>;
};
