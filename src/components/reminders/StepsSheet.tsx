/**
 * 「自启动怎么开」（第 38 批 ii）：按这台手机的牌子给两三步，照着做；开没开好系统不告诉 App，做完自己点一下「我设好了」。
 */
import { useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { SheetActions } from '@/ui/dialog/parts';
import { vendorGuide, type StepDraw } from '@/utils/nativeResident';
import type { Reminders } from './useReminders';
import './reminders.css';

/** 要拨的那个长什么样：开关 / 几选一 / 最近任务里的锁 */
const Draw = ({ kind }: { kind: StepDraw }) => (
  <span className="rm-draw" aria-hidden data-kind={kind}>
    {kind !== 'lock' ? <><u /><u data-on={kind === 'switch' || undefined} /><u data-on={kind === 'radio' || undefined} /></> : (
      <><u /><u data-on><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><rect x="5" y="11" width="14" height="9" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg></u></>
    )}
  </span>
);

export default function StepsSheet({ r }: { r: Reminders }) {
  const g = vendorGuide(r.st?.brand ?? '');
  const ask = r.gates.some((x) => x.id === 'autostart'), marked = r.done !== null && ask;
  /** 去过系统设置了：回来该点的是「我设好了」 */
  const [been, setBeen] = useState(false);
  const close = () => { r.setSteps(false); setBeen(false); };
  const go = () => { setBeen(true); void r.open('autostart'); }, mark = (ok: boolean) => { r.markDone(ok); setBeen(false); };
  const turn = been && ask && !marked;
  return (
    <SheetModal isOpen={r.steps} onClose={close} title={g.title} tight titleSide={g.vendor ? <span className="vs-note">{g.vendor}</span> : undefined}
      footer={turn
        ? <SheetActions cancel="再去看看" onCancel={go} ok="我设好了" onOk={() => mark(true)} />
        : <SheetActions cancel={!ask ? '知道了' : marked ? '其实没设好' : '我设好了'} onCancel={() => (!ask ? close() : mark(!marked))} ok="去打开" onOk={go} />}
    >
      <div data-testid="reminder-steps">
        <ol className="rm-steps">{g.steps.map((s, i) => <li key={s.text}><Draw kind={s.draw} /><i aria-hidden>{i + 1}</i><b>{s.text}</b></li>)}</ol>
        <p className="vf-h rm-note">叫法可能有点出入；有的手机只能跳到应用详情，从那里找</p>
      </div>
    </SheetModal>
  );
}
