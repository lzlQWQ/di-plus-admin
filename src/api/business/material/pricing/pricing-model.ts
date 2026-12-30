import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';

export type PricingStatus = 'DRAFT' | 'SUBMITTED' | 'REVIEWED' | 'WAIT_SYNC' | 'FIN_WAIT' | 'APPROVED' | 'FINANCED' | 'DISABLED';
export type ReviewAction = 'submit' | 'withdraw' | 'approve' | 'unapprove' | 'finance' | 'unfinance' | 'sync' | 'unsync';
export type PricingSource = 'PRODUCTION_ORDER' | 'FABRIC_REQUISITION' | 'ACCESSORY_REQUISITION' | 'FABRIC_PURCHASE' | 'ACCESSORY_PURCHASE';
export interface PricingImport {
  kind: PricingSource;
  orderNos: string[];
  supplierId: Id;
  validFrom: string;
  /** 未传时保留原整单客户端行为。浏览框始终提交明确选择的行和单头版本。 */
  rows?: { orderId: Id; lineId: Id; version: number }[];
}
export type PricingSelection = Required<PricingImport>;
export type PricingDecision = 'ADD' | 'MERGE' | 'EXISTS' | 'CONFLICT' | 'UNAVAILABLE' | 'INVALID';
export interface PricingQuery extends PageParamModel {
  materialId?: Id;
  accessoryFlag?: boolean;
  supplierId?: Id;
  status?: PricingStatus;
  extensionFilter?: string;
}
export interface PricingConditions {
  materialId?: Id;
  supplierId?: Id;
  currencyId?: Id;
  spec?: string;
  colorCode?: string;
  unitName?: string;
}
export interface PricingInput extends PricingConditions {
  supplierColorCode?: string;
  supplierColor?: string;
  minQty?: string;
  maxQty?: string;
  categoryId?: Id;
  fixedLoss?: string;
  lossRate?: string;
  price?: string;
  validFrom?: string;
  validTo?: string;
  remark?: string;
}
export interface PricingKey {
  id: Id;
  version: number;
}
export interface MaterialPricingVO extends PricingInput, PricingKey {
  purchaseDraft?: boolean;
  accessoryFlag?: boolean;
  materialCode?: string;
  materialName?: string;
  supplierName?: string;
  categoryName?: string;
  currencyName?: string;
  status?: PricingStatus;
  reviewActions?: ReviewAction[];
  /** 服务端按本行来源和办理权限给出的停用提示。未返回时不可停用。 */
  disableAllowed?: boolean;
  extensions?: Record<string, string[]>;
  createByName?: string;
  updateByName?: string;
  createTime?: string;
  updateTime?: string;
}
export interface MatchQuery extends PricingConditions {
  singleQty?: string;
  quantity?: string;
  date?: string;
}
export interface PriceHistory extends PricingConditions {
  orderNo?: string;
  orderDate?: string;
  price?: string;
  quantity?: string;
}
export type PricingPatch = { [K in keyof PricingInput]?: PricingInput[K] | null } & { extensions?: Record<string, string[]> };

export type PartKind = 'FACE' | 'BACK' | 'WORK' | 'OTHER';
export interface PricingPart {
  id?: Id;
  kind?: PartKind;
  code?: string;
  name?: string;
  processId?: Id;
  processName?: string;
  factoryId?: Id;
  factoryName?: string;
  quantity?: string;
  price?: string;
  materialCost?: string;
  lossRate?: string;
  amount?: string;
  remark?: string;
  rowExtensions?: Record<string, string[]>;
}
