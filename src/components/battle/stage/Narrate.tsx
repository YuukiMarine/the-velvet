/**
 * 战斗里的一句句话：装在三作的对白框里。整句先占好位置，字一个个显出来，框不会跟着抖。
 * 点一下补全，再点下一句；放着不管，说完 4.2 秒自己往下走。
 */
import { useEffect, useRef, useState } from 'react';
import { TalkBox } from '@/components/talk/Talk';
import { playSound } from '@/utils/feedback';

const PACE = 22, REST = 4200;

export const Narrate = ({ lines, index, onAdvance }: { lines: string[]; index: number; onAdvance: () => void }) => {
  const raw = lines[index] ?? '', m = raw.match(/^(.{1,12}?)：(.+)$/s);
  const name = m?.[1], text = m?.[2] ?? raw, [shown, setShown] = useState(0), done = shown >= text.length;
  useEffect(() => setShown(0), [index, text]);
  useEffect(() => {
    if (done) return;
    const h = setInterval(() => setShown(s => Math.min(text.length, s + 1)), PACE);
    return () => clearInterval(h);
  }, [text, done]);
  // 回调走 ref：它每次父级重渲染都换新的，放进依赖里计时会一直从头来
  const next = useRef(onAdvance);
  next.current = onAdvance;
  useEffect(() => {
    if (!done) return;
    const h = setTimeout(() => next.current(), REST);
    return () => clearTimeout(h);
  }, [index, done]);
  const tap = () => { if (!done) { setShown(text.length); return; } playSound('/dd.mp3', 0.45); onAdvance(); };
  return (
    <button type="button" className="bt-line" onClick={tap} aria-label={`${raw}（${index + 1}/${lines.length}）`}>
      <TalkBox key={index} side="them" name={name} last live={!done} fresh={index === 0}><span>{text.slice(0, shown)}<span aria-hidden className="bt-rest">{text.slice(shown)}</span></span></TalkBox>
    </button>
  );
};
