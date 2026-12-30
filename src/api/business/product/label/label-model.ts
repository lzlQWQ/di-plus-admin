import type { SkuSources } from '/@/api/business/product/sku-model';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Values } from '/@/components/business/design/page-design';
import type { Id } from '/@/types/id';

export interface Query extends PageParamModel {
  number?: string;
  approved?: boolean;
  extensionFilter?: string;
}
export interface Identity {
  id: Id;
  version: number;
}
export interface Line {
  id?: Id;
  skuId?: Id;
  skuVersion?: number;
  barcode?: string;
  itemCode?: string;
  colorName?: string;
  sizeName?: string;
  quantity?: number;
  rowExtensions?: Values;
}
export interface Draft {
  date?: string;
  remark?: string;
  lines?: Line[];
  extensions?: Values;
}
export type SourceLine = Line & Pick<SkuSources, 'colorId' | 'sizeId'>;
export interface Sheet extends Identity, Draft {
  lines?: SourceLine[];
  number?: string;
  approved?: boolean;
  printCount?: number;
  printed?: boolean;
  history?: { time: string; operation: string }[];
}
export const headings = {
  number: '打印单号', date: '制单日期', approved: '审核状态', printed: '本次已模拟', printCount: '累计模拟次数',
  remark: '备注', createTime: '创建时间', updateTime: '修改时间',
};
export const lineHeadings = { itemCode: '款号', colorName: '颜色', sizeName: '尺码', barcode: '条码', quantity: '打印数量' };
export const actions = {approve: '审核', revoke: '撤审', clear: '清量', print: '模拟打印', reprint: '模拟重打', remove: '删除'};
export type Action = keyof typeof actions;

export function eligible(row: Sheet, action: Action) {
  if (row.approved === false) return ['clear','remove','approve'].includes(action);
  if (row.approved !== true) return false;
  return action === 'revoke' || (action === 'print' && row.printed === false) || (action === 'reprint' && row.printed === true);
}

// 整组提交行身份，来源和数量只在新增或实际改变时发送。
export function linePatch(rows: Line[], before: Line[], patch: (row: Line, old: Line | undefined, output: Line) => boolean) {
  let changed = rows.length !== before.length;
  const originals = new Map(before.map(r => [r.id,r]));
  const lines = rows.map(row => {
    const old = row.id ? originals.get(row.id) : undefined;
    const out: Line = old ? {id: old.id} : {skuId: row.skuId, skuVersion: row.skuVersion};
    if (!old || row.quantity !== old.quantity) {
      out.quantity = row.quantity;
      changed = true;
    }
    if (patch(row,old,out)) changed = true;
    return out;
  });
  return changed ? lines : undefined;
}
