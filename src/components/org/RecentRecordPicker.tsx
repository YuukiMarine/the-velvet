/**
 * 公告板「分享记录」：列最近 10 条能分享的（自己记的、收官、愿望实现、宣告卡达成、周目标完成；系统记的不列），选一条交给 ShareToOrgSheet。
 * 不标「已分享过」：公告板的快照里没存记录 id，只能按日期和加点猜，用户拍板不做。
 */
import { useMemo } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { Activity } from '@/types';
import { PickList } from '@/ui/dialog/PickList';
import { SHARE_KIND_LABEL, canShareActivity, shareKindOf } from '@/utils/orgLogic';
import { Mark } from '@/ui/Mark';
import { dayLabel } from './feed';
import './sheets.css';
import { recordTextOf } from '@/utils/recordText';

export const RECENT_PICK_LIMIT = 10;
/** 最近 N 条能分享的记录（新的在前） */
export const recentShareableActivities = (activities: Activity[], limit = RECENT_PICK_LIMIT): Activity[] =>
  activities.filter(canShareActivity).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, limit);

const noteOf = (a: Activity) => {
  const sum = Object.values(a.pointsAwarded ?? {}).reduce((n, v) => n + (Number(v) || 0), 0), kind = shareKindOf(a);
  return [dayLabel(new Date(a.date)), sum > 0 && `+${sum}`, kind && copyText(SHARE_KIND_LABEL[kind]), a.backfilled && copyText('补记')].filter(Boolean).join(' · ');
};

export const RecentRecordPicker = ({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (a: Activity) => void }) => {
  const activities = useAppStore((s) => s.activities), recent = useMemo(() => (open ? recentShareableActivities(activities) : []), [open, activities]);
  return (
    <SheetModal isOpen={open} onClose={onClose} title="选一条最近的记录" list={recent.length > 0}>
      {recent.length ? <PickList items={recent.map((a) => ({ label: recordTextOf(a), hint: noteOf(a), icon: <Mark name={a.important ? 'star' : 'pen'} size={17} />, kind: 'plain', onClick: () => onPick(a) }))} /> : <p className="vf-h">最近没有可以分享的记录</p>}
      {/* 有列表时红频道是黑底，说明字跟着翻成浅的 */}
      <p className={recent.length ? 'os-tail' : 'vf-h'}>在记录页长按一条记录、选「分享到据点」，也能到同一个地方。</p>
    </SheetModal>
  );
};
