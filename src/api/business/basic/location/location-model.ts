/**
 * 库位档案
 * @author lzl
 */
import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

export interface LocationFilter extends HeaderQuery {
  extensionFilter?: string;
  warehouseId: Id;
  name?: string;
  enabled?: boolean;
  order?: 'code' | 'id' | 'natural';
}

export type LocationQueryDTO = PageParamModel & LocationFilter;

export interface LocationAddDTO {
  warehouseId: Id;
  code?: string;
  name: string;
  customerIds?: Id[];
  accessoryIds?: Id[];
  enabled?: boolean;
  isEmptyBox?: boolean;
  replenishEmptyBox?: boolean;
  boxBackToWarehouse?: boolean;
  capacityQty?: number | null;
  shelfNo?: number | null;
  layerNo?: number | null;
  layerHeight?: number | null;
}

export interface LocationTarget {
  id: Id;
  version: number;
}

export type LocationUpdateDTO = LocationTarget & Partial<Omit<LocationAddDTO, 'warehouseId'>>;
export interface LocationBatchDTO {
  warehouseId: Id;
  rows: LocationTarget[];
}

export type LocationMoveDTO = LocationBatchDTO & { targetWarehouseId: Id };
export type LocationStatusDTO = LocationBatchDTO & { enabled: boolean };
export type LocationEmptyBoxDTO = LocationBatchDTO & { emptyBox: boolean };

export interface LocationReference {
  id: Id;
  code?: string | null;
  name?: string | null;
}

export interface LocationVO extends LocationTarget, Partial<LocationAddDTO> {
  autoCode?: boolean;
  warehouseCode?: string | null;
  warehouseName?: string | null;
  customers?: LocationReference[];
  accessories?: LocationReference[];
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type LocationImportDTO = Record<
  'warehouseCode' | 'warehouseName' | 'code' | 'name' | 'enabled' | 'isEmptyBox' | 'replenishEmptyBox' | 'shelfNo' | 'layerNo' | 'layerHeight',
  string
>;
