/** 入队演出：走全站的「解锁」画面，主角是刚选的代表牌，旁边那张小牌盖着组织的徽记。点一下跳过 */
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { Cheer } from '@/components/cheer/Cheer';
import { useT } from '@/i18n/core';
import { triggerLevelFeedback } from '@/utils/feedback';
import { tarotCardOf } from '@/utils/orgLogic';
import { useSkin } from './base/Base';
import { OrgEmblem } from './OrgEmblem';

export interface Joined { orgId: string; orgName: string; emblem: string; tarotId: string; codename: string }

export const JoinShow = ({ data, onDone }: { data: Joined | null; onDone: () => void }) => {
  const t = useT(), skin = useSkin(), org = data?.orgName ?? '', card = tarotCardOf(data?.tarotId);
  return (
    <Cheer
      isOpen={!!data} onClose={onDone} scene="unlock" ms={4200} onShown={triggerLevelFeedback}
      shout={t('cheer.join')} heading={t('cheer.join.title')} name={org}
      card={card && { face: (width) => <TarotCardSVG card={card} width={width} staticCard showOrientationTag={false} />, seal: <OrgEmblem id={data!.emblem} size={skin === 'p0' ? 28 : 46} /> }}
      lines={[skin === 'p4' ? <>今天起，你是「{org}」的一员</> : skin === 'p5' ? <>「{org}」收下了你的名字</> : <>欢迎加入「{org}」</>, <>名册上写着「{data?.codename}」</>]}
    />
  );
};
