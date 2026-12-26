/**
 * 终局 · 记录牌（PRD_FINAL_BOSS §5.3）：一轮最多六张，摊在台前；点一张，它转着飞出去钉进伪神身上。
 * 牌位不挪：打掉的那张空着，剩下的还在原地。校直模式下不飞，直接消失。
 */
import { useRef, useState, type CSSProperties, type RefObject } from 'react';
import type { FinaleCard } from '@/utils/finaleRecords';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { Mark } from '@/ui/Mark';

/** 飞过去要多久 */
export const FLIGHT = 320;

export const Records = ({ cards, gone, still, target, onHit }: {
  cards: FinaleCard[];
  /** 打掉了没有 */
  gone: (id: string) => boolean;
  still: boolean;
  /** 往哪儿飞 */
  target: RefObject<HTMLElement | null>;
  onHit: (card: FinaleCard) => void;
}) => {
  const [flying, setFlying] = useState<string[]>([]), busy = useRef(new Set<string>());
  const hit = (card: FinaleCard, el: HTMLElement) => {
    if (busy.current.has(card.id) || gone(card.id)) return;
    busy.current.add(card.id);
    const to = target.current?.getBoundingClientRect(), from = el.getBoundingClientRect();
    if (!still && to && typeof el.animate === 'function') {
      const dx = to.left + to.width / 2 - from.left - from.width / 2, dy = to.top + to.height * 0.42 - from.top - from.height / 2, spin = dx > 0 ? 400 : -400;
      setFlying((l) => [...l, card.id]);
      const run = el.animate(
        [{ transform: 'none' }, { transform: 'translate(0, 14px) scale(1.06)', offset: 0.22 }, { transform: `translate(${dx}px, ${dy}px) rotate(${spin}deg) scale(.24)`, opacity: 1 }],
        { duration: FLIGHT, easing: 'cubic-bezier(.5, 0, .9, .6)', fill: 'forwards' },
      );
      run.onfinish = () => setFlying((l) => l.filter((x) => x !== card.id));
    }
    onHit(card);
  };
  return (
    <ul className="fr">
      {cards.map((c, i) => (
        <li key={c.id} style={{ '--i': i, '--r': `${[-2.4, 0.8, 2, 1.6, -1.2, -2.2][i % 6]}deg`, '--c': `var(--at-${c.attr ?? 'dexterity'})`, '--cd': `var(--at-${c.attr ?? 'dexterity'}-d)`, '--ct': `var(--at-${c.attr ?? 'dexterity'}-t)` } as CSSProperties}>
          <svg aria-hidden className="fr-star" viewBox="-12 -12 24 24"><path d="M0-12 2.600-2.600 12 0 2.600 2.600 0 12-2.600 2.600-12 0-2.600-2.600Z" /></svg>
          {(!gone(c.id) || flying.includes(c.id)) && (
            <button type="button" className="fr-c" onClick={(e) => hit(c, e.currentTarget)}>
              <span className="fr-in">
                {c.attr && <i aria-hidden><P5AttrGlyph id={c.attr} size={62} color="currentColor" /></i>}
                <small>{c.dateKey}{c.important && <> <Mark inline name="star" /></>}</small>
                <b>{c.text}</b>
              </span>
            </button>
          )}
        </li>
      ))}
    </ul>
  );
};
