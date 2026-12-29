import type { ArchiveColumn } from '/@/api/business/stock/stock-report-api';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export const sources = ['selfin', 'sale', 'salereturn', 'factoryreject', 'allocate', 'otherin', 'otherout', 'transfer', 'count', 'adjust'] as const;
export type Source = (typeof sources)[number];
export type Mode = 'detail' | 'item' | 'document';
export function movementStatus(kind: Source | undefined, state: string) {
  return (state !== 'CLOSED' || kind === 'allocate') && (state !== 'SUBMITTED' || kind === 'count');
}
export type MovementRow = Record<string, string> & { id: string };
export interface MovementPage {
  list: MovementRow[];
  columns: ArchiveColumn[];
  total: number;
}
export interface MovementQuery extends HeaderQuery {
  kind: Source;
  mode: Mode;
  status?: string;
  dateStart?: string;
  dateEnd?: string;
  keyword?: string;
  pageNum: number;
  pageSize: number;
}

// 原单动态字段只能在对应单据明细下出现，恢复个人设置时仍取当前授权交集。
export function movementColumns(
  input: ArchiveColumn[],
  kind: Source,
  mode: Mode,
  view: (key: string) => boolean,
  source: (key: string) => boolean
) {
  return input.flatMap(({ key, title, searchable, numeric }) => {
    const dynamic = /^([a-z]+)_(ext_\d+)$/.exec(key);
    if (dynamic) {
      if (mode !== 'detail' || dynamic[1] !== kind || !source(dynamic[2])) return [];
    } else {
      if (!view(key)) return [];
      const field = key.replace(/Name$/, 'Id');
      if (!source(['pendingIn', 'pendingOut', 'pendingPack', 'unassigned'].includes(key) ? 'quantity' : field)) return [];
      if (key === 'amount' && (!view('price') || !source('price'))) return [];
      if (key === 'difference' && (!view('bookQuantity') || !source('bookQuantity'))) return [];
    }
    return [{
      dataIndex: key,
      title,
      align: numeric ? 'right' : 'left',
      width: numeric ? 126 : key === 'status' ? 100 : 184,
      ellipsis: true,
      headerQuery: searchable ? true as const : 'sort' as const,
    }];
  });
}
