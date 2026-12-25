/**
 * 通知提醒：每日提醒（总开关 + 今天的轨道）、时段、还会提醒你、提醒能不能准时到（安卓）、截止日进日历。状态与动作在 useNotificationSettings。
 * 每个时段按游戏里的时间段打英文签（MORNING / AFTER SCHOOL / EVENING…，蓝频道 0 点那一小时是 DARK HOUR）。
 */
import type { CSSProperties } from 'react';
import { useCalendarCapabilities } from '@/utils/nativeCalendar';
import { CONTENT_META, useNotificationSettings } from '@/components/useNotificationSettings';
import { useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import type { NotifContentType, NotifSlot } from '@/types';
import { copyText, copyTable } from '@/i18n/core';
import { Btn, Card, Chip, ChipRow, Glyph, Input, Note, Row, Toggle, type GlyphName } from '../kit';
import { DayTrack, minutesOf } from '../dayTrack';
import { SETTING_INFO } from '@/components/settings/settingInfo';
import ReminderCard from '@/components/reminders/ReminderCard';
import { useReminders } from '@/components/reminders/useReminders';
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
  // 提醒能不能准时到（只有安卓）：有事要办顶在最前面，都好了排在后面
  const r = useReminders(enabled, n.requestPermission);
  const reach = (at: typeof r.place, index: number) => r.st && r.place === at && <Card index={index}><ReminderCard r={r} /></Card>;
  return (
    <>
      {reach('top', 0)}
      <Card title="每日提醒" index={0}>
        <Row id="notificationsEnabled" label="每日提醒" info={SETTING_INFO.notificationsEnabled}
          control={<Toggle checked={enabled} onChange={(v) => void n.handleMasterToggle(v)} aria-label="每日提醒总开关" />}>
          {(!n.supported || (enabled && n.perm !== 'granted' && r.verdict?.next !== 'notifications')) && (n.supported
            ? <Note tone="warn" action={<Btn small tone="soft" onClick={() => void n.requestPermission()}>去授权</Btn>}>通知权限未授予，提醒不会送达。</Note>
            : <Note>本地通知在 Android / iOS 客户端送达（网页版没有这个能力）。你仍可在此预先配置时段与内容，装上客户端后即生效。</Note>)}
        </Row>
        {enabled && (
          <Row id="notifTimeline" label="今天的提醒" desc={live.length ? `${live.length} 个时段开着` : '还没有开着的时段'}>
            <DayTrack ariaLabel={`今天的提醒：${live.map((s) => s.time).join('、') || '没有'}`} now={clock.getHours() * 60 + clock.getMinutes()} marks={slots.map((s) => ({ id: s.id, time: s.time, on: s.enabled, label: s.label }))} />
          </Row>
        )}
      </Card>
      {reach('next', 1)}

      {enabled && (
        <Card title="时段" meta={`${slots.length} 个`} index={1}>
          <Row id="notifSlots">
            <div className="cg-slots">
              {slots.length === 0 && <Note>还没有提醒时段，点下方添加一个。</Note>}
              {slots.map((slot, i) => <SlotCard key={slot.id} slot={slot} index={i} onPatch={(patch) => n.updateSlot(slot.id, patch)} onToggleContent={(c) => n.toggleContent(slot, c)} onRemove={() => n.removeSlot(slot.id)} />)}
              <Btn tone={slots.length ? 'soft' : 'primary'} onClick={n.addSlot}>添加提醒时段</Btn>
              {n.supported && n.perm === 'granted' && <Btn tone="soft" onClick={() => void n.handleTest()} ariaLabel="发送一条测试通知">{n.testSent ? '已发送，请查看通知栏' : '发送一条测试通知'}</Btn>}
            </div>
          </Row>
        </Card>
      )}

      {enabled && (
        <Card title="还会提醒你" index={2}>
          <Row id="notifAIVoice" label="让助手来写提醒文案" info={SETTING_INFO.notifAIVoice}
            control={<Toggle checked={!!settings.notifAIVoice} onChange={(v) => updateSettings({ notifAIVoice: v })} aria-label="让助手来写提醒文案" />} />
          <Row id="navigatorPushNotif" label="助手会主动找你" info={SETTING_INFO.navigatorPushNotif}
            control={<Toggle checked={settings.navigatorPushEnabled !== false} onChange={(v) => updateSettings({ navigatorPushEnabled: v })} aria-label="助手会主动找你" />} />
          <Row id="aiJobDoneNotify" label="AI 写完了提醒你" info={SETTING_INFO.aiJobDoneNotify}
            control={<Toggle checked={settings.aiJobDoneNotify !== false} onChange={(v) => updateSettings({ aiJobDoneNotify: v })} aria-label="AI 写完了提醒你" />} />
        </Card>
      )}

      {reach('end', 3)}

      {calendar && (
        <Card title="任务截止" index={4}>
          <Row id="todoAutoCalendar" attrs={{ 'data-testid': 'auto-calendar' }} label="保存带截止日的任务后自动加到日历" info={SETTING_INFO.todoAutoCalendar}
            control={<Toggle checked={!!settings.todoAutoCalendar} onChange={(v) => updateSettings({ todoAutoCalendar: v })} aria-label="保存带截止日的任务后自动加到日历" />} />
        </Card>
      )}
    </>
  );
};
