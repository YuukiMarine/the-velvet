/**
 * 会议纪要：第几周、几个人做到了、做到的人、本周称号、下周目标、缺席。
 *   蓝 —— P3R 点开的那封 MAIL：黑屏白框，标题落在白条上；黄 —— P4R 的深灰状态板；红 —— P5R 的 PROGRESS：两块灰板叠着，右上角扎一把刀
 */
import { useId, useState } from 'react';
import { Dagger } from '@/components/hero/Dagger';
import { Ransom } from '@/components/p5r/Ransom';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import type { Org, OrgMinutesSnapshot } from '@/types';
import { Mark } from '@/ui/Mark';
import { RESULT_LABEL, shiftDayKey } from '@/utils/orgLogic';
import { useSkin } from './base/Base';
import { md, orgWeekNo } from './feed';
import './board.css';

export const Minutes = ({ org, minutes: s, blocked, fold = false }: { org: Pick<Org, 'createdAt' | 'tz'>; minutes: OrgMinutesSnapshot; blocked: Set<string>; /** 先收着，点标题才展开 */ fold?: boolean }) => {
  const skin = useSkin(), id = useId(), [open, setOpen] = useState(!fold);
  const seen = <T extends { userId: string }>(list: T[]) => list.filter((x) => !blocked.has(x.userId));
  const done = seen(s.done), goals = seen(s.goals), titles = seen(s.titles), absent = seen(s.absent), n = orgWeekNo(org, s.week), { rate } = s;
  const head = (
    <>
      <b>{n >= 1 ? copyFill('第 {0} 周 会议纪要', n) : '会议纪要'}</b>
      <small>{md(s.week)} – {md(shiftDayKey(s.week, 6))}</small><small>出席 {s.goals.length} / {s.goals.length + s.absent.length}</small>
    </>
  );
  return (
    <section className={`oq oq-${skin}`} data-open={open || undefined}>
      <span aria-hidden className="oq-word">{skin === 'p5' ? <Ransom text={t('org.word.minutes')} seed="org-min" even /> : t('org.word.minutes')}</span>
      {skin === 'p5' && open && <Dagger className="oq-knife" halo={10} />}
      <h3>{fold ? <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>{head}<i aria-hidden /></button> : head}</h3>
      {open && (
        <div id={id}>
          <p className="oq-sum" style={{ '--p': rate.total ? rate.done / rate.total : 0 } as React.CSSProperties}>
            {rate.total ? <><span><b>{rate.done}</b> / {rate.total}</span> 人做到了<i aria-hidden /></> : '这周还没人立过目标'}
          </p>
          {done.length > 0 && <p className="oq-done"><Mark name="tick" size={13} />{copyText(RESULT_LABEL.done)}：{done.map((d) => d.codename).join('、')}</p>}
          {titles.length > 0 && <><h4>本周称号</h4><ul className="oq-won">{titles.map((x) => <li key={x.userId + x.title}><b>{x.codename}</b>{x.title}</li>)}</ul></>}
          <h4>下周目标</h4>
          {goals.length ? <ul className="oq-goal">{goals.map((g) => <li key={g.userId}><b>{g.codename}</b><span>「{g.goal}」</span></li>)}</ul> : <p>这次会上没人写</p>}
          {absent.length > 0 && <p className="oq-off">缺席：{absent.map((a) => a.codename).join('、')}</p>}
        </div>
      )}
    </section>
  );
};
