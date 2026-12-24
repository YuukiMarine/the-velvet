/**
 * 在线同伴名片的正文：头像、名字、等级和状态、目标、五项属性、几个数。头部和自己的「用户资料」是同一套（profile.css），
 * 五项属性用统计页那幅画（FiveDial），每个频道各是各的。外壳、按钮和确认窗在 cooperation/OnlineConfidantProfileCard。
 */
import type { CSSProperties, ReactNode } from 'react';
import { wordEm } from '@/components/cheer/fit';
import { OnlineStarBadge } from '@/components/cooperation/OnlineStarBadge';
import { FaceOf } from '@/components/hero/MyFace';
import { SwapFaces, swapTagProps, useStatusSwap } from '@/components/profile/PresenceLine';
import type { StatFace } from '@/components/status/face';
import { FiveDial } from '@/components/status/FiveStats';
import { DEFAULT_ATTRIBUTE_NAMES } from '@/constants';
import { copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { CloudProfile, ProfileGoalSnapshot } from '@/types';
import { PageNote } from '@/ui/dialog/parts';
import { agoText } from '@/utils/ago';
import { ATTRIBUTE_IDS, getAttributeLevelTitle } from '@/utils/attributeLevelTitles';
import { hardTagInk } from '@/utils/levelDifficulty';
import { goalDaysText, goalPercent } from '@/utils/profilePresence';
import './profile.css';

/** 对方的五维。满级是几级，看 Ta 推上来的称号有几个（一级一个），没有就按默认的五级；离下一级还差多少看不到 */
const facesOf = (p: CloudProfile): StatFace[] => {
  const lv = ATTRIBUTE_IDS.map((id) => Math.max(0, Math.min(10, p.attributeLevels?.[id] ?? 0)));
  const top = Math.max(...lv, ...ATTRIBUTE_IDS.map((id) => p.attributeLevelTitles?.[id]?.length || 5));
  return ATTRIBUTE_IDS.map((id, i) => ({
    id, name: p.attributeNames?.[id] || copyText(DEFAULT_ATTRIBUTE_NAMES[id]), lv: lv[i], top, stars: 0,
    title: getAttributeLevelTitle(p.attributeLevelTitles, id, lv[i]), points: p.attributePoints?.[id],
  }));
};

/** 目标：一条进度，下面是目标的名字和还有几天。自己写的那种目标没有进度，只写名字 */
const Aim = ({ goal }: { goal: ProfileGoalSnapshot }) => {
  const pct = goalPercent(goal), days = goalDaysText(goal);
  return (
    <div className="me-aim">
      {(goal.done || goal.progress !== undefined) && <div className="me-goal me-still" style={{ '--p': pct / 100 } as CSSProperties}><em>TARGET</em><span aria-hidden><i /></span><b>{pct}<small>%</small></b></div>}
      <p><b>{goal.title}</b>{(goal.subtitle || days) && <small>{days}{goal.subtitle && days && ' · '}{goal.subtitle}</small>}</p>
    </div>
  );
};

/** kin = 你们是什么关系；glow = Ta 今天为你祈愿了，你还没回；children 摆在目标和五维中间 */
export const GuestCard = ({ profile, name, kin, glow, children }: { profile: CloudProfile; name: string; kin: ReactNode; glow: boolean; children?: ReactNode }) => {
  const swap = useStatusSwap(profile.status), faces = facesOf(profile);
  const synced = faces.some((m) => m.lv > 0), lv = `LV ${profile.totalLv ?? (synced ? faces.reduce((s, m) => s + m.lv, 0) : '–')}`;
  // 困难档的人，等级在别人眼里也换色（R19）：蓝、黄里是红，红频道里是金
  const ink = hardTagInk(useAppStore((s) => s.user?.theme)), hard = profile.levelDifficulty === 'hard' ? { background: `linear-gradient(100deg, ${ink.gradient[0]}, ${ink.gradient[1]})`, color: ink.text } : undefined;
  return (
    <div className="me-root me-guest">
      <div className="me-top">
        <span className="me-face me-still"><FaceOf src={profile.avatarUrl} name={name} /></span>
        <div className="me-id">
          <div className="me-name"><OnlineStarBadge glow={glow} ink="var(--me-star)" size={15} /><h3 style={{ fontSize: Math.max(17, Math.min(27, Math.floor(160 / wordEm(name)))) }}>{name}</h3></div>
          {profile.userId && <small className="me-at">@{profile.userId}</small>}
          <div className="me-tags">
            {/* 等级和状态共用一枚，几秒换一面（第 6 项） */}
            <span className="me-pill" data-on style={hard} data-swap={!!swap.preset || undefined} {...swapTagProps(swap, lv)}><SwapFaces swap={swap} lv={lv} /></span>
            <span className="me-pill">{kin}</span>
          </div>
        </div>
      </div>
      {profile.goal && <Aim goal={profile.goal} />}
      {children}
      {synced ? <FiveDial faces={faces} mini /> : <PageNote>Ta 的五项属性还没同步过来</PageNote>}
      <p className="me-nums">
        <span><b>{profile.totalPoints?.toLocaleString() ?? '–'}</b>总点数</span>
        <span><b>{profile.unlockedCount ?? '–'}</b>已解锁</span>
        {profile.lastSyncedAt && <span><b data-word>{agoText(profile.lastSyncedAt)}</b>最近同步</span>}
      </p>
    </div>
  );
};
