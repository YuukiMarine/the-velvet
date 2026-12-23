/**
 * 组织的庆祝卡（第 8 轮 · PRD §13.3 / §13.4）：作战达成（+SP、在线同伴之间的亲密度）、据点升级；组织 P2 加满月团战（暗影击退）。
 * 挂在 App 顶层，由 cloudSocial.orgCelebrations 排队驱动（一次一张；有弹层开着时先等它关掉）。
 * 拍板：作战达成不放总攻击过场，只弹这一张。
 */
import { useCloudSocialStore } from '@/store/cloudSocial';
import { Cheer } from '@/components/cheer/Cheer';
import { useT } from '@/i18n/core';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { triggerSuccessFeedback } from '@/utils/feedback';
import { OP_KIND_LABEL } from '@/utils/orgOps';

export function OrgCelebrationCutIn() {
  const head = useCloudSocialStore(s => s.orgCelebrations[0]);
  const shift = useCloudSocialStore(s => s.shiftOrgCelebration);
  const t = useT();
  const overlay = useAnyOverlayOpen();
  // 有抽屉 / 确认框开着就先等等（比如刚在任务页完成那一条，完成卡还没关）
  const open = !!head && !overlay;

  const heading = !head ? '' : head.kind === 'level' ? t('cheer.base.title') : head.kind === 'raid' ? t('cheer.raid.title') : `${OP_KIND_LABEL[head.opKind]}达成`;
  // 等级名字放在下面那行：名字是一行大字，「组织名 Lv.6 · 不夜城」放不下
  const name = !head ? '' : head.kind === 'level' ? `「${head.orgName}」Lv.${head.level}` : head.kind === 'raid' ? `「${head.boss}」` : head.title;
  const reward = !head ? ''
    : head.kind === 'op'
      ? [head.sp ? `+${head.sp} SP` : '', head.partners.length ? `与 ${head.partners.join('、')} 亲密度 +2` : ''].filter(Boolean).join(' · ') || '大家都做完了'
      : head.kind === 'raid'
        ? [head.sp ? `+${head.sp} SP` : '', '岁时册 +1 枚印记', head.finisher ? '最后一击是你' : ''].filter(Boolean).join(' · ')
        : `${head.levelName ? `「${head.levelName}」 · ` : ''}同调的面具伤害 ×${head.mult.toFixed(1)}`;
  const sub = !head ? '' : head.kind === 'op' ? `「${head.orgName}」的${OP_KIND_LABEL[head.opKind]}` : head.kind === 'raid' ? `「${head.orgName}」${head.hitters} 个人一起击退的` : '会议、目标、作战和团战攒下的经验';

  const word = head?.kind === 'level' ? 'cheer.base' : head?.kind === 'raid' ? 'cheer.raid' : 'cheer.team';
  return (
    <Cheer
      isOpen={open} onClose={shift} scene="unlock" ms={3600} onShown={triggerSuccessFeedback}
      shout={t(word)} heading={heading} name={name} lines={[reward, sub]} emblem={head?.kind === 'raid' ? 'moon' : 'flag'}
    />
  );
}
