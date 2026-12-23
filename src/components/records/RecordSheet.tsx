/**
 * 「记一件事」：写一句话 → 按关键词算出每项加几点（不满意可以再交给 AI 评一遍，或自己调）→ 保存。
 * 一直挂在页面上：关掉再打开，写了一半的话还在；算好的点数和待存的图随关闭清掉。
 */
import { useEffect, useRef, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { CameraIcon, ImageIcon } from '@/components/settingsIcons';
import { Stepper } from '@/components/Stepper';
import { WishMountPicker } from '@/components/wish/WishMountPicker';
import { t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { AltButton, Chips, Field, FormError, FormNote } from '@/ui/dialog/parts';
import { addActivityImages, MAX_IMAGES_PER_ACTIVITY, prepareActivityImage } from '@/utils/activityImages';
import type { PreparedImage } from '@/utils/activityImages';
import { getVisionAIConfig } from '@/utils/aiClient';
import { downscaleDataUrl, readAsDataUrl } from '@/utils/imageCrop';
import { extractActivitiesFromImage } from '@/utils/visionIntake';
import type { ActivityIntakeItem } from '@/utils/visionIntake';
import { prefetchWeather, weatherConfigOf } from '@/utils/weather';
import { AttachChip } from './AttachChip';

type Points = Record<AttributeId, number>;
const ZERO: Points = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
export interface SavedRecord { description: string; points: Points; important: boolean; hint: { achievements: number; skills: number } }

export const RecordSheet = ({ open, backdate, onClose, onSaved }: { open: boolean; /** 补录到哪天（YYYY-MM-DD），记今天的就是 null */ backdate: string | null; onClose: () => void; onSaved: (r: SavedRecord) => void }) => {
  const settings = useAppStore((s) => s.settings), names = settings.attributeNames;
  const [text, setText] = useState(''), [points, setPoints] = useState<Points>(ZERO), [scored, setScored] = useState(false);
  const [star, setStar] = useState(false), [wish, setWish] = useState<string | undefined>(undefined), [saving, setSaving] = useState(false);

  // 保存那一刻要有一份半小时内的天气：打开时顺手取一次（缓存还新、没配天气时什么也不做）
  useEffect(() => { if (open) prefetchWeather(weatherConfigOf(useAppStore.getState().settings)); }, [open]);

  // ── 配图。每次保存 / 清空换一代，还在压的图回来时对不上代就丢掉，不会挂到下一条上 ──
  const [images, setImages] = useState<PreparedImage[]>([]), [imgBusy, setImgBusy] = useState(false), [imgHint, setImgHint] = useState('');
  const [shot, setShot] = useState<PreparedImage | null>(null), turn = useRef(0), pickImages = useRef<HTMLInputElement>(null), room = MAX_IMAGES_PER_ACTIVITY - images.length;
  const dropImages = () => { turn.current += 1; setImages([]); setShot(null); setImgHint(''); };
  const attach = async (files: File[]) => {
    if (!files.length || imgBusy) return;
    setImgBusy(true); setImgHint('');
    const mine = turn.current;
    try {
      const take = files.slice(0, Math.max(0, room)), done: PreparedImage[] = [];
      for (const f of take) done.push(await prepareActivityImage(f));
      if (mine !== turn.current) return;
      setImages((v) => [...v, ...done].slice(0, MAX_IMAGES_PER_ACTIVITY));
      if (files.length > take.length) setImgHint(`一条记录最多 ${MAX_IMAGES_PER_ACTIVITY} 张，多出的没有加`);
    } catch (e) {
      setImgHint(e instanceof Error ? e.message : '图片处理失败');
    } finally { setImgBusy(false); }
  };

  // ── 读图代打字（配了看图的模型才有）：运动、背单词、读书 App 的截图读成一句话。读出好几条就列出来挑 ──
  const vision = !!getVisionAIConfig(settings), pickShot = useRef<HTMLInputElement>(null);
  const [reading, setReading] = useState(false), [readHint, setReadHint] = useState(''), [found, setFound] = useState<ActivityIntakeItem[]>([]);
  const append = (s: string) => setText((v) => (v.trim() ? `${v.trim()}；${s}` : s));
  const read = async (f: File) => {
    if (reading) return;
    setReading(true); setReadHint(''); setFound([]);
    try {
      const url = await downscaleDataUrl(await readAsDataUrl(f)), mine = turn.current;
      void prepareActivityImage(f).then((x) => { if (mine === turn.current) setShot(x); }).catch(() => setShot(null));
      const items = await extractActivitiesFromImage(url, settings, names);
      if (!items.length) setReadHint('这张截图里没读出可入档的事，换一张试试');
      else if (items.length === 1) { append(items[0].text); setReadHint('已经填进去了，点「分析关键词」算点数'); }
      else setFound(items);
    } catch (e) {
      setReadHint(e instanceof Error ? e.message : '解析失败，稍后再试');
    } finally { setReading(false); }
  };

  // ── 算点数 ──
  const [thinking, setThinking] = useState(false), [aiError, setAiError] = useState(''), [aiWhy, setAiWhy] = useState(''), ctrl = useRef<AbortController | null>(null);
  const score = () => {
    if (!text.trim()) return;
    const next = { ...ZERO };
    for (const rule of settings.keywordRules) if (rule.keywords.some((k) => text.includes(k))) next[rule.attribute as AttributeId] += rule.points;
    setPoints(next); setScored(true); setAiError(''); setAiWhy('');
  };
  const scoreByAI = async () => {
    if (!text.trim() || thinking) return;
    setThinking(true); setAiError('');
    ctrl.current?.abort();
    const mine = ctrl.current = new AbortController();
    try {
      const { analyzeActivityAI } = await import('@/utils/activityAI');
      const r = await analyzeActivityAI(text, names, settings, mine.signal);
      setPoints(r.points as Points); setAiWhy(r.reason || '');
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) setAiError(e instanceof Error ? e.message : String(e));
    } finally { setThinking(false); }
  };

  const close = () => { onClose(); setScored(false); dropImages(); };
  const save = async () => {
    if (!text.trim() || saving) return;
    if (imgBusy) { setImgHint('图片还在处理，稍等一下再保存'); return; }
    setSaving(true);
    try {
      // 补录：时间落在那天中午，免得时区一偏掉到前后一天
      const r = await useAppStore.getState().addActivity(text, points, 'local', { important: star, date: backdate ? new Date(`${backdate}T12:00:00`) : undefined, wishId: wish });
      if (images.length) await addActivityImages(r.activityId, images).catch((e) => console.warn('[activities] attach images failed', e));
      onSaved({ description: text, points, important: star, hint: r.unlockHints });
      dropImages(); setText(''); setScored(false); setPoints(ZERO); setStar(false); setWish(undefined); setAiError(''); setAiWhy(''); setReadHint(''); setFound([]);
    } finally { setSaving(false); }
  };
  const [, bm, bd] = backdate?.split('-').map(Number) ?? [];

  return (
    <SheetModal
      isOpen={open} onClose={close} busy={saving} title={backdate ? `补录 ${bm} 月 ${bd} 日` : '记录一件事'}
      footer={scored ? (
        <div className="flex items-center gap-3">
          <label className="flex flex-1 cursor-pointer items-center gap-2 text-sm font-bold text-gray-800 dark:text-gray-100"><input type="checkbox" checked={star} onChange={(e) => setStar(e.target.checked)} />这很重要</label>
          <button type="button" onClick={() => void save()} disabled={saving} className="flex-1 bg-primary text-white">保存</button>
        </div>
      ) : <button type="button" onClick={score} disabled={!text.trim()} className="w-full bg-primary text-white disabled:opacity-50">分析关键词</button>}
    >
      {/* 附件按钮收在输入框里最下面一行 */}
      <div className="relative">
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={4} autoFocus aria-label="做了什么" placeholder="描述你刚才做了什么..."
          className="with-toolbar w-full resize-none rounded-2xl border border-gray-200 px-4 pb-12 pt-3 text-sm focus:border-primary focus:outline-none dark:border-gray-700 dark:bg-gray-800 dark:text-white"
        />
        <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex flex-wrap items-center gap-1.5 [&>*]:pointer-events-auto">
          {vision && <AttachChip icon={<CameraIcon className="h-4 w-4" />} label={reading ? '正在读图…' : '读图代打字'} disabled={reading} onClick={() => pickShot.current?.click()} />}
          <AttachChip icon={<ImageIcon className="h-4 w-4" />} seed={57} active={images.length > 0} disabled={imgBusy || room <= 0} label={imgBusy ? '处理中…' : images.length ? `已附 ${images.length} 张` : '附一张图'} onClick={() => pickImages.current?.click()} />
        </div>
      </div>
      {/* 先把文件拷出来再清 value：Chromium 的 FileList 是活的，清 value 会把它原地清空 */}
      <input ref={pickImages} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void attach(files); }} />
      <input ref={pickShot} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void read(f); }} />

      <div className="mt-3 space-y-4 empty:hidden">
        {images.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {images.map((x, i) => (
              <div key={i} className="relative h-16 w-16">
                <img src={x.thumbDataUrl} alt="" className="h-full w-full rounded-lg object-cover" draggable={false} />
                <button type="button" data-plain aria-label="移除这张图" onClick={() => setImages((v) => v.filter((_, k) => k !== i))} className="absolute -right-2 -top-2 grid h-8 w-8 place-items-center"><span aria-hidden className="grid h-5 w-5 place-items-center rounded-full bg-black/70 text-xs leading-none text-white">×</span></button>
              </div>
            ))}
          </div>
        )}
        {(imgHint || readHint) && <FormNote>{imgHint || readHint}</FormNote>}
        {shot && room > 0 && !images.includes(shot) && <AltButton className="vf-sm" onClick={() => setImages((v) => [...v, shot].slice(0, MAX_IMAGES_PER_ACTIVITY))}>顺便把这张截图附上</AltButton>}
        {found.length > 0 && (
          <Field label="读出了几条，点一下加进去" group>
            <Chips label="读出来的记录" value={-1} items={found.map((x, i) => ({ value: i, label: `${x.text}${x.attribute ? ` · ${names[x.attribute]}` : ''}` }))} onPick={(i) => { append(found[i].text); setFound((v) => v.filter((_, k) => k !== i)); }} />
          </Field>
        )}
        {scored && (
          <>
            <Field label="调整点数" group>
              <div className="space-y-2">
                {(Object.keys(names) as AttributeId[]).map((k) => (
                  <div key={k} className="flex items-center justify-between"><b className="text-sm">{names[k]}</b><Stepper value={points[k] ?? 0} min={0} max={5} onChange={(v) => setPoints((p) => ({ ...p, [k]: v }))} aria-label={`${names[k]}点数`} /></div>
                ))}
              </div>
            </Field>
            <AltButton className="w-full" onClick={() => void scoreByAI()} disabled={!text.trim() || thinking}>{thinking ? 'AI 正在想…' : '让 AI 再评一遍'}</AltButton>
            {aiError ? <FormError>{`AI 分析失败：${aiError}`}</FormError> : aiWhy ? <FormNote>{aiWhy}</FormNote> : null}
            <WishMountPicker value={wish} onChange={setWish} />
          </>
        )}
        {backdate && <FormNote>{t('record.back.note')}</FormNote>}
      </div>
    </SheetModal>
  );
};
