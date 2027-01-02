/**
 * 首页怎么排：没人排过就照这一页原来的样子（plain，一个元素都不动）；用户自己排过、或者主题包写了 flow.home，就按那份一块块摆。
 * 页头（名字、日期牌）一直在最上面，不算一块。
 */
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { useFlow } from '@/flow';
import type { HomeBlock } from '@/themepack/contract';
import { useUiChannel } from '@/ui/useUiChannel';
import { FlowCard } from './FlowCard';
import { LineBox } from './LineBox';
import { NextOne } from './NextOne';
import { RoutineBlock } from './RoutineBlock';
import './flow.css';

/** start = 上手四件事，hints = 手机记到的步数问一句要不要记：不是用户能排的块，跟在第一块「要做的事」前后 */
export type HomeParts = Record<'year' | 'greet' | 'today' | 'rites' | 'growth' | 'start' | 'hints', ReactNode>;
const DOING = new Set<string>(['today', 'next', 'routine', 'line']);

export const HomeStack = ({ parts, plain }: { parts: HomeParts; plain: ReactNode }) => {
  const { home, cards } = useFlow(), channel = useUiChannel();
  if (!home) return <>{plain}</>;
  const gap = channel === 'p3' || channel === 'p5' ? 'mt-7' : 'mt-2';
  const draw = (id: string): ReactNode => {
    if (id.startsWith('card.')) { const card = cards.find((c) => c.id === id.slice(5)); return card && <FlowCard card={card} className={gap} />; }
    switch (id as HomeBlock) {
      case 'next': return <NextOne className={gap} />;
      case 'line': return <LineBox className={gap} />;
      case 'routine': return <RoutineBlock className={gap} />;
      case 'year': case 'greet': case 'today': case 'rites': case 'growth': return parts[id as keyof HomeParts];
      default: return null;
    }
  };
  const at = home.findIndex((x) => DOING.has(x));
  return (
    <>
      {at < 0 && <>{parts.start}{parts.hints}</>}
      {home.map((id, i) => <Fragment key={id}>{i === at && parts.start}{draw(id)}{i === at && parts.hints}</Fragment>)}
    </>
  );
};
/** 这一页要不要某一块（问候放在页头里的那几套用） */
export const useHomeHas = (id: HomeBlock): boolean => { const { home } = useFlow(); return !home || home.includes(id); };
