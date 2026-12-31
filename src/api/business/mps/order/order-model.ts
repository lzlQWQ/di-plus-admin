import type { Id } from '/@/types/id';
import type { Values } from '/@/components/business/design/page-design';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';

export type Action = 'approve' | 'unapprove' | 'allowCut' | 'cancelCut' | 'close' | 'reopen' | 'void' | 'delete';
export interface Line {
  id?: Id;
  productionLineId?: Id;
  itemId?: Id;
  itemCode?: string;
  itemName?: string;
  po?: string;
  color?: string;
  /** 仅按色下达来源预览，沿用生产订单配码的色号查看权。 */
  colorCode?: string;
  sizeName?: string;
  orderQuantity?: string;
  quantity?: string | null;
  used?: string;
  available?: string;
  lineRemark?: string;
  rowExtensions?: Values;
}
export interface Source {
  id: Id;
  orderNo: string;
  version: number;
  deliveryDate?: string;
  lines?: Line[];
}
export interface SuitOption {
  readonly itemId?: Id;
  partId: Id;
  setItemCode: string;
  itemCode: string;
  itemName: string;
  quantity: string;
  occupied: boolean;
}
export interface SuitCommand {
  productionId: Id;
  productionVersion: number;
  partIds: Id[];
  billGenType: 1 | 2 | 3;
  autoApprove: boolean;
}
export interface BatchCommand {
  orders: { id: Id; version: number }[];
  byColor: boolean;
  autoApprove: boolean;
  lineIds?: Id[];
}
export interface ExecutionQuery {
  productionId?: Id;
  productionLineId?: Id;
  keyword?: string;
}
export interface Execution {
  id: Id;
  number: string;
  productionId: Id;
  productionNo: string;
  lines: (Line & { id: Id; productionLineId: Id })[];
}
export interface Step {
  id?: Id;
  rowExtensions?: Values;
  operationId?: Id;
  operationCode?: string;
  operationName?: string;
  workHours?: string;
  price?: string | null;
  stepRemark?: string;
}
export interface Operation extends Step {
  id: Id;
}
export type Snapshot = 'materials' | 'measurements' | 'crafts' | 'routes' | 'packs';
export interface MaterialSnapshot {
  readonly materialId?: Id;
  readonly accessoryFlag?: boolean;
  readonly [key: string]: string | boolean | undefined;
}
export interface MpsOrder extends Partial<Record<Exclude<Snapshot, 'materials'>, Record<string, string>[]>> {
  materials?: MaterialSnapshot[];
  id: Id;
  splitItemId?: Id;
  version: number;
  number?: string;
  status?: string;
  /** 只有专门的允许、取消开裁动作可以变更，普通保存不提交。 */
  readonly cutAllowedFlag?: boolean;
  /** 管理端的操作提示，缺失时不能发起新的开裁许可。 */
  readonly cutAllowanceRequired?: boolean;
  date?: string | null;
  productionId?: Id;
  productionVersion?: number;
  productionNo?: string;
  dueDate?: string | null;
  remark?: string;
  productionRemark?: string;
  packingRemark?: string;
  totalQuantity?: string;
  createTime?: string;
  updateTime?: string;
  extensions?: Values;
  lines?: Line[];
  steps?: Step[];
}
export interface Query extends HeaderQuery {
  pageNum: number;
  pageSize: number;
  keyword?: string;
  status?: string;
  productionId?: Id;
  startDate?: string;
  endDate?: string;
  extensionFilter?: string;
}
