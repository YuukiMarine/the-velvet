/**
 * 设置 · 玩法扩展 ·「步数和运动」（第 38 批 kk）。只在数得了的手机上出现：网页版、iPad、没有计步的安卓都没有这张卡。
 * 设置中心和旧版竖排是同一张，样子跟着设置页那套件（pages/settings/kit）。
 *
 * iPhone 不告诉 App 权限给没给，读不到就把去哪儿开写出来；安卓说得准，没给就给一个去系统设置的钮，回来自己接着开。
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useAppStore } from '@/store';
import { Btn, Card, Note, Row, Say, Toggle } from '@/pages/settings/kit';
import { Stepper } from '@/components/Stepper';
import { STEP_GOAL, commas, fmtMeters, fmtMinutes, kindName, lastWorkoutToday, tight, whenWord } from '@/utils/health';
import { refreshHealth, setHealthGoal, setHealthOn, setHealthWorkouts, useHealth, useStepsToday } from '@/utils/healthRun';
import { healthDevice, openHealthSettings } from '@/utils/nativeHealth';
import { privacyLink } from '@/utils/appUpdate';
import { copyTable, copyText } from '@/i18n/core';
import { HealthIcon } from './HealthIcon';
import './health.css';

const DESC = copyTable({
  health: '读「健康」里的步数和运动，走够了、跑完了，首页会问一句要不要记。只读不写',
  sensor: '走够步数，第二天首页会问一句要不要记。用手机自带的计步，从打开这一刻数起',
} as const);

export function HealthCard({ index = 2 }: { index?: number }) {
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
  return (
    <Card title="步数和运动" meta={on ? '读数只留在手机里' : '没开'} index={index}>
      <Row id="health" label="让手机替你记" desc={copyText(DESC[device.source])} control={<Toggle checked={on || asking} onChange={(v) => void turn(v)} aria-label="让手机替你记" />} />
      {on ? <More /> : refused && <Row><NoSteps /></Row>}
    </Card>
  );
}

/** 开着的时候：读到了什么、目标、运动要不要算 */
function More() {
  const { goal, workouts, device, reading, readAt } = useHealth(), steps = useStepsToday();
  const names = useAppStore((s) => s.settings.attributeNames), ios = device?.source === 'health', now = new Date();
  // iPhone：几天里一步都没有，就是没给看步数
  const blind = device?.denied || (ios && readAt > 0 && !Object.values(reading?.steps ?? {}).some((n) => n > 0));
  const last = ios && workouts && reading ? lastWorkoutToday(reading, now) : null, far = last?.meters && last.meters >= 50 ? fmtMeters(last.meters) : null;
  return (
    <>
      <Row>
        {blind ? <NoSteps /> : (
          <div className="hs-now">
            <Now icon={<HealthIcon kind="steps" size={22} />} n={readAt ? commas(steps ?? 0) : '…'} unit="步" what={copyText('今天到现在')} />
            {last && <Now icon={<HealthIcon kind={last.kind} size={22} />} n={far ? far[0] : String(last.minutes)} unit={far ? far[1] : '分钟'} what={`${whenWord(last.to, now)}${kindName(last.kind)}${far ? ` ${tight(fmtMinutes(last.minutes))}` : ''}`} />}
          </div>
        )}
      </Row>
      <Row id="healthGoal" free label="每天走多少步" desc={<>走够了记一条，<span className="whitespace-nowrap">{names.dexterity} +1</span></>}
        control={<span className="hs-goal"><Stepper value={goal} min={STEP_GOAL.min} max={STEP_GOAL.max} step={STEP_GOAL.step} format={commas} onChange={setHealthGoal} aria-label="每天走多少步" /></span>} />
      {ios && (
        <Row id="healthWorkouts" label="运动也算" desc="满 10 分钟的跑步、骑行、游泳。加几点照你的关键词规则"
          control={<Toggle checked={workouts} onChange={setHealthWorkouts} aria-label="运动也算" />} />
      )}
      <Row>
        <div className="hs-foot">
          <Say>新建任务时选「计数」，也能让它数步数，走够了自己勾上。</Say>
          <Say>记下的那条和别的记录一样，开了云同步会跟着走。助手看不到这些数字，也看不到由它们记下的那几条。<a href={privacyLink()} target="_blank" rel="noopener noreferrer" className="cg-link">隐私政策</a></Say>
        </div>
      </Row>
    </>
  );
}

const Now = ({ icon, n, unit, what }: { icon: ReactNode; n: string; unit: string; what: string }) => (
  <div className="hs-one">{icon}<span><b>{n}<u>{unit}</u></b><small>{what}</small></span></div>
);

/** 读不到：差什么、去哪儿开 */
function NoSteps() {
  const ios = useHealth((s) => s.device?.source === 'health');
  return ios ? (
    <Note tone="warn"><b className="block font-black">还没读到步数</b>打开「健康」点角上的头像，在「隐私」下面点「App」，选靛蓝色房间，打开步数</Note>
  ) : (
    <Note tone="warn" action={<Btn small onClick={() => void openHealthSettings()}>去打开</Btn>}><b className="block font-black">还差一个权限</b>到系统设置里，把靛蓝色房间的「身体活动」权限打开，才读得到步数</Note>
  );
}
