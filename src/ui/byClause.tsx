import type { ReactNode } from 'react';
import { emOf } from '@/components/cheer/fit';

/** 按标点一截一截地排：折行先从逗号、句号那儿断，不把词拆成两半，也不会只剩一个字掉到下一行。most = 一行放得下几个字，有一截比它长就原样排 */
export const byClause = (x: ReactNode, most = Infinity): ReactNode => {
  if (typeof x !== 'string' || !/[，。；：]./.test(x)) return x;
  const parts = x.match(/[^，。；：]+[，。；：]?/g)!;
  return parts.some((s) => emOf(s) > most) ? x : parts.map((s, i) => <span key={i} className="inline-block">{s}</span>);
};
