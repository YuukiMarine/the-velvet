/** 点开的那天正好是月相日：列表最上面的一条，说那一晚会发生什么（文字和规则在 utils/moonNight.ts） */
import { useMemo } from 'react';
import { useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { moonName, moonSay } from '@/utils/moonNight';
import type { MoonMark } from '@/utils/moonPhase';
import { Lune } from './calArt';

export const MoonNote = ({ k, y, m, d }: { k: MoonMark; y: number; m: number; d: number }) => {
  useCopyVersion();
  const battle = useAppStore((s) => s.settings.battleEnabled !== false && s.battleState?.finalBossStage === 'defeated');
  const org = useCloudSocialStore((s) => s.orgs.length > 0), coop = useCloudSocialStore((s) => s.coopBonds.some((b) => b.status === 'linked'));
  const lines = useMemo(() => moonSay(k, { y, m, d }, { battle, org, coop }), [k, y, m, d, battle, org, coop]);
  return <div className="mc-moon" data-cal-moon={k}><Lune k={k} /><p><b>{moonName(k)}</b>{lines.map((x) => <span key={x}>{x}</span>)}</p></div>;
};
