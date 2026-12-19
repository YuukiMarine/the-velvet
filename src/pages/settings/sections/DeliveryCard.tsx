/**
 * 「送达保障」卡（第 38 批 h，只有安卓）：常驻模式开关 + 送达体检 + 一分钟后的测试提醒。
 * 状态与动作在 useDeliveryCheck（旧版设置页共用）；这里只管三频道 + 中性的长相。
 * 测试钩子：data-testid=delivery-card、data-delivery-item=<id> + data-ok、开关 aria-label「常驻模式」。
 */
import type { CSSProperties } from 'react';
import { DELIVERY_COPY, useDeliveryCheck } from '@/components/useDeliveryCheck';
import type { DeliveryItem, SystemSettingsPage } from '@/utils/nativeResident';
import { P3R, slantClip } from '@/components/p3r/kit';
import { P5R, P5_TITLE_FONT } from '@/components/p5r/kit';
import { Card, Row, Divider, Toggle, Btn, Note, Glyph, useSettingsSkin, skinTokens, type SettingsSkin } from '../kit';

/** 体检行左边的记号：过了 / 没过 / 查不到 */
const markStyle = (skin: SettingsSkin, ok: boolean | null): CSSProperties => {
  if (skin === 'p3') {
    return { clipPath: slantClip(4), ...(ok === true ? { background: P3R.blue, color: '#fff' } : ok === false ? { background: P3R.magenta, color: '#fff' } : { background: P3R.cyanFaint, color: P3R.ink }) };
  }
  if (skin === 'p4') {
    return ok === true
      ? { borderRadius: 8, background: '#131313', color: 'var(--ui-bg, #ffd900)' }
      : { borderRadius: 8, boxShadow: '0 0 0 2px #131313', color: '#131313', background: ok === false ? 'var(--p4-orange, #f9a11b)' : 'var(--ui-paper, #fff6d0)' };
  }
  if (skin === 'p5') {
    return ok === true ? { background: P5R.ink, color: P5R.white } : ok === false ? { background: P5R.red, color: P5R.white } : { background: P5R.paperDim, color: P5R.ink, boxShadow: `0 0 0 2px ${P5R.ink}` };
  }
  return { borderRadius: 999, ...(ok === true ? { background: 'rgba(22,163,74,0.14)', color: '#16a34a' } : ok === false ? { background: 'rgba(220,38,38,0.12)', color: '#dc2626' } : { background: 'rgba(107,122,153,0.16)', color: 'var(--ui-muted, #6b7280)' }) };
};

const CheckLine = ({ item, onOpen }: { item: DeliveryItem; onOpen: (page: SystemSettingsPage) => void }) => {
  const skin = useSettingsSkin();
  const t = skinTokens(skin);
  const bad = item.ok === false;
  return (
    <div className="py-2" data-delivery-item={item.id} data-ok={item.ok === null ? 'unknown' : String(item.ok)}>
      <div className="flex items-start gap-3">
        <span aria-hidden className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center text-[13px] font-black leading-none" style={markStyle(skin, item.ok)}>
          {item.ok === true ? <Glyph name="check" size={14} /> : item.ok === false ? '!' : '?'}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] font-black leading-tight" style={{ color: t.ink, fontFamily: skin === 'p5' ? P5_TITLE_FONT : undefined }}>{item.label}</span>
          {/* 没过的那行说明用正文色（记号和按钮已经是警示色了；各频道的警示色当小字读不清） */}
          <span className="mt-0.5 block text-[12px] font-semibold leading-snug" style={{ color: bad ? t.ink : t.sub, opacity: skin === 'p4' && !bad ? 0.68 : 1 }}>{item.status}</span>
        </span>
        {item.action && (
          <span className="shrink-0">
            <Btn small tone={bad ? 'danger' : 'soft'} onClick={() => onOpen(item.action!.page)} ariaLabel={`${item.label}：${item.action.label}`}>{item.action.label}</Btn>
          </span>
        )}
      </div>
      {/* 厂商的几步指引：占满整行（挤在按钮左边那一窄条里会折成一列字） */}
      {item.steps && (
        <div className="mt-1.5 pl-9 text-[12px] font-semibold leading-snug" style={{ color: t.sub, opacity: skin === 'p4' ? 0.78 : 1 }} data-delivery-steps>
          <span className="block">{item.vendor ? `${item.vendor}上大致是这样（系统版本不同，叫法会有出入）：` : '各家系统叫法不同，大致是这样：'}</span>
          {item.steps.map((s, i) => (
            <span key={i} className="mt-1 flex gap-1.5"><span className="shrink-0 tabular-nums">{i + 1}.</span><span>{s}</span></span>
          ))}
        </div>
      )}
    </div>
  );
};

/** remindersOn：每日提醒总开关。关着时只有「常驻还开着」才显示这张卡（好让人能把它关掉） */
export const DeliveryCard = ({ index, remindersOn }: { index: number; remindersOn: boolean }) => {
  const d = useDeliveryCheck();
  const skin = useSettingsSkin();
  const t = skinTokens(skin);
  if (!d.supported || !d.state) return null;
  if (!remindersOn && !d.state.enabled) return null;
  return (
    <Card title={DELIVERY_COPY.title} meta={d.problems ? `${d.problems} 项待放行` : '查得到的都已放行'} index={index}>
      <div data-testid="delivery-card">
        <p className="mb-1 text-[12px] font-semibold leading-snug" style={{ color: t.sub, opacity: skin === 'p4' ? 0.72 : 1 }}>{DELIVERY_COPY.lead}</p>
        <Row id="residentMode" glyph="pin" label={DELIVERY_COPY.residentLabel} desc={DELIVERY_COPY.residentDesc}
          control={<Toggle checked={d.state.enabled} onChange={(v) => void d.toggleResident(v)} aria-label={DELIVERY_COPY.residentLabel} />} />
        {d.hiccup === 'revived' && <div className="mb-1.5"><Note>{DELIVERY_COPY.residentRevived}</Note></div>}
        {d.hiccup === 'refused' && <div className="mb-1.5"><Note tone="warn">{DELIVERY_COPY.residentRefused}</Note></div>}
        <Divider />
        <div className="pt-2.5" data-setting-row="deliveryCheck">
          <span className="block text-[12px] font-black" style={{ color: t.ink, fontFamily: skin === 'p5' ? P5_TITLE_FONT : skin === 'p4' ? 'var(--p4-display-font, serif)' : undefined }}>{DELIVERY_COPY.checkTitle}</span>
          {d.items.map(item => <CheckLine key={item.id} item={item} onOpen={(page) => void d.open(page)} />)}
        </div>
        <div className="mt-2 space-y-2.5">
          <Btn tone="soft" className="w-full" onClick={() => void d.armTest()} ariaLabel={DELIVERY_COPY.testLabel}>
            <span className="inline-flex items-center justify-center gap-1.5"><Glyph name={d.test === 'armed' ? 'check' : 'clock'} size={16} />{d.test === 'armed' ? '已排好 · 再排一次' : DELIVERY_COPY.testLabel}</span>
          </Btn>
          {d.test === 'armed' && <Note>{DELIVERY_COPY.testArmed}</Note>}
          {d.test === 'failed' && <Note tone="warn">{DELIVERY_COPY.testFailed}</Note>}
        </div>
      </div>
    </Card>
  );
};
