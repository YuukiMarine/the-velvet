/**
 * 记事本的数据和动作（画面在 NavigatorNotebook）：画像五块（来历、锁、现在整理一次）、零散记忆（搜索、筛选、归谁、合并）、
 * 约好的事、你们之间的说法、它的日记 / 印象 / 变化、足迹。所有内容只存本机。
 */
import { useEffect, useMemo, useState } from 'react';
import { db } from '@/db';
import {
  findDuplicateMemos, getProfileState, isMetaMemo, listBits, memoOwners, mergeMemos, ownersPatch,
  saveProfileBlocks, setProfileLock, undoProfile, type MergeProposal,
} from '@/utils/navigatorMemory';
import { applyProfileProposal, proposeProfileRefresh, type ProfileProposal } from '@/utils/navigatorProfileRefresh';
import { deleteDiary, listDiaries, type DiaryEntry } from '@/utils/navigatorDiary';
import { dropEvolveMemo, listGrowth, listImpressions } from '@/utils/navigatorEvolve';
import { briefingEnabled } from '@/utils/navigatorBriefing';
import { getAIConfig } from '@/utils/aiClient';
import { deletePromise, isPromise, listPromises, promisePhase, updatePromiseDate, type PromiseMemo } from '@/utils/navigatorPromise';
import { listActions } from '@/utils/navigatorActions';
import { toLocalDateKey, useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { mergedNavigatorPresets } from '@/constants/navigatorPresets';
import type { NavigatorActionRow, NavigatorMemo, NavigatorPreset, ProfileBlockMeta, ProfileBlocks } from '@/types';

export type MemoFilter = 'all' | 'pinned' | 'topic' | 'archived';

/** 约定此刻的状态写法（记事本「约好的事」） @copy */
export function promiseStatusLabel(m: PromiseMemo): string {
  const state = m.promiseState ?? 'waiting';
  if (state === 'asked') return '问过了';
  if (state === 'resolved') return '你说过结果了';
  if (state === 'expired') return '没来得及问';
  const phase = promisePhase(m);
  return phase === 'today' ? '就是今天' : phase === 'due' ? '该问了' : phase === 'late' ? '没来得及问' : '还没到';
}
/** 「10-26」：今年的只写月日 */
const shortDay = (day: string): string => {
  const [y, m, d] = day.split('-');
  return y && y !== String(new Date().getFullYear()) ? `${y.slice(2)}-${m}-${d}` : `${m}-${d}`;
};
/** 这一块最后是谁、哪天、按什么改的 @copy */
export const metaTagText = (meta: ProfileBlockMeta | undefined, stale = false): string => {
  if (!meta) return '';
  // 近况超过 30 天没更新：标一句，它整理时会按新材料重写或清掉
  const tail = stale ? ' · 可能过时' : '';
  if (meta.by === 'user') return `你改的 · ${shortDay(meta.day)}${tail}`;
  return `AI · ${shortDay(meta.day)}${meta.from === 'records' ? ' · 来自记录' : meta.from === 'chat' ? ' · 来自聊天' : ''}${tail}`;
};

// @copy
export function useNotebook(isOpen: boolean) {
  // 画像分五块；每块的来历 / 锁 / 现在整理一次
  const [profile, setProfile] = useState<ProfileBlocks>({});
  const [profileDirty, setProfileDirty] = useState(false);
  const [profileHasPrev, setProfileHasPrev] = useState(false);
  const [profileMeta, setProfileMeta] = useState<Partial<Record<keyof ProfileBlocks, ProfileBlockMeta>>>({});
  const [profileLocks, setProfileLocks] = useState<Array<keyof ProfileBlocks>>([]);
  const [refresh, setRefresh] = useState<{ state: 'running' } | { state: 'review'; p: ProfileProposal } | { state: 'note'; text: string } | null>(null);
  const [memos, setMemos] = useState<NavigatorMemo[]>([]);
  // 已作废的（被新事实替代 / 用户让忘掉 / 合并掉的）
  const [archived, setArchived] = useState<NavigatorMemo[]>([]);
  const [filter, setFilter] = useState<MemoFilter>('all');
  const [query, setQuery] = useState('');
  // 它替你做过的事：最近 50 条操作日志，撤销过的标着
  const [actions, setActions] = useState<NavigatorActionRow[]>([]);
  useEffect(() => { if (isOpen) void listActions(50).then(setActions); }, [isOpen]);
  // 你们之间的说法：跟人格走
  const [bits, setBits] = useState<NavigatorMemo[]>([]);
  // 日记 / 印象 / 成长记录：每人格一本，能看能删不能改
  const [diaries, setDiaries] = useState<DiaryEntry[]>([]);
  const [impressions, setImpressions] = useState<NavigatorMemo[]>([]);
  const [growth, setGrowth] = useState<NavigatorMemo[]>([]);
  // 整理：近似重复的提议
  const [merges, setMerges] = useState<MergeProposal[] | null>(null);
  const [memoEdit, setMemoEdit] = useState<{ id: string; text: string } | null>(null);
  // 第二批「回访约定」：静默记下的带日子的事，只在这里看得见（能改日子、能删）
  const [promises, setPromises] = useState<PromiseMemo[]>([]);
  const [dateEdit, setDateEdit] = useState<{ id: string; date: string } | null>(null);
  // 记忆隔离：开着时按人格翻看——scope = 人格 id，'' = 只看共享的；默认落在当前人格
  const settings = useAppStore((s) => s.settings);
  const isolated = !!settings.navigatorMemoryIsolated;
  const nav = useNavigatorStore();
  const personas: NavigatorPreset[] = useMemo(() => mergedNavigatorPresets(nav.presets), [nav.presets]);
  const personaIds = useMemo(() => personas.map((p) => p.id), [personas]);
  const [scope, setScope] = useState<string>('');
  useEffect(() => { if (isOpen) { setScope(isolated ? nav.activePreset().id : ''); setRefresh(null); setQuery(''); setMemoEdit(null); setDateEdit(null); } /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [isOpen, isolated]);
  const inScope = (m: Pick<NavigatorMemo, 'presetId' | 'presetIds'>): boolean => {
    if (!isolated) return true;
    const owners = memoOwners(m);
    return scope ? owners.length === 0 || owners.includes(scope) : owners.length === 0;
  };
  const scopeId = isolated && scope ? scope : undefined;
  const personaName = (id?: string): string => (id ? personas.find((p) => p.id === id)?.name ?? '（已删的人格）' : '共享');

  const load = async () => {
    const st = await getProfileState(scopeId);
    setProfile(st.blocks);
    setProfileMeta(st.meta);
    setProfileLocks(st.locks);
    setProfileHasPrev(st.hasPrev);
    setProfileDirty(false);
    const rows = await db.navigatorMemos.orderBy('createdAt').reverse().toArray();
    setMemos(rows.filter((m) => m.status === 'active' && !isMetaMemo(m) && !isPromise(m) && inScope(m)));
    setArchived(rows.filter((m) => m.status === 'archived' && !!m.invalidAt && !isMetaMemo(m) && !isPromise(m) && inScope(m)).slice(0, 30));
    const bitOwner = isolated && scope ? scope : nav.activePreset().id;
    setBits(await listBits(bitOwner, false, 'all'));
    const [ds, imps, gr] = await Promise.all([listDiaries(bitOwner), listImpressions(bitOwner), listGrowth(bitOwner)]);
    setDiaries(ds);
    setImpressions(imps);
    setGrowth(gr);
    const all = (await listPromises()).filter(inScope);
    // 还在等着的在前（按日子）；关了的只留最近 5 条
    const open = all.filter((m) => (m.promiseState ?? 'waiting') === 'waiting');
    const closed = all.filter((m) => (m.promiseState ?? 'waiting') !== 'waiting')
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate)).slice(0, 5);
    setPromises([...open, ...closed]);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (isOpen) void load(); }, [isOpen, scope, isolated]);

  const commitProfile = async () => {
    if (!profileDirty) return;
    await saveProfileBlocks(profile, scopeId);
    setProfileDirty(false);
    await load();
  };
  // 停手 1 秒就存（手机上点别处不一定触发 blur；关掉弹窗时也会存一次）
  useEffect(() => {
    if (!profileDirty) return;
    const tm = window.setTimeout(() => { void commitProfile(); }, 1000);
    return () => window.clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, profileDirty]);
  const revertProfile = async () => {
    if (await undoProfile(scopeId)) await load();
  };
  const setBlock = (key: keyof ProfileBlocks, v: string) => { setProfile((p) => ({ ...p, [key]: v })); setProfileDirty(true); };
  const toggleLock = async (key: keyof ProfileBlocks) => {
    await commitProfile();
    await setProfileLock(key, !profileLocks.includes(key), scopeId);
    await load();
  };
  /** 现在整理一次：按最近的聊天 + 记录跑一遍，先看改了哪几块，确认才写 */
  const runRefresh = async () => {
    await commitProfile();
    if (!getAIConfig(useAppStore.getState().settings)) { setRefresh({ state: 'note', text: '要先在设置里配好 AI 服务，它才能帮你整理。' }); return; }
    const s = useAppStore.getState().settings;
    const records = s.navigatorProfileFromRecords !== false && briefingEnabled(s);
    setRefresh({ state: 'running' });
    const p = await proposeProfileRefresh(scopeId, { chat: true, records });
    if (!p) { setRefresh({ state: 'note', text: '这次没整理成，等会儿再试一次。' }); return; }
    if (!p.changed.length) { setRefresh({ state: 'note', text: `看了一遍最近的聊天${records ? '和记录' : ''}，画像不用改。` }); return; }
    setRefresh({ state: 'review', p });
  };
  const acceptRefresh = async () => {
    if (refresh?.state !== 'review') return;
    await applyProfileProposal(scopeId, refresh.p);
    setRefresh(null);
    await load();
  };

  const runTidy = async () => { setMerges(await findDuplicateMemos(scopeId)); };
  const applyTidy = async () => {
    for (const m of merges ?? []) await mergeMemos(m.keep.id, m.drop.id);
    setMerges(null);
    await load();
  };
  const dropBit = async (id: string) => { await db.navigatorMemos.update(id, { status: 'archived', invalidAt: new Date() }); await load(); };
  const dropEvolve = async (id: string) => { await dropEvolveMemo(id); await load(); };
  const dropDiary = async (id: string) => { await deleteDiary(id); await load(); };
  const restoreMemo = async (id: string) => { await db.navigatorMemos.update(id, { status: 'active', invalidAt: undefined, supersededBy: undefined, muted: false }); await load(); };
  /** 改一条记忆 / 约定归谁 */
  const setOwners = async (id: string, ids: string[]) => {
    await db.navigatorMemos.update(id, ownersPatch(ids, personaIds));
    await load();
  };
  const togglePin = async (m: NavigatorMemo) => {
    await db.navigatorMemos.update(m.id, { pinned: !m.pinned, importance: !m.pinned ? 5 : m.importance });
    await load();
  };
  const saveMemoEdit = async () => {
    if (!memoEdit) return;
    const text = memoEdit.text.trim();
    if (text) await db.navigatorMemos.update(memoEdit.id, { text: text.slice(0, 80) });
    setMemoEdit(null);
    await load();
  };
  const dropMemo = async (id: string) => { await db.navigatorMemos.delete(id); await load(); };
  const saveDateEdit = async () => {
    if (!dateEdit) return;
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateEdit.date)) await updatePromiseDate(dateEdit.id, dateEdit.date);
    setDateEdit(null);
    await load();
  };
  const dropPromise = async (id: string) => { await deletePromise(id); await load(); };
  const today = toLocalDateKey();

  const q = query.trim().toLowerCase();
  const matches = (m: NavigatorMemo) => !q || m.text.toLowerCase().includes(q) || (m.cues ?? []).some((c) => c.toLowerCase().includes(q));
  const shownMemos = filter === 'archived' ? [] : memos.filter((m) => (filter === 'pinned' ? m.pinned : filter === 'topic' ? !!m.followUp : true) && matches(m));
  const shownArchived = archived.filter(matches);
  const openPromises = promises.filter((m) => (m.promiseState ?? 'waiting') === 'waiting').length;

  return {
    today, settings, isolated, personas, scope, setScope, personaName,
    profile, setBlock, commitProfile, profileMeta, profileLocks, toggleLock, profileHasPrev, revertProfile, refresh, setRefresh, runRefresh, acceptRefresh,
    memos, archived, shownMemos, shownArchived, filter, setFilter, query, setQuery, memoEdit, setMemoEdit, saveMemoEdit, togglePin, dropMemo, restoreMemo, setOwners, merges, setMerges, runTidy, applyTidy,
    promises, openPromises, dateEdit, setDateEdit, saveDateEdit, dropPromise,
    bits, dropBit, diaries, dropDiary, impressions, growth, dropEvolve, actions,
  };
}
export type Notebook = ReturnType<typeof useNotebook>;
