import type { Id } from '/@/types/id';

/** 执行标准档案。受控字段未获查看权时服务端省略该属性。 */
export interface ProductStandardVO {
  id: Id;
  version: number;
  name?: string | null;
  standard?: string | null;
  safe?: string | null;
  disabledFlag?: boolean | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export type ProductStandardInput = Pick<ProductStandardVO, 'name' | 'standard' | 'safe'>;

export interface ProductStandardQueryDTO {
  keyword?: string;
  disabledFlag?: boolean;
}
