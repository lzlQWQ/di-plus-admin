import { expect, it } from 'vitest';
import { archiveDraftChanges, matchesArchive, savedArchive } from '/@/views/business/partner/archive/child-refresh';
import { savedKey } from '/@/views/business/partner/archive/saved-record';

it('新建只收真实主键，普通保存后校验双版本，动态字段单独保存允许主档版本保持不变', () => {
  const row = { id: '9007199254740993', version: 2, extensionVersion: 4 };
  expect(savedArchive(null, row, row.id, false)).toBe(true);
  expect(savedArchive(null, row, '1', false)).toBe(false);
  expect(savedArchive(row, row, row.id, false)).toBe(false);
  expect(savedArchive(row, row, row.id, true)).toBe(true);
  expect(savedArchive(row, { ...row, extensionVersion: 6 }, row.id, false)).toBe(true);
  expect(savedArchive(row, { ...row, version: 3, extensionVersion: 2 }, row.id, false)).toBe(false);
  for (const id of [null, undefined, [], 2, '', '0', ' ']) expect(savedKey(id)).toBe(false);
});

it('主档和扩展版本各自允许不变或前进，不把其他记录或异常版本作为草稿基线', () => {
  const row = { id: '9007199254740993', version: 2, extensionVersion: 4 };
  expect(matchesArchive(row, { ...row, extensionVersion: 7 })).toBe(true);
  expect(matchesArchive(row, { ...row, version: 3 })).toBe(true);
  expect(matchesArchive(row, { ...row, id: '9007199254740992' })).toBe(false);
  expect(matchesArchive(row, { ...row, version: NaN })).toBe(false);
  expect(matchesArchive(row, { ...row, extensionVersion: 4.5 })).toBe(false);
});

it('保留零值、清空及明细差异，忽略空控件和已由他人保存的同值', () => {
  const before = { amount: '1', code: '旧档', remark: '之前', listed: [1], enabled: true, empty: null as string | null };
  const local = { ...before, amount: '0', remark: '', listed: [], enabled: false, empty: '' };
  expect(archiveDraftChanges(before, local, { ...before, code: '更新', enabled: false }))
    .toEqual({ amount: '0', remark: '', listed: [] });
  expect(archiveDraftChanges(before, local, { ...before, listed: [1, 2] })).toBeUndefined();
});

it('不同币种之间不能自动挪用本地汇率，主从字段均与最新档案一致时无重复提交', () => {
  const before = { currencyId: '1', exchangeRate: '1.0000000000000001' };
  const local = { ...before, exchangeRate: '1.0000000000000002' };
  const incoming = { ...before, currencyId: '2' };
  expect(archiveDraftChanges(before, local, incoming, [['currencyId', 'exchangeRate']])).toBeUndefined();
  expect(archiveDraftChanges(before, local, local, [['currencyId', 'exchangeRate']])).toEqual({});
});
