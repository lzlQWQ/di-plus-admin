/**
 * 部门管理 API
 *
 * @author lzl
 * @date 2026-12-18
 */
import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';

export interface DepartmentVO {
  id: Id;
  departmentName: string;
  parentId: Id;
  sort?: number;
  managerId?: Id | null;
  managerName?: string | null;
  remark?: string | null;
  createTime?: string;
  updateTime?: string;
  children?: DepartmentVO[];
}

export interface DepartmentOptionVO {
  id: Id;
  departmentName: string;
  children: DepartmentOptionVO[];
}

export interface DepartmentQuery {
  departmentName?: string;
  keywords?: string;
}

export interface DepartmentForm {
  id?: Id;
  departmentName?: string;
  parentId?: Id;
  sort?: number;
  managerId?: Id | null;
  remark?: string | null;
}

function flattenDepartmentOptions(nodes: DepartmentOptionVO[], keyword?: string): SelectOption[] {
  const normalizedKeyword = keyword?.trim().toLowerCase();
  const result: SelectOption[] = [];
  const visit = (items: DepartmentOptionVO[]) => {
    for (const item of items) {
      if (!normalizedKeyword || item.departmentName.toLowerCase().includes(normalizedKeyword)) {
        result.push({ value: item.id, label: item.departmentName });
      }
      if (item.children?.length) {
        visit(item.children);
      }
    }
  };
  visit(nodes);
  return result;
}

export const departmentApi = {
  /** 查询部门树 */
  queryTree: (param?: DepartmentQuery): Promise<{ data: DepartmentVO[] }> => {
    return getRequest('/admin/department/tree', param);
  },
  /** 查询部门列表 */
  queryList: (param?: DepartmentQuery): Promise<{ data: DepartmentVO[] }> => {
    return getRequest('/admin/department/list', param);
  },
  /** 查询部门下拉精简树 */
  queryTreeOptions: (param?: DepartmentQuery): Promise<{ data: DepartmentOptionVO[] }> => {
    return getRequest('/admin/department/options', param);
  },
  /** 查询部门平铺下拉选项（展开精简树供 CommonSelect 使用） */
  queryOptions: async (param?: DepartmentQuery): Promise<{ data: SelectOption[] }> => {
    const res = await departmentApi.queryTreeOptions(param);
    const keyword = param?.keywords ?? param?.departmentName;
    return { ...res, data: flattenDepartmentOptions(res.data || [], keyword) };
  },
  /** 查询部门详情 */
  getDetail: (id: Id): Promise<{ data: DepartmentVO }> => {
    return getRequest(`/admin/department/${id}`);
  },
  /** 新增部门 */
  add: (param: DepartmentForm) => {
    return postRequest('/admin/department', param);
  },
  /** 修改部门 */
  update: (id: Id, param: DepartmentForm) => {
    return putRequest(`/admin/department/${id}`, param);
  },
  /** 删除部门 */
  delete: (id: Id) => {
    return deleteRequest(`/admin/department/${id}`);
  },
};
