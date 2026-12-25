/**
 * 设置项的说明（第 39 批 f）：标题旁一个小「!」，点开才在这一行下面展开。说明文字在 ./settingInfo。
 * 设置页的 Card / Row / Choice、表单的 Field 给个 info 就有，样子在 info.css。
 *
 * 什么进「!」：这一项做什么、花什么、有什么限制。
 * 什么不进：标题自己说得清的（干脆不写）；当前状态、警告、缺 Key、缺权限（照常露在外面）。
 *
 * 展开是把下面的内容往下推，不是飘在上面的气泡：卡片用 clip-path 切角，气泡会被切掉；手机上也没有悬停。
 */
import { useId, useState } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useBoldness } from '@/utils/boldness';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import './info.css';

/** 「!」和它展开的那段：mark 跟在标题后面，said 放在这一行底下 */
export const useHint = (info: ReactNode, name: ReactNode) => {
  const [told, setTold] = useState(false), id = useId();
  return {
    mark: info ? <InfoMark label={typeof name === 'string' ? name : ''} open={told} onToggle={() => setTold((v) => !v)} controls={id} /> : null,
    said: info ? <InfoPanel open={told} id={id}>{info}</InfoPanel> : null,
  };
};

export const InfoMark = ({ label, open, onToggle, controls }: { label: string; open: boolean; onToggle: () => void; controls?: string }) => (
  <button type="button" data-info-hint className="hint-i" aria-expanded={open} aria-controls={open ? controls : undefined} aria-label={copyFill('说明：{0}', label)} onClick={(e) => { e.stopPropagation(); onToggle(); }}>
    <svg aria-hidden viewBox="0 0 16 16"><path d="M8 3v5.800" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" /><circle cx={8} cy={12.4} r={1.5} fill="currentColor" /></svg>
  </button>
);

export const InfoPanel = ({ open, children, id }: { open: boolean; children: ReactNode; id?: string }) => {
  const anim = useBoldness();
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div key="info" id={id} data-info-panel className="hint-told" initial={anim ? { height: 0 } : false} animate={{ height: 'auto' }} exit={anim ? { height: 0 } : { opacity: 0, transition: { duration: 0 } }} transition={{ duration: 0.18, ease: 'easeOut' }}>
          <div>{typeof children === 'string' ? copyText(children) : children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/** 几档里挑一个的设置：把每一档是什么意思列出来（以前只写当前这一档，想比一比得挨个点过去） */
export const InfoOptions = ({ lead, items, tail }: { lead?: ReactNode; items: ReadonlyArray<readonly [string, ReactNode]>; tail?: ReactNode }) => (
  <>
    {lead && <p>{lead}</p>}
    <dl>{items.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
    {tail && <p>{tail}</p>}
  </>
);
