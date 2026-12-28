/**
 * 仓库树与仓库档案
 * @author lzl
 */
import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export interface WarehouseFilter extends HeaderQuery {
  extensionFilter?: string;
  warehouse?: string;
  produceUnit?: string;
}

/** 授权查询必须且只能指定一个目标，业务查询不能夹带授权目标。 */
export type WarehouseQueryDTO =
  | (WarehouseFilter & {
      purpose?: 'customer' | 'transfer' | 'parent' | 'locationTarget' | 'material';
      roleId?: never;
      userId?: never;
    })
  | ({ purpose: 'grantRead' | 'grantOperate' } & ({ roleId: Id; userId?: never } | { userId: Id; roleId?: never }));

export interface WarehouseTarget {
  id: Id;
  version: number;
}

export interface WarehouseAddDTO {
  parentId: Id;
  code?: string;
  name: string;
  customerId?: Id | null;
  companyId?: Id | null;
  departmentId?: Id | null;
  type?: number;
  warehouseType?: number;
  produceUnit?: string | null;
  floor?: string | null;
  heavyGoodsMaxLayerNo?: number | null;
  jstWarehouseMainCode?: string | null;
  jstWarehouseCode?: string | null;
  oracleNsErpId?: string | null;
  remark?: string | null;
  warehouseInId?: Id | null;
  locationInId?: Id | null;
  enabled?: boolean;
  imsDistinguishStock?: boolean;
  isAddStock?: boolean;
  cardAgainIn?: boolean;
  isNegative?: boolean;
  includingTax?: boolean;
  apsOrder?: boolean;
  orderMateClose?: boolean;
  imsInOutCount?: boolean;
  isTransit?: boolean;
  isAutoAllot?: boolean;
  imsOrderClose?: boolean;
  imsStockDiffOrder?: boolean;
  genBillDefaultPrice?: boolean;
  isExtractStock?: boolean;
  notReserveStock?: boolean;
  isDict?: boolean;
  emptyBoxUnbindLocation?: boolean;
}

export type WarehouseUpdateDTO = WarehouseTarget & Partial<Omit<WarehouseAddDTO, 'parentId'>>;
export type WarehouseMoveDTO = WarehouseTarget & { targetParentId: Id };
export type WarehouseOrderDTO = WarehouseTarget & {
  direction: 'UP' | 'DOWN';
  adjacentId: Id;
  adjacentVersion: number;
};

export interface WarehouseVO extends Partial<Omit<WarehouseAddDTO, 'parentId'>> {
  id: Id;
  /** 授权选仓只返回标识和可见标签。 */
  version?: number;
  /** 不能用缺失的上级、名称或编码识别根。 */
  root?: boolean;
  matched?: boolean;
  parentId?: Id | null;
  sortOrder?: number;
  autoCode?: boolean;
  customerCode?: string | null;
  customerName?: string | null;
  companyName?: string | null;
  departmentName?: string | null;
  warehouseInCode?: string | null;
  warehouseInName?: string | null;
  warehouseInEnabled?: boolean | null;
  locationInCode?: string | null;
  locationInName?: string | null;
  locationInEnabled?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type WarehouseImportDTO = Record<'parentCode' | 'code' | 'name' | 'type' | 'warehouseType' | 'floor' | 'remark', string>;
