/** 一整套说法（第 51 批 e）：挑了才换、换回去不碰他自己后来改的 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Achievement, Settings } from '@/types';

type Row = Pick<Achievement, 'id' | 'title' | 'description'>;
const box = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, rows: [] as Array<{ id: string; title: string; description: string }>, personas: [] as Array<{ id: string; name: string }> }));
vi.mock('@/db', () => ({ db: { achievements: { toArray: async () => box.rows.map((r) => ({ ...r })), bulkPut: async (next: typeof box.rows) => { box.rows = box.rows.map((r) => next.find((n) => n.id === r.id) ?? r); } } } }));
vi.mock('@/store', () => ({ useAppStore: { getState: () => ({ settings: box.settings, loadData: async () => undefined, updateSettings: async (p: object) => { box.settings = { ...box.settings, ...p }; } }) } }));
vi.mock('@/store/navigator', () => ({ useNavigatorStore: { getState: () => ({ savePreset: async (p: { id: string; name: string }) => { box.personas.push(p); }, switchPreset: async (id: string) => { box.settings = { ...box.settings, navigatorPresetId: id }; } }) } }));
import { applyVoice, restoreVoice, voiceParts } from '@/flow/voice';

const pack = { id: 'my.library', name: '图书馆', voice: { attributes: { knowledge: '文献', guts: '田野' }, levels: { knowledge: ['借书证', '阅览证'] }, achievements: { a: { title: '连读七天' }, b: { text: '十张索书单' } }, persona: { name: '夜班馆员', text: '你是……', hello: ['还亮着灯呢'] } } };
const s = () => box.settings as unknown as Settings;
const start = () => ({ attributeNames: { knowledge: '学识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' }, levelThresholds: [0, 10, 20], attributeLevelTitles: { knowledge: ['一', '二', '三'], guts: ['甲', '乙', '丙'] }, navigatorPresetId: 'mine' });

beforeEach(() => { box.settings = start(); box.rows = [{ id: 'a', title: '坚持不懈', description: '连续7天' }, { id: 'b', title: '任务达人', description: '完成10次' }, { id: 'mine', title: '我自己的', description: '自己写的' }]; box.personas = []; });

describe('一整套说法', () => {
  it('有哪几样真的会改到东西', () => {
    expect(voiceParts(pack.voice, s(), box.rows as Achievement[])).toEqual(['attributes', 'levels', 'achievements', 'persona']);
    expect(voiceParts({ attributes: { knowledge: '学识' }, achievements: { zzz: { title: 'x' } } }, s(), box.rows as Achievement[])).toEqual([]);
    expect(voiceParts(undefined, s(), [])).toEqual([]);
  });
  it('只换挑了的那几样，别的一个字不动', async () => {
    await applyVoice(pack, ['attributes']);
    expect(s().attributeNames).toMatchObject({ knowledge: '文献', guts: '田野', charm: '魅力' });
    expect([s().attributeLevelTitles?.knowledge, box.rows[0].title, box.personas.length, s().navigatorPresetId]).toEqual([['一', '二', '三'], '坚持不懈', 0, 'mine']);
  });
  it('全换上再换回去，和换之前一模一样；新加的人格留在列表里', async () => {
    const before = JSON.stringify([start().attributeNames, box.rows]);
    await applyVoice(pack, ['attributes', 'levels', 'achievements', 'persona']);
    expect(box.rows.map((r: Row) => `${r.title}/${r.description}`)).toEqual(['连读七天/连续7天', '任务达人/十张索书单', '我自己的/自己写的']);
    // 只写了前两级的，第三级照他原来的
    expect([s().attributeLevelTitles?.knowledge, s().navigatorPresetId]).toEqual([['借书证', '阅览证', '三'], 'pack-my.library']);
    await restoreVoice();
    expect(JSON.stringify([s().attributeNames, box.rows])).toBe(before);
    expect([s().attributeLevelTitles?.knowledge, s().navigatorPresetId, s().voiceKept, box.personas.length]).toEqual([['一', '二', '三'], 'mine', undefined, 1]);
  });
  it('换上以后他自己又改过的，换回去时不碰', async () => {
    await applyVoice(pack, ['attributes', 'achievements', 'persona']);
    box.settings = { ...box.settings, attributeNames: { ...s().attributeNames, guts: '勇气' }, navigatorPresetId: 'other' };
    box.rows = box.rows.map((r) => (r.id === 'a' ? { ...r, title: '七天整' } : r));
    await restoreVoice();
    expect([s().attributeNames.knowledge, s().attributeNames.guts, box.rows[0].title, box.rows[1].description, s().navigatorPresetId]).toEqual(['学识', '勇气', '七天整', '完成10次', 'other']);
  });
  it('再换另一份包的说法：留底的还是他自己原来那份', async () => {
    await applyVoice(pack, ['attributes']);
    await applyVoice({ id: 'my.guild', name: '公会', voice: { attributes: { knowledge: '见闻' } } }, ['attributes']);
    expect([s().attributeNames.knowledge, s().attributeNames.guts, s().voiceKept?.packName]).toEqual(['见闻', '胆量', '公会']);
    await restoreVoice();
    expect(s().attributeNames.knowledge).toBe('学识');
  });
});
