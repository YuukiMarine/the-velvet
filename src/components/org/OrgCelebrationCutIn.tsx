/**
 * 组织的庆祝：作战达成（SP、在线同伴之间的亲密度）、据点升级、满月团战打赢。
 * 挂在 App 顶层，由 cloudSocial.orgCelebrations 排队驱动，一次一张；有弹层开着就先等它关掉。
 * 用户拍板：作战达成不放总攻击过场，只弹这一张。
 */
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Cheer } from '@/components/cheer/Cheer';
import { copyText, useT } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useCloudSocialStore, type OrgCelebration } from '@/store/cloudSocial';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { triggerSuccessFeedback } from '@/utils/feedback';
import { OP_KIND_LABEL } from '@/utils/orgOps';

/** 几件事排在一行，用「·」隔开：只在点后面折行，不把一件事拆成两半 */
const list = (xs: (string | false)[], none = ''): ReactNode => {
  const on = xs.filter(Boolean);
  return on.length ? <>{on.map((x, i) => <Fragment key={i}>{i > 0 && ' '}<em className="inline-block not-italic">{x}{i < on.length - 1 && ' ·'}</em></Fragment>)}</> : none;
};

export const OrgCelebrationCutIn = () => {
  const head = useCloudSocialStore((s) => s.orgCelebrations[0]), shift = useCloudSocialStore((s) => s.shiftOrgCelebration), t = useT(), overlay = useAnyOverlayOpen();
  // 开场以后就认准这一张：庆祝画面自己也算一层弹层，每次都看 overlay 的话会把自己关掉、再打开、再关掉
  const [on, setOn] = useState<OrgCelebration | undefined>();
  useEffect(() => { if (head && !overlay) setOn(head); }, [head, overlay]);
  const kind = head?.kind === 'op' ? copyText(OP_KIND_LABEL[head.opKind]) : '';
  // 等级的名字放在下面那行：大字那行放不下「组织名 Lv.6 · 不夜城」
  const say = !head ? { heading: '', name: '', lines: [] }
    : head.kind === 'op' ? { heading: copyFill('{0}达成', kind), name: head.title, lines: [list([!!head.sp && `+${head.sp} SP`, head.partners.length > 0 && copyFill('与 {0} 亲密度 +2', head.partners.join('、'))], copyText('大家都做完了')), copyFill('「{0}」的{1}', head.orgName, kind)] }
    : head.kind === 'raid' ? { heading: t('cheer.raid.title'), name: `「${copyText(head.boss)}」`, lines: [list([!!head.sp && `+${head.sp} SP`, copyText('岁时册 +1 枚印记'), head.finisher && copyText('最后一击是你')]), copyFill('「{0}」{1} 个人一起击退的', head.orgName, head.hitters)] }
    : { heading: t('cheer.base.title'), name: `「${head.orgName}」Lv.${head.level}`, lines: [list([!!head.levelName && `「${head.levelName}」`, copyFill('同调的面具伤害 ×{0}', head.mult.toFixed(1))]), copyText('会议、目标、作战和团战攒下的经验')] };
  return (
    <Cheer
      isOpen={!!head && on === head} onClose={shift} scene="unlock" ms={3600} onShown={triggerSuccessFeedback}
      shout={t(head?.kind === 'level' ? 'cheer.base' : head?.kind === 'raid' ? 'cheer.raid' : 'cheer.team')} {...say} emblem={head?.kind === 'raid' ? 'moon' : 'flag'}
    />
  );
};
