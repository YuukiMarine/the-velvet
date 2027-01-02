/**
 * 主题包里的「一整套说法」（第 51 批 e）：五维叫什么、等级称号、成就的名字和说明、助手的一个新人格。
 *
 * 这些住在用户自己的设置和库里，所以从来不自动套：VoiceSheet 逐样列出「原来 → 换成」，他挑了才换。
 * 换之前的样子记在 settings.voiceKept；换回去时只动还是包换上的那几样，他后来自己改过的不碰。
 */
import { create } from 'zustand';
import { BUILTIN_NAVIGATOR_PRESETS } from '@/constants/navigatorPresets';
import { db } from '@/db';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import type { PackVoice, ThemePack } from '@/themepack/contract';
import type { Achievement, AttributeId, Settings } from '@/types';
import { normalizeAttributeLevelTitles } from '@/utils/attributeLevelTitles';

export type VoicePart = 'attributes' | 'levels' | 'achievements' | 'persona';
export const VOICE_PARTS: readonly VoicePart[] = ['attributes', 'levels', 'achievements', 'persona'];
type Kept = NonNullable<Settings['voiceKept']>;

/** 这份说法里真的会改到东西的是哪几样；和现在一模一样的不算 */
export const voiceParts = (voice: PackVoice | undefined, s: Settings, rows: readonly Achievement[]): VoicePart[] => {
  if (!voice) return [];
  const out: VoicePart[] = [];
  if (Object.entries(voice.attributes ?? {}).some(([id, name]) => s.attributeNames[id as AttributeId] !== name)) out.push('attributes');
  if (Object.entries(voice.levels ?? {}).some(([id, list]) => list!.some((x, i) => i < s.levelThresholds.length && s.attributeLevelTitles?.[id as AttributeId]?.[i] !== x))) out.push('levels');
  if (rows.some((a) => { const v = voice.achievements?.[a.id]; return v && ((v.title && v.title !== a.title) || (v.text && v.text !== a.description)); })) out.push('achievements');
  if (voice.persona) out.push('persona');
  return out;
};

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** 一份包一个固定的人格 id：再套一次是更新它，不会越加越多 */
export const personaIdOf = (packId: string): string => `pack-${packId}`;

const saveAwards = async (next: Map<string, { title: string; description: string }>): Promise<void> => {
  if (!next.size) return;
  const rows = await db.achievements.toArray();
  await db.achievements.bulkPut(rows.filter((a) => next.has(a.id)).map((a) => ({ ...a, ...next.get(a.id)! })));
  await useAppStore.getState().loadData();
};

/** 把挑中的几样换上。之前换过别的包的说法：先换回去，留底的一直是他自己原来那份 */
export const applyVoice = async (pack: Pick<ThemePack, 'id' | 'name' | 'voice'>, parts: readonly VoicePart[]): Promise<void> => {
  const voice = pack.voice;
  if (!voice || !parts.length) return;
  if (useAppStore.getState().settings.voiceKept) await restoreVoice();
  const s = useAppStore.getState().settings, kept: Kept = { packId: pack.id, packName: pack.name }, patch: Partial<Settings> = {};

  if (parts.includes('achievements') && voice.achievements) {
    const rows = await db.achievements.toArray(), next = new Map<string, { title: string; description: string }>();
    kept.achievements = {};
    for (const a of rows) {
      const v = voice.achievements[a.id];
      if (!v) continue;
      const was = { title: a.title, description: a.description }, now = { title: v.title ?? a.title, description: v.text ?? a.description };
      if (same(was, now)) continue;
      kept.achievements[a.id] = { was, now };
      next.set(a.id, now);
    }
    await saveAwards(next);
  }
  if (parts.includes('attributes') && voice.attributes) {
    kept.attributes = { was: Object.fromEntries(Object.keys(voice.attributes).map((id) => [id, s.attributeNames[id as AttributeId]])), now: { ...voice.attributes } };
    patch.attributeNames = { ...s.attributeNames, ...voice.attributes };
  }
  if (parts.includes('levels') && voice.levels) {
    const all = normalizeAttributeLevelTitles(s.attributeLevelTitles, s.levelThresholds.length), ids = Object.keys(voice.levels) as AttributeId[];
    // 只写了前几级的，后面的照他原来的
    const now = Object.fromEntries(ids.map((id) => [id, all[id].map((x, i) => voice.levels![id]![i] ?? x)])) as Record<AttributeId, string[]>;
    kept.levels = { was: Object.fromEntries(ids.map((id) => [id, all[id]])), now };
    patch.attributeLevelTitles = { ...all, ...now };
  }
  if (parts.includes('persona') && voice.persona) {
    const id = personaIdOf(pack.id), { name, text, hello = [] } = voice.persona;
    kept.persona = { id, was: s.navigatorPresetId };
    await useNavigatorStore.getState().savePreset({ id, name, personaPrompt: text, avatar: 'star', isBuiltin: false, createdAt: new Date(), coachStyle: 'accompany', ...(hello.length ? { handoffLine: hello[0], examples: hello } : {}) });
  }
  await useAppStore.getState().updateSettings({ ...patch, voiceKept: kept });
  // 换人格要换会话，放在最后
  if (kept.persona) await useNavigatorStore.getState().switchPreset(kept.persona.id);
};

/** 换回原来的。新加的那个人格留在列表里（它可能已经和他聊过），只是不再用它 */
export async function restoreVoice(): Promise<void> {
  const s = useAppStore.getState().settings, kept = s.voiceKept;
  if (!kept) return;
  const patch: Partial<Settings> = { voiceKept: undefined };
  if (kept.attributes) {
    const names = { ...s.attributeNames };
    for (const [id, now] of Object.entries(kept.attributes.now) as Array<[AttributeId, string]>) if (names[id] === now) names[id] = kept.attributes.was[id] ?? names[id];
    patch.attributeNames = names;
  }
  if (kept.levels) {
    const all = normalizeAttributeLevelTitles(s.attributeLevelTitles, s.levelThresholds.length);
    for (const [id, now] of Object.entries(kept.levels.now) as Array<[AttributeId, string[]]>) all[id] = all[id].map((x, i) => (x === now[i] ? kept.levels!.was[id]?.[i] ?? x : x));
    patch.attributeLevelTitles = all;
  }
  await useAppStore.getState().updateSettings(patch);
  if (kept.achievements) {
    const rows = await db.achievements.toArray(), next = new Map<string, { title: string; description: string }>();
    for (const a of rows) {
      const k = kept.achievements[a.id];
      if (!k) continue;
      const back = { title: a.title === k.now.title ? k.was.title : a.title, description: a.description === k.now.description ? k.was.description : a.description };
      if (!same(back, { title: a.title, description: a.description })) next.set(a.id, back);
    }
    await saveAwards(next);
  }
  if (kept.persona && useAppStore.getState().settings.navigatorPresetId === kept.persona.id) await useNavigatorStore.getState().switchPreset(kept.persona.was ?? BUILTIN_NAVIGATOR_PRESETS[0].id);
}

// ── 什么时候问 ───────────────────────────────────────────────────────────────
/** ask = 挑几样换上；back = 这份包停用了，说法要不要一起换回来。画面在 components/themepack/VoiceSheet */
export const useVoiceAsk = create<{ ask: { mode: 'ask'; pack: ThemePack } | { mode: 'back' } | null }>(() => ({ ask: null }));
export const closeVoiceAsk = (): void => useVoiceAsk.setState({ ask: null });

/** 说过「都不换」的那一份不再追着问；说法改了（新的一稿）才再问一次 */
const NO_KEY = 'velvet:voiceNo.v1';
const stamp = (pack: Pick<ThemePack, 'id' | 'voice'>): string => { let h = 5381; for (const ch of JSON.stringify(pack.voice ?? null)) h = ((h << 5) + h + ch.charCodeAt(0)) | 0; return `${pack.id}:${h}`; };
export const sayNoToVoice = (pack: Pick<ThemePack, 'id' | 'voice'>): void => { try { localStorage.setItem(NO_KEY, stamp(pack)); } catch { /* 记不住就下次再问 */ } };
const saidNo = (pack: Pick<ThemePack, 'id' | 'voice'>): boolean => { try { return localStorage.getItem(NO_KEY) === stamp(pack); } catch { return false; } };

/** 点了「保留」以后：包里带着说法、又真有要改的，就问一次 */
export const offerVoice = async (pack: ThemePack | null): Promise<void> => {
  if (!pack?.voice || saidNo(pack)) return;
  const s = useAppStore.getState().settings;
  if (s.voiceKept?.packId === pack.id) return;
  if (voiceParts(pack.voice, s, await db.achievements.toArray()).length) useVoiceAsk.setState({ ask: { mode: 'ask', pack } });
};
/** 停用这份包的时候：它的说法还换着，就问要不要一起换回来 */
export const offerVoiceBack = (packId: string): void => { if (useAppStore.getState().settings.voiceKept?.packId === packId) useVoiceAsk.setState({ ask: { mode: 'back' } }); };
