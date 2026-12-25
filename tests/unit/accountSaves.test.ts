import { describe, expect, it } from 'vitest';
import { dayCount, peekBackup } from '@/components/account/saves';
import { OPT_INS, SCOPES, scopeCount, scopeOn, switchScope } from '@/components/sync/scopes';
import { BACKUP_TABLE_KEYS, BACKUP_VERSION, parseBackup, tableLabel } from '@/services/backupFormat';
import { agoText } from '@/utils/ago';

const save = (more: Record<string, unknown> = {}) => JSON.stringify({
  _version: BACKUP_VERSION, _exportedAt: new Date(2026, 10, 1, 18, 20).toISOString(),
  user: [{ id: 'u', name: '有里', createdAt: new Date(2026, 5, 14, 23, 50).toISOString() }],
  attributes: [{ id: 'knowledge', level: 3, unlocked: true }, { id: 'guts', level: 2, unlocked: true }],
  activities: [{}, {}, {}], settings: [{}], ...more,
});
const peek = (text: string) => peekBackup(text);

describe('存档的封面', () => {
  it('第几天：头一天就是第 1 天，按日历天数、不按满 24 小时', () => {
    expect(dayCount(new Date(2026, 5, 14, 23, 50), new Date(2026, 5, 14, 23, 59))).toBe(1);
    expect(dayCount(new Date(2026, 5, 14, 23, 50), new Date(2026, 5, 15, 0, 5))).toBe(2);
    expect(dayCount(new Date(2026, 5, 14), new Date(2026, 5, 1))).toBe(1);
  });

  it('主备份：谁的、哪天、第几天、多少条', () => {
    const p = peek(save());
    expect(p).toMatchObject({ kind: 'save', name: '有里', days: 141, records: 3 });
    expect(p.kind === 'save' && p.lv > 0).toBe(true);
  });

  it('前面多了 BOM、混进 NUL、两头有空白也认得', () => {
    expect(peek(`\uFEFF  ${save().replace('有里', '有\u0000里')}\n\n`)).toMatchObject({ kind: 'save', name: '有里' });
  });

  it('老备份缺字段：读不到的就空着，不编', () => {
    expect(peek(JSON.stringify({ user: [{}], attributes: [] }))).toMatchObject({ kind: 'save', at: null, name: '', days: null, records: 0 });
  });

  it('图片包不当主备份，张数按图数', () => {
    const text = JSON.stringify({ _kind: 'velvet-images', _version: 1, _exportedAt: '2026-11-01T10:20:00.000Z', images: [{ id: 'a', dataUrl: 'data:image/png;base64,AA' }, { id: 'b', dataUrl: 'data:image/png;base64,BB' }] });
    const p = peek(text);
    expect(p.kind).toBe('images');
    expect(p.kind === 'images' && p.count).toBe(2);
    expect(() => parseBackup(text)).toThrow('图片包');
  });

  it.each([
    ['不是 JSON', '你好', 'JSON 格式错误'],
    ['半截文件', save().slice(0, 80), 'JSON 格式错误'],
    ['是个数组', '[1,2]', '不是靛蓝色房间的备份文件'],
    ['没有客人档案', JSON.stringify({ attributes: [] }), '没有客人档案'],
    ['更新的 App 导出的', save({ _version: BACKUP_VERSION + 1 }), '更新版本'],
  ])('%s：当场说清楚哪里不对，和真导入时报的是同一句', (_, text, words) => {
    const p = peek(text);
    expect(p.kind).toBe('bad');
    expect(p.kind === 'bad' && p.why).toContain(words);
    expect(() => parseBackup(text)).toThrow(words);
  });
});

describe('同步哪些内容', () => {
  const all = [...SCOPES, ...OPT_INS];
  const by = (id: string) => { const g = all.find((x) => x.id === id); if (!g) throw new Error(id); return g; };

  it('默认：几张表的开着，愿望、助手、API Key 关着；档案和设置一直算一类', () => {
    expect(all.filter((g) => !scopeOn(g, {})).map((g) => g.id)).toEqual(['wishes', 'navigator', 'apiKey']);
    expect(scopeCount({})).toEqual({ on: 6, all: 9 });
  });

  it('关一类只动自己那几张表，开回来别人的排除还在', () => {
    const off = switchScope(by('battle'), false, { syncExcludedTables: ['stamps'] });
    expect(off.syncExcludedTables).toEqual(['stamps', 'personas', 'shadows', 'battleStates', 'strata']);
    expect(scopeOn(by('battle'), off)).toBe(false);
    expect(switchScope(by('battle'), true, off).syncExcludedTables).toEqual(['stamps']);
  });

  it('同伴另有一个老开关，两处一起改；「打开才上去」的只改自己那个字段', () => {
    expect(scopeOn(by('confidant'), { syncConfidantsToCloud: false })).toBe(false);
    expect(switchScope(by('confidant'), true, { syncConfidantsToCloud: false })).toEqual({ syncExcludedTables: [], syncConfidantsToCloud: true });
    expect(switchScope(by('wishes'), true, { syncExcludedTables: ['stamps'] })).toEqual({ syncWishesToCloud: true });
  });

  it('每张表都有名字，没有哪张表同时归两类', () => {
    const tables = all.flatMap((g) => g.tables ?? []);
    expect(new Set(tables).size).toBe(tables.length);
    for (const t of tables) expect(tableLabel(t)).not.toBe(t);
    expect(new Set(BACKUP_TABLE_KEYS.map((t) => t.table)).size).toBe(BACKUP_TABLE_KEYS.length);
  });
});

describe('多久以前', () => {
  const now = new Date(2026, 11, 24, 12, 0).getTime(), ago = (min: number) => agoText(new Date(now - min * 6e4), now);

  it('刚刚、分钟、小时、昨天、几天前，一个月以上写日期', () => {
    expect([ago(0), ago(1), ago(59), ago(60), ago(719), ago(721), ago(1440), ago(10080), ago(29 * 1440)]).toEqual(['刚刚', '1 分钟前', '59 分钟前', '1 小时前', '11 小时前', '昨天', '昨天', '7 天前', '29 天前']);
    expect([ago(30 * 1440), agoText(new Date(2025, 9, 5), now)]).toEqual(['11 月 24 日', '2025 年 10 月 5 日']);
  });

  it('对方的表快几分钟也只说「刚刚」；没有、坏日期给一条杠', () => {
    expect(ago(-3)).toBe('刚刚');
    expect([agoText(null), agoText(''), agoText('不是日期')]).toEqual(['—', '—', '—']);
  });
});
