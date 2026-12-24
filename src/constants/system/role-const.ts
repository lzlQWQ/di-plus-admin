import type { EnumDefinition } from '/@/types/enum';

/** 角色数据范围可见类型（对齐后端 DataScopeViewTypeEnum）。 */
export const DATA_SCOPE_VIEW_TYPE_ENUM: EnumDefinition<number> = {
  ME: { value: 0, desc: '仅本人' },
  DEPARTMENT: { value: 1, desc: '本部门' },
  DEPARTMENT_AND_SUB: { value: 2, desc: '本部门及以下' },
  CUSTOM_DEPARTMENTS: { value: 3, desc: '指定部门' },
  CUSTOM_WAREHOUSES: { value: 4, desc: '指定仓库' },
  ALL: { value: 10, desc: '全部' },
};

export default { DATA_SCOPE_VIEW_TYPE_ENUM };
