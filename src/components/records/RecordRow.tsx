/**
 * 一条记录。和任务条是同一行组件：写的话当正文排、一个字也不省，加了哪项、几点记的收在下面一行。
 * App 自己写的（解锁、升级……）只占一行小字，不和用户写的抢。
 * 点一下或按住都开菜单；照片、大事走过的每一步垫在这条的最底下。
 */
import { useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { TagShell } from '@/components/cooperation/PactTag';
import { QuestRow } from '@/components/todo/QuestRow';
import { WeatherGlyph } from '@/components/sky/WeatherGlyph';
import { t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { Activity } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { useActivityImages } from '@/utils/activityImages';
import type { ActivityImage } from '@/types';
import { trialOf } from '@/utils/trial';
import type { WeatherIcon } from '@/utils/weather';
import { gainsOf, isAutoRecord, kindName, kindShort, RecordGlyph, recordKindsOf } from './kinds';
import './record.css';
import { recordTextOf } from '@/utils/recordText';

const pad = (n: number) => String(n).padStart(2, '0');
export const clockOf = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** 一组记录行外面那层：小图、步骤线的配色和裁法按频道定在它身上 */
export const RecordBoard = ({ children, boxRef }: { children: ReactNode; boxRef?: Ref<HTMLDivElement> }) => {
  const channel = useUiChannel();
  return <div ref={boxRef} className={`rc rc-${channel === 'neutral' ? 'p0' : channel}`}>{children}</div>;
};

const Thumbs = ({ images, onOpen }: { images: ActivityImage[]; onOpen: (index: number) => void }) => (
  <div className="rc-thumbs">
    {images.map((im, i) => <button key={im.id} type="button" onClick={() => onOpen(i)} aria-label={`查看图片 ${i + 1}`}><img src={im.thumbDataUrl} alt="" draggable={false} loading="lazy" /></button>)}
  </div>
);

/** 「完成小步: 定题目（大事「X」第 1/5 步）」→「定题目」 */
const stepName = (s: string) => s.replace(/^完成小步[:：]\s*/, '').replace(/（大事「.*」第 \d+\/\d+ 步）$/, '');

const Steps = ({ steps }: { steps: Activity[] }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="rc-steps">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}><b>{t('record.steps', { n: steps.length })}</b><i aria-hidden /></button>
      {open && (steps.length ? (
        <ol>{steps.map((s) => { const d = new Date(s.date); return <li key={s.id}><span>{stepName(s.description)}</span><small>{d.getMonth() + 1}/{d.getDate()} {clockOf(d)}</small></li>; })}</ol>
      ) : <p>{t('record.steps.none')}</p>)}
    </div>
  );
};

export const RecordRow = ({ a, i, fresh = false, stepsOf, onMenu, onImage }: {
  a: Activity; i: number; /** 今天最新的那一条 */ fresh?: boolean; /** 一件大事走过的每一步，早的在前 */ stepsOf: (deal: string) => Activity[];
  /** 不给 = 只看，点不开菜单（一年前的今天） */ onMenu?: () => void; onImage: (index: number) => void;
}) => {
  const names = useAppStore((s) => s.settings.attributeNames), images = useActivityImages(a.id);
  const kinds = recordKindsOf(a), kind = kinds[0], [main, ...rest] = gainsOf(a), trial = trialOf(a), deal = kinds.includes('deal') && a.bigDealId, quiet = isAutoRecord(a) && !images.length;
  const notes: ReactNode[] = [
    ...rest.map(([k, n]) => `${names[k]} +${n}`),
    ...(a.levelUps ?? []).map((l) => t('record.level', { attr: names[l.attribute], a: l.fromLevel, b: l.toLevel })),
    // 一行小字自己就说清楚了是解锁还是升级，不用再报一遍
    ...(quiet ? [] : kinds.filter((k) => k !== 'level' || !a.levelUps?.length).map(kindName)),
    ...(kinds.includes('shadow') && a.important ? [t('record.first')] : []),
    ...(trial && !trial.passed ? [t('record.early')] : []),
    ...(a.weather?.icon && !quiet ? [<span key="w" className="rc-sky"><WeatherGlyph icon={a.weather.icon as WeatherIcon} size={14} ink="currentColor" accent="currentColor" />{a.weather.text}</span>] : []),
  ];
  return (
    <QuestRow
      i={i} full title={recordTextOf(a)} attr={main?.[0]} name={main ? names[main[0]] : kind ? kindShort(kind) : t('record.word')} points={main?.[1]}
      glyph={kind && (kind !== 'todo' || !main) ? <RecordGlyph kind={kind} /> : main ? undefined : <RecordGlyph kind="note" />}
      state={fresh && !quiet ? 'next' : 'open'} stamp={t('record.new')} star={a.important} when={clockOf(new Date(a.date))} quiet={quiet} tags={a.fromHealth && kind !== 'todo' ? <TagShell tone="plain">{'手机记的'}</TagShell> : a.backfilled && !a.fromHealth && <TagShell tone="plain">{'补记'}</TagShell>}
      notes={notes} onTap={onMenu} onHold={onMenu}
      foot={images.length || deal ? <>{deal && <Steps steps={stepsOf(deal)} />}{images.length > 0 && <Thumbs images={images} onOpen={onImage} />}</> : undefined}
    />
  );
};
