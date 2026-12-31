import type { ItemStage } from './item-stage';
import { draftValue } from '/@/components/framework/record-panel/draft-value';
import { displayDecimal } from '/@/lib/decimal';
import type { BarcodeDetails } from '/@/api/business/product/sku-model';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

export { canCreateItem, canEditItemStage, canQueryItem, canReadItem, itemStageAccess, itemStageOptions, type ItemStage } from './item-stage';

export interface ItemQuery extends PageParamModel {
  hasVolume?: boolean;
  extensionFilter?: string;
  keyword?: string;
  barcode?: string;
  categoryId?: Id;
  styleId?: Id;
  factoryId?: Id;
  brandId?: Id;
  customerId?: Id;
  sizeGroupId?: Id;
  disabledFlag?: boolean;
  setFlag?: boolean;
  orderAllowedFlag?: boolean;
  designFlag?: boolean;
  orderScene?: 'PRODUCTION' | 'SAMPLE' | 'SALES';
}

export function stageLabel(stage: ItemStage) {
  return stage === 'design' ? '设计款' : stage === 'formal' ? '正式款' : '全部';
}

export interface Identity {
  id: Id;
  version: number;
  ownerSetId?: Id | null;
}
export interface ItemFactory {
  factoryId: Id;
  factoryCode?: string;
  factoryName?: string;
  factoryItemCode?: string | null;
}

export interface ItemBrand extends Partial<Identity> {
  brandId?: Id;
  brandName?: string;
  primaryFlag: boolean;
}
export interface ItemCustomer extends Partial<Identity> {
  customerId?: Id;
  customerCode?: string;
  customerName?: string;
  customerItemCode?: string | null;
  customerItemName?: string | null;
  primaryFlag?: boolean;
}
export interface ItemImage extends Partial<Identity> {
  fileId: Id;
  file?: UploadPreviewFile;
  imageType: number;
  sortOrder: number;
  readonly approvedFlag?: boolean;
}
export type FileGroup = 'images' | 'attachments';
export interface FileReviewKey {
  imageId?: Id;
  fileId: Id;
  version: number;
}
export interface FileReviewRow extends FileReviewKey {
  readonly approvedFlag: boolean;
}
export interface FileSelection {
  checked: ReadonlySet<Id>;
  disabled: boolean;
  toggle: (fileId: Id, checked: boolean) => void;
}

export function canViewFileReviews(user: {
  permissionsReady?: boolean;
  hasPermission: (permission: string) => boolean;
  canViewField: (resource: string, field: string) => boolean;
}, group: FileGroup) {
  return user.permissionsReady !== false && user.hasPermission('product:item:query') && user.canViewField('productItem', group) &&
    user.canViewField(group === 'images' ? 'productItemImage' : 'productItemAttachment', 'approvedFlag');
}

/** 使用持久化关联定位，附件状态的返回顺序和预览权限均不影响匹配。缺项或重复时不猜测。 */
export function fileReviewRows(item: Partial<Item>, group: FileGroup): Map<Id, FileReviewRow> | undefined {
  const rows = new Map<Id, FileReviewRow>();
  const validId = (value?: Id): value is Id => typeof value === 'string' && /^[1-9]\d*$/.test(value);
  const validVersion = (value?: number): value is number => value != null && Number.isInteger(value) && value >= 0;
  if (group === 'images') {
    const ids = new Set<Id>();
    for (const { id, fileId, version, approvedFlag } of item.images ?? []) {
      if (!validId(id) || !validId(fileId) || !validVersion(version) || typeof approvedFlag !== 'boolean' ||
          rows.has(fileId) || ids.has(id)) return;
      ids.add(id);
      rows.set(fileId, { imageId: id, fileId, version, approvedFlag });
    }
  } else {
    const reviews = item.attachmentReviews ?? [];
    const byId = new Map(reviews.map((entry) => [entry.fileId, entry]));
    if (reviews.length !== byId.size || reviews.length !== (item.attachments?.length ?? 0)) return;
    for (const fileId of item.attachments ?? []) {
      const row = byId.get(fileId);
      if (!validId(fileId) || rows.has(fileId) || !row || !validVersion(row.version) || typeof row.approvedFlag !== 'boolean') return;
      rows.set(fileId, { fileId, version: row.version, approvedFlag: row.approvedFlag });
    }
  }
  return rows;
}

/** 以详情原值核对已审行。可增删未审行，但保留下来的旧行不能跨越已审行。 */
export function fileEditConflict(original: Item, draft: Draft, group: FileGroup) {
  const imageFields = ({ id, version, fileId, imageType, sortOrder }: ItemImage) => ({ id, version, fileId, imageType, sortOrder });
  const images = group === 'images';
  const before = images ? (original.images ?? []).map(imageFields) : original.attachments ?? [];
  const after = images ? draft.images.map(imageFields) : draft.attachments;
  if (draftValue(before) === draftValue(after)) return false;
  if (original[`${group}ApprovedFlag`]) return true;
  const oldIds = images ? (original.images ?? []).map(row => row.fileId) : original.attachments ?? [];
  const newIds = images ? draft.images.map(row => row.fileId) : draft.attachments;
  const approved = images ? original.images : original.attachmentReviews;
  for (const row of approved ?? []) {
    if (!row.approvedFlag) continue;
    const oldIndex = oldIds.indexOf(row.fileId);
    const newIndex = newIds.indexOf(row.fileId);
    if (oldIndex < 0 || newIndex < 0 || newIndex !== newIds.lastIndexOf(row.fileId)) return true;
    if (images && draftValue(before[oldIndex]) !== draftValue(after[newIndex])) return true;
    if (newIds.some((id, index) => oldIds.includes(id) && (oldIds.indexOf(id) < oldIndex) !== (index < newIndex))) return true;
    // 图片还会按排序号落库，不能仅对比当前数组次序。同序号的创建时间及主键由服务端最终复核。
    if (images && draft.images.some((image, index) => oldIds.includes(image.fileId) &&
        (index < newIndex ? image.sortOrder > draft.images[newIndex].sortOrder : image.sortOrder < draft.images[newIndex].sortOrder))) return true;
  }
  return false;
}

// 替换图片会建立新的附件关系。只保留未改动行的关联 ID 和版本。
export function replacePhoto(images: ItemImage[], type: number, row?: ItemImage, file?: UploadPreviewFile): ItemImage[] {
  const index = row ? images.indexOf(row) : images.length;
  if (index < 0 || row?.approvedFlag || (file && !file.id) || (row && file?.id === row.fileId)) return images;
  const next = images.slice();
  if (file?.id) {
    const sortOrder = row?.sortOrder ?? 1 + Math.max(0, ...images.filter((img) => img.imageType === type).map((img) => img.sortOrder));
    next.splice(index, row ? 1 : 0, { imageType: type, fileId: file.id, file, sortOrder });
  } else if (row) next.splice(index, 1);
  return next;
}

interface Variant extends Partial<Identity> {
  code: string;
  name: string;
  sortOrder: number;
  disabledFlag?: boolean;
}
export interface ItemColor extends Variant {
  embroideryColorCode?: string;
  embroideryColorName?: string;
  colorId?: Id;
  nameTw?: string;
  nameEn?: string;
  nameVi?: string;
  nameJa?: string;
  customerColorCode?: string;
  customerColorName?: string;
  liningColorCode?: string;
  liningColorName?: string;
  imageFileId?: Id;
  garmentFileId?: Id;
  imageFile?: UploadPreviewFile;
  garmentFile?: UploadPreviewFile;
}
export interface ItemSize extends Variant {
  customerCode?: string;
  customerProductName?: string;
  pieceLength?: string;
  pieceWidth?: string;
  pieceHeight?: string;
  pieceVolume?: string;
  netWeight?: string;
  sizeId?: Id;
  sizeSpec?: string;
  cupModel?: string;
  pieceWeight?: string;
  cartonWeight?: string;
  piecesPerCarton?: number;
  outPrice?: string;
}
export interface SetPart extends Partial<Identity> {
  childItemId?: Id;
  childCode?: string;
  childName?: string;
  quantity: number;
  primaryFlag: boolean;
  sortOrder: number;
}
export interface Mapping extends Partial<Identity> {
  rowExtensions?: Record<string, string[]>;
  partId: Id;
  childSkuId: Id;
  setSkuId?: Id;
}
export interface Combination {
  itemColorId: Id;
  itemSizeId: Id;
  itemBrandId?: Id;
  barcode?: string;
}
export interface Sku extends Combination, Identity, BarcodeDetails {
  itemId?: Id;
  rowExtensions?: Record<string, string[]>;
  barcodeApprovedFlag?: boolean;
  tagPrice?: string;
  outPrice?: string;
  costPrice?: string;
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  priceApprovedFlag?: boolean;
  disabledFlag?: boolean;
}
export interface ItemFields {
  code?: string;
  name?: string;
  nameEn?: string;
  nameTw?: string;
  nameVi?: string;
  nameJa?: string;
  setFlag?: boolean;
  splitBrandFlag?: boolean;
  categoryId?: Id;
  styleId?: Id;
  designNo?: string;
  designer?: string;
  designDescription?: string;
  unitId?: Id;
  productYear?: number;
  seasonId?: Id;
  seriesId?: Id;
  waveId?: Id;
  genderId?: Id;
  theme?: string;
  sampleStageId?: Id;
  sizeGroupId?: Id;
  productionType?: number;
  technologistId?: Id;
  markerMakerId?: Id;
  patternMakerId?: Id;
  draftsmanId?: Id;
  productionMinutes?: string;
  fabricSeriesId?: Id;
  composition1?: string;
  composition2?: string;
  composition3?: string;
  washing?: string;
  executionStandard?: string;
  safetyCategory?: string;
  description?: string;
  referenceUrl?: string;
  remark?: string;
  tagPrice?: string;
  outPrice?: string;
  costPrice?: string;
  processingPrice?: string;
  developmentPrice?: string;
  bulkPrice?: string;
  volume?: string;
}
export interface ProductOption {
  field: keyof typeof import('/@/constants/business/product/item/item-const').PRODUCT_DICT;
  id: Id;
  dataValue: string;
  dataLabel: string;
  disabledFlag: boolean;
}
export type OptionInput = Pick<ProductOption, 'field' | 'dataValue' | 'dataLabel'> & Partial<Pick<Identity, 'id' | 'ownerSetId'>>;

export interface StyleMaterial {
  confirmation?: { confirmed?: boolean; confirmedByName?: string; confirmedAt?: string; approved?: boolean; approvedAt?: string; approvedByName?: string; alternateColor?: string };
  alternateColor?: string;
  id?: Id;
  fromLineId?: Id;
  specName?: string;
  colorNumber?: string;
  styleColor?: string;
  styleSize?: string;
  lossRate?: string;
  materialId: Id;
  sourceVersion: number;
  primaryFlag?: boolean;
  usageName?: string;
  remark?: string;
  quantity?: string;
  snapshot?: {
    accessory?: boolean;
    code?: string;
    name?: string;
    colors?: string[];
    specs?: import('/@/api/business/material/item/item-model').MaterialSpec[];
    purchaseUnit?: string;
    purchasePrice?: string;
    processUnit?: string;
    units?: string[];
    seasons?: string[];
    composition?: string;
    gramWeight?: string;
    fabricWidth?: string;
  };
}
export interface Item extends ItemFields, Identity {
  /** 管理端详情明确支持按组合和行版本执行后，才允许发送选中范围。 */
  readonly skuScopeSupported?: boolean;
  readonly approvedFlag?: boolean;
  readonly designFlag?: boolean;
  /** 最近一次转正式款的时间。退回设计款也保留。 */
  readonly formalTime?: string | null;
  readonly quoteSubmittedFlag?: boolean;
  readonly orderAllowedFlag?: boolean;
  readonly orderAllowedTime?: string | null;
  readonly measurementsApprovedFlag?: boolean;
  readonly craftsApprovedFlag?: boolean;
  attachmentsApprovedFlag?: boolean;
  imagesApprovedFlag?: boolean;
  partsApprovedFlag?: boolean;
  extensions?: Record<string,string[]>;
  createBy?: Id;
  updateBy?: Id;
  createByName?: string;
  updateByName?: string;
  technologistName?: string;
  markerMakerName?: string;
  patternMakerName?: string;
  draftsmanName?: string;
  autoCode?: boolean;
  disabledFlag?: boolean;
  measurements?: { position?: string; sizeCode?: string; length?: string; tolerance?: string; remark?: string }[];
  operations?: { name?: string; position?: string; quantity?: string; remark?: string }[];
  crafts?: { position?: string; instruction?: string }[];
  attachments?: string[];
  attachmentFiles?: UploadPreviewFile[];
  readonly attachmentReviews?: ReadonlyArray<Omit<FileReviewRow, 'imageId'>>;
  factories?: ItemFactory[];
  materials?: StyleMaterial[];
  brands?: ItemBrand[];
  customers?: ItemCustomer[];
  colors?: ItemColor[];
  sizes?: ItemSize[];
  images?: ItemImage[];
  parts?: SetPart[];
  skus?: Sku[];
  mappings?: Mapping[];
  createTime?: string;
  updateTime?: string;
}
export type Draft = Partial<Item> &
  Required<
    Pick<
      Item,
      'factories' | 'brands' | 'customers' | 'colors' | 'sizes' | 'images' | 'parts' | 'materials' | 'measurements' | 'operations' | 'crafts' | 'attachments'
    >
  >;
export type ItemInput = Partial<Record<keyof Draft, unknown>>;

export const fieldNames = {
  code: '款号',
  name: '款名',
  categoryId: '款号分类',
  styleId: '款式风格',
  sizeGroupId: '尺码组',
  unitId: '计量单位',
  setFlag: '款号类型',
  splitBrandFlag: '规格规则',
  designNo: '设计款号',
  designer: '设计师',
  designDescription: '设计说明',
  productYear: '年份',
  seasonId: '季节',
  seriesId: '系列',
  waveId: '波段',
  genderId: '适用性别',
  theme: '主题',
  sampleStageId: '样衣阶段',
  nameTw: '繁体中文名',
  nameEn: '英文名',
  nameVi: '越南语名',
  nameJa: '日文名',
  productionType: '生产类型',
  technologistId: '工艺师',
  markerMakerId: '排版师',
  patternMakerId: '打版师',
  draftsmanId: '绘图师',
  productionMinutes: '生产工时（分钟）',
  fabricSeriesId: '面料系列',
  composition1: '成分说明一',
  composition2: '成分说明二',
  composition3: '成分说明三',
  washing: '洗涤说明',
  executionStandard: '执行标准',
  safetyCategory: '安全类别',
  description: '款号说明',
  referenceUrl: '参考链接',
  remark: '备注',
  tagPrice: '吊牌价',
  outPrice: '出货价',
  costPrice: '成本价',
  processingPrice: '指定加工单价',
  developmentPrice: '开发核价',
  bulkPrice: '大货核价',
  volume: '款号体积',
} satisfies Record<keyof ItemFields, string>;

export type FieldCheck = (field: string, resource?: string) => boolean;

/** 已存技术明细只有在能确认本组未审核时才可改。二次工艺独立于工艺说明。 */
export function technicalGroupLocked(source: Partial<Item> | undefined, group: string, view?: FieldCheck) {
  if (!source?.id || (group !== 'measurements' && group !== 'crafts')) return false;
  const flag = `${group}ApprovedFlag` as const;
  return (view && (!view(group) || !view(flag))) || source[flag] !== false;
}

export function identity(row: Identity): Identity {
  return { id: row.id, version: row.version, ...(row.ownerSetId ? { ownerSetId: row.ownerSetId } : {}) };
}

export function draftOf(item?: Item): Draft {
  return {
    ...item,
    measurements: item?.measurements ?? [],
    crafts: item?.crafts ?? [],
    operations: item?.operations ?? [],
    attachments: item?.attachments ?? [],
    materials: item?.materials?.map((row) => ({ ...row, alternateColor: row.confirmation?.alternateColor ?? row.alternateColor })) ?? [],
    factories: item?.factories ?? [],
    brands: item?.brands ?? [],
    customers: item?.customers ?? [],
    colors: item?.colors ?? [],
    sizes: item?.sizes ?? [],
    images: item?.images ?? [],
    parts: item?.parts ?? [],
  };
}

/** 复制业务值，去掉主档、子表和审核身份。内建子款按名称新建。 */
export function copyDraft(source: Item, writable: FieldCheck): Draft {
  const {
    orderAllowedFlag: _allowed, orderAllowedTime: _time, approvedFlag: _approved,
    measurementsApprovedFlag: _measurements, craftsApprovedFlag: _crafts,
    designFlag: _design, formalTime: _formalTime, quoteSubmittedFlag: _submitted, attachmentReviews: _reviews, ...business
  } = source;
  const copy = draftOf(structuredClone(business));
  // 主表扩展值由 design.reset 按当前授权和布局带入，业务草稿不保留第二份未裁剪原值。
  delete copy.extensions;
  for (const key of ['id', 'version', 'ownerSetId', 'code', 'designNo', 'autoCode', 'disabledFlag', 'skus', 'mappings', 'createTime', 'updateTime', 'createBy', 'updateBy', 'createByName', 'updateByName'] as const)
    delete copy[key];
  for (const key of Object.keys(fieldNames) as (keyof ItemFields)[]) if (!writable(key)) delete copy[key];
  for (const key of ['factories', 'materials', 'colors', 'sizes', 'brands', 'customers', 'images', 'parts', 'measurements', 'operations', 'crafts', 'attachments'] as const) {
    if (!writable(key)) copy[key] = [];
  }
  if (!writable('customerId', 'productItemCustomer') || !writable('primaryFlag', 'productItemCustomer')) {
    copy.customers = [];
  } else {
    for (const row of copy.customers) {
      delete row.id;
      delete row.version;
      if (!writable('customerItemCode', 'productItemCustomer')) delete row.customerItemCode;
      if (!writable('customerItemName', 'productItemCustomer')) delete row.customerItemName;
    }
  }
  if (!writable('attachments')) delete copy.attachmentFiles;
  delete copy.partsApprovedFlag;
  delete copy.imagesApprovedFlag;
  delete copy.attachmentsApprovedFlag;
  copy.images = copy.images.map(({ approvedFlag: _approved, ...image }) => image);
  for (const row of copy.materials) {
    delete row.confirmation;
    if (!writable('alternateColor', 'productMaterialConfirmation')) delete row.alternateColor;
  }
  for (const row of [...copy.colors, ...copy.sizes, ...copy.brands, ...copy.images, ...copy.parts, ...copy.materials]) {
    delete row.id;
    if ('version' in row) delete row.version;
    if ('disabledFlag' in row) delete row.disabledFlag;
  }
  for (const row of copy.parts)
    if (row.ownerSetId) {
      delete row.ownerSetId;
      delete row.childItemId;
      delete row.childCode;
    }
  return copy;
}

// 只允许后端填写契约内的明细字段回传。关联名称、文件对象、审核结果等只在展示时使用。
function details(draft: Draft, edit: FieldCheck, canStatus: boolean, original?: Item) {
  const keys = (row: Partial<Identity>) => (row.id ? { id: row.id, version: row.version } : {});
  const text = (value?: string | null) => (typeof value === 'string' ? value.trim() || null : value ?? null);
  const variant = (row: Variant, resource: string) => ({
    ...keys(row),
    code: row.code,
    name: row.name,
    sortOrder: row.sortOrder,
    ...(canStatus && edit('disabledFlag', resource) && row.disabledFlag != null ? { disabledFlag: row.disabledFlag } : {}),
  });
  const customerRow = (row: ItemCustomer) => {
    const canId = edit('customerId', 'productItemCustomer');
    const canCode = edit('customerItemCode', 'productItemCustomer');
    const canName = edit('customerItemName', 'productItemCustomer');
    const canPrimary = edit('primaryFlag', 'productItemCustomer');
    if (row.id) {
      const prev = original?.customers?.find((item) => item.id === row.id);
      const nextCode = text(row.customerItemCode);
      const nextName = text(row.customerItemName);
      const nextPrimary = !!row.primaryFlag;
      return {
        ...keys(row),
        ...(canCode && nextCode !== text(prev?.customerItemCode) ? { customerItemCode: nextCode } : {}),
        ...(canName && nextName !== text(prev?.customerItemName) ? { customerItemName: nextName } : {}),
        ...(canPrimary && nextPrimary !== !!prev?.primaryFlag ? { primaryFlag: nextPrimary } : {}),
      };
    }
    const nextCode = text(row.customerItemCode);
    const nextName = text(row.customerItemName);
    return {
      ...(canId && row.customerId !== undefined ? { customerId: row.customerId } : {}),
      ...(canCode && nextCode !== null ? { customerItemCode: nextCode } : {}),
      ...(canName && nextName !== null ? { customerItemName: nextName } : {}),
      ...(canPrimary ? { primaryFlag: !!row.primaryFlag } : {}),
    };
  };
  return {
    measurements: draft.measurements,
    crafts: draft.crafts,
    operations: draft.operations,
    attachments: draft.attachments,
    materials: draft.materials.map(
      ({
        id,
        materialId,
        sourceVersion,
        primaryFlag,
        usageName,
        remark,
        quantity,
        fromLineId,
        specName,
        alternateColor,
        confirmation,
        colorNumber,
        styleSize,
        styleColor,
        lossRate,
      }) => ({
        ...((alternateColor || confirmation?.alternateColor) && edit('alternateColor', 'productMaterialConfirmation')
          ? { alternateColor: alternateColor || null }
          : {}),
        fromLineId,
        specName,
        colorNumber,
        styleSize,
        styleColor,
        lossRate,
        id,
        materialId,
        sourceVersion,
        primaryFlag,
        usageName,
        remark,
        quantity,
      })
    ),
    factories: draft.factories.map(({ factoryId, factoryItemCode }) => ({ factoryId, factoryItemCode: factoryItemCode?.trim() || null })),
    brands: draft.brands.map((row) => ({ ...keys(row), brandId: row.brandId, primaryFlag: row.primaryFlag })),
    customers: draft.customers.map(customerRow),
    colors: draft.colors.map((row) => ({
      ...variant(row, 'productItemColor'),
      ...(edit('embroideryColorCode', 'productItemColor') ? { embroideryColorCode: row.embroideryColorCode ?? null } : {}),
      ...(edit('embroideryColorName', 'productItemColor') ? { embroideryColorName: row.embroideryColorName ?? null } : {}),
      colorId: row.colorId,
      nameTw: row.nameTw,
      nameEn: row.nameEn,
      nameJa: row.nameJa,
      nameVi: row.nameVi,
      customerColorCode: row.customerColorCode,
      customerColorName: row.customerColorName,
      liningColorCode: row.liningColorCode,
      liningColorName: row.liningColorName,
      imageFileId: row.imageFileId,
      garmentFileId: row.garmentFileId,
    })),
    sizes: draft.sizes.map((row) => ({
      ...variant(row, 'productItemSize'),
      ...(edit('customerCode', 'productItemSize') ? { customerCode: row.customerCode ?? null } : {}),
      ...(edit('customerProductName', 'productItemSize') ? { customerProductName: row.customerProductName ?? null } : {}),
      ...(edit('pieceLength', 'productItemSize') ? { pieceLength: row.pieceLength ?? null } : {}),
      ...(edit('pieceWidth', 'productItemSize') ? { pieceWidth: row.pieceWidth ?? null } : {}),
      ...(edit('pieceHeight', 'productItemSize') ? { pieceHeight: row.pieceHeight ?? null } : {}),
      ...(edit('pieceVolume', 'productItemSize') ? { pieceVolume: row.pieceVolume ?? null } : {}),
      ...(edit('netWeight', 'productItemSize') ? { netWeight: row.netWeight ?? null } : {}),
      sizeId: row.sizeId,
      sizeSpec: row.sizeSpec,
      cupModel: row.cupModel,
      pieceWeight: row.pieceWeight,
      cartonWeight: row.cartonWeight,
      piecesPerCarton: row.piecesPerCarton,
      ...(edit('outPrice', 'productItemSize') ? { outPrice: row.outPrice ?? null } : {}),
    })),
    images: draft.images.map((row) => ({ ...keys(row), fileId: row.fileId, imageType: row.imageType, sortOrder: row.sortOrder })),
    parts: draft.parts.map((row) => ({
      ...keys(row),
      quantity: row.quantity,
      primaryFlag: row.primaryFlag,
      sortOrder: row.sortOrder,
      ...(row.childItemId ? { childItemId: row.childItemId } : { childCode: row.childCode, childName: row.childName }),
    })),
  };
}

export function buildItemInput(draft: Draft, original: Item | undefined, edit: FieldCheck, canStatus: boolean, prepare?: (group:string, draft:object, original:object|undefined, rows:object[])=>void): ItemInput {
  const result: ItemInput = {};
  const normalize = (value: unknown) => (typeof value === 'string' ? value.trim() || null : value ?? null);
  for (const field of Object.keys(fieldNames) as (keyof ItemFields)[]) {
    if (!edit(field) || (original?.ownerSetId && field === 'setFlag')) continue;
    const next = normalize(draft[field]);
    if (next !== normalize(original?.[field])) result[field] = next;
  }
  const next = details(draft, edit, canStatus, original);
  const before = details(draftOf(original), edit, canStatus, original);
  for (const key of Object.keys(next) as (keyof typeof next)[]) {
    if (!edit(key) || technicalGroupLocked(original, key)) continue;
    if (original && (key === 'images' || key === 'attachments') && fileEditConflict(original, draft, key)) continue;
    if (prepare && !['images','attachments'].includes(key)) {
      const clean=[...next[key]] as object[];
      prepare(key,draft,original,clean);
      const old=[...before[key]] as object[];
      if(original) prepare(key,original,original,old);
      Reflect.set(next,key,clean);
      Reflect.set(before,key,old);
    }
    if (draftValue(next[key]) !== draftValue(before[key])) result[key] = next[key];
  }
  // 组合、状态和价格由独立操作维护。保存款号时仅提交已变更的规格动态值。
  if (original && draft.skus?.length && edit('skus') && prepare) {
    const rows: Pick<Sku, 'id' | 'version' | 'rowExtensions'>[] = draft.skus.map(({ id, version }) => ({ id, version }));
    prepare('skus', draft, original, rows);
    const changed = rows.filter((row) => row.rowExtensions && Object.keys(row.rowExtensions).length);
    if (changed.length) result.skus = changed;
  }
  if (original && Object.keys(result).length) Object.assign(result, identity(original));
  return result;
}

export function skuLabel(item: Item, row: Sku) {
  const color = item.colors?.find((c) => c.id === row.itemColorId);
  const size = item.sizes?.find((s) => s.id === row.itemSizeId);
  const brand = row.itemBrandId ? item.brands?.find((b) => b.id === row.itemBrandId) : undefined;
  return [color?.name || color?.code, size?.name || size?.code, brand?.brandName, row.barcode].filter(Boolean).join(' / ') || row.id;
}

/** 款色、款码主键只在款内有效。跨款按编码和品牌档案匹配，歧义留给经办人处理。 */
export function matchingChildSku(parent: Item, sku: Sku, child: Item): Id | undefined {
  const color = parent.colors?.find((row) => row.id === sku.itemColorId)?.code;
  const size = parent.sizes?.find((row) => row.id === sku.itemSizeId)?.code;
  if (!color || !size || parent.splitBrandFlag !== child.splitBrandFlag) return;
  const brand = sku.itemBrandId && parent.brands?.find((row) => row.id === sku.itemBrandId)?.brandId;
  if ((parent.splitBrandFlag || sku.itemBrandId) && !brand) return;
  const colors = new Set(child.colors?.filter((row) => row.code === color).map((row) => row.id));
  const sizes = new Set(child.sizes?.filter((row) => row.code === size).map((row) => row.id));
  const brands = new Set(child.brands?.filter((row) => row.brandId === brand).map((row) => row.id));
  const matches = child.skus?.filter((row) => row.disabledFlag === false && colors.has(row.itemColorId) && sizes.has(row.itemSizeId) &&
    (brand ? !!row.itemBrandId && brands.has(row.itemBrandId) : !row.itemBrandId));
  return matches?.length === 1 ? matches[0].id : undefined;
}

// 校验和定位都以草稿顺序为准。未授权的色码不给校验器，不能把不可见的列表当作空列表。
export function materialProblem(rows: StyleMaterial[], colors?: { code: string }[], sizes?: { code: string }[], originals?: StyleMaterial[]) {
  const colorCodes = colors && new Set(colors.map((row) => row.code?.trim()));
  const sizeCodes = sizes && new Set(sizes.map((row) => row.code?.trim()));
  const saved = new Map(originals?.map((row) => [row.id, row]));
  for (const [index, row] of rows.entries()) {
    const original = row.id ? saved.get(row.id) : undefined;
    const issue = (field: string, reason: string) => ({ index, field, message: '面辅料第 ' + (index + 1) + ' 行' + reason });
    if (row.styleColor && colorCodes && !colorCodes.has(row.styleColor)) return issue('styleColor', '引用的款色已不存在，请重新选择或清除');
    if (row.styleSize && sizeCodes && !sizeCodes.has(row.styleSize)) return issue('styleSize', '引用的款码已不存在，请重新选择或清除');
    // 后端允许暂不填写用量和损耗，同步投影时不因其他分组的编辑阻断未变化的旧值。
    const quantity = displayDecimal(row.quantity);
    if (row.quantity != null && row.quantity !== '' && row.quantity !== original?.quantity &&
        (!/^\d{1,12}(?:\.\d{1,8})?$/.test(quantity) || /^0+$/.test(quantity)))
      return issue('quantity', '用量须大于零，最多 12 位整数和 8 位小数，也可留空');
    if (row.lossRate != null && row.lossRate !== '' && row.lossRate !== original?.lossRate &&
        !/^\d{1,4}(?:\.\d{1,8})?$/.test(displayDecimal(row.lossRate)))
      return issue('lossRate', '损耗率不能为负，最多 4 位整数和 8 位小数，也可留空');
  }
}

// 用整数保留两组八位小数，汇总后只做一次四舍五入。
const precision = 100000000n;
function fixed(value?: string) {
  const normalized = displayDecimal(value);
  if (!/^\d+(\.\d{0,8})?$/.test(normalized)) return 0n;
  const [integer, decimal = ''] = normalized.split('.');
  return BigInt(integer) * precision + BigInt(decimal.padEnd(8, '0'));
}
function usage(row: StyleMaterial) {
  return fixed(row.quantity) * (100n * precision + fixed(row.lossRate));
}
function displayUsage(raw: bigint) {
  const value = (raw + 50n * precision) / (100n * precision);
  return (value / precision).toString() + ('.' + (value % precision).toString().padStart(8, '0')).replace(/0+$/, '').replace(/\.$/, '');
}
export function gross(row: StyleMaterial) {
  return displayUsage(usage(row));
}
export function usageTotals(rows: StyleMaterial[], pieces: number) {
  const result = new Map<string, { key: string; name: string; spec?: string; color?: string; unit?: string; amount: bigint }>();
  if (!Number.isSafeInteger(pieces) || pieces < 1) return [];
  for (const row of rows) {
    if (!row.quantity) continue;
    const { materialId, sourceVersion, specName: spec, colorNumber: color, snapshot } = row;
    const unit = snapshot?.processUnit;
    const key = JSON.stringify([materialId, sourceVersion, spec, color, unit]);
    const entry = result.get(key) ?? { key, spec, color, unit, amount: 0n, name: [snapshot?.code, snapshot?.name].filter(Boolean).join(' · ') };
    entry.amount += usage(row) * BigInt(pieces);
    result.set(key, entry);
  }
  return Array.from(result.values(), ({ amount, ...entry }) => ({ ...entry, gross: displayUsage(amount) }));
}

// 仅限同类款同步的普通文字项，字段名与既有权限目录共用。
export const peerFields = [
  'designDescription', 'theme', 'description', 'nameEn', 'nameTw', 'nameVi', 'nameJa',
  'composition1', 'composition2', 'composition3', 'washing', 'executionStandard', 'safetyCategory',
] as const satisfies readonly (keyof ItemFields)[];
export type PeerField = typeof peerFields[number];

/** 转正独立参数。保留原款号时省略编号参数。 */
export interface FormalizationInput {
  rows: Identity[];
  generateSkus?: boolean;
  autoGenerateItemCode?: boolean;
  itemCode?: string;
}

export interface ItemFlowInput {
  peerFields?: PeerField[];
  rows: Identity[];
  source?: Identity;
  customerId?: Id;
  colorIds?: Id[];
}

/** 来源必须来自本次选中款号，其他显式选中行才是目标。 */
export function flowInput(rows: Item[], sourceId?: Id): ItemFlowInput {
  const source = sourceId ? rows.find(row => row.id === sourceId) : undefined;
  if (sourceId && !source) throw new Error('请重新选择来源款');
  const targets = rows.filter(row => row.id !== sourceId).map(row => ({id: row.id, version: row.version}));
  if (!targets.length || new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('请选择不重复的目标款号');
  return { rows: targets, ...(source ? { source: { id: source.id, version: source.version } } : {}) };
}
