/** 职务管理和员工职务选择使用的数据类型。作者：lzl。 */
import type { Id } from '/@/types/id';

/** 新增和编辑职务的表单，主键只用于编辑。 */
export interface PositionForm {
  id?: Id;
  positionName?: string;
  positionLevel?: string;
  sort: number;
  remark?: string;
}

/** 后端返回的职务记录，主键直接使用字符串。 */
export interface PositionVO extends PositionForm {
  id: Id;
  createTime?: string;
}

/** 职务分页查询参数。 */
export interface PositionQuery {
  keywords?: string;
  pageNum: number;
  pageSize: number;
}
