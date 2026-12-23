/**
 * 「提醒能不能准时到」（第 38 批 ii 重做，只有安卓有）：先说结论，还差的只给一个按钮，做完一步再说下一步；
 * 底下是两种在后台留下来的办法——后台存活（不挂通知）和常驻通知栏，开哪个都行。
 *
 * 这里是卡片里头的东西；外头那层由新旧两版设置页各自套。颜色和形状走 .lk 那张按皮肤换的变量表。
 * 测试钩子：data-testid=reminder-card、data-gate + data-ok、data-setting-row（deliveryCheck / watch / resident）、两个开关的 aria-label。
 */
import type { ReactNode } from 'react';
import { Toggle } from '@/components/Toggle';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBtn, cx } from '@/components/ledger/ui/parts';
import { residentLine, watchLine, watchStuck } from '@/utils/nativeResident';
import StepsSheet from './StepsSheet';
import type { Reminders } from './useReminders';
import './reminders.css';

const TEST: Record<Reminders['test'], { text?: string; link?: string }> = {
  idle: { link: '一分钟后发一条试试' },
  armed: { text: '排好了。现在锁屏，或者把 App 划掉，一分钟后看通知' },
  fired: { text: '发过了。没看到的话，就是系统在拦', link: '再试一次' },
  failed: { text: '没排上，先把通知打开', link: '再试一次' },
};

/** flash = 设置里搜到了哪一行：亮一下 */
export default function ReminderCard({ r, flash }: { r: Reminders; flash?: string | null }) {
  const { st, verdict: v } = r;
  if (!st) return null;
  const autostart = r.gates.find(g => g.id === 'autostart');
  const res = residentLine(st), test = TEST[r.test];
  // 开着却没在跑：先说这个
  const refused = r.slip === 'refused', gate = refused && !st.batteryUnrestricted;
  return (
    <div className="lk rm" data-testid="reminder-card" data-tone={v?.tone}>
      {v && (
        <div className={cx('rm-top', flash === 'deliveryCheck' && 'rm-flash')} data-setting-row="deliveryCheck">
          <div className="rm-head">
            <span className={cx('rm-mk lk-s', v.tone)} aria-hidden><LkIcon name={v.tone === 'ok' ? 'check' : 'bell'} size={24} sw={v.tone === 'ok' ? 3 : 2.2} /></span>
            <span className="tx"><b role="heading" aria-level={3}>{v.title}</b><i>{v.sub}</i></span>
          </div>
          {v.next && <LkBtn tone="pri" onClick={() => void r.go(v.next!)}>{v.go}</LkBtn>}
          <div className="rm-gates">
            {r.gates.map(g => (
              g.id === 'autostart'
                ? g.ok && <button key={g.id} type="button" className="ok" data-gate={g.id} data-ok="true" onClick={() => r.setSteps(true)}><LkIcon name="check" size={14} sw={3} />{g.name}</button>
                : g.ok ? <span key={g.id} className="ok" data-gate={g.id} data-ok="true"><LkIcon name="check" size={14} sw={3} />{g.name}</span>
                  // 正在上头那个按钮里说的不重复；还排在后面的，点它也能直接去
                  : g.id !== v.next && <button key={g.id} type="button" className="no" data-gate={g.id} data-ok="false" onClick={() => void r.go(g.id)}><LkIcon name="alert" size={14} sw={2.4} />{g.name}</button>
            ))}
            {!autostart?.ok && v.next !== 'autostart' && (
              <button type="button" className="ask" data-gate="autostart" data-ok="false" onClick={() => r.setSteps(true)}>
                <LkIcon name="help" size={15} sw={2.2} />{autostart ? `${autostart.name}，怎么开` : '还是收不到？'}
              </button>
            )}
          </div>
        </div>
      )}
      {st.watch && (
        <Line id="watch" label="后台存活" flash={flash} on={st.watch.on} onChange={r.toggleWatch} {...watchLine(st, r.done)}>
          {/* 每日提醒没开着，上头没有那个按钮 */}
          {!v && watchStuck(st, r.done) && <button type="button" onClick={() => r.setSteps(true)}>看看怎么放行</button>}
        </Line>
      )}
      <Line id="resident" label="常驻通知栏" flash={flash} on={st.enabled} onChange={r.toggleResident}
        tone={refused ? 'bad' : 'plain'}
        text={refused ? (gate ? '系统没让它起来：后台还没放行' : '系统没让它起来，过一会儿再开一次') : r.slip === 'revived' ? '刚才被系统停掉了，已经重新拉起' : res.text}>
        {gate && <button type="button" onClick={() => void r.go('battery')}>去放行</button>}
        {r.slip === 'none' && res.act && (
          <button type="button" onClick={() => void (res.act!.do === 'back' ? r.toggleResident(true) : r.open('resident'))}>{res.act.label}</button>
        )}
      </Line>
      {v && (
        <p className="rm-test" aria-live="polite">
          {test.text && <span>{test.text}</span>}
          {test.link && <button type="button" className="lk-link" onClick={() => void r.tryOne()}>{test.link}</button>}
        </p>
      )}
      <StepsSheet r={r} />
    </div>
  );
}

function Line({ id, label, text, tone, on, onChange, flash, children }: {
  id: string; label: string; text: string; tone: 'plain' | 'good' | 'bad'; on: boolean; onChange: (on: boolean) => Promise<void>; flash?: string | null; children?: ReactNode;
}) {
  return (
    <div className={cx('rm-line', flash === id && 'rm-flash')} data-setting-row={id}>
      <span className="grow"><b>{label}</b><i className={tone}>{text}{children}</i></span>
      <Toggle checked={on} onChange={v => void onChange(v)} aria-label={label} />
    </div>
  );
}
