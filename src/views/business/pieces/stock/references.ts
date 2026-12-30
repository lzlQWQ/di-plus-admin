import type { PieceVO } from '/@/api/business/pieces/stock/stock-model';
import { labels, type Column } from '/@/constants/business/pieces/stock/stock-const';
import type { Link } from '../../stock/reference-columns';

// 工票与计划、专账与流水各有独立主键。不按行号、票号或款号文本查找档案。
export const pieceSources = {
  warehouseId: 'basicWarehouse',
  targetWarehouseId: 'basicWarehouse',
  sourceId: 'pieceStock',
  factoryId: 'partnerFactory',
} as const;
export type ReferenceKey = keyof typeof pieceSources;

export function isPieceSource(key: Column): key is ReferenceKey {
  return Object.hasOwn(pieceSources, key);
}

export const pieceLinks: Link<PieceVO>[] = (Object.keys(pieceSources) as ReferenceKey[]).map(key => ({
  anchor: key, label: labels[key], source: pieceSources[key], id: row => row[key],
}));

export const reportLinks: Link<PieceVO>[] = [
  { anchor: 'warehouseId', label: '仓库', source: 'basicWarehouse', id: row => row.warehouseId },
  { anchor: 'number', label: '专账单', source: 'pieceStock', id: row => row.number ? row.documentId : undefined },
  { anchor: 'itemCode', label: '子件款号', source: 'productItem', id: row => row.itemCode ? row.itemId : undefined },
];

export type TicketOrigin = Pick<PieceVO, 'planId' | 'mpsId'>;

export function ticketLinks<Row>(
  anchor: 'ticketId' | 'ticketNo',
  origin: (row: Row) => TicketOrigin | undefined,
  canViewOrder: () => boolean
): Link<Row>[] {
  return [
    { anchor, label: '裁剪计划', source: 'cuttingPlan', id: row => origin(row)?.planId },
    { anchor, label: '生产制单', source: 'mpsOrder', authorized: canViewOrder, id: row => origin(row)?.mpsId },
  ];
}
