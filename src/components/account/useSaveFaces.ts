/** 三格存档脸上写什么 */
import { useShallow } from 'zustand/react/shallow';
import { t, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { useNow } from '@/utils/dayTime';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import { computeTotalLv } from '@/utils/lvTiers';
import type { SaveFace } from './SaveSlots';
import { dayCount, type BackupPeek, type SaveId } from './saves';

/** 选进来还没恢复的那份文件 */
export interface HeldFile { text: string; name: string; size: string; peek: BackupPeek }

const days = (n: number | null): SaveFace['foot'] => (n ? { cap: t('save.cap.days'), num: String(n), pad: 4, say: t('save.say.days', { n }) } : undefined);

export const useSaveFaces = (held: HeldFile | null): { faces: SaveFace[]; ask: Record<SaveId, string> } => {
  useCopyVersion();
  const now = useNow();
  const { user, attributes, hard } = useAppStore(useShallow((s) => ({ user: s.user, attributes: s.attributes, hard: resolveLevelDifficulty(s.settings) === 'hard' })));
  const cloud = useCloudStore(useShallow((s) => ({ on: s.cloudEnabled, inside: !!s.cloudUser, status: s.syncStatus, last: s.lastSyncAt, wait: s.pendingReview.both.length + s.pendingReview.guarded.length > 0 })));
  const level = (h: boolean) => t(h ? 'save.hard' : 'save.easy');

  const here: SaveFace = {
    id: 'here', place: t('save.here'), at: now, none: '', lv: computeTotalLv(attributes), name: user?.name, tag: level(hard),
    foot: days(user?.createdAt ? dayCount(new Date(user.createdAt), now) : null),
  };

  const signed = cloud.on && cloud.inside, last = signed ? cloud.last : null;
  const [tag, tone] = cloud.status === 'syncing' ? [t('save.state.busy'), 'busy' as const] : cloud.status === 'error' ? [t('save.state.bad'), 'bad' as const] : cloud.wait ? [t('save.state.wait'), 'bad' as const] : [t('save.state.ok'), 'ok' as const];
  const time = last ? `${last.getHours()}:${String(last.getMinutes()).padStart(2, '0')}` : '';
  const sky: SaveFace = {
    id: 'cloud', place: t('save.cloud'), at: last, tag, tone, name: signed ? user?.name : undefined,
    none: !cloud.on ? t('save.none.off') : !cloud.inside ? t('save.none.login') : cloud.status === 'syncing' || cloud.status === 'error' ? tag : t('save.none.sync'),
    foot: last ? { cap: t('save.cap.sync'), num: time, say: t('save.say.sync', { time }) } : undefined,
  };

  const p = held?.peek;
  const file: SaveFace = p?.kind === 'save'
    ? { id: 'file', place: t('save.file'), at: p.at, none: p.name || t('save.none.date'), lv: p.lv, name: p.name, tag: level(p.hard), foot: days(p.days) }
    : p?.kind === 'images'
      ? { id: 'file', place: t('save.images'), at: p.at, none: t('save.none.images', { n: p.count }), tag: t('save.none.images', { n: p.count }), tone: 'ok' }
      : { id: 'file', place: t('save.file'), at: null, none: t(p ? 'save.none.bad' : 'save.none.file') };

  return {
    faces: [here, sky, file],
    ask: { here: t('save.ask.here'), cloud: signed || !cloud.on ? t('save.ask.cloud') : t('save.ask.login'), file: p?.kind === 'save' ? t('save.ask.load') : t('save.ask.file') },
  };
};
