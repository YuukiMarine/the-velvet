/**
 * 随手记（第 38 批 v）：试炼到一半想起别的事，记一句、接着做手上的；收工的时候列出来，点一下变成任务。
 *
 * 只存本机：是「先放一放」的便条，不是笔记本——处理完就该空，所以不进数据库、不同步、不进备份。
 */
import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import type { AttributeId } from '@/types';
import { useAppStore } from '@/store';

const KEY = 'velvet:trial:notes';
export const TRIAL_NOTE_MAX = 60;
/** 攒到这么多还不处理：最老的让位 */
const KEEP = 30;

export interface TrialNote { id: string; text: string; at: number }

export function parseTrialNotes(raw: string | null): TrialNote[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return (list as Partial<TrialNote>[])
      .filter((n): n is TrialNote => !!n && typeof n.id === 'string' && !!n.id && typeof n.text === 'string' && !!n.text.trim() && typeof n.at === 'number' && Number.isFinite(n.at))
      .map((n) => ({ id: n.id, text: n.text.slice(0, TRIAL_NOTE_MAX), at: n.at }))
      .slice(-KEEP);
  } catch {
    return [];
  }
}

const read = (): TrialNote[] => {
  try { return parseTrialNotes(localStorage.getItem(KEY)); } catch { return []; }
};

export const useTrialNotes = create<{ notes: TrialNote[] }>(() => ({ notes: read() }));

function save(notes: TrialNote[]): void {
  useTrialNotes.setState({ notes });
  try {
    if (notes.length) localStorage.setItem(KEY, JSON.stringify(notes));
    else localStorage.removeItem(KEY);
  } catch { /* 存不了：这几句只活在这次运行里 */ }
}

/** 记一句。空的不记；返回记下的那条 */
export function addTrialNote(text: string, at = Date.now()): TrialNote | null {
  const clean = text.replace(/\s+/g, ' ').trim().slice(0, TRIAL_NOTE_MAX);
  if (!clean) return null;
  const note: TrialNote = { id: uuidv4(), text: clean, at };
  save([...useTrialNotes.getState().notes, note].slice(-KEEP));
  return note;
}

export const dropTrialNote = (id: string): void => save(useTrialNotes.getState().notes.filter((n) => n.id !== id));

/** 刚删错了：放回去（按记下的先后） */
export const restoreTrialNote = (note: TrialNote): void =>
  save([...useTrialNotes.getState().notes.filter((n) => n.id !== note.id), note].sort((a, b) => a.at - b.at).slice(-KEEP));

/** 在写任务的那几条：连点两下不会加出两条一样的任务 */
const busy = new Set<string>();

/** 变成一条普通的单次任务（1 点，属性由调用方给），便条随即撤掉。没加成返回 null，便条留着 */
export async function noteToTodo(id: string, attribute: AttributeId): Promise<string | null> {
  const note = useTrialNotes.getState().notes.find((n) => n.id === id);
  if (!note || busy.has(id)) return null;
  busy.add(id);
  try {
    const todoId = await useAppStore.getState().addTodo({ title: note.text, attribute, points: 1, frequency: 'single', isActive: true });
    dropTrialNote(id);
    return todoId;
  } catch (e) {
    console.warn('[velvet] trial note → todo failed', e);
    return null;
  } finally {
    busy.delete(id);
  }
}
