/**
 * 各处的庆祝：把业务数据翻成 Cheer 认得的样子。文案、时长、音效都在这一页。
 * 组件一直挂着，用 isOpen / data 开关，这样退场动画放得出来。
 */
import type { ReactNode } from 'react';
import { DEFAULT_ACHIEVEMENT_UNLOCK_LINES } from '@/constants';
import { useT } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { Attribute, AttributeId, Settings } from '@/types';
import { ATTRIBUTE_IDS, getAttributeLevelTitle, getMasteryTitle } from '@/utils/attributeLevelTitles';
import { triggerLevelFeedback, triggerSuccessFeedback } from '@/utils/feedback';
import { masteryOf, thresholdsOf } from '@/utils/levels';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import { Cheer, type CheerStat } from './Cheer';

interface Base { isOpen: boolean; onClose: () => void }

/** 五维现状：等级、称号、离下一级走了多少；满级看精通那颗星走了多少。先后和统计页一样，不跟数据库里的先后走 */
export const statsOf = (attributes: readonly Attribute[], settings: Settings, up?: string): (CheerStat & { left?: number })[] =>
  ATTRIBUTE_IDS.flatMap((k) => attributes.find((a) => a.id === k) ?? []).map((a) => {
    const steps = thresholdsOf(settings, a), base = steps[a.level - 1] ?? 0, top = steps[a.level], star = top === undefined ? masteryOf(a.points, steps, resolveLevelDifficulty(settings)) : null;
    const id = a.id as AttributeId, stars = star?.stars ?? 0;
    return {
      id, name: settings.attributeNames[id] ?? a.displayName, lv: a.level, top: steps.length || 5, stars, up: a.id === up,
      title: stars > 0 ? getMasteryTitle(id, stars) : getAttributeLevelTitle(settings.attributeLevelTitles, id, a.level),
      toward: top === undefined ? star?.progress ?? 1 : Math.min(1, Math.max(0, (a.points - base) / Math.max(1, top - base))),
      left: top === undefined ? star?.toNext : Math.max(0, top - a.points),
    };
  });

export const LevelUpModal = ({ data, onClose }: { data: { id: string; displayName: string; level: number; masteryStars?: number } | null; onClose: () => void }) => {
  const t = useT(), attributes = useAppStore((s) => s.attributes), settings = useAppStore((s) => s.settings);
  const star = (data?.masteryStars ?? 0) > 0, to = star ? data!.masteryStars! : data?.level ?? 1, stats = data ? statsOf(attributes, settings, data.id) : undefined;
  return (
    <Cheer
      isOpen={!!data} onClose={onClose} scene={star ? 'level' : 'stat'} ms={star ? 3600 : 4200} onShown={triggerLevelFeedback}
      shout={t(star ? 'cheer.mastery' : 'cheer.level')} heading={star ? t('cheer.mastery.title') : t('cheer.level.title')} name={data?.displayName ?? ''}
      from={to - 1} to={to} was={data && !star ? getAttributeLevelTitle(settings.attributeLevelTitles, data.id as AttributeId, to - 1) : undefined} star={star} next={stats?.find((s) => s.up)?.left} stats={stats}
      lines={[star ? <>新称号「{getMasteryTitle(data!.id as AttributeId, to)}」</> : <>继续加油，你越来越强了！</>]}
    />
  );
};

export const AchievementUnlockModal = ({ isOpen, onClose, id, achievementTitle, lines = DEFAULT_ACHIEVEMENT_UNLOCK_LINES }: Base & { id?: string; achievementTitle: string; lines?: [string, string] }) => {
  const t = useT(), icon = useAppStore((s) => s.achievements.find((a) => a.id === id)?.icon);
  return <Cheer isOpen={isOpen} onClose={onClose} scene="unlock" ms={4500} onShown={triggerLevelFeedback} shout={t('cheer.achievement')} heading={t('cheer.achievement.title')} name={achievementTitle} lines={lines} emblem="trophy" pin={icon} />;
};

export const SkillUnlockModal = ({ isOpen, onClose, skillName }: Base & { skillName: string }) => {
  const t = useT();
  return <Cheer isOpen={isOpen} onClose={onClose} scene="unlock" ms={4000} onShown={triggerLevelFeedback} shout={t('cheer.skill')} heading={t('cheer.skill.title')} name={skillName} lines={[<>新技能已激活</>, <>属性加成自动生效</>]} emblem="bolt" />;
};

interface Unlocks { achievements: number; skills: number }
const unlockLine = (u?: Unlocks): ReactNode[] | undefined => (u && (u.achievements > 0 || u.skills > 0) ? [<>您解锁了新成就 / 新技能！</>] : undefined);

export const TodoCompleteModal = ({ isOpen, onClose, title, totalPoints, unlockHint }: Base & { title: string; totalPoints?: number; unlockHint?: Unlocks }) => {
  const t = useT();
  return <Cheer isOpen={isOpen} onClose={onClose} scene="done" onShown={triggerSuccessFeedback} shout={t('cheer.done')} heading={t('cheer.done.title')} name={title} points={totalPoints} lines={unlockLine(unlockHint)} />;
};

export const SaveSuccessModal = ({ isOpen, onClose, description, pointsAwarded, important, unlockHint }: Base & { description: string; pointsAwarded: Record<string, number>; important?: boolean; unlockHint?: Unlocks }) => {
  const t = useT(), points = Object.values(pointsAwarded).reduce((n, v) => n + v, 0);
  return <Cheer isOpen={isOpen} onClose={onClose} scene="done" onShown={triggerSuccessFeedback} shout={t('cheer.saved')} heading={t('cheer.saved.title')} name={description} points={points} lines={unlockLine(unlockHint)} emblem={important ? 'star' : undefined} />;
};

/** title 是摘要：单笔「−¥28 · 咖啡」/ 批量「共 3 笔已入账」 */
export const LedgerSavedModal = ({ isOpen, onClose, title }: Base & { title: string }) => {
  const t = useT();
  return <Cheer isOpen={isOpen} onClose={onClose} scene="done" ms={2600} onShown={triggerSuccessFeedback} shout={t('cheer.saved')} heading={t('cheer.ledger.title')} name={title} />;
};

/** 周目标的奖励领到手 */
export const ClaimedModal = ({ data, onClose }: { data: { attrName: string; pts: number } | null; onClose: () => void }) => {
  const t = useT();
  return <Cheer isOpen={!!data} onClose={onClose} scene="done" ms={2600} shout={t('cheer.reward')} heading={t('cheer.reward.title')} name={data?.attrName ?? ''} points={data?.pts} />;
};

/** 祈愿送到了；对方今天也祈过，就是「互祈」 */
export const PrayerSentModal = ({ data, onClose }: { data: { kind: 'sent' | 'reciprocal'; name: string } | null; onClose: () => void }) => {
  const t = useT(), both = data?.kind === 'reciprocal';
  return (
    <Cheer
      isOpen={!!data} onClose={onClose} scene="done" ms={both ? 3000 : 2600} emblem="star" wish={both ? 'both' : 'sent'}
      shout={t(both ? 'cheer.echo' : 'cheer.wish')} heading={t(both ? 'cheer.echo.title' : 'cheer.wish.title')} name={data?.name ?? ''}
      lines={[both ? <>今日互祈</> : <>双方 +2 SP</>]}
    />
  );
};
