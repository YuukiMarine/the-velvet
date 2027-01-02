/** 首页「写一句」：不用离开首页，写完回车就记下。点数按关键词规则算；想细写、配图、让 AI 配点，去记录页 */
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { showLkToast } from '@/components/ledger/ui/toast';
import { t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { goPage, runAct } from '@/flow/acts';
import { triggerNavFeedback, triggerSuccessFeedback } from '@/utils/feedback';
import { pointsByKeywords } from '@/utils/keywordPoints';
import { prefetchWeather, weatherConfigOf } from '@/utils/weather';
import { HomeSection, Plate, PlateKey } from './HomeSection';

export const LineBox = ({ className }: { className?: string }) => {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), box = useRef<HTMLInputElement>(null);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const line = text.trim();
    if (!line) { box.current?.focus(); return; }
    if (busy) return;
    setBusy(true);
    try {
      const st = useAppStore.getState(), points = pointsByKeywords(line, st.settings.keywordRules);
      await st.addActivity(line, points, 'local');
      const got = (Object.entries(points) as Array<[AttributeId, number]>).filter(([, n]) => n > 0).map(([id, n]) => `${st.settings.attributeNames[id]} +${n}`).join('、');
      setText('');
      triggerSuccessFeedback();
      showLkToast({ text: got ? t('flow.line.got', { got }) : t('flow.line.ok'), icon: 'okc', action: { label: t('flow.line.see'), run: () => goPage('activities') } });
    } finally { setBusy(false); }
  };
  return (
    <HomeSection className={className} bare title={t('flow.line')} attrs={{ 'data-home': 'line' }} meta={<button type="button" className="hf-more" onClick={() => { triggerNavFeedback(); runAct('record'); }}>{t('flow.line.more')}<span aria-hidden> ›</span></button>}>
      <Plate as="form" className="hf-line" onSubmit={(e) => void save(e)}>
        {/* 样子自己画，不吃表单那一套（data-plain） */}
        <input ref={box} data-plain="1" className="hf-in" value={text} maxLength={500} enterKeyHint="done" placeholder={t('flow.line.hint')} aria-label={t('flow.line')} data-testid="home-line"
          onFocus={() => prefetchWeather(weatherConfigOf(useAppStore.getState().settings))} onChange={(e) => setText(e.target.value)} />
        <PlateKey submit disabled={busy}>{t('flow.line.save')}</PlateKey>
      </Plate>
    </HomeSection>
  );
};
