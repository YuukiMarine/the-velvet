/**
 * Lv6 · 伪神显形仪式（PRD_FINAL_BOSS §2/§3）
 *
 * 台子和区层显形共用（rite/Rite.tsx），镀成金的。流程不一样，所以单独一个文件：
 *  - 没有三句审判问答——这一层不问你想怎么爬，它已经读完你了
 *  - 没有手动兜底：无 AI Key 不开放（用户拍板），失败只能重试
 *  - 显形的核心不是名字，是那句「判词」——它指认你最主要的一个缺点
 *
 * v2.7.0.6：生成挪到 utils/revealJobs（流式 + 后台任务），仪式里复用召唤人格面具的
 * 滚动窗口；30 秒后露出「转到后台」；截断可「让它说完」；判词演出只在任务真正完成时放。
 */
import { useState, useEffect, useRef, type CSSProperties } from 'react';
import { useAppStore } from '@/store';
import { AttributeId } from '@/types';
import { playSound } from '@/utils/feedback';
import { fitPx } from '@/components/cheer/fit';
import { ShadowWarningOverlay } from '@/components/battle/ShadowWarningOverlay';
import { ModalPortal } from '@/components/ModalPortal';
import { SheetModal } from '@/components/SheetModal';
import { copyText } from '@/i18n/core';
import { Choices } from '@/ui/dialog/confirmViews';
import { useRevealJobs, startFinalJob, resumeFinalJob, retryFinalJob, ackFinalJob, REVEAL_RESUME_LIMIT } from '@/utils/revealJobs';
import { useWatchAIJob } from '@/utils/aiJobs';
import { RiteHint, RiteTalk, RiteThinking, RiteTrouble, RiteView, useRiteClock } from './rite/Rite';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

type Step = 'gate' | 'verdict' | 'error';
const FAILED = '显形失败，请重试';

export function FinalBossRevealModal({ isOpen, onClose }: Props) {
  const settings = useAppStore(s => s.settings);
  const collectFinalBossFacts = useAppStore(s => s.collectFinalBossFacts);
  const job = useRevealJobs(s => s.final);
  const generating = job?.status === 'running';
  // 第 27 批：仪式开着 = 人在看显形（顶部横幅不再提、写完不另发通知）
  useWatchAIJob('final', isOpen);

  const [step, setStep] = useState<Step>('gate');
  const [error, setError] = useState('');
  const [verdict, setVerdict] = useState<{ name: string; flawTitle: string; verdict: string; weak: AttributeId } | null>(null);
  const [warn, setWarn] = useState(false);
  const playedForRef = useRef<string | null>(null);
  const { canLeave, clock } = useRiteClock(job?.startedAt, !!generating && isOpen);

  const attrNames = settings.attributeNames as Record<AttributeId, string>;

  useEffect(() => {
    if (!isOpen) return;
    const j = useRevealJobs.getState().final;
    if (j && (j.status === 'truncated' || j.status === 'error')) {
      setStep('error');
      setError(j.error ?? FAILED);
    } else if (!j) {
      setStep('gate');
      setError('');
      setVerdict(null);
    }
  }, [isOpen]);

  // 任务完成 → 只在弹层打开时放判词演出，每个任务只放一次
  useEffect(() => {
    if (!isOpen || !job || job.status !== 'done' || !job.result) return;
    if (playedForRef.current === job.id) return;
    playedForRef.current = job.id;
    playSound('/battle-seal.mp3');
    setVerdict({ name: job.result.name, flawTitle: job.result.flawTitle, verdict: job.result.verdict, weak: job.result.weak });
    setStep('verdict');
  }, [isOpen, job]);

  useEffect(() => {
    if (!isOpen || !job) return;
    if (job.status === 'truncated' || job.status === 'error') {
      setStep('error');
      setError(job.error ?? FAILED);
    }
  }, [isOpen, job]);

  const doGenerate = () => {
    setError('');
    try {
      startFinalJob({ settings, attrNames, facts: collectFinalBossFacts() });
    } catch (err) {
      setError(err instanceof Error ? err.message : FAILED);
      setStep('error');
    }
  };

  const canResume = job?.status === 'truncated' && !!job.partial && job.resumes < REVEAL_RESUME_LIMIT;
  const told = step === 'verdict' && !!verdict && !generating;

  return (
    <>
      <ModalPortal>
        <ShadowWarningOverlay
          isOpen={warn}
          shadowName={verdict?.name ?? ''}
          level={6}
          gold
          weakAttribute={verdict?.weak}
          weakAttributeName={verdict ? attrNames[verdict.weak] : undefined}
          onDone={() => { setWarn(false); ackFinalJob(); onClose(); }}
        />
      </ModalPortal>
      {/* 生成的头 30 秒和判词那一屏都退不出去（判词只能往前走）；预警演出那一段归 ShadowWarningOverlay 自己管，同样不给退 */}
      <SheetModal
        isOpen={isOpen && !warn} onClose={onClose} busy={(!!generating && !canLeave) || told} title="伪神显形" stage="final" ghost="FINAL"
        titleSide={generating ? <span className="tk-clock">{clock}</span> : undefined} closable={!told && (!generating || canLeave)}
      >
        <RiteView gold level={6} seen={told || generating ? 3 : 0} busy={generating} place="顶阙" name={told ? verdict.name : <>伪神</>} />
        <div className="ri-body">
          {generating ? (
            <RiteThinking
              line={copyText('它正在翻你的记录……')} text={job?.shown ?? ''} canLeave={canLeave} note="它读得很慢。可以先去别处，读完了会回来找你。"
              options={[{ label: copyText('转到后台'), kind: 'primary', onClick: onClose }]}
            />
          ) : told ? (
            <div className="ri-told">
              <p className="ri-over">它给你的结论</p>
              <h3 className="ri-flaw" style={{ '--fs': fitPx(verdict.flawTitle, 290, 38) } as CSSProperties}>{verdict.flawTitle}</h3>
              <RiteTalk name={verdict.name}>「{verdict.verdict}」</RiteTalk>
              <RiteHint>这句话是它写的，不是判决。<br />它的破绽在【{attrNames[verdict.weak]}】——你最拿得出手的那一面。</RiteHint>
              <Choices options={[{ label: copyText('那就去反驳它'), kind: 'primary', onClick: () => { playSound('/battle-impact.mp3', 0.7); setWarn(true); } }]} />
            </div>
          ) : step === 'error' ? (
            <RiteTrouble
              error={error}
              hint={canResume ? <>它说到一半断了。可以让它接着说完，或者重来。</> : <>顶阙不提供手动模式——它必须读得懂你，才能显形。</>}
              model={job?.modelLabel ? <>这一步用的是「深思熟虑」档：<span className="inline-block">{job.modelLabel}</span>。可以在「设置 → AI 服务 → 模型分档」换个模型，重试就会用新的。</> : undefined}
              options={[
                { label: copyText('以后再说'), kind: 'cancel', onClick: onClose },
                { label: copyText('重试'), kind: canResume ? 'plain' : 'primary', onClick: () => { if (job) retryFinalJob(); else doGenerate(); } },
                ...(canResume ? [{ label: copyText('让它说完'), kind: 'primary' as const, onClick: () => resumeFinalJob() }] : []),
              ]}
            />
          ) : (
            <>
              <RiteTalk>五个区层都被你走完了。可塔顶之上还有一层——它一直在那里，只是在你走完之前，它不允许自己被看见。</RiteTalk>
              <RiteHint>上面的东西会先读你：你的每一条记录、每一次断链、每一张过期的宣告。然后它会用读到的东西，替你写一句结论。</RiteHint>
              <RiteHint>这是一次性的。它显形之后，深渊回廊要等它倒下才会开。</RiteHint>
              <Choices options={[{ label: copyText('以后再说'), kind: 'cancel', onClick: onClose }, { label: copyText('让它读'), kind: 'primary', onClick: doGenerate }]} />
            </>
          )}
        </div>
      </SheetModal>
    </>
  );
}
