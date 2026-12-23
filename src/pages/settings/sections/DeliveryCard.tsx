/** 「送达保障」（只有安卓）：常驻模式 + 送达体检 + 一分钟后的测试提醒。状态与动作在 useDeliveryCheck */
import { DELIVERY_COPY, useDeliveryCheck } from '@/components/useDeliveryCheck';
import { Mark } from '@/ui/Mark';
import { copyText } from '@/i18n/core';
import { Btn, Card, LinkValue, Note, Row, Say, Toggle } from '../kit';

/** remindersOn：每日提醒总开关。关着时只有「常驻还开着」才显示这张卡（好让人能把它关掉） */
export const DeliveryCard = ({ index, remindersOn }: { index: number; remindersOn: boolean }) => {
  const d = useDeliveryCheck();
  if (!d.supported || !d.state || (!remindersOn && !d.state.enabled)) return null;
  return (
    <Card title={copyText(DELIVERY_COPY.title)} meta={d.problems ? `${d.problems} 项待放行` : '查得到的都已放行'} index={index}>
      <Row id="residentMode" attrs={{ 'data-testid': 'delivery-card' }} label={copyText(DELIVERY_COPY.residentLabel)} desc={copyText(DELIVERY_COPY.residentDesc)}
        control={<Toggle checked={d.state.enabled} onChange={(v) => void d.toggleResident(v)} aria-label={copyText(DELIVERY_COPY.residentLabel)} />}>
        {d.hiccup !== 'none' && <Note tone={d.hiccup === 'refused' ? 'warn' : 'info'}>{copyText(d.hiccup === 'refused' ? DELIVERY_COPY.residentRefused : DELIVERY_COPY.residentRevived)}</Note>}
      </Row>
      <Row id="deliveryCheck" label={copyText(DELIVERY_COPY.checkTitle)} desc={copyText(DELIVERY_COPY.lead)} />
      {d.items.map((x) => (
        <Row
          key={x.id} label={x.label} desc={x.status} attrs={{ 'data-delivery-item': x.id, 'data-ok': x.ok === null ? 'unknown' : String(x.ok) }}
          control={x.action
            ? <Btn small tone={x.ok === false ? 'primary' : 'soft'} onClick={() => void d.open(x.action!.page)} ariaLabel={`${x.label}：${x.action.label}`}>{x.action.label}</Btn>
            : <LinkValue go={false}>{x.ok === true ? <Mark name="tick" size={16} /> : x.ok === false ? '没放行' : '查不到'}</LinkValue>}
        >
          {/* 厂商的几步指引占满整行：挤在按钮左边那一窄条里会折成一列字 */}
          {x.steps && (
            <div className="cg-word" data-delivery-steps>
              {x.vendor ? `${x.vendor}上大致是这样（系统版本不同，叫法会有出入）：` : '各家系统叫法不同，大致是这样：'}
              <ol className="mt-1 list-decimal space-y-1 pl-5">{x.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
            </div>
          )}
        </Row>
      ))}
      <Row>
        <div className="cg-stack">
          <Btn tone="soft" onClick={() => void d.armTest()}>{d.test === 'armed' ? '已排好 · 再排一次' : copyText(DELIVERY_COPY.testLabel)}</Btn>
          {d.test !== 'idle' && <Note tone={d.test === 'failed' ? 'warn' : 'info'}>{copyText(d.test === 'failed' ? DELIVERY_COPY.testFailed : DELIVERY_COPY.testArmed)}</Note>}
          {d.test === 'idle' && <Say>排好之后把 App 划掉试一次，就知道提醒送不送得到。</Say>}
        </div>
      </Row>
    </Card>
  );
};
