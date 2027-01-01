/**
 * 软件简介：这个软件能做什么，四页，左右划（第 48 批 c，作者定：替掉原来的七条快速上手）。
 * 第一次打开时是建档里的一步，以后在设置最底下能再看。翻页用浏览器自己的横向吸附，手势和惯性都是系统的。
 */
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { copyTable, copyText } from '@/i18n/core';
import type { AttributeNames } from '@/types';
import { useBoldness } from '@/utils/boldness';
import { IntroArt, type IntroLook } from './IntroArt';
import './intro.css';

export const INTRO: ReadonlyArray<{ title: string; text: string }> = copyTable([
  { title: '做过的事，都算数', text: '写一句今天做了什么，点数就落到你的五项属性上。攒够了会升级，技能和成就也跟着解锁。' },
  { title: '要做的事，一件件勾掉', text: '每天的习惯、要拆成几步的大事、想了很久的愿望，都放在一起。做完当场加点。' },
  { title: '身边的人，和影时间', text: '每个重要的人都是一张塔罗，一起做的事会让羁绊变深。影时间里暗影会出现，平时攒的点数就是战力。' },
  { title: '底部栏中间，是你的助手', text: '用大白话就能记账、加任务、写记录。它记得你手头的事，聊天原文只存在这台设备上，不跟着云同步。' },
]);

export const IntroPages = ({ look, names, at, onAt }: { look: IntroLook; names: AttributeNames; at: number; onAt: (i: number) => void }) => {
  const row = useRef<HTMLDivElement>(null), anim = useBoldness(), seen = useRef(at);
  // 点「下一页」和圆点：滚过去；自己划过去的不用再滚
  useEffect(() => {
    const el = row.current;
    if (!el || seen.current === at) return;
    seen.current = at;
    el.scrollTo({ left: el.clientWidth * at, behavior: anim ? 'smooth' : 'auto' });
  }, [at, anim]);
  const settle = () => { const el = row.current; if (!el || !el.clientWidth) return; const i = Math.round(el.scrollLeft / el.clientWidth); if (Math.abs(el.scrollLeft - i * el.clientWidth) < 3 && i !== seen.current) { seen.current = i; onAt(i); } };
  const key = (e: KeyboardEvent) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, i = at + d; if (d && i >= 0 && i < INTRO.length) { e.preventDefault(); onAt(i); } };
  return (
    <div className="ip" data-look={look}>
      <div ref={row} className="ip-row" tabIndex={0} role="group" aria-roledescription="轮播" aria-label="软件简介" onScroll={settle} onKeyDown={key}>
        {INTRO.map((p, i) => (
          <article key={p.title} className="ip-page" aria-hidden={i !== at || undefined} data-on={i === at || undefined}>
            <IntroArt n={i} look={look} names={names} />
            <h3>{copyText(p.title)}</h3><p>{copyText(p.text)}</p>
          </article>
        ))}
      </div>
      <div className="ip-dots">{INTRO.map((p, i) => <button key={p.title} type="button" aria-label={`第 ${i + 1} 页`} aria-current={i === at || undefined} onClick={() => onAt(i)}><i /></button>)}</div>
    </div>
  );
};
