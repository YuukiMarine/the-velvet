/** 首页的一节：标题按频道画（和「今日任务」那一节一个样子），下面放什么由调用的人给 */
import type { CSSProperties, ReactNode } from 'react';
import { SectionMark } from '@/components/p3r/kit';
import { P5Wedge } from '@/components/p5r/kit';
import { P4SectionTitle } from '@/ui/p4Kit';
import { useClassic, useUiChannel } from '@/ui/useUiChannel';

/** bare = 内容自己带底，中性皮不再套一张白卡 */
export const HomeSection = ({ title, meta, bare = false, children, className = '', attrs }: {
  title: string; meta?: ReactNode; bare?: boolean; children: ReactNode; className?: string; attrs?: Record<`data-${string}`, string | undefined>;
}) => {
  const channel = useUiChannel(), classic = useClassic(), plain = channel === 'neutral';
  const head = channel === 'p3' ? <SectionMark tri title={title} meta={meta} />
    : channel === 'p4' ? <P4SectionTitle className="px-1 pb-2.5" meta={meta}>{title}</P4SectionTitle>
      : channel === 'p5' ? <div className="flex items-center justify-between px-1"><P5Wedge tone="ink">{title}</P5Wedge>{meta}</div>
        : <div className={`flex items-center justify-between ${bare ? 'px-1 pb-2.5' : 'px-5 pb-3 pt-5'}`}><h3 className="font-extrabold text-gray-900 dark:text-white">{title}</h3>{meta}</div>;
  const box = plain && !bare ? 'relative overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900' : 'relative';
  const body = channel === 'p3' ? (classic && !bare ? 'cl-board mt-3' : 'mt-2.5') : channel === 'p5' ? 'mt-1.5' : plain && !bare ? 'px-3 pb-3' : '';
  return <section aria-label={title} className={`${box} ${className}`} {...attrs}>{head}<div className={body}>{children}</div></section>;
};

/** 一块板子：蓝是斜切上沿、下面化进水里；黄是奶油纸粗黑边；红是黑纸白边；中性就是卡片（主题包改卡片，它跟着变） */
export const Plate = ({ children, className = '', style, hot = false, as: Tag = 'div', ...rest }: {
  children: ReactNode; className?: string; style?: CSSProperties; /** 要紧的那种（下一件） */ hot?: boolean; as?: 'div' | 'form'; onSubmit?: (e: React.FormEvent) => void; onClick?: () => void; role?: string; tabIndex?: number;
} & { [k: `data-${string}`]: string | undefined }) => {
  const channel = useUiChannel(), classic = useClassic(), plain = channel === 'neutral';
  return (
    <Tag {...rest} style={style} data-ch={channel} data-classic={classic || undefined} data-hot={hot || undefined}
      className={`hf ${plain ? 'rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900' : ''} ${className}`}>
      {!plain && <i aria-hidden className="hf-bg" />}
      {children}
    </Tag>
  );
};

/** 板子上的键。soft = 次要的那种 */
export const PlateKey = ({ children, soft = false, onTap, submit, disabled, label, testId }: {
  children: ReactNode; soft?: boolean; onTap?: () => void; submit?: boolean; disabled?: boolean; label?: string; testId?: string;
}) => {
  const plain = useUiChannel() === 'neutral';
  return (
    <button type={submit ? 'submit' : 'button'} disabled={disabled} aria-label={label} data-testid={testId} data-soft={soft || undefined} onClick={onTap}
      className={`hf-key ${plain ? (soft ? 'rounded-xl bg-gray-100 text-gray-900 dark:bg-gray-800 dark:text-white' : 'rounded-xl bg-primary text-white') : ''}`}>
      <span>{children}</span>
    </button>
  );
};
