import { useCallback, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { triggerNavFeedback, triggerSuccessFeedback } from '@/utils/feedback';
import {
  LIFE_QUEST_COUNT, LIFE_QUEST_REROLLS, lifeContextNow, lifeDayKeyOf, lifeQuestDaySig, lifeQuestsFor, lifeTitleOf, normTitle, readLifeQuestDay, readLifeQuestLog,
  recordLifeQuestEvent, writeLifeQuestDay,
  type LifeQuest, type LifeQuestDay,
} from '@/utils/lifeQuests';
import { fetchWeatherNow, weatherConfigOf, weatherReady } from '@/utils/weather';
import { lifeAttrMapSig, lifeAttrSigOf, resolveLifeAttrs } from '@/utils/lifeQuestAttrMap';
import { ensureLifeQuestAiCard, ensureLifeQuestAttrMap, lifeAttrMapStatus, readLifeQuestAiCard } from '@/utils/lifeQuestAI';
import { aiConfigured } from '@/utils/aiClient';
import { usePageLive } from '@/ui/pageLive';
/** 今日生活委托（第 13 轮）：每天三张生活小事，点一下进今日任务。new 还没加 · added 加进去了 · done 做完了 */
export type LifeStatus = 'new' | 'added' | 'done';

/**
 * open：抽屉开着才定今天这批（任务页一挂载就会跑这个 hook，那时记录可能还没读完，个性化会落空）。
 * 第 16 批：出题看情境（几点、天气）和本机记下的取舍；翻到哪张、换掉哪张都记一笔（lifeQuests.ts 的 recordLifeQuestEvent）。
 * @copy
 */
export function useLifeQuests(open: boolean) {
  const { activities, todos, todoCompletions, user, settings, addTodo, getTodayTodoProgress, updateSettings } = useAppStore(useShallow((s) => ({
    activities: s.activities, todos: s.todos, todoCompletions: s.todoCompletions, user: s.user, settings: s.settings,
    addTodo: s.addTodo, getTodayTodoProgress: s.getTodayTodoProgress, updateSettings: s.updateSettings,
  })));
  // 任务页常驻：还没给人看过、收起来的时候不去要天气、也不去问 AI；每次上屏再看一眼（上次失败的也在这时重试）
  const live = usePageLive();
  const todayKey = toLocalDateKey();
  const seedKey = user?.id ?? user?.name ?? 'me';
  const [day, setDay] = useState<LifeQuestDay | null>(() => readLifeQuestDay());
  /** 本机记的是不是今天、这个用户的（第 16 批前存的没有 seed：当作本人的，升级当天不变脸） */
  const isToday = (d: LifeQuestDay | null): d is LifeQuestDay => !!d && d.date === todayKey && (d.seed ?? seedKey) === seedKey && d.items.length > 0;
  const hasToday = isToday(day);
  // 今天这批还没定：先把天气取好，打开委托板时情境里就有它（10 分钟缓存；没开天气 / 出错退避中什么都不做）
  const weatherKey = `${settings.weatherProvider ?? ''}|${settings.weatherApiHost ?? ''}|${settings.weatherCity?.lat ?? ''}|${settings.weatherCity?.lon ?? ''}|${settings.weatherApiKey ? 1 : 0}`;
  useEffect(() => {
    if (hasToday || !live) return;
    const cfg = weatherConfigOf(settings);
    if (!weatherReady(cfg)) return;
    fetchWeatherNow(cfg).catch(() => { /* 取不到就不按天气筛 */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasToday, weatherKey, live]);
  /**
   * 题目 ↔ 自定义属性的对应（第 17 批）：任务页一挂载就在后台要（属性名或题库变了会自动重要，失败的隔一阵再试），
   * 打开委托板时多半已经好了。要回来 / 失败了都 bump 一下，让下面按新状态重算。
   */
  const [mapTick, setMapTick] = useState(0);
  const mapSig = lifeAttrMapSig(settings.attributeNames);
  const aiReady = aiConfigured(settings);
  useEffect(() => {
    if (!live) return;
    let alive = true;
    void ensureLifeQuestAttrMap(settings, updateSettings).then(() => { if (alive) setMapTick((t) => t + 1); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapSig, aiReady, settings.lifeQuestAttrMap?.sig, live]);
  const mapStatus = lifeAttrMapStatus(settings);
  const attrs = resolveLifeAttrs(settings);
  // 今天这批还没定、对应关系在路上：先等一会儿（最多 12 秒），别用「改过名的几类不出」的残缺版定下一整天
  const [waitExpired, setWaitExpired] = useState(false);
  useEffect(() => { setWaitExpired(false); }, [todayKey]);
  const storedNow = open ? readLifeQuestDay() : null;
  const waiting = open && !isToday(storedNow) && !hasToday && mapStatus === 'pending' && !waitExpired;
  useEffect(() => {
    if (!waiting) return;
    const t = window.setTimeout(() => setWaitExpired(true), 12_000);
    return () => window.clearTimeout(t);
  }, [waiting]);
  // 今天这批：本机记过就用它（同一天卡片不变脸）；没记过按此刻的情境、取舍和属性对应算一批，下面的 effect 记下来
  const current = useMemo<LifeQuestDay>(() => {
    // 抽签可能已经替今天定好了一批（第 17 批）：打开时以本机记的为准；内容和手上这份一样就沿用手上这份（不换对象，免得来回重渲染）
    const stored = open ? readLifeQuestDay() : null;
    const base = isToday(stored) && !(isToday(day) && lifeQuestDaySig(day) === lifeQuestDaySig(stored)) ? stored : isToday(day) ? day : null;
    const wantSig = lifeAttrSigOf(attrs);
    if (base) {
      // 属性名改了、对应变了（第 17 批）：打开时把还没加入的那几张按新的对应重出，已加入的留着；对应还在路上就先不动
      if (open && mapStatus !== 'pending' && (base.attrSig ?? 'stock') !== wantSig) {
        const addedToday = (q: LifeQuest) => todos.some((t) => lifeDayKeyOf(t.createdAt) === todayKey && (t.lifeQuest === q.presetId || normTitle(t.title) === normTitle(q.title)));
        const kept = base.items.filter(addedToday);
        const fresh = lifeQuestsFor({
          dateKey: todayKey, seedKey, activities, todos, completions: todoCompletions, reroll: base.reroll,
          ctx: lifeContextNow(settings), log: readLifeQuestLog(seedKey), attrOf: attrs.attrOf,
          count: LIFE_QUEST_COUNT - kept.length, avoidAttrs: new Set(kept.map((q) => q.attribute)),
        }).filter((q) => !kept.some((k) => k.presetId === q.presetId));
        return { ...base, attrSource: attrs.source, attrSig: wantSig, items: [...kept, ...fresh].slice(0, LIFE_QUEST_COUNT) };
      }
      return base;
    }
    if (waiting) return { date: todayKey, seed: seedKey, reroll: 0, items: [] };
    return {
      date: todayKey, seed: seedKey, reroll: 0, attrSource: attrs.source, attrSig: wantSig,
      items: lifeQuestsFor({
        dateKey: todayKey, seedKey, activities, todos, completions: todoCompletions, reroll: 0,
        ctx: lifeContextNow(settings), log: readLifeQuestLog(seedKey), attrOf: attrs.attrOf,
      }),
    };
    // 记录 / 清单 / 设置不进依赖（同一天不变脸）；open 进依赖：打开那一刻按读完的记录重算一次再记下；
    // 对应关系要回来（mapTick / sig）、等待结束（waiting）时也重算
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day, todayKey, seedKey, open, waiting, mapTick, settings.lifeQuestAttrMap?.sig, mapSig]);
  useEffect(() => {
    if (!open || waiting || !current.items.length) return;
    if (lifeQuestDaySig(day) !== lifeQuestDaySig(current)) {
      writeLifeQuestDay(current);
      setDay(current);
      recordLifeQuestEvent(seedKey, current.date, 'shown', current.items.map((q) => q.presetId));
    }
  }, [open, current, day, seedKey]);
  /** 轮播翻到哪张记哪张（学取舍：翻到了不加 / 换掉，和根本没翻到是两回事） */
  const markViewed = useCallback((q: LifeQuest) => {
    if (open) recordLifeQuestEvent(seedKey, todayKey, 'viewed', [q.presetId]);
  }, [open, seedKey, todayKey]);
  const statusOf = (q: LifeQuest): LifeStatus => {
    const t = todos.find((x) => lifeDayKeyOf(x.createdAt) === todayKey && (x.lifeQuest === q.presetId || normTitle(x.title) === normTitle(q.title)));
    if (!t) return 'new';
    return t.completedAt || getTodayTodoProgress(t.id).isComplete ? 'done' : 'added';
  };
  const add = async (q: LifeQuest) => {
    if (statusOf(q) !== 'new') return;
    // lifeQuest 标记：本周委托「完成 3 张今日委托」按它数（第 14 批）
    await addTodo({ title: lifeTitleOf(q), attribute: q.attribute, points: q.points, frequency: 'single', isActive: true, lifeQuest: q.presetId });
    triggerSuccessFeedback();
  };
  /**
   * 第四张：AI 按最近记录写的（设置 → 体验个性化，默认关）。等今天这批真正定下来（记进本机）再在后台写——
   * 打开委托板前那份只是预览，拿它去比「别和另外三张重复」会比错；写好了接在后面
   */
  const [aiCard, setAiCard] = useState<LifeQuest | null>(() => readLifeQuestAiCard(seedKey, todayKey));
  const settled = hasToday ? day : null;
  const batchKey = settled ? settled.items.map((q) => q.key).join('|') : '';
  useEffect(() => {
    setAiCard(readLifeQuestAiCard(seedKey, todayKey));
    if (!settings.lifeQuestAiCard || !settled || !live) return;
    let alive = true;
    void ensureLifeQuestAiCard({ settings, seedKey, todayKey, activities, todos, others: settled.items }).then((q) => { if (alive && q) setAiCard(q); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedKey, todayKey, settings.lifeQuestAiCard, batchKey, aiReady, live]);
  const showAi = !!settings.lifeQuestAiCard && !!aiCard && !waiting;
  /** 改过名的属性对不上、AI 又帮不上（没配 / 刚失败）：说一句为什么少了几类 */
  const attrNote = attrs.source === 'fallback' && mapStatus === 'unavailable' && attrs.custom.length
    ? (aiReady
      ? '有几项属性名是你自己起的，题目和属性的对应还没准备好，先不出这几类；过一会儿会自动再试。'
      : '有几项属性名是你自己起的，题库对不上就先不出这几类；配好 AI 服务后会自动对好。')
    : '';
  const rerollsLeft = Math.max(0, LIFE_QUEST_REROLLS - current.reroll);
  const reroll = () => {
    if (rerollsLeft <= 0) return;
    // 已经加进清单的那几张留着，只换没动过的
    const kept = current.items.filter((q) => statusOf(q) !== 'new');
    // 翻到了、没加就换掉的记一笔「不太想要」；没翻到的那几张不算
    const viewed = new Set(readLifeQuestLog(seedKey).days[todayKey]?.viewed ?? []);
    const skipped = current.items.filter((q) => statusOf(q) === 'new' && viewed.has(q.presetId)).map((q) => q.presetId);
    const log = skipped.length ? recordLifeQuestEvent(seedKey, todayKey, 'skipped', skipped) : readLifeQuestLog(seedKey);
    const fresh = lifeQuestsFor({
      dateKey: todayKey, seedKey, activities, todos, completions: todoCompletions, reroll: current.reroll + 1,
      previousIds: current.items.map((q) => q.presetId), ctx: lifeContextNow(settings), log,
      count: LIFE_QUEST_COUNT - kept.length, avoidAttrs: new Set(kept.map((q) => q.attribute)), attrOf: attrs.attrOf,
    }).filter((q) => !kept.some((k) => k.presetId === q.presetId));
    const next: LifeQuestDay = { date: todayKey, seed: seedKey, reroll: current.reroll + 1, attrSource: attrs.source, attrSig: lifeAttrSigOf(attrs), items: [...kept, ...fresh].slice(0, LIFE_QUEST_COUNT) };
    recordLifeQuestEvent(seedKey, todayKey, 'shown', next.items.map((q) => q.presetId));
    triggerNavFeedback();
    writeLifeQuestDay(next);
    setDay(next);
  };
  return {
    items: showAi && aiCard ? [...current.items, aiCard] : current.items,
    statusOf, add, reroll, rerollsLeft, markViewed, waiting, attrNote,
    allTouched: current.items.length > 0 && current.items.every((q) => statusOf(q) !== 'new'),
  };
}
