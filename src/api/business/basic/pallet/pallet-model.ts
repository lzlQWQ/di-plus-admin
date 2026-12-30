import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { Values } from '/@/components/business/design/page-design';

export interface PalletQuery extends PageParamModel {
  code?: string;
  name?: string;
  loaded?: boolean;
  warehouseId?: Id;
  locationId?: Id;
  extensionFilter?: string;
}
export type PalletKey = { id: Id; version: number };
export type PalletInput = {
  code?: string;
  name?: string;
  warehouseId?: Id | null;
  locationId?: Id | null;
  remark?: string | null;
  extensions?: Values;
  lineChanges?: Record<Id, Values>;
};
export type PalletLine = { id: Id; packingId?: Id; boxCode?: string; quantity?: number; rowExtensions?: Values };
export type Pallet = PalletKey &
  PalletInput & {
    autoCode?: boolean;
    warehouseName?: string;
    locationName?: string;
    loaded?: boolean;
    quantity?: number;
    boxCount?: number;
    createByName?: string;
    updateByName?: string;
    createTime?: string;
    updateTime?: string;
    lines?: PalletLine[];
  };
export type PositionSummary = Pick<Pallet, 'warehouseId' | 'locationId' | 'warehouseName' | 'locationName' | 'quantity' | 'boxCount'> & {
  palletCount?: number;
  loadedCount?: number;
};
export type PalletHistory = { occurTime: string; operation: string };

/** 从可编辑字段生成差异，明确清空关联时发送 null。 */
export function palletChanges(current: Partial<Pallet>, before: Partial<Pallet>, writable: (key: string) => boolean): PalletInput {
  const result: PalletInput = {};
  for (const key of ['code', 'name', 'warehouseId', 'locationId', 'remark'] as const) {
    if (!writable(key)) continue;
    const next = current[key]?.trim() || null,
      initial = before[key]?.trim() || null;
    if (next !== initial) Object.assign(result, { [key]: next });
  }
  return result;
}
