/**
 * 设置 · 玩法扩展 ·「步数和运动」（第 38 批 kk）。只在数得了的手机上出现：网页版、iPad、没有计步的安卓都没有这张卡。
 *
 * iPhone 不告诉 App 权限给没给，读不到就把去哪儿开写出来；安卓说得准，没给就给一个去系统设置的钮，回来自己接着开。
 * 旧版设置页也用它（legacy）：外面那圈照旧版的样子，里面一样。
 */
import { useEffect, useState, type ReactNode } from 'react';
import { useAppStore } from '@/store';
import { Btn, Card, Divider, Row, Toggle, skinTokens, useSettingsSkin } from '@/pages/settings/kit';
import { Stepper } from '@/components/Stepper';
import { cx } from '@/components/ledger/ui/parts';
import { STEP_GOAL, commas, fmtMeters, fmtMinutes, kindName, lastWorkoutToday, tight, whenWord } from '@/utils/health';
import { refreshHealth, setHealthGoal, setHealthOn, setHealthWorkouts, useHealth, useStepsToday } from '@/utils/healthRun';
import { healthDevice, openHealthSettings } from '@/utils/nativeHealth';
import { privacyLink } from '@/utils/appUpdate';
import { HealthIcon } from './HealthIcon';
import './health.css';

const DESC = {
  health: '读「健康」里的步数和运动，走够了、跑完了，首页会问一句要不要记。只读不写',
  sensor: '走够步数，第二天首页会问一句要不要记。用手机自带的计步，从打开这一刻数起',
} as const;

export function HealthCard({ index = 2, legacy }: { index?: number; legacy?: boolean }) {
  const { on, device } = useHealth();
  /** 正在开（等着系统弹窗）/ 刚才没给权限 */
  const [asking, setAsking] = useState(false), [refused, setRefused] = useState(false);

  useEffect(() => { void refreshHealth(); }, []);
  const turn = async (next: boolean) => {
    if (asking) return;
    setAsking(next); setRefused(false);
    const d = await setHealthOn(next);
    setAsking(false); setRefused(next && !!d?.denied);
  };
  // 去系统设置里给了权限，回来就接着开
  useEffect(() => {
    if (!refused) return;
    const back = async () => { if (document.visibilityState === 'visible' && (await healthDevice())?.denied === false) void turn(true); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  });

  if (!device?.able) return null;
  const desc = DESC[device.source], more = on ? <More /> : refused ? <NoSteps /> : null;
  const toggle = <Toggle checked={on || asking} onChange={v => void turn(v)} aria-label="让手机替你记" />;
  if (legacy) return (
    <div className={`rounded-xl border-2 p-4 transition-all ${on ? 'border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-900/20' : 'border-gray-200 dark:border-gray-700'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1">
          <h4 className="text-sm font-bold text-gray-800 dark:text-white">步数和运动</h4>
          <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">{desc}</p>
        </div>
        <div className="mt-0.5 flex-shrink-0">{toggle}</div>
      </div>
      {more && <div className="mt-3">{more}</div>}
    </div>
  );
  return (
    <Card title="步数和运动" meta={on ? '读数只留在手机里' : '没开'} index={index}>
      <Row id="health" label="让手机替你记" desc={desc} control={toggle} />
      {more}
    </Card>
  );
}

/** 开着的时候：读到了什么、目标、运动要不要算 */
function More() {
  const { goal, workouts, device, reading, readAt } = useHealth(), steps = useStepsToday();
  const names = useAppStore(s => s.settings.attributeNames);
  const skin = useSettingsSkin(), t = skinTokens(skin), ios = device?.source === 'health', now = new Date();
  // iPhone：几天里一步都没有，就是没给看步数
  const blind = device?.denied || (ios && readAt > 0 && !Object.values(reading?.steps ?? {}).some(n => n > 0));
  const last = ios && workouts && reading ? lastWorkoutToday(reading, now) : null, far = last?.meters && last.meters >= 50 ? fmtMeters(last.meters) : null;
  return (
    <>
      {blind ? <NoSteps /> : (
        <div className="lk hs-now">
          <Now icon={<HealthIcon kind="steps" size={20} />} n={readAt ? commas(steps ?? 0) : '…'} unit="步" what="今天到现在" />
          {last && <Now icon={<HealthIcon kind={last.kind} size={20} />} n={far ? far[0] : String(last.minutes)} unit={far ? far[1] : '分钟'} what={`${whenWord(last.to, now)}${kindName(last.kind)}${far ? ` ${tight(fmtMinutes(last.minutes))}` : ''}`} />}
        </div>
      )}
      <Row id="healthGoal" label="每天走多少步" desc={<>走够了记一条，<span className="whitespace-nowrap">{names.dexterity} +1</span></>}
        control={<Stepper value={goal} min={STEP_GOAL.min} max={STEP_GOAL.max} step={STEP_GOAL.step} format={commas} onChange={setHealthGoal} aria-label="每天走多少步" />} />
      {ios && (
        <>
          <Divider />
          <Row id="healthWorkouts" label="运动也算" desc="满 10 分钟的跑步、骑行、游泳。加几点照你的关键词规则"
            control={<Toggle checked={workouts} onChange={setHealthWorkouts} aria-label="运动也算" />} />
        </>
      )}
      <div className="hs-foot" style={{ color: t.sub, opacity: skin === 'p4' ? 0.72 : 1 }}>
        <p>新建任务时选「计数」，也能让它数步数，走够了自己勾上。</p>
        <p>记下的那条和别的记录一样，开了云同步会跟着走。助手看不到这些数字，也看不到由它们记下的那几条。<a href={privacyLink()} target="_blank" rel="noopener noreferrer">隐私政策</a></p>
      </div>
    </>
  );
}

function Now({ icon, n, unit, what }: { icon: ReactNode; n: string; unit: string; what: string }) {
  return <span className="one"><s aria-hidden>{icon}</s><span><b>{n}<u>{unit}</u></b><i>{what}</i></span></span>;
}

/** 读不到：差什么、去哪儿开 */
function NoSteps() {
  const ios = useHealth(s => s.device?.source === 'health');
  return (
    <div className={cx('lk hs-now none')} role="status">
      <span className="tx">
        <b>{ios ? '还没读到步数' : '还差一个权限'}</b>
        <i>{ios ? '打开「健康」点角上的头像，在「隐私」下面点「App」，选靛蓝色房间，打开步数' : '到系统设置里，把靛蓝色房间的「身体活动」权限打开，才读得到步数'}</i>
      </span>
      {!ios && <Btn small onClick={() => void openHealthSettings()}>去打开</Btn>}
    </div>
  );
}
