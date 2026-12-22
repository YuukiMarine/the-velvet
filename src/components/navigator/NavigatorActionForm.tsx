/**
 * NavigatorActionForm — 黑猫菜单层的统一迷你表单（与确认卡同构：表单产出的就是 NavigatorDraft）。
 *
 * 用途双栖（已确认设计）：
 *   1. chips 直接新建（空白草稿）；2. 确认卡上「编辑」回改参数（带值草稿）。
 * 提交只回传草稿，不落库——落库统一走确认卡的「确认」（executeDraft）。
 * 记账不在这里：用记账页那张 EntrySheet（LedgerCardSheets，第 38 批 t）。
 * 外壳和小件都是标准件（SheetModal + ui/dialog/parts）；自定义主题的助手窗恒为暗色，表单跟着走暗的那套。
 */
import { useEffect, useRef, useState } from 'react';
import type { AttributeId } from '@/types';
import { TRIAL_ATTR_MAX, TRIAL_PRESETS, TRIAL_ROUNDS_MAX, TRIAL_RUN_POINT_CAP, TRIAL_STOPWATCH_PASS_MIN, attrsOf, splitAttrs } from '@/utils/trial';
import { fineIfStarted } from '@/utils/trialRun';
import { roundsOf } from '@/utils/navigatorTrial';
import { WishMountPicker } from '@/components/wish/WishMountPicker';
import {
  ACTION_META, ATTR_IDS, draftReady, navAttrName,
  type FormDraft,
} from '@/utils/navigatorRegistry';
import { SheetModal } from '@/components/SheetModal';
import { Stepper } from '@/components/Stepper';
import { AltButton, CheckRow, Chips, Field, SheetActions } from '@/ui/dialog/parts';
import { useAppStore, toLocalDateKey } from '@/store';
import { prepareActivityImage, MAX_IMAGES_PER_ACTIVITY, type PreparedImage } from '@/utils/activityImages';

/** 助手窗的频道皮（主题→频道映射在调用方）；neutral = 自定义主题 */
export type NavFormChannel = 'p3' | 'p4' | 'p5' | 'neutral';

interface Props {
  /** null = 关闭 */
  draft: FormDraft | null;
  channel: NavFormChannel;
  /** 记录卡随草稿一起回传的图片（第 28 批）：没确认前只在内存里，确认时随记录存 */
  images?: PreparedImage[];
  onSubmit: (d: FormDraft, images: PreparedImage[]) => void;
  onClose: () => void;
}

/** 垫在面板底下的英文大字（蓝、黄） */
const FORM_GHOST: Record<FormDraft['kind'], string> = {
  activity: 'LOG',
  todo: 'TODO',
  completeTodo: 'DONE',
  editTodo: 'EDIT',
  bigdeal: 'DEAL',
  remember: 'MEMO',
  forget: 'FADE',
  trial: 'FOCUS',
};

/** 正计时在「试炼多久」那排里的值（倒计时的都是分钟数） */
const STOPWATCH = 0;

/** 五个属性一排，和任务页那张表一样 */
const AttrChips = ({ value, onPick }: { value: AttributeId; onPick: (id: AttributeId) => void }) => (
  <Chips cols={5} label="绑定属性" value={value} onPick={onPick} items={ATTR_IDS.map((id) => ({ value: id, label: navAttrName(id) }))} />
);

const DailyChips = ({ daily, onPick }: { daily: boolean; onPick: (daily: boolean) => void }) => (
  <Chips
    label="频率"
    value={daily ? 'daily' : 'once'}
    onPick={(v) => onPick(v === 'daily')}
    items={[{ value: 'once', label: <span>单次</span> }, { value: 'daily', label: <span>每日</span> }]}
  />
);

/** 截止日 + 时刻 + 清除（第 28 批）：只记日子和几点，不发通知 */
const DeadlineInputs = ({ id, date, time, min, onDate, onTime, onClear }: {
  id: string; date: string; time: string; min?: string; onDate: (v: string) => void; onTime: (v: string) => void; onClear: () => void;
}) => (
  <div className="flex flex-wrap items-center gap-2">
    <input id={id} type="date" value={date} min={min} onChange={(e) => onDate(e.target.value)} className="min-w-[9.5rem] flex-1 px-3 py-2" />
    {date && <input type="time" aria-label="截止时刻" value={time} onChange={(e) => onTime(e.target.value)} className="min-h-11 w-[7.5rem] px-3 py-2" />}
    {date && <AltButton className="vf-sm" onClick={onClear}>清除</AltButton>}
  </div>
);

export const NavigatorActionForm = ({ draft, channel, images, onSubmit, onClose }: Props) => {
  // key 由调用方通过重新挂载保证草稿刷新（draft 变化即换 key），这里持一份可编辑副本
  const [d, setD] = useState<FormDraft | null>(draft);
  if (draft !== null && d === null) setD(draft);
  if (draft === null && d !== null) setD(null);
  // 记录卡的图片（第 28 批）：表单打开时从卡上现有的接过来；最多 3 张；选图时压成配图规格（与记录页同一套）
  const imagesRef = useRef(images);
  imagesRef.current = images;
  const [imgs, setImgs] = useState<PreparedImage[]>(() => images ?? []);
  const [imgBusy, setImgBusy] = useState(false);
  const [imgHint, setImgHint] = useState<string | null>(null);
  const imgFileRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (draft) { setImgs(imagesRef.current ?? []); setImgHint(null); }
  }, [draft]);
  const addImages = async (files: File[]) => {
    if (!files.length || imgBusy) return;
    setImgBusy(true);
    setImgHint(null);
    try {
      const room = MAX_IMAGES_PER_ACTIVITY - imgs.length;
      const take = files.slice(0, Math.max(0, room));
      const prepared: PreparedImage[] = [];
      for (const f of take) prepared.push(await prepareActivityImage(f));
      setImgs((prev) => [...prev, ...prepared].slice(0, MAX_IMAGES_PER_ACTIVITY));
      if (files.length > take.length) setImgHint(`一条记录最多 ${MAX_IMAGES_PER_ACTIVITY} 张，多出的没有加`);
    } catch (e) {
      setImgHint(e instanceof Error ? e.message : '图片处理失败');
    } finally {
      setImgBusy(false);
    }
  };
  if (typeof document === 'undefined') return null;

  const patch = (p: Partial<FormDraft>) => setD((prev) => (prev ? ({ ...prev, ...p } as FormDraft) : prev));

  const ready = !!d && draftReady(d);
  const submit = () => { if (d && ready) onSubmit(d, d.kind === 'activity' ? imgs : []); };

  // 字色写在这一层：forceDark 只管控件，说明和裸文字不会自己变浅（白天的自定义主题会成深底黑字）
  const body = d && (
    <div className="space-y-5 text-gray-900 dark:text-gray-100">
      {d.kind === 'remember' && (
        <Field label="要记住的事（写成关于你的一句话）" hint="会置顶记下，不会被遗忘；记事本里随时能改、能删。">
          <textarea
            value={d.text}
            onChange={(e) => patch({ text: e.target.value.slice(0, 80) })}
            rows={3}
            placeholder="例：我对花生过敏"
            aria-label="要记住的事"
            className="w-full resize-none px-3 py-2"
          />
        </Field>
      )}
      {d.kind === 'forget' && (
        <Field label="要忘掉的这条" hint="确认后它不再想起、不再提；记事本的「已作废」里还能看到。" group>
          <p className="vf-group whitespace-pre-wrap text-[15px] font-bold leading-relaxed [overflow-wrap:anywhere]">{d.memoText}</p>
        </Field>
      )}
      {d.kind === 'activity' && (
        <>
          {/* 挂到愿望（PRD_V2.6 §1.3）：黑猫这张卡也要有，否则从黑猫记的事永远不计入愿望进度 */}
          <WishMountPicker compact value={d.wishId} onChange={(wishId) => patch({ wishId })} />
          <Field label="做了什么">
            <textarea
              id="nav-form-text"
              autoFocus
              rows={3}
              value={d.text}
              onChange={(e) => patch({ text: e.target.value })}
              placeholder="用一句话描述你的行动…"
              className="w-full resize-none px-3 py-2"
            />
          </Field>
          <Field label="加点（0–5）" group>
            <div className="vf-group space-y-2">
              {ATTR_IDS.map((id) => (
                <div key={id} className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm font-bold">{navAttrName(id)}</span>
                  <Stepper value={d.points[id]} min={0} max={5} aria-label={`${navAttrName(id)}点数`} onChange={(v) => patch({ points: { ...d.points, [id]: v } })} />
                </div>
              ))}
            </div>
          </Field>
          <CheckRow checked={d.important} onChange={(important) => patch({ important })} title="重要事件" />
          {/* 图片（第 28 批）：最多 3 张，确认时随记录存进图片表（卡片没确认就只在内存里） */}
          <Field label={<span>图片（可选，最多 {MAX_IMAGES_PER_ACTIVITY} 张）</span>} hint={imgHint} group>
            <div className="flex flex-wrap items-center gap-3" data-form-images>
              {imgs.map((im, i) => (
                <span key={i} className="relative inline-block">
                  <img src={im.thumbDataUrl} alt={`附图 ${i + 1}`} className="h-14 w-14 rounded-lg object-cover" draggable={false} />
                  <button
                    type="button"
                    aria-label="移除这张图"
                    onClick={() => setImgs((prev) => prev.filter((_, j) => j !== i))}
                    className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-xs font-black text-white"
                  >
                    ✕
                  </button>
                </span>
              ))}
              {imgs.length < MAX_IMAGES_PER_ACTIVITY && (
                <>
                  <input
                    ref={imgFileRef}
                    data-testid="card-image-input"
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void addImages(files); }}
                  />
                  <AltButton className="vf-sm" onClick={() => imgFileRef.current?.click()} disabled={imgBusy}>
                    {imgBusy ? '处理中…' : imgs.length ? '＋ 再加一张' : '＋ 添加图片'}
                  </AltButton>
                </>
              )}
            </div>
          </Field>
        </>
      )}

      {d.kind === 'todo' && (
        <>
          <Field label="任务名">
            <input
              id="nav-form-title"
              autoFocus
              value={d.title}
              onChange={(e) => patch({ title: e.target.value })}
              placeholder="要做的事…"
              className="w-full px-3 py-2"
            />
          </Field>
          <Field label="绑定属性" group>
            {/* 主属性切到与副属性同名时清掉副奖励，避免同维双发 */}
            <AttrChips value={d.attribute} onPick={(id) => patch(d.extraAttribute === id ? { attribute: id, extraAttribute: null } : { attribute: id })} />
          </Field>
          <Field label="奖励点数" group row>
            <Stepper value={d.points} min={1} max={5} aria-label="奖励点数" onChange={(points) => patch({ points })} />
          </Field>
          <Field label="频率" group row>
            <DailyChips daily={d.repeatDaily} onPick={(repeatDaily) => patch({ repeatDaily })} />
          </Field>
          <Field label="副奖励（可选）" group>
            <Chips
              cols={5}
              label="副奖励"
              value={d.extraAttribute ?? 'none'}
              onPick={(v) => patch({ extraAttribute: v === 'none' ? null : v })}
              items={[{ value: 'none' as const, label: <span>无</span> }, ...ATTR_IDS.filter((id) => id !== d.attribute).map((id) => ({ value: id, label: navAttrName(id) }))]}
            />
          </Field>
          {d.extraAttribute && (
            <Field label={<span>{navAttrName(d.extraAttribute)} 点数</span>} group row>
              <Stepper value={d.extraPoints} min={1} max={5} aria-label="副奖励点数" onChange={(extraPoints) => patch({ extraPoints })} />
            </Field>
          )}
          {/* 截止与每日互斥（填了日子就按单次） */}
          {!d.repeatDaily && (
            <Field label={<label htmlFor="nav-form-todo-deadline">截止（可选）</label>} group>
              <DeadlineInputs
                id="nav-form-todo-deadline"
                date={d.deadline ?? ''}
                time={d.deadlineTime ?? ''}
                min={toLocalDateKey()}
                onDate={(v) => patch({ deadline: v || undefined, ...(v ? {} : { deadlineTime: undefined }) })}
                onTime={(v) => patch({ deadlineTime: v || undefined })}
                onClear={() => patch({ deadline: undefined, deadlineTime: undefined })}
              />
            </Field>
          )}
        </>
      )}

      {d.kind === 'trial' && (() => {
        // 开一场试炼（第 38 批 n）：和试炼页立约那几项一样——做什么、记在哪几项、多长时间
        const boundTodo = d.todoId ? useAppStore.getState().todos.find((t) => t.id === d.todoId) : undefined;
        // 助手给的时长不在那几档里（比如 40 分）：多出一枚选中的档位，别悄悄改成别的
        const spans = TRIAL_PRESETS.includes(d.minutes) ? TRIAL_PRESETS : [...TRIAL_PRESETS, d.minutes].sort((a, b) => a - b);
        const picked = attrsOf(d);
        const full = picked.length >= TRIAL_ATTR_MAX;
        // 至少留一项：剩最后一项时点它不动
        const toggleAttr = (id: AttributeId) => {
          const on = picked.includes(id);
          if (on ? picked.length === 1 : full) return;
          patch({ more: undefined, ...splitAttrs(on ? picked.filter((k) => k !== id) : [...picked, id]) });
        };
        const fined = fineIfStarted(d);
        return (
          <>
            <Field label="这一场做什么" hint={boundTodo && `对着任务「${boundTodo.title}」开的：通过以后可以顺手勾掉它。`}>
              <input
                id="nav-form-trial-label"
                autoFocus
                value={d.label}
                onChange={(e) => patch({ label: e.target.value.slice(0, 60) })}
                placeholder="可以不写"
                className="w-full px-3 py-2"
              />
            </Field>
            <Field label="记在哪几项" hint={full ? `最多 ${TRIAL_ATTR_MAX} 项，想换先点掉一项。` : `最多 ${TRIAL_ATTR_MAX} 项，一场的点数加起来最多 +${TRIAL_RUN_POINT_CAP}。`} group>
              <Chips
                cols={5}
                label={`记在哪几项属性，最多 ${TRIAL_ATTR_MAX} 项`}
                value={picked}
                onPick={toggleAttr}
                items={ATTR_IDS.map((id) => ({ value: id, label: navAttrName(id), disabled: full && !picked.includes(id) }))}
              />
            </Field>
            <Field label="试炼多久" hint={d.mode === 'stopwatch' && `满 ${TRIAL_STOPWATCH_PASS_MIN} 分钟算通过，自己收工。`} group>
              <Chips
                label="试炼多久"
                value={d.mode === 'stopwatch' ? STOPWATCH : d.minutes}
                onPick={(m) => patch(m === STOPWATCH ? { mode: 'stopwatch' } : { mode: 'countdown', minutes: m })}
                items={[...spans.map((m) => ({ value: m, label: <span>{m} 分</span> })), { value: STOPWATCH, label: <span>正计时</span> }]}
              />
            </Field>
            {d.mode === 'countdown' && (
              <Field
                label="连着几场"
                hint={<span>{roundsOf(d) > 1 ? '中间会歇，歇完自动接下一场；确认后马上开始。' : '走满算通过；确认后钟马上开始走。'}{fined && `没走满扣 1 点${fined}。`}</span>}
                group
              >
                <Chips
                  cols={TRIAL_ROUNDS_MAX}
                  label="连着几场"
                  value={roundsOf(d)}
                  onPick={(n) => patch({ rounds: n > 1 ? n : undefined })}
                  items={Array.from({ length: TRIAL_ROUNDS_MAX }, (_, i) => ({ value: i + 1, label: <span>{i + 1} 场</span> }))}
                />
              </Field>
            )}
          </>
        );
      })()}

      {d.kind === 'editTodo' && (() => {
        // 改待办（第 13 轮）：表单里显示「改后的样子」，跟原任务一样的字段存成 undefined——卡片只列真正改了的
        const orig = useAppStore.getState().todos.find((t) => t.id === d.todoId);
        if (!orig) return <p className="text-sm font-bold">这条任务已经不在清单里了。</p>;
        const curTitle = d.title ?? orig.title;
        const curAttr = d.attribute ?? orig.attribute;
        const curPoints = d.points ?? orig.points;
        const curDaily = d.repeatDaily ?? !!orig.repeatDaily;
        const curDeadline = d.deadline ?? orig.deadline ?? '';
        const curTime = d.deadlineTime ?? orig.deadlineTime ?? '';
        const setTime = (v: string) => patch({ deadlineTime: v === (orig.deadlineTime ?? '') ? undefined : v });
        const setPoints = (v: number) => patch({ points: v === orig.points ? undefined : v });
        const setDaily = (v: boolean) => patch({
          repeatDaily: v === !!orig.repeatDaily ? undefined : v,
          // 每日与截止互斥：改成每日就清截止
          ...(v && curDeadline ? { deadline: orig.deadline ? '' : undefined } : {}),
        });
        const setDeadline = (v: string) => patch({
          deadline: v === (orig.deadline ?? '') ? undefined : v,
          ...(v && curDaily ? { repeatDaily: orig.repeatDaily ? false : undefined } : {}),
        });
        return (
          <>
            <p className="text-sm font-bold [overflow-wrap:anywhere]">修改「{orig.title}」</p>
            <Field label="这条任务" group>
              <Chips
                label="这条任务"
                value={d.archive ? 'archive' : 'keep'}
                onPick={(v) => patch({ archive: v === 'archive' ? true : undefined })}
                items={[{ value: 'keep', label: <span>继续做</span> }, { value: 'archive', label: <span>不做了（移到归档）</span> }]}
              />
            </Field>
            {!d.archive && (
              <>
                <Field label="任务名">
                  <input
                    id="nav-form-edit-title"
                    value={curTitle}
                    onChange={(e) => patch({ title: e.target.value === orig.title ? undefined : e.target.value })}
                    className="w-full px-3 py-2"
                  />
                </Field>
                <Field label="绑定属性" group>
                  <AttrChips value={curAttr} onPick={(id) => patch({ attribute: id === orig.attribute ? undefined : id })} />
                </Field>
                <Field label="奖励点数" group row>
                  <Stepper value={curPoints} min={1} max={5} aria-label="奖励点数" onChange={setPoints} />
                </Field>
                {!orig.isBigDeal && (
                  <Field label="频率" group row><DailyChips daily={curDaily} onPick={setDaily} /></Field>
                )}
                {!curDaily && (
                  <Field label={<label htmlFor="nav-form-edit-deadline">截止日（可空）</label>} group>
                    <DeadlineInputs
                      id="nav-form-edit-deadline"
                      date={curDeadline}
                      time={curTime}
                      onDate={setDeadline}
                      onTime={setTime}
                      onClear={() => { setDeadline(''); if (orig.deadlineTime) patch({ deadlineTime: '' }); }}
                    />
                  </Field>
                )}
              </>
            )}
          </>
        );
      })()}

      {d.kind === 'bigdeal' && (
        <>
          <Field label="这件大事">
            <input
              id="nav-form-deal-title"
              autoFocus
              value={d.title}
              onChange={(e) => patch({ title: e.target.value })}
              placeholder="想搞定的一件大事…"
              className="w-full px-3 py-2"
            />
          </Field>
          <Field label="拆好的小步（可改可删）" group>
            <div className="space-y-2">
              {d.steps.map((s, i) => (
                <div key={i} className="flex items-center gap-1">
                  <input
                    value={s}
                    onChange={(e) => patch({ steps: d.steps.map((x, j) => (j === i ? e.target.value : x)) })}
                    placeholder="一个够得着的小步…"
                    className="min-w-0 flex-1 px-3 py-2"
                  />
                  <button
                    type="button"
                    aria-label="删除这一步"
                    onClick={() => patch({ steps: d.steps.filter((_, j) => j !== i) })}
                    className="shrink-0 p-2.5 text-base font-black text-gray-500 dark:text-gray-400"
                  >
                    ✕
                  </button>
                </div>
              ))}
              <AltButton className="vf-sm" onClick={() => patch({ steps: [...d.steps, ''] })}>+ 再加一步</AltButton>
            </div>
          </Field>
          <Field label={<span>绑定属性 · 每步 +{d.points}</span>} group>
            <AttrChips value={d.attribute} onPick={(attribute) => patch({ attribute })} />
          </Field>
          <Field label="截止日（可选）">
            <input id="nav-form-deal-deadline" type="date" value={d.deadline} onChange={(e) => patch({ deadline: e.target.value })} className="w-full px-3 py-2" />
          </Field>
        </>
      )}
    </div>
  );

  return (
    <SheetModal
      isOpen={draft !== null && d !== null}
      onClose={onClose}
      title={d ? ACTION_META[d.kind].label : undefined}
      ghost={d ? FORM_GHOST[d.kind] : undefined}
      forceDark={channel === 'neutral'}
      footer={<SheetActions ok={<span>写好了</span>} onOk={submit} onCancel={onClose} disabled={!ready} />}
    >
      {body}
    </SheetModal>
  );
};
