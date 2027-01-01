import { getRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import { can, canView, type DocumentRow, type Kind } from './cooperation-api';

export type MaterialTraceKind = 'material' | 'fabricin' | 'accessoryin';
export interface MaterialTraceEntry {
  kind: MaterialTraceKind;
  id: Id;
  version: number;
  number: string;
  status: string;
}
export interface MaterialReceipt {
  number: string;
  date: string;
  seq: number;
  warehouse: string;
  quantity: string;
  status: 'DRAFT' | 'APPROVED' | 'POSTED';
  current: boolean;
}
export interface MaterialOutput {
  seq: number;
  material: string;
  spec?: string | null;
  accessoryFlag: boolean;
  quantity: string;
  receivedQty: string;
  pendingQty: string;
  remainingQty: string;
  receipts: MaterialReceipt[];
}
export interface MaterialReceipts {
  number: string;
  lines: MaterialOutput[];
}

const sourceTypes = ['material', 'fabricin', 'accessoryin'] as const;
const shared = ['number', 'status', 'lines', 'lineType', 'materialId', 'spec', 'quantity', 'available'];
const inbound = ['sourceId', 'sourceLineId', 'warehouseId', 'date'];

// 三个页面共用同一份核对数据，不能借入库页面越过原加工进度授权。
export function materialTraceEntry(kind: Kind, row: DocumentRow): MaterialTraceEntry | undefined {
  if (kind !== 'material' && kind !== 'fabricin' && kind !== 'accessoryin') return;
  const { id, number, version, status } = row;
  if (typeof id !== 'string' || !/^[1-9]\d{0,18}$/.test(id) || !number?.trim() || !status ||
    typeof version !== 'number' || !Number.isSafeInteger(version) || version < 0) return;
  if (kind === 'material' ? status !== 'APPROVED' : !['DRAFT', 'APPROVED', 'POSTED'].includes(status)) return;
  if (!can('material', 'progress') || !canView('material', 'receivedQty') || !canView('material', 'factoryId')) return;
  if (kind === 'material' && row.productionId && !canView('material', 'sourceBomId')) return;
  if (!sourceTypes.every((source) => shared.every((field) => canView(source, field)))) return;
  if (!sourceTypes.slice(1).every((source) => inbound.every((field) => canView(source, field)))) return;
  return { kind, id, version, number, status };
}

// 只传当前单据及已读版本。上游、数量、仓库和状态均由服务端核实。
export function materialReceiptTrace(entry: MaterialTraceEntry): Promise<ResponseModel<MaterialReceipts>> {
  if (!sourceTypes.includes(entry.kind)) throw new Error('不支持此入库来源');
  return getRequest(`/admin/cooperation/${entry.kind}/${entry.id}/material-receipt-trace`, { version: entry.version }) as unknown as
    Promise<ResponseModel<MaterialReceipts>>;
}

// 当前行由服务端按入库主键标识。仅凭单号相同不能把其他入口的记录当作本单。
export function initialOutput(data: MaterialReceipts, entry: MaterialTraceEntry): number | undefined {
  if (!data?.number || !Array.isArray(data.lines) || !data.lines.length) return;
  const rows = new Set<number>();
  let first: number | undefined;
  for (const line of data.lines) {
    if (!Number.isSafeInteger(line.seq) || line.seq <= 0 || rows.has(line.seq) || !Array.isArray(line.receipts)) return;
    rows.add(line.seq);
    for (const receipt of line.receipts) {
      if (!receipt.current) continue;
      if (entry.kind === 'material' || receipt.number !== entry.number || receipt.status !== entry.status ||
        line.accessoryFlag !== (entry.kind === 'accessoryin')) return;
      first ??= line.seq;
    }
  }
  if (entry.kind === 'material') return data.number === entry.number ? data.lines[0].seq : undefined;
  return first;
}
