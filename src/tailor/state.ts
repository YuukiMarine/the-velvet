/**
 * 换装任务现在到哪一步了。只有状态，很小，常驻；真正干活的在 job.ts，用到才加载。
 */
import { create } from 'zustand';
import type { ThemePack } from '@/themepack/contract';
import type { Ask, Raw } from './draft';

export type TailorStatus = 'writing' | 'asking' | 'ready' | 'error' | 'stopped';
/** 卡片上的一行：他说的 / 任务说的 / 检查的结果 */
export interface TailorLine { who: 'user' | 'tailor' | 'check'; text: string }
export interface TailorJob {
  /** = 聊天里那张卡的 id */
  id: string;
  status: TailorStatus;
  startedAt: number;
  /** 上一次有动静：隔久了的不算「正在做」 */
  touchedAt: number;
  lines: TailorLine[];
  /** 他说过的，按先后（导出时问带不带） */
  said: string[];
  /** 说了还没做进去的 */
  todo: string[];
  raw: Raw;
  pack: ThemePack | null;
  /** 第几稿；0 = 一稿都还没有 */
  draft: number;
  /** 第几次动手：每说一句就是新的一次，写完提醒按它认 */
  turn: number;
  origin: string;
  /** 前几稿，「退回上一稿」用 */
  past: Array<{ raw: Raw; pack: ThemePack; draft: number }>;
  ask: Ask | null;
  /** 收到多少字了（想的时候也算），让人看得出它在动 */
  got: number;
  worn: 'no' | 'trying' | 'kept' | 'back';
  /** 试穿时量到的、看不清的字 */
  flaws: string[];
  error?: string;
}

export const useTailor = create<{ job: TailorJob | null; ready: boolean }>(() => ({ job: null, ready: false }));

/** 隔多久没动静就不当它「正在做」了：聊天里随口一句「颜色」别又转过去 */
const ALIVE_MS = 24 * 3600e3;
export const tailorAlive = (now = Date.now()): TailorJob | null => { const { job } = useTailor.getState(); return job && now - job.touchedAt < ALIVE_MS ? job : null; };

/** 从主题包那页过来的：聊天打开后直接把「换装」那张表单摆出来 */
export interface DressAsk { text?: string; fresh?: boolean; packId?: string; packName?: string }
export const useDressAsk = create<{ ask: DressAsk | null }>(() => ({ ask: null }));

/** 「在想样子」「写了 1,200 字」 @copy */
export const tailorProgress = (job: TailorJob): string => (job.got < 40 ? '在想样子' : `写了 ${job.got.toLocaleString('en-US')} 字`);
