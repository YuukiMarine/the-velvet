/**
 * 通知提醒：每日提醒（总开关 + 今天的轨道）、时段、还会提醒你、送达保障（安卓）、截止日进日历。状态与动作在 useNotificationSettings。
 * 每个时段按游戏里的时间段打英文签（MORNING / AFTER SCHOOL / EVENING…，蓝频道 0 点那一小时是 DARK HOUR）。
 */
import type { CSSProperties } from 'react';
import { useCalendarCapabilities } from '@/utils/nativeCalendar';
import { CONTENT_META, useNotificationSettings } from '@/components/useNotificationSettings';
import { useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import type { NotifContentType, NotifSlot } from '@/types';
import { copyText, copyTable } from '@/i18n/core';
import { Btn, Card, Chip, ChipRow, Glyph, Input, Note, Row, Say, Toggle, type GlyphName } from '../kit';
import { DayTrack, minutesOf } from '../dayTrack';
import { DeliveryCard } from './DeliveryCard';
import { DEFAULT_NOTIF_SLOTS } from '@/store';

const CONTENT_GLYPH: Record<NotifContentType, GlyphName> = {
  tarot: 'cards', todos: 'check', countercurrent: 'wave', summary: 'spark', record: 'pen', together: 'link', quests: 'quest', meeting: 'calendar',
};

const DAY_WORDS = copyTable({
  dark: 'DARK HOUR', midnight: 'MIDNIGHT', late: 'LATE NIGHT', dawn: 'EARLY MORNING', morning: 'MORNING', noon: 'LUNCHTIME', after: 'AFTERNOON', school: 'AFTER SCHOOL', evening: 'EVENING',
});
const timeOfDayTag = (hhmm: string, channel: UIChannel): string => {
  const h = minutesOf(hhmm) / 60;
  return copyText(DAY_WORDS[h < 1 ? (channel === 'p3' ? 'dark' : 'midnight') : h < 5 ? 'late' : h < 7 ? 'dawn' : h < 11 ? 'morning' : h < 13 ? 'noon' : h < 16 ? 'after' : h < 18 ? 'school' : h < 22 ? 'evening' : 'late']);
};

/** 自带的两段没改过名字的，名字跟着主题包走 */
const slotName = (slot: NotifSlot): string => (DEFAULT_NOTIF_SLOTS.some((d) => d.id === slot.id && d.label === slot.label) ? copyText(slot.label) : slot.label);

/** 一个提醒时段：时刻块（底下压着系统的时间选择）+ 时间段签 + 开关，再是名称和内容签 */
const SlotCard = ({ slot, index, onPatch, onToggleContent, onRemove }: { slot: NotifSlot; index: number; onPatch: (patch: Partial<NotifSlot>) => void; onToggleContent: (c: NotifContentType) => void; onRemove: () => void }) => {
  const channel = useUiChannel(), when = timeOfDayTag(slot.time, channel);
  return (
    <div className="cg-slot" data-notif-slot={slot.id} data-off={!slot.enabled || undefined} style={{ '--i': index } as CSSProperties}>
      <i aria-hidden className="cg-bg" />
      <div className="cg-slot-a">
        <label className="cg-time">
          <b data-slot-time>{slot.time}</b><Glyph name="clock" />
          <input type="time" value={slot.time} data-plain="1" aria-label={`「${slotName(slot)}」时间`} onChange={(e) => { if (e.target.value) onPatch({ time: e.target.value }); }}
            onClick={(e) => { try { (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.(); } catch { /* 不支持就让系统自己弹 */ } }} />
        </label>
        <em data-tight={when.split(' ').some((w) => w.length > 8) || undefined}>{when}</em>
        <Toggle checked={slot.enabled} onChange={(v) => onPatch({ enabled: v })} aria-label={`启用「${slotName(slot)}」`} />
      </div>
      <div className="cg-slot-b">
        <Input type="text" value={slotName(slot)} maxLength={12} placeholder="名称" aria-label="时段名称" onChange={(e) => onPatch({ label: e.target.value })} />
        <button type="button" onClick={onRemove} aria-label="删除时段" title="删除时段"><Glyph name="trash" size={19} /></button>
      </div>
      <ChipRow label="提醒内容">{CONTENT_META.map((c) => <Chip key={c.id} on={slot.contents.includes(c.id)} onClick={() => onToggleContent(c.id)} title={copyText(c.hint)} glyph={CONTENT_GLYPH[c.id]}>{copyText(c.label)}</Chip>)}</ChipRow>
    </div>
  );
};

export const NotificationsSection = () => {
  const n = useNotificationSettings(), { settings, updateSettings, enabled, slots } = n;
  const calendar = useCalendarCapabilities().calendar;
  const clock = new Date(), live = slots.filter((s) => s.enabled);
  return (
    <>
      <Card title="每日提醒" index={0}>
        <Row id="notificationsEnabled" label="每日提醒" desc="在你选的时段提醒抽塔罗、没做完的待办、逆流预警等；文案在手机上生成，不经服务器"
          control={<Toggle checked={enabled} onChange={(v) => void n.handleMasterToggle(v)} aria-label="每日提醒总开关" />}>
          {(!n.supported || (enabled && n.perm !== 'granted')) && (n.supported
            ? <Note tone="warn" action={<Btn small tone="soft" onClick={() => void n.requestPermission()}>去授权</Btn>}>通知权限没给，提醒送不到。</Note>
            : <Note>网页版收不到本地通知。可以先在这里配好时段和内容，装上 Android / iOS 客户端后就生效。</Note>)}
        </Row>
        {enabled
          ? (
            <Row id="notifTimeline" label="今天的提醒" desc={live.length ? `${live.length} 个时段开着` : '还没有开着的时段'}>
              <DayTrack ariaLabel={`今天的提醒：${live.map((s) => s.time).join('、') || '没有'}`} now={clock.getHours() * 60 + clock.getMinutes()} marks={slots.map((s) => ({ id: s.id, time: s.time, on: s.enabled, label: s.label }))} />
            </Row>
          )
          : <Row><Say>打开后可以设几个时段，每个时段挑要提醒的内容。</Say></Row>}
      </Card>

      {enabled && (
        <Card title="时段" meta={`${slots.length} 个`} index={1}>
          <Row id="notifSlots">
            <div className="cg-slots">
              {slots.length === 0 && <Note>还没有提醒时段，点下面添加一个。</Note>}
              {slots.map((slot, i) => <SlotCard key={slot.id} slot={slot} index={i} onPatch={(patch) => n.updateSlot(slot.id, patch)} onToggleContent={(c) => n.toggleContent(slot, c)} onRemove={() => n.removeSlot(slot.id)} />)}
              <Btn tone={slots.length ? 'soft' : 'primary'} onClick={n.addSlot}>添加提醒时段</Btn>
              {n.supported && n.perm === 'granted' && <Btn tone="soft" onClick={() => void n.handleTest()} ariaLabel="发送一条测试通知">{n.testSent ? '已发送，请查看通知栏' : '发送一条测试通知'}</Btn>}
            </div>
          </Row>
        </Card>
      )}

      {enabled && (
        <Card title="还会提醒你" index={2}>
          <Row id="notifAIVoice" label="让助手来写提醒文案" desc="每天用当前人格的口吻写一套推送文案（走助手档模型，一天一次）；没配 AI 或失败时用内置文案"
            control={<Toggle checked={!!settings.notifAIVoice} onChange={(v) => updateSettings({ notifAIVoice: v })} aria-label="让助手来写提醒文案" />} />
          <Row id="navigatorPushNotif" label="助手会主动找你" desc="每天最多一条：约好的事过后问一句结果、纪念日、好几天没见时说一次想念。夜里 22:30～08:30 不发"
            control={<Toggle checked={settings.navigatorPushEnabled !== false} onChange={(v) => updateSettings({ navigatorPushEnabled: v })} aria-label="助手会主动找你" />} />
          <Row id="aiJobDoneNotify" label="AI 写完了提醒你" desc="塔罗解读、成长总结、区层显形在后台写完时，你不在 App 里就提醒一条，每个任务只提醒一次"
            control={<Toggle checked={settings.aiJobDoneNotify !== false} onChange={(v) => updateSettings({ aiJobDoneNotify: v })} aria-label="AI 写完了提醒你" />} />
        </Card>
      )}

      <DeliveryCard index={3} remindersOn={enabled} />

      {calendar && (
        <Card title="任务截止" index={4}>
          <Row id="todoAutoCalendar" attrs={{ 'data-testid': 'auto-calendar' }} label="保存带截止日的任务后自动加到日历"
            desc="任务页保存、或助手的任务卡确认后，直接拉起手机日历的新建页（都填好了，你点保存就行）。关着也能在长按菜单里手动加"
            control={<Toggle checked={!!settings.todoAutoCalendar} onChange={(v) => updateSettings({ todoAutoCalendar: v })} aria-label="保存带截止日的任务后自动加到日历" />} />
        </Card>
      )}
    </>
  );
};
