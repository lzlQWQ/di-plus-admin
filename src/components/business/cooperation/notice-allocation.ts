import type { Id } from '/@/types/id';
import type { DocumentRow, NoticeBatchInput, Option } from '/@/api/business/cooperation/cooperation-api';
import { compareNumber } from '/@/lib/decimal';

export interface ProductionOrigin {
  id: Id;
  number: string;
  lines: Id[];
  dueDate?: string;
  factoryId?: Id;
  factoryName?: string;
}

export interface FactoryBatch {
  id: Id;
  version: number;
  factoryId: Id;
  factoryName: string;
  orders: (ProductionOrigin & { version: number })[];
}

export interface PreparedProduction {
  head: Option;
  entries: Option[];
  dueDate?: string;
}

const validId = (value: unknown): value is Id => typeof value === 'string' && /^[1-9]\d*$/.test(value);
const validVersion = (value: number) => Number.isSafeInteger(value) && value >= 0;

// 生产行全局唯一。错误的来源列表不能依赖接口去重后再继续。
export function noticeInput(batch: FactoryBatch): NoticeBatchInput | undefined {
  if (!validId(batch.id) || !validVersion(batch.version) || !validId(batch.factoryId) || !batch.factoryName ||
      batch.orders.length < 2 || batch.orders.length > 30) return;
  const heads = new Set<Id>();
  const lines = new Set<Id>();
  for (const row of batch.orders) {
    if (!validId(row.id) || !validVersion(row.version) || !row.number || heads.has(row.id) ||
        !row.lines.length || row.lines.length > 500 || row.factoryId !== batch.factoryId) return;
    heads.add(row.id);
    for (const id of row.lines) {
      if (!validId(id) || lines.has(id)) return;
      lines.add(id);
    }
  }
  return { id: batch.id, version: batch.version, factoryId: batch.factoryId, productions: batch.orders.map(({ id, version }) => ({ id, version })) };
}

// 提交前防止错单、遗漏原行、复制重复占用或手工切换到其他工厂。
export function coversProduction(body: DocumentRow, origin: ProductionOrigin) {
  if (body.id || body.productionId !== origin.id || body.factoryId !== origin.factoryId || body.mpsId) return false;
  const outputs = body.lines?.filter(row => row.lineType === 'OUTPUT') ?? [];
  const ids = new Set(origin.lines);
  return ids.size > 0 && outputs.length === ids.size &&
    outputs.every(row => validId(row.productionLineId) && ids.delete(row.productionLineId));
}

// 回读按创建请求的顺序分别比对原头、来源行与数量。多出或缺少任何一行都不能确认整批已核对。
export function matchesSavedDraft(row: DocumentRow | undefined, expectedId: Id, sent: DocumentRow): boolean {
  if (!row || row.id !== expectedId || row.version == null || !validVersion(row.version) || row.status !== 'DRAFT' ||
      !['productionId', 'factoryId', 'processId'].every(key => validId(sent[key]) && row[key] === sent[key])) return false;
  const pending = new Map((sent.lines ?? []).filter(line => line.lineType === 'OUTPUT').map(line => [line.productionLineId, line.quantity]));
  const actual = row.lines?.filter(line => line.lineType === 'OUTPUT') ?? [];
  if (!pending.size || actual.length !== pending.size || row.lines?.length !== sent.lines?.length) return false;
  const keys = new Set<Id>();
  return actual.every(line => {
    const key = line.productionLineId;
    if (!validId(line.id) || keys.has(line.id) || !validId(key) || !pending.has(key) || compareNumber(line.quantity, pending.get(key)) !== 0) return false;
    keys.add(line.id);
    return pending.delete(key);
  });
}
