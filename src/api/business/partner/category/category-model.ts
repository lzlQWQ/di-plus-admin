/*
 * 往来单位分类与加工类型接口契约模型
 *
 * @author lzl
 * @since 2026-12-23
 */
import type { Id } from '/@/types/id';
import type { PartnerArchiveType, PartnerConfigurationVO } from '../archive/archive-model';

export type { PartnerArchiveType, PartnerConfigurationVO };

/** 往来单位分类展示视图（受控属性无查看权时服务端省略） */
export interface PartnerCategoryVO {
  id: Id;
  version: number;
  categoryType?: number | null;
  parentId?: Id | null;
  code?: string | null;
  name?: string | null;
  nameTw?: string | null;
  nameEn?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  erpMappingId?: string | null;
  customized?: boolean | null;
  industryCode?: string | null;
  remark?: string | null;
  sortOrder?: number | null;
  sourceTenantId?: string | null;
  sourceId?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 前端树形展示与树选择节点结构 */
export interface PartnerCategoryTreeNode extends PartnerCategoryVO {
  key: Id;
  value: Id;
  title: string;
  children?: PartnerCategoryTreeNode[];
}

/** 往来单位分类新增请求参数 */
export interface PartnerCategoryAddDTO {
  parentId?: Id | null;
  code?: string | null;
  name?: string | null;
  nameTw?: string | null;
  nameEn?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  erpMappingId?: string | null;
  customized?: boolean | null;
  industryCode?: string | null;
  remark?: string | null;
  sortOrder?: number | null;
}

/** 往来单位分类编辑请求参数，编码按当前分类权限增量提交。 */
export interface PartnerCategoryUpdateDTO {
  id: Id;
  version: number;
  code?: string;
  name?: string | null;
  nameTw?: string | null;
  nameEn?: string | null;
  nameVi?: string | null;
  nameJa?: string | null;
  erpMappingId?: string | null;
  customized?: boolean | null;
  industryCode?: string | null;
  remark?: string | null;
  sortOrder?: number | null;
}

/** 往来单位分类移动上级请求参数（移至一级传 parentId: null） */
export interface PartnerCategoryMoveDTO {
  id: Id;
  version: number;
  parentId: Id | null;
}

/** 往来单位分类同级调序请求参数 */
export interface PartnerCategoryOrderDTO {
  id: Id;
  version: number;
  adjacentId: Id;
  adjacentVersion: number;
  direction: 'up' | 'down';
}

/** 往来单位分类删除请求参数 */
export interface PartnerCategoryDeleteDTO {
  id: Id;
  version: number;
}

/** 加工厂专管加工类型展示视图（受控属性无查看权时服务端省略） */
export interface PartnerFactoryTypeVO {
  id: Id;
  name?: string | null;
  sortOrder?: number | null;
  remark?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 加工类型新增请求参数 */
export interface PartnerFactoryTypeAddDTO {
  name?: string | null;
  sortOrder?: number | null;
  remark?: string | null;
}

/** 加工类型编辑请求参数（需提交当前账号可见字段原值防并发覆写） */
export interface PartnerFactoryTypeUpdateDTO {
  id: Id;
  originalName?: string | null;
  originalSortOrder?: number | null;
  originalRemark?: string | null;
  name?: string | null;
  sortOrder?: number | null;
  remark?: string | null;
}

/** 加工类型删除请求参数（仅含主键与当前账号可见字段原值） */
export interface PartnerFactoryTypeDeleteDTO {
  id: Id;
  originalName?: string | null;
  originalSortOrder?: number | null;
  originalRemark?: string | null;
}

/** 按往来单位身份获取分类字段权限资源标识 */
export function getCategoryResourceCode(type: PartnerArchiveType): 'partnerFactoryCategory' | 'partnerSupplierCategory' {
  return type === 'factory' ? 'partnerFactoryCategory' : 'partnerSupplierCategory';
}

/** 按往来单位身份获取分类操作权限前缀 */
export function getCategoryPermissionPrefix(type: PartnerArchiveType): 'partner:factoryCategory' | 'partner:supplierCategory' {
  return type === 'factory' ? 'partner:factoryCategory' : 'partner:supplierCategory';
}

/** 标识分类来源，仅用于显示，操作和字段权限按分类树分别判断。 */
export function isExternalCategory(row?: Pick<PartnerCategoryVO, 'sourceTenantId' | 'sourceId'> | null): boolean {
  return Boolean(row?.sourceTenantId?.trim() || row?.sourceId?.trim());
}

/** 按字段查看权限组装分类展示标签，无查看权时仅显示主键 */
export function formatCategoryLabel(
  row: PartnerCategoryVO,
  canViewCode: boolean,
  canViewName: boolean
): string {
  const parts: string[] = [];
  if (canViewName && row.name) parts.push(row.name);
  if (canViewCode && row.code) parts.push(parts.length ? `【${row.code}】` : row.code);
  return parts.join('') || row.id;
}

/** 将服务端有序平铺分类组装为树结构；支持按 excludeId 排除自身及整棵子树（用于移动上级选择） */
export function buildCategoryTree(
  rows: readonly PartnerCategoryVO[],
  formatTitle: (row: PartnerCategoryVO) => string,
  parentVisible: boolean,
  excludeId?: Id
): PartnerCategoryTreeNode[] {
  const excluded = new Set<Id>();
  if (excludeId) {
    excluded.add(excludeId);
    let expanded = true;
    while (expanded) {
      expanded = false;
      for (const row of rows) {
        if (row.parentId && excluded.has(row.parentId) && !excluded.has(row.id)) {
          excluded.add(row.id);
          expanded = true;
        }
      }
    }
  }
  const nodeMap = new Map<Id, PartnerCategoryTreeNode>();
  for (const row of rows) {
    if (excluded.has(row.id)) continue;
    nodeMap.set(row.id, {
      ...row,
      key: row.id,
      value: row.id,
      title: formatTitle(row),
    });
  }
  const roots: PartnerCategoryTreeNode[] = [];
  for (const node of nodeMap.values()) {
    const parent = parentVisible && node.parentId ? nodeMap.get(node.parentId) : undefined;
    if (parent) {
      (parent.children ??= []).push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

/** 提取指定节点含自身在内的全部有效后代主键列表 */
export function collectCategorySubtreeIds(rows: readonly PartnerCategoryVO[], rootId: Id): Id[] {
  const result: Id[] = [];
  const visited = new Set<Id>();
  const target = rows.find((item) => item.id === rootId);
  if (!target) return result;
  const queue: Id[] = [rootId];
  visited.add(rootId);
  while (queue.length) {
    const current = queue.shift()!;
    result.push(current);
    for (const row of rows) {
      if (row.parentId === current && !visited.has(row.id)) {
        visited.add(row.id);
        queue.push(row.id);
      }
    }
  }
  return result;
}
