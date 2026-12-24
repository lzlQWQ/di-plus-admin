/*
 * 角色字段权限与用户个人授权模型
 *
 * @author lzl
 * @date 2026-12-21
 */
import { warehouseApi } from '/@/api/business/basic/warehouse/warehouse-api';
import type { ScopeSelection } from '/@/api/system/role-api';
import { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
import type { Id } from '/@/types/id';
import type { FieldPermission } from '/@/types/user';

/** 授权树菜单节点（对齐后端 MenuSimpleTreeVO）。 */
export interface PermissionMenuNode {
  id: Id;
  menuName: string;
  menuType: number;
  parentId?: Id | null;
  contextMenuId?: Id | null;
  children?: PermissionMenuNode[];
}

/** 角色功能权限树返回结构（对齐后端 RoleMenuTreeVO）。 */
export interface RoleMenuTreeVO {
  roleId: Id;
  menuTreeList: PermissionMenuNode[];
  selectedMenuId: Id[];
}

/** 数据范围可见项定义。 */
export interface DataScopeViewTypeOption {
  viewType: number;
  viewTypeName: string;
  viewTypeLevel?: number;
}

/** 数据范围目录项（对齐后端 DataScopeAndViewTypeVO）。 */
export interface DataScopeDefinitionVO {
  dataScopeType: number;
  dataScopeTypeName: string;
  dataScopeTypeDesc?: string;
  dataScopeTypeSort?: number;
  viewTypeList: DataScopeViewTypeOption[];
}

/** 字段权限目录单项。 */
export interface FieldPermissionCatalogItem {
  fieldCode: string;
  fieldName: string;
  editable: boolean;
}

/** 字段权限目录分组。 */
export interface FieldPermissionCatalogGroup {
  resourceCode: string;
  resourceName: string;
  fields: FieldPermissionCatalogItem[];
}

/** 角色字段权限配置项（含当前角色勾选值）。 */
export interface RoleFieldPermissionItem extends FieldPermissionCatalogItem {
  canView: boolean;
  canEdit: boolean;
}

/** 角色字段权限分组。 */
export interface RoleFieldPermissionGroup {
  resourceCode: string;
  resourceName: string;
  fields: RoleFieldPermissionItem[];
}

/** 角色字段权限查询及保存响应。 */
export interface RoleFieldPermissionVO {
  roleId: Id;
  fieldGroups: RoleFieldPermissionGroup[];
}

/** 字段动作前后状态。 */
export interface FieldActionState {
  canView: boolean;
  canEdit: boolean;
}

/** 字段权限单项变更。 */
export interface FieldPermissionChangeItem {
  resourceCode: string;
  fieldCode: string;
  before: FieldActionState;
  after: FieldActionState;
}

/** 角色字段权限保存请求。 */
export interface RoleFieldPermissionUpdateDTO {
  roleId: Id;
  changes: FieldPermissionChangeItem[];
}

/** 个人授权与有效权限集合共用结构。 */
export interface PermissionGrantSet {
  menuIdList: Id[];
  dataScopeItemList: ScopeSelection[];
  fieldPermissions: FieldPermission[];
}

/** 个人授权保存结果（不含目录）。 */
export interface UserDirectPermissionResult {
  userId: Id;
  directPermissions: PermissionGrantSet;
  effectivePermissions: PermissionGrantSet;
}

/** 个人授权详情查询结果（含三类目录与两组权限集合）。 */
export interface UserDirectPermissionVO extends UserDirectPermissionResult {
  menuTreeList: PermissionMenuNode[];
  dataScopeList: DataScopeDefinitionVO[];
  fieldGroups: FieldPermissionCatalogGroup[];
}

/** 数据范围单业务变更状态。 */
export interface ScopeActionState {
  viewType: number;
  departmentIds: Id[];
  warehouseIds?: Id[];
}

/** 个人授权：菜单项变更。 */
export interface DirectMenuChangeItem {
  menuId: Id;
  before: boolean;
  after: boolean;
}

/** 个人授权：数据范围变更（null 表示未设置或撤销）。 */
export interface DirectScopeChangeItem {
  dataScopeType: number;
  before: ScopeActionState | null;
  after: ScopeActionState | null;
}

/** 个人授权按项变更联合类型。 */
export type UserDirectPermissionChangeItem = DirectMenuChangeItem | DirectScopeChangeItem | FieldPermissionChangeItem;

/** 个人授权保存请求。 */
export interface UserDirectPermissionUpdateDTO {
  userId: Id;
  changes: UserDirectPermissionChangeItem[];
}

/** 去重并按稳定顺序规范化字符串 ID 集合。 */
export function normalizeIdList(ids?: readonly Id[] | null): Id[] {
  if (!ids?.length) return [];
  return [...new Set(ids)].sort();
}

/** 按集合语义比较两组 ID 是否一致（忽略顺序与重复）。 */
export function areIdSetsEqual(left?: readonly Id[] | null, right?: readonly Id[] | null): boolean {
  const a = normalizeIdList(left);
  const b = normalizeIdList(right);
  if (a.length !== b.length) return false;
  return a.every((id, index) => id === b[index]);
}

/** 授权选仓只使用对应目标、用途下的已授权标签。 */
export interface WarehouseGrant {
  options: { value: Id; label: string }[];
  locked: boolean;
  invalidIds: Id[];
}

const warehousePurposes = new Map<number, 'grantRead' | 'grantOperate'>([
  [301, 'grantRead'],
  [302, 'grantOperate'],
]);

export async function loadWarehouseGrants(
  definitions: DataScopeDefinitionVO[],
  selections: ScopeSelection[],
  target: { roleId: Id } | { userId: Id },
  readonly: boolean
): Promise<Map<number, WarehouseGrant>> {
  const grants = new Map<number, WarehouseGrant>();
  await Promise.all(
    definitions.map(async ({ dataScopeType }) => {
      const purpose = warehousePurposes.get(dataScopeType);
      if (!purpose) return;
      const selected = selections.find((item) => item.dataScopeType === dataScopeType);
      const options: WarehouseGrant['options'] = [];
      if (!readonly || (selected?.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_WAREHOUSES.value && selected.warehouseIds?.length)) {
        const { data } = await warehouseApi.queryTree({ ...target, purpose });
        for (const { id, name, code } of data) {
          const label = name && code ? `${name}【${code}】` : name || code;
          if (label && (!readonly || selected?.warehouseIds?.includes(id))) options.push({ value: id, label });
        }
      }
      grants.set(dataScopeType, { options, locked: selected?.warehouseLocked === true, invalidIds: selected?.invalidWarehouseIds ?? [] });
    })
  );
  return grants;
}

/** 按范围类型保留对应集合；锁定标志与失效提示不进入原值和写入请求。 */
export function normalizeScopeList(items?: readonly ScopeSelection[] | null): ScopeSelection[] {
  if (!items?.length) return [];
  const map = new Map<number, ScopeSelection>();
  for (const item of items) {
    if (item.viewType === undefined || item.viewType === null) continue;
    const isCustom = item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_DEPARTMENTS.value;
    map.set(item.dataScopeType, {
      dataScopeType: item.dataScopeType,
      viewType: item.viewType,
      departmentIds: isCustom ? normalizeIdList(item.departmentIds) : [],
      ...(warehousePurposes.has(item.dataScopeType) && {
        warehouseIds:
          item.viewType === DATA_SCOPE_VIEW_TYPE_ENUM.CUSTOM_WAREHOUSES.value
            ? normalizeIdList(item.warehouseIds).sort((a, b) => a.length - b.length || a.localeCompare(b))
            : [],
      }),
    });
  }
  return [...map.values()].sort((a, b) => a.dataScopeType - b.dataScopeType);
}

/** 比较两组数据范围配置在规范化后是否完全一致。 */
export function areScopeListsEqual(left?: readonly ScopeSelection[] | null, right?: readonly ScopeSelection[] | null): boolean {
  const a = normalizeScopeList(left);
  const b = normalizeScopeList(right);
  if (a.length !== b.length) return false;
  return a.every((item, index) => {
    const target = b[index];
    if (item.dataScopeType !== target.dataScopeType || item.viewType !== target.viewType) return false;
    if (!areIdSetsEqual(item.warehouseIds, target.warehouseIds)) return false;
    if (item.departmentIds.length !== target.departmentIds.length) return false;
    return item.departmentIds.every((deptId, deptIndex) => deptId === target.departmentIds[deptIndex]);
  });
}

/** 规范化字段权限集合（移除双 false 项并按资源与字段编码排序）。 */
export function normalizeFieldPermissions(items?: readonly FieldPermission[] | null): FieldPermission[] {
  if (!items?.length) return [];
  const map = new Map<string, FieldPermission>();
  for (const item of items) {
    const canEdit = Boolean(item.canEdit);
    const canView = Boolean(item.canView) || canEdit;
    if (!canView) continue;
    map.set(`${item.resourceCode}\0${item.fieldCode}`, {
      resourceCode: item.resourceCode,
      fieldCode: item.fieldCode,
      canView,
      canEdit,
    });
  }
  return [...map.values()].sort((a, b) =>
    a.resourceCode === b.resourceCode ? a.fieldCode.localeCompare(b.fieldCode) : a.resourceCode.localeCompare(b.resourceCode)
  );
}

/** 生成字段权限按项变更列表。 */
export function buildFieldPermissionChanges(
  groups: readonly FieldPermissionCatalogGroup[],
  beforeList: readonly FieldPermission[],
  afterList: readonly FieldPermission[]
): FieldPermissionChangeItem[] {
  const toMap = (list: readonly FieldPermission[]) => {
    const map = new Map<string, FieldActionState>();
    for (const item of normalizeFieldPermissions(list)) {
      map.set(`${item.resourceCode}\0${item.fieldCode}`, { canView: item.canView, canEdit: item.canEdit });
    }
    return map;
  };
  const beforeMap = toMap(beforeList);
  const afterMap = toMap(afterList);
  const keys = new Map<string, { resourceCode: string; fieldCode: string }>();
  for (const group of groups) {
    for (const field of group.fields) {
      keys.set(`${group.resourceCode}\0${field.fieldCode}`, {
        resourceCode: group.resourceCode,
        fieldCode: field.fieldCode,
      });
    }
  }
  for (const item of [...beforeList, ...afterList]) {
    keys.set(`${item.resourceCode}\0${item.fieldCode}`, {
      resourceCode: item.resourceCode,
      fieldCode: item.fieldCode,
    });
  }
  const sortedKeys = [...keys.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const changes: FieldPermissionChangeItem[] = [];
  for (const [key, locator] of sortedKeys) {
    const before = beforeMap.get(key) ?? { canView: false, canEdit: false };
    const after = afterMap.get(key) ?? { canView: false, canEdit: false };
    if (before.canView !== after.canView || before.canEdit !== after.canEdit) {
      changes.push({
        resourceCode: locator.resourceCode,
        fieldCode: locator.fieldCode,
        before,
        after,
      });
    }
  }
  return changes;
}

/** 比较两份个人授权集合并生成三类按项变更列表。 */
export function buildDirectPermissionChanges(
  fieldGroups: readonly FieldPermissionCatalogGroup[],
  before: PermissionGrantSet,
  after: PermissionGrantSet
): UserDirectPermissionChangeItem[] {
  const changes: UserDirectPermissionChangeItem[] = [];

  // 1. 菜单项变更
  const beforeMenuSet = new Set(normalizeIdList(before.menuIdList));
  const afterMenuSet = new Set(normalizeIdList(after.menuIdList));
  const allMenuIds = [...new Set([...beforeMenuSet, ...afterMenuSet])].sort();
  for (const menuId of allMenuIds) {
    const prev = beforeMenuSet.has(menuId);
    const next = afterMenuSet.has(menuId);
    if (prev !== next) {
      changes.push({ menuId, before: prev, after: next });
    }
  }

  // 2. 数据范围变更（未设或撤销显式使用 null）
  const toScopeMap = (items: readonly ScopeSelection[]) => {
    const map = new Map<number, ScopeActionState>();
    for (const item of normalizeScopeList(items)) {
      map.set(item.dataScopeType, {
        viewType: item.viewType!,
        departmentIds: item.departmentIds,
        ...(item.warehouseIds && { warehouseIds: item.warehouseIds }),
      });
    }
    return map;
  };
  const beforeScopeMap = toScopeMap(before.dataScopeItemList);
  const afterScopeMap = toScopeMap(after.dataScopeItemList);
  const allScopeTypes = [...new Set([...beforeScopeMap.keys(), ...afterScopeMap.keys()])].sort((a, b) => a - b);
  for (const dataScopeType of allScopeTypes) {
    const prev = beforeScopeMap.get(dataScopeType) ?? null;
    const next = afterScopeMap.get(dataScopeType) ?? null;
    const same =
      prev === null && next === null
        ? true
        : prev !== null &&
          next !== null &&
          prev.viewType === next.viewType &&
          areIdSetsEqual(prev.warehouseIds, next.warehouseIds) &&
          prev.departmentIds.length === next.departmentIds.length &&
          prev.departmentIds.every((id, index) => id === next.departmentIds[index]);
    if (!same) {
      changes.push({ dataScopeType, before: prev, after: next });
    }
  }

  // 3. 字段权限变更
  changes.push(...buildFieldPermissionChanges(fieldGroups, before.fieldPermissions, after.fieldPermissions));

  return changes;
}
