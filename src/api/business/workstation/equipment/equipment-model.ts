import type { Id } from '/@/types/id';
import type { EquipmentStatus } from '/@/constants/business/workstation/equipment/equipment-const';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type EquipmentKey = { id: Id; version: number };
export type EquipmentParent = EquipmentKey & { status: EquipmentStatus; name: string };
export type EquipmentValues = {
  code?: string;
  name?: string;
  specification?: string;
  stationNo?: string;
  remark?: string;
  extensions?: Record<string, string[]>;
};
export type EquipmentInput = EquipmentValues & { status?: EquipmentStatus; parentId?: Id; parentVersion?: number };
export type Equipment = EquipmentKey &
  EquipmentValues & {
    status?: EquipmentStatus;
    parentId?: Id;
    parentName?: string;
    autoCode?: boolean;
    createByName?: string;
    updateByName?: string;
    createTime?: string;
    updateTime?: string;
  };
export type EquipmentQuery = HeaderQuery & {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: EquipmentStatus;
  parentId?: Id;
  extensionFilter?: string;
};
