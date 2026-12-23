/**
 * 生成时底下那两行小字：看它在想什么（思维链和正文都进来）。
 * 觉醒全屏放在底部居中（overlay），显形仪式放在对白框里（inline）。颜色跟着外面的字走，见 stream-preview.css。
 *
 * 整列滚动，不是每段文字各自淡入淡出：
 *   原来每段一个 key 走 AnimatePresence，流式每 180ms 就换一段，旧的还没退完新的就得排队，看着就是「底下那行字不动了」；
 *   后来改成常驻一段、每 200ms 全量换一次，又变成逐字在抖。
 *   现在把文本切成定宽行，**攒够一整行才推进一次**，整列往上走一行（只动 transform），最上面那行同时淡掉。
 * 组件自己持有 state，父组件用 ref.setText() 喂，不会带着整屏一起重渲染。
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { useBoldness } from '@/utils/boldness';
import './stream-preview.css';

export interface StreamPreviewHandle { setText: (t: string) => void }

/** 每行字数：等宽小字在手机宽度上大约放得下这么多 */
const LINE_LEN = 24;
/** 同时挂在 DOM 里的行数（看得见两行，加一行在上面等着退场） */
const KEEP = 3;

/** 把清洗后的长串切成定宽行；**只回完整的行**，半行不出场 */
const toLines = (cleaned: string): string[] => {
  const out: string[] = [];
  for (let i = 0; i + LINE_LEN <= cleaned.length; i += LINE_LEN) out.push(cleaned.slice(i, i + LINE_LEN));
  return out;
};
/** 去掉 JSON 的括号引号、字段名、多余标点 */
const clean = (raw: string): string => raw
  .replace(/[{}[\]"]+/g, ' ')
  .replace(/[,:]+/g, ' · ')
  .replace(/\s+/g, ' ')
  .replace(/\b(name|description|skills|type|power|spCost|level|stratumName|stratumDescription|invertedAttributes|responseLines|weakAttribute|flawKey|flawTitle|verdict|knowledge|guts|dexterity|kindness|charm)\b/gi, '')
  .trim();

export const StreamPreview = forwardRef<StreamPreviewHandle, { initial?: () => string; variant?: 'overlay' | 'inline' }>(({ initial, variant = 'overlay' }, ref) => {
  const bold = useBoldness();
  const [lines, setLines] = useState<string[]>([]);
  /** 刚进新行：这一帧先把整列压低一行，下一帧回到 0，就是「往上滚一行」 */
  const [rolling, setRolling] = useState(false);
  const count = useRef(0), pending = useRef<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null), roll = useRef<ReturnType<typeof setTimeout> | null>(null);

  const commit = (raw: string) => {
    const all = toLines(clean(raw));
    if (all.length === count.current) return;   // 还没凑满新的一行，不动
    count.current = all.length;
    pending.current = all.slice(-KEEP);
    if (timer.current) return;                  // 去抖：一次滚一行，别追着 chunk 跑
    timer.current = setTimeout(() => {
      timer.current = null;
      setLines(pending.current);
      if (!bold) return;                        // 减弱动画：不滚，直接换
      setRolling(true);
      if (roll.current) clearTimeout(roll.current);
      roll.current = setTimeout(() => setRolling(false), 16);
    }, 90);
  };
  useImperativeHandle(ref, () => ({ setText: commit }), []);

  // 挂上来时补上「在我出生之前就已经流下来的那段」：慢机器上从开始生成到这里挂好，够漏掉开头好几段，
  // 而喂给还是 null 的 ref 是彻底静默的
  useEffect(() => {
    const seed = initial?.();
    if (seed) commit(seed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); if (roll.current) clearTimeout(roll.current); }, []);

  return (
    <div className={`sp sp-${variant}`} aria-hidden>
      <div className="sp-col" data-roll={rolling || undefined}>
        {lines.map((t, i) => { const up = lines.length - 1 - i; return <span key={count.current - up} data-up={up} data-soft={bold || undefined}>{t}</span>; })}
      </div>
    </div>
  );
});
StreamPreview.displayName = 'StreamPreview';

/** 文本从 props 进（后台任务的 shown），里面仍走 setText 的去抖滚动 */
export const LiveStreamPreview = ({ text, variant = 'inline' }: { text: string; variant?: 'overlay' | 'inline' }) => {
  const ref = useRef<StreamPreviewHandle>(null), latest = useRef(text);
  latest.current = text;
  useEffect(() => { ref.current?.setText(text); }, [text]);
  return <StreamPreview ref={ref} variant={variant} initial={() => latest.current} />;
};
