import type {SessionRequestConfig} from '/@/lib/axios';
import type { SessionSnapshot } from '/@/lib/session-response';
import { getDownload, getRequest, postRequest, putRequest, deleteRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { FormalizationInput, ItemFlowInput, Item, ItemInput, ItemQuery, Identity, Combination, Mapping, ProductOption, OptionInput, Sku, FileReviewKey } from './item-model';
import { identity } from './item-model';

type Result<T = void> = Promise<ResponseModel<T>>;
type FileReviewInput = Identity & { rows: FileReviewKey[] };
function reviewBody(input: FileReviewInput, images: boolean) {
  const rows = input.rows.map(({ imageId, fileId, version }) => images ? { imageId, fileId, version } : { fileId, version });
  return { ...identity(input), rows };
}
export const itemApi = {
  volumes: (rows: { id: Id; version: number; volume: string }[]) => putRequest('/admin/product/item/volumes', { rows }) as unknown as Result,
  formalize: (input: FormalizationInput) => putRequest('/admin/product/item/formalizations', input) as unknown as Result,
  design: (input: ItemFlowInput) => putRequest('/admin/product/item/designs', input) as unknown as Result,
  batchApprove: (input: ItemFlowInput) => putRequest('/admin/product/item/approvals', input) as unknown as Result,
  batchRevoke: (input: ItemFlowInput) => putRequest('/admin/product/item/revocations', input) as unknown as Result,
  allowOrder: ({ rows }: Pick<ItemFlowInput, 'rows'>) => putRequest('/admin/product/item/order-allowances', { rows }) as unknown as Result,
  cancelOrder: ({ rows }: Pick<ItemFlowInput, 'rows'>) => putRequest('/admin/product/item/order-cancellations', { rows }) as unknown as Result,
  quote: (input: ItemFlowInput) => putRequest('/admin/product/item/quotations', input) as unknown as Result,
  unquote: (input: ItemFlowInput) => putRequest('/admin/product/item/quotation-withdrawals', input) as unknown as Result,
  syncPeers: (input: ItemFlowInput) => putRequest('/admin/product/item/peers', input) as unknown as Result,
  generateColors: (input: ItemFlowInput) => putRequest('/admin/product/item/generated-colors', input) as unknown as Result,
  force: (input: ItemInput, config?: SessionRequestConfig) => putRequest('/admin/product/item/corrections', input, config) as unknown as Result,
  exportExcel: (query: ItemQuery) => getDownload('/admin/product/item/exports', query),
  move: (categoryId: Id, rows: Identity[]) => putRequest('/admin/product/item/category', { categoryId, rows }),
  pictures: (rows: (Identity & { fileId: Id; imageType: number; colorCode?: string })[]) => putRequest('/admin/product/item/pictures', { rows }),
  options: (sessionSnapshot: SessionSnapshot) =>
    getRequest('/admin/product/item/options', undefined, { sessionSnapshot }) as unknown as Result<ProductOption[]>,
  addOption: ({ id, ...input }: OptionInput, sessionSnapshot: SessionSnapshot) =>
    postRequest('/admin/product/item/options', { ...input, itemId: id }, { sessionSnapshot }) as unknown as Result<ProductOption>,
  page: (query: ItemQuery) => getRequest('/admin/product/item/page', query) as unknown as Result<PageResultModel<Item>>,
  detail: (id: Id, ownerSetId?: Id | null) => getRequest(`/admin/product/item/${id}`, { ownerSetId }) as unknown as Result<Item>,
  create: (input: ItemInput & { initialDesignFlag?: boolean }, config?:SessionRequestConfig) => postRequest('/admin/product/item', input,config) as unknown as Result<Id>,
  update: (input: ItemInput, config?:SessionRequestConfig) => putRequest('/admin/product/item', input,config) as unknown as Result,
  remove: (data: Identity) => deleteRequest('/admin/product/item', data) as unknown as Result,
  status: (data: Identity, disabledFlag: boolean) => putRequest('/admin/product/item/status', { ...data, disabledFlag }) as unknown as Result,
  partsApprove: ( { id, version, ownerSetId }: Identity) =>
    putRequest('/admin/product/item/parts/approve', { id, version, ownerSetId }) as unknown as Result,
  partsRevoke: ( { id, version, ownerSetId }: Identity) =>
    putRequest('/admin/product/item/parts/revoke', { id, version, ownerSetId }) as unknown as Result,
  imagesApprove: ( { id, version, ownerSetId }: Identity) =>
    putRequest('/admin/product/item/images/approve', { id, version, ownerSetId }) as unknown as Result,
  imagesRevoke: ( { id, version, ownerSetId }: Identity) =>
    putRequest('/admin/product/item/images/revoke', { id, version, ownerSetId }) as unknown as Result,
  attachmentsApprove: ( { id, version, ownerSetId }: Identity) =>
    putRequest('/admin/product/item/attachments/approve', { id, version, ownerSetId }) as unknown as Result,
  attachmentsRevoke: ( { id, version, ownerSetId }: Identity) =>
    putRequest('/admin/product/item/attachments/revoke', { id, version, ownerSetId }) as unknown as Result,
  imagesRowApprove: (input: FileReviewInput) => putRequest('/admin/product/item/images/rows/approve', reviewBody(input, true)) as unknown as Result,
  imagesRowRevoke: (input: FileReviewInput) => putRequest('/admin/product/item/images/rows/revoke', reviewBody(input, true)) as unknown as Result,
  attachmentsRowApprove: (input: FileReviewInput) => putRequest('/admin/product/item/attachments/rows/approve', reviewBody(input, false)) as unknown as Result,
  attachmentsRowRevoke: (input: FileReviewInput) => putRequest('/admin/product/item/attachments/rows/revoke', reviewBody(input, false)) as unknown as Result,
  measurementsApprove: (row: Identity) => putRequest('/admin/product/item/measurements/approve', identity(row)) as unknown as Result,
  measurementsRevoke: (row: Identity) => putRequest('/admin/product/item/measurements/revoke', identity(row)) as unknown as Result,
  craftsApprove: (row: Identity) => putRequest('/admin/product/item/crafts/approve', identity(row)) as unknown as Result,
  craftsRevoke: (row: Identity) => putRequest('/admin/product/item/crafts/revoke', identity(row)) as unknown as Result,
  materialApprove: ( { id, version, ownerSetId }: Identity, lineIds: Id[]) =>
    putRequest('/admin/product/item/material/approve', { id, version, ownerSetId, lineIds }) as unknown as Result,
  materialRevoke: ( { id, version, ownerSetId }: Identity, lineIds: Id[]) =>
    putRequest('/admin/product/item/material/revoke', { id, version, ownerSetId, lineIds }) as unknown as Result,
  confirmMaterial: ({ id, version, ownerSetId }: Identity, lineIds: Id[]) =>
    putRequest('/admin/product/item/material/confirm', { id, version, ownerSetId, lineIds }) as unknown as Result,
  copySample: (input: { id: Id; version: number; sampleId: Id; sampleVersion: number; lineIds: Id[]; replaceExisting: boolean; clearLoss: boolean;
      designToItem?: boolean; generateSkus?: boolean }) =>
    putRequest('/admin/product/item/material/sample', input) as unknown as Result,
  unconfirmMaterial: ({ id, version, ownerSetId }: Identity, lineIds: Id[]) =>
    putRequest('/admin/product/item/material/unconfirm', { id, version, ownerSetId, lineIds }) as unknown as Result,
  generate: (data: Identity & { skuCombinations?: Omit<Combination, 'barcode'>[] }, barcodes?: Combination[],
    rowExtensions?: Sku['rowExtensions'], itemBrandIds?: Id[]) =>
    postRequest('/admin/product/item/sku', {
      ...data, barcodes, rowExtensions, ...(itemBrandIds === undefined ? {} : { itemBrandIds }),
    }) as unknown as Result<number>,
  prices: (data: Identity & { priceTargets?: Pick<Sku, 'id' | 'version'>[] }) =>
    putRequest('/admin/product/item/sku/price', data) as unknown as Result<number>,
  approval: (data: Identity, skuId: Id, priceApprovedFlag: boolean) =>
    putRequest('/admin/product/item/sku/approval', { ...data, skuId, priceApprovedFlag }) as unknown as Result,
  skuStatus: (data: Identity, skuId: Id, disabledFlag: boolean) =>
    putRequest('/admin/product/item/sku/status', { ...data, skuId, disabledFlag }) as unknown as Result,
  map: (data: Identity, skuId: Id, mappings: Mapping[]) =>
    putRequest('/admin/product/item/sku/mapping', { ...data, skuId, mappings }) as unknown as Result,
};
