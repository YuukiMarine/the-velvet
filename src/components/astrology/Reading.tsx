/** 解读里共用的几块：正文、牌本来的意思、一张小牌配几行字、没接上 AI 的提示 */
import type { ReactNode } from 'react';
import DOMPurify from 'dompurify';
import { LkHint } from '@/components/ledger/ui/parts';
import type { TarotCardData } from '@/constants/tarot';
import { openSettingsAt } from '@/pages/settings/nav';
import type { TarotOrientation } from '@/types';
import { byClause } from '@/ui/byClause';
import { renderMarkdown } from '@/utils/markdown';
import { TarotCardSVG } from './TarotCardSVG';
import { useUnit } from './useUnit';
import { meaningOf } from '@/constants/tarot';

/** AI 写的那一段（带简单排版） */
export const Prose = ({ text }: { text: string }) => <div className="ar-in ar-prose" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(renderMarkdown(text)) }} />;

/** 这张牌本来的意思：关键词、牌意、写给客人的一段话。都是写好的文字，和 AI 的解读分开。head = 好几张排在一起时先报是哪张 */
export const Meaning = ({ card, orientation, head }: { card: TarotCardData; orientation: TarotOrientation; head?: ReactNode }) => {
  const m = meaningOf(card, orientation);
  return (
    <div className="ar-in">
      {head && <p className="ar-head">{head}</p>}
      <p className="ar-keys">{m.keywords.map((k) => <b key={k}>{k}</b>)}</p>
      <p>{m.meaning}</p>
      <p className="ar-you">{m.reflection}</p>
    </div>
  );
};

/** 左边一张小牌，右边几行字 */
export const CardNote = ({ card, orientation, children }: { card: TarotCardData; orientation: TarotOrientation; children: ReactNode }) => {
  const u = useUnit();
  return <div className="ar-in ar-past"><span className="ar-mini"><TarotCardSVG card={card} orientation={orientation} width={Math.round(96 * u)} staticCard showOrientationTag={false} /></span><div>{children}</div></div>;
};

/** 没接上 AI：说一句会怎样，给一个直达的门 */
export const NoKey = ({ children }: { children: ReactNode }) => (
  <LkHint tone="info" icon="bulb"><span className="ar-nokey"><span>{byClause(children)}</span><button type="button" onClick={() => openSettingsAt('ai')}>去配置</button></span></LkHint>
);
