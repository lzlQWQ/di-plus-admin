import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

export interface ItemQuery extends PageParamModel {
  keyword?: string;
  barcode?: string;
  categoryId?: Id;
  styleId?: Id;
  brandId?: Id;
  sizeGroupId?: Id;
  disabledFlag?: boolean;
  setFlag?: boolean;
}

export interface Identity {
  id: Id;
  version: number;
  ownerSetId?: Id | null;
}
export interface ItemBrand extends Partial<Identity> {
  brandId?: Id;
  brandName?: string;
  primaryFlag: boolean;
}
export interface ItemImage extends Partial<Identity> {
  fileId: Id;
  file?: UploadPreviewFile;
  imageType: number;
  sortOrder: number;
}
// 替换图片会建立新的附件关系。只保留未改动行的关联 ID 和版本。
export function replacePhoto(images: ItemImage[], type: number, row?: ItemImage, file?: UploadPreviewFile): ItemImage[] {
  const index = row ? images.indexOf(row) : images.length;
  if (index < 0 || (file && !file.id) || (row && file?.id === row.fileId)) return images;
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
export interface Mapping {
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
export interface Sku extends Combination, Identity {
  tagPrice?: string;
  outPrice?: string;
  costPrice?: string;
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
}
export interface Item extends ItemFields, Identity {
  disabledFlag?: boolean;
  brands?: ItemBrand[];
  colors?: ItemColor[];
  sizes?: ItemSize[];
  images?: ItemImage[];
  parts?: SetPart[];
  skus?: Sku[];
  mappings?: Mapping[];
  createTime?: string;
  updateTime?: string;
}
export type Draft = Partial<Item> & Required<Pick<Item, 'brands' | 'colors' | 'sizes' | 'images' | 'parts'>>;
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
} satisfies Record<keyof ItemFields, string>;

export type FieldCheck = (field: string, resource?: string) => boolean;

export function identity(row: Identity): Identity {
  return { id: row.id, version: row.version, ...(row.ownerSetId ? { ownerSetId: row.ownerSetId } : {}) };
}

export function draftOf(item?: Item): Draft {
  return {
    ...item,
    brands: item?.brands ?? [],
    colors: item?.colors ?? [],
    sizes: item?.sizes ?? [],
    images: item?.images ?? [],
    parts: item?.parts ?? [],
  };
}

// 只允许后端填写契约内的明细字段回传。关联名称、文件对象、审核结果等只在展示时使用。
function details(draft: Draft, edit: FieldCheck, canStatus: boolean) {
  const keys = (row: Partial<Identity>) => (row.id ? { id: row.id, version: row.version } : {});
  const variant = (row: Variant, resource: string) => ({
    ...keys(row),
    code: row.code,
    name: row.name,
    sortOrder: row.sortOrder,
    ...(canStatus && edit('disabledFlag', resource) && row.disabledFlag != null ? { disabledFlag: row.disabledFlag } : {}),
  });
  return {
    brands: draft.brands.map((row) => ({ ...keys(row), brandId: row.brandId, primaryFlag: row.primaryFlag })),
    colors: draft.colors.map((row) => ({
      ...variant(row, 'productItemColor'),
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

export function buildItemInput(draft: Draft, original: Item | undefined, edit: FieldCheck, canStatus: boolean): ItemInput {
  const result: ItemInput = {};
  const normalize = (value: unknown) => (typeof value === 'string' ? value.trim() || null : value ?? null);
  for (const field of Object.keys(fieldNames) as (keyof ItemFields)[]) {
    if (!edit(field) || (original?.ownerSetId && field === 'setFlag')) continue;
    const next = normalize(draft[field]);
    if (next !== normalize(original?.[field])) result[field] = next;
  }
  const next = details(draft, edit, canStatus);
  const before = details(draftOf(original), edit, canStatus);
  for (const key of Object.keys(next) as (keyof typeof next)[]) {
    if (!edit(key)) continue;
    if (JSON.stringify(next[key]) !== JSON.stringify(before[key])) result[key] = next[key];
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
