import type { Id } from '/@/types/id';

/** 送货公司分类。受控字段未获查看权时服务端省略该属性。 */
export interface BasicDeliveryCategoryVO {
  id: Id;
  version: number;
  code?: string | null;
  name?: string | null;
  parentId?: Id | null;
  disabledFlag?: boolean | null;
  parentName?: string | null;
  readonly autoCode?: boolean;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type BasicDeliveryCategoryInput = Pick<BasicDeliveryCategoryVO, 'code' | 'name' | 'parentId'>;

export interface BasicDeliveryCategoryQueryDTO {
  keyword?: string;
  parentId?: Id;
  disabledFlag?: boolean;
}
