import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { HeaderQuery } from '/@/components/framework/record-list/header-query';
export type SupplyOption = { value: string; label: string; batch?: string; remaining?: string };
export type InspectionSource = SupplyOption & { remaining?: string; exempt?: boolean; rollNumber?: string; materialId?: Id };
export type AqlRule = { aqlSample: number; aqlAc: number; aqlRe: number };
export interface InspectionFilters extends Pick<HeaderQuery, 'headerFilters'> {
  keyword?: string;
  sourceType?: string;
  inspectionType?: string;
  extensionFilter?: string;
  startDate?: string;
  endDate?: string;
}
export interface InspectionStatistics {
  bizDate: string;
  batches: number;
  failedBatches: number;
  exemptBatches: number;
  dyeLots?: number;
  testedItems?: number;
  failedItems?: number;
}
export type InspectionLink = {
  kind: string;
  id: Id;
  number?: string;
  status?: string;
  quantity?: string;
  rejected?: string;
  available?: string;
  returnable?: string;
  inspectionKind?: 'FabricQuality' | 'AccessoryQuality';
};
export type SupplyOrigin = {
  field: 'demand' | 'purchaseId' | 'productionId' | 'sourceId';
  value: Id;
  keyword: string;
  deliveryId?: Id;
  quantity?: string;
};
export type SupplyRow = {
  id: Id;
  version: number;
  status: string;
  number: string;
  history?: Record<string, string>[];
  movements?: Record<string, string>[];
  canReadInboundExtensions?: boolean;
  revision?: Record<string, string>[];
  [key: string]: unknown;
};
type Command = { id?: string; version?: number; expectedPlanId?: Id; values?: Record<string, string | null> };
const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;
export function supplyApi(kind: string) {
  return {
    versions: (styleId: string) => response<SupplyOption[]>(getRequest(`/admin/supply/${kind}/versions`, { styleId })),
    snapshot: (id: string, styleId: string, substitute?: string) =>
      response<Record<string, string>[]>(getRequest(`/admin/supply/${kind}/${id}/snapshot`, { styleId, substitute })),
    references: () => response<SupplyOption[]>(getRequest(`/admin/supply/${kind}/options`)),
    inventory: (params: object) => response<{ list: SupplyRow[]; total: number }>(getRequest(`/admin/supply/${kind}/inventory`, params)),
    page: (params: object) => response<{ list: SupplyRow[]; total: number }>(getRequest(`/admin/supply/${kind}/page`, params)),
    detail: (id: string) => response<SupplyRow>(getRequest(`/admin/supply/${kind}/${id}`)),
    inspectionPrint: (id: string) => response<SupplyRow>(getRequest(`/admin/supply/${kind}/${id}`, { print: true })),
    inspectionSources: (params: { sourceType: string; keyword?: string; sourceId?: Id; materialId?: Id; purchaseId?: Id }) =>
      response<InspectionSource[]>(getRequest(`/admin/supply/${kind}/inspection-sources`, params)),
    statistics: (params: InspectionFilters) =>
      response<InspectionStatistics[]>(getRequest(`/admin/supply/${kind}/statistics`, params)),
    aql: (params: { quantity: string; samplingLevel: string; qualityLevel: string; bizDate: string }) =>
      response<AqlRule>(getRequest(`/admin/supply/${kind}/aql`, params)),
    deliveries: (rows: Command[], config?: Parameters<typeof postRequest>[2], allocation?: string) =>
      response<Id[]>(postRequest(`/admin/supply/${kind}/deliveries`, { rows, allocation }, config)),
    deliveryLots: (id: Id) => response<SupplyOption[]>(getRequest(`/admin/supply/${kind}/${id}/delivery-lots`)),
    deliverySignatures: (id: Id) => response<SupplyOption[]>(getRequest(`/admin/supply/${kind}/${id}/delivery-signatures`)),
    createDeliveryBarcode: (input: Pick<SupplyRow, 'id' | 'version'>) =>
      response<Id>(postRequest(`/admin/supply/${kind}/delivery-barcodes`, input)),
    splitDelivery: (input: Pick<SupplyRow, 'id' | 'version'> & { quantity: string; batch: string; rollNumber?: string }) =>
      response<Id>(postRequest(`/admin/supply/${kind}/delivery-splits`, input)),
    signDelivery: (input: Pick<SupplyRow, 'id' | 'version'> & {
      inboundId: Id; processId?: Id; processLineId?: Id; targetWarehouseId?: Id; targetBinId?: Id;
    }) => response<Id>(postRequest(`/admin/supply/${kind}/delivery-signatures`, input)),
    cancelDeliverySignature: (input: Pick<SupplyRow, 'id' | 'version'> & { inboundId?: Id }) =>
      response<Id>(postRequest(`/admin/supply/${kind}/delivery-cancellations`, input)),
    batches: (rows: Command[], config?: Parameters<typeof postRequest>[2]) =>
      response<Id[]>(postRequest(`/admin/supply/${kind}/batches`, { rows }, config)),
    frameReceipts: (rows: (Command & { extensions?: Record<string, string[]> })[]) =>
      response<Id[]>(postRequest(`/admin/supply/${kind}/frame-receipts`, { rows })),
    transitionReservations: (op: string, rows: Pick<SupplyRow, 'id' | 'version'>[]) =>
      response<Id[]>(postRequest(`/admin/supply/${kind}/reservation-transitions/${op}`, { rows })),
    approveInspections: (rows: Pick<SupplyRow, 'id' | 'version'>[]) =>
      response<Id[]>(postRequest(`/admin/supply/${kind}/inspection-approvals`, { rows })),
    links: (id: Id) => response<InspectionLink[]>(getRequest(`/admin/supply/${kind}/${id}/links`)),
    inspections: (params: { materialId?: Id; purchaseId?: Id }) =>
      response<InspectionLink[]>(getRequest(`/admin/supply/${kind}/inspections`, params)),
    options: (field: string, params: object = {}) => response<SupplyOption[]>(getRequest(`/admin/supply/${kind}/options/${field}`, params)),
    save: (body: Command, config?: Parameters<typeof postRequest>[2]) =>
      response<Id>(body.id ? putRequest(`/admin/supply/${kind}`, body, config) : postRequest(`/admin/supply/${kind}`, body, config)),
    transition: (op: string, body: Command) => response<string>(postRequest(`/admin/supply/${kind}/transitions/${op}`, body)),
  };
}
