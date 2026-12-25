/**
 * 「提醒能不能准时到」（第 38 批 ii 重做，只有安卓有）：先说结论，还差的只给一个按钮，做完一步再说下一步；
 * 底下是两种在后台留下来的办法——后台存活（不挂通知）和常驻通知栏，开哪个都行。
 * 用的是设置页那套件（pages/settings/kit），外头那张卡片由通知提醒那一区给。
 * 测试钩子：data-testid=reminder-card、data-gate + data-ok、data-setting-row（deliveryCheck / watch / resident）、两个开关的 aria-label。
 */
import type { ReactNode } from 'react';
import { Btn, Row, Say, Toggle } from '@/pages/settings/kit';
import { Mark } from '@/ui/Mark';
import { byClause } from '@/ui/byClause';
import { residentLine, watchLine, watchStuck } from '@/utils/nativeResident';
import { copyTable, copyText } from '@/i18n/core';
import StepsSheet from './StepsSheet';
import type { Reminders } from './useReminders';
import './reminders.css';

const TEST: Record<Reminders['test'], { text?: string; link?: string }> = copyTable({
  idle: { link: '一分钟后发一条试试' },
  armed: { text: '排好了。现在锁屏，或者把 App 划掉，一分钟后看通知' },
  fired: { text: '发过了。没看到的话，就是系统在拦', link: '再试一次' },
  failed: { text: '没排上，先把通知打开', link: '再试一次' },
});

/** 一个开关 + 现在怎么样；句尾那个能按的接在字后面 */
const Line = ({ id, label, text, tone, on, onChange, children }: { id: string; label: string; text: string; tone: 'plain' | 'good' | 'bad'; on: boolean; onChange: (on: boolean) => Promise<void>; children?: ReactNode }) => (
  <Row id={id} label={label} desc={<span className="rm-say" data-tone={tone}>{byClause(text)}{children}</span>} control={<Toggle checked={on} onChange={(v) => void onChange(v)} aria-label={label} />} />
);

export default function ReminderCard({ r }: { r: Reminders }) {
  const { st, verdict: v } = r;
  if (!st) return null;
  const autostart = r.gates.find((g) => g.id === 'autostart'), res = residentLine(st), test = TEST[r.test];
  // 开着却没在跑：先说这个
  const refused = r.slip === 'refused', gate = refused && !st.batteryUnrestricted;
  return (
    <div className="rm-card" data-testid="reminder-card" data-tone={v?.tone}>
      {v && (
        <Row id="deliveryCheck">
          <div className="cg-stack">
            <div className="rm-head" data-tone={v.tone}>
              <i aria-hidden><Mark name={v.tone === 'ok' ? 'tick' : 'bell'} size={v.tone === 'ok' ? 20 : 26} /></i>
              <span><b role="heading" aria-level={3}>{v.title}</b><small>{v.sub}</small></span>
            </div>
            {v.next && <Btn onClick={() => void r.go(v.next!)}>{v.go}</Btn>}
            <div className="rm-gates">
              {r.gates.map((g) => (g.id === 'autostart'
                ? g.ok && <button key={g.id} type="button" data-gate={g.id} data-ok="true" onClick={() => r.setSteps(true)}><Mark name="tick" size={12} />{g.name}</button>
                : g.ok ? <span key={g.id} data-gate={g.id} data-ok="true"><Mark name="tick" size={12} />{g.name}</span>
                  // 正在上头那个按钮里说的不重复；还排在后面的，点它也能直接去
                  : g.id !== v.next && <button key={g.id} type="button" data-gate={g.id} data-ok="false" onClick={() => void r.go(g.id)}><Mark name="warn" size={14} />{g.name}</button>))}
              {!autostart?.ok && v.next !== 'autostart' && (
                <button type="button" className="rm-ask" data-gate="autostart" data-ok="false" onClick={() => r.setSteps(true)}><Mark name="ask" size={15} />{autostart ? `${autostart.name}，怎么开` : '还是收不到？'}</button>
              )}
            </div>
          </div>
        </Row>
      )}
      {st.watch && (
        <Line id="watch" label="后台存活" on={st.watch.on} onChange={r.toggleWatch} {...watchLine(st, r.done)}>
          {/* 每日提醒没开着，上头没有那个按钮 */}
          {!v && watchStuck(st, r.done) && <button type="button" className="cg-link" onClick={() => r.setSteps(true)}>看看怎么放行</button>}
        </Line>
      )}
      <Line id="resident" label="常驻通知栏" on={st.enabled} onChange={r.toggleResident} tone={refused ? 'bad' : 'plain'}
        text={refused ? (gate ? '系统没让它起来：后台还没放行' : '系统没让它起来，过一会儿再开一次') : r.slip === 'revived' ? '刚才被系统停掉了，已经重新拉起' : res.text}>
        {gate && <button type="button" className="cg-link" onClick={() => void r.go('battery')}>去放行</button>}
        {r.slip === 'none' && res.act && <button type="button" className="cg-link" onClick={() => void (res.act!.do === 'back' ? r.toggleResident(true) : r.open('resident'))}>{res.act.label}</button>}
      </Line>
      {v && (
        <Row>
          <div className="cg-stack" aria-live="polite">
            {test.text && <Say>{copyText(test.text)}</Say>}
            {test.link && <Btn tone="soft" small onClick={() => void r.tryOne()}>{copyText(test.link)}</Btn>}
          </div>
        </Row>
      )}
      <StepsSheet r={r} />
    </div>
  );
}
