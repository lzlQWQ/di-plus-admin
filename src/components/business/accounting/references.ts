import { sourceNames, type Entry, type Origin } from '/@/api/business/finance/accounting/accounting-model';
import { config, financeKinds } from '/@/api/business/finance/finance-model';
import type { Id } from '/@/types/id';

export function voucherSource(type?: string) {
  if (!type || !Object.hasOwn(sourceNames, type)) return undefined;
  if (type === 'costshare') return 'costShare';
  const kind = financeKinds.find((key) => key === type);
  return kind && config(kind).resource;
}

export type VoucherDocument = { id?: Id; number: string };

/** 已保存合并凭证按返回顺序关联，缺少完整主键时仍保留历史单号，绝不按单号猜测。 */
export function voucherDocuments(row: Partial<Entry>, selected: readonly Origin[]): VoucherDocument[] {
  if (selected.length) return selected.map(({ id, number }) => ({ id, number: number ?? '—' }));
  const numbers = row.sourceNumbers?.length ? row.sourceNumbers : row.sourceNumber ? [row.sourceNumber] : [];
  const ids = row.sourceDocumentIds;
  const paired = ids && ids.length === numbers.length && ids.every(Boolean) && new Set(ids).size === ids.length
    && (!row.sourceId || row.sourceId === ids[0]);
  return numbers.map((number, index) => ({
    number,
    id: paired ? ids[index] : !ids && (numbers.length === 1 || index === 0) ? row.sourceId : undefined,
  }));
}
