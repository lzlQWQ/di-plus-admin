/*
 * 款工艺路线管理端接口契约模型与纯函数辅助（Long -> Id，BigDecimal -> string | null）
 *
 * @author lzl
 * @since 2026-12-24
 */
import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

/** 款工艺路线左侧款号列表查询参数 */
export interface ProductItemRouteItemQueryDTO extends PageParamModel {
  code?: string;
  name?: string;
  categoryId?: Id;
  noPriceOnly?: boolean;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 款工艺路线左侧款号摘要视图（继承 PRODUCT_ITEM 数据范围，受控字段可选） */
export interface ProductItemRouteItemSummaryVO {
  id: Id;
  code?: string | null;
  name?: string | null;
  categoryId?: Id | null;
  categoryName?: string | null;
  setFlag?: boolean | null;
  routeCount?: number | null;
  routeCheckState?: number | null;
}

/** 款工艺路线受保护文件元信息（不含直链 URL，预览与下载统一走业务受控流接口） */
export interface ProductItemRouteFileVO extends UploadPreviewFile {
  id: Id;
  fileName?: string;
  fileType?: string;
  fileSize?: number | null;
}

/** 款工艺路线聚合审核头视图（product_item_route_header） */
export interface ProductItemRouteHeaderVO {
  itemId: Id;
  checkState?: number | null;
  checkBy?: Id | null;
  checkByName?: string | null;
  checkTime?: string | null;
  version: number;
}

/** 本款有效子款候选（按 productItem.parts 与父子款数据范围裁剪） */
export interface ProductItemRouteSubItemOptionVO {
  id: Id;
  code?: string | null;
  name?: string | null;
}

/** 本款成衣颜色候选（product_item_color，按 productItem.colors 裁剪，不混用 productColor） */
export interface ProductItemRouteColorOptionVO {
  id: Id;
  code?: string | null;
  name?: string | null;
}

/** 款工艺路线明细行受控视图（全部业务字段可选，数值字段按 string | null 建模） */
export interface ProductItemRouteVO {
  rowExtensions?: Record<string, string[]>;
  id: Id;
  itemId: Id;
  version: number;
  subItemId?: Id | null;
  subItemCode?: string | null;
  subItemName?: string | null;
  sortOrder?: number | null;
  outsourceId?: Id | null;
  outsourceCode?: string | null;
  outsourceName?: string | null;
  outsourceType?: number | null;
  factoryId?: Id | null;
  factoryCode?: string | null;
  factoryName?: string | null;
  partId?: Id | null;
  partCode?: string | null;
  partName?: string | null;
  patternCode?: string | null;
  patternName?: string | null;
  currencyId?: Id | null;
  currencyCode?: string | null;
  currencyName?: string | null;
  /** 高精度汇率（decimal(24,10)） */
  exchangeRate?: string | null;
  /** 原币单价（decimal(12,4)） */
  originalPrice?: string | null;
  /** 本币工价（decimal(12,4)） */
  price?: string | null;
  /** 其他费用（decimal(12,4)） */
  otherCost?: string | null;
  /** 成衣颜色（本款 product_item_color.id 有序集合） */
  colorIds?: Id[] | null;
  colorNames?: string[] | null;
  craftRemark?: string | null;
  remark?: string | null;
  imageFileIds?: Id[] | null;
  imageFiles?: ProductItemRouteFileVO[] | null;
  colorImageFileIds?: Id[] | null;
  colorImageFiles?: ProductItemRouteFileVO[] | null;
  positionImageFileIds?: Id[] | null;
  positionImageFiles?: ProductItemRouteFileVO[] | null;
  attachmentFileIds?: Id[] | null;
  attachmentFiles?: ProductItemRouteFileVO[] | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 款工艺路线整款详情响应视图 */
export interface ProductItemRouteDetailVO {
  itemId: Id;
  itemCode?: string | null;
  itemName?: string | null;
  setFlag?: boolean | null;
  header: ProductItemRouteHeaderVO;
  routes: ProductItemRouteVO[];
  subItemOptions?: ProductItemRouteSubItemOptionVO[] | null;
  colorOptions?: ProductItemRouteColorOptionVO[] | null;
}

/** 款工艺路线整款保存单行提交载荷（省略表示保留原值，显式 null/""/[] 表示清空） */
export interface ProductItemRouteRowDTO {
  rowExtensions?: Record<string, string[]>;
  id?: Id;
  version?: number;
  subItemId?: Id | null;
  sortOrder?: number | null;
  outsourceId?: Id | null;
  factoryId?: Id | null;
  partId?: Id | null;
  patternCode?: string | null;
  patternName?: string | null;
  currencyId?: Id | null;
  exchangeRate?: string | null;
  originalPrice?: string | null;
  price?: string | null;
  otherCost?: string | null;
  colorIds?: Id[] | null;
  craftRemark?: string | null;
  remark?: string | null;
  imageFileIds?: Id[] | null;
  colorImageFileIds?: Id[] | null;
  positionImageFileIds?: Id[] | null;
  attachmentFileIds?: Id[] | null;
}

/** 乐观锁删除项定位 */
export interface ProductItemRouteDeleteItemDTO {
  id: Id;
  version: number;
}

/** 款工艺路线整款保存请求体（PUT /admin/product/item-route） */
export interface ProductItemRouteSaveDTO {
  itemId: Id;
  headerVersion: number;
  rows: ProductItemRouteRowDTO[];
  deleteItems?: ProductItemRouteDeleteItemDTO[];
}

/** 复制工艺路线请求体（POST /admin/product/item-route/copy） */
export interface ProductItemRouteCopyDTO {
  sourceItemId: Id;
  targetItemId: Id;
  targetHeaderVersion: number;
  coverFlag: boolean;
}

/** 审核/撤审款工艺路线请求体 */
export interface ProductItemRouteAuditDTO {
  itemId: Id;
  headerVersion: number;
}

/** 款工艺路线变更记录查询参数 */
export interface ProductItemRouteLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 款工艺路线变更记录视图 */
export interface ProductItemRouteLogVO {
  id: Id;
  targetDataId: Id;
  businessType: number;
  changeAction?: number | null;
  sourceType?: number | null;
  occurTime?: string | null;
  createTime?: string | null;
  operation?: string | null;
  changeSummary?: string | null;
  operatorUserId?: Id | null;
  operatorUserName?: string | null;
  beforeData?: string | null;
  afterData?: string | null;
  changeDetail?: {
    fields?: { field: string; label?: string; before?: unknown; after?: unknown }[];
  } | null;
  [key: string]: unknown;
}

/** 前端编辑态路线行草稿 */
export interface ProductItemRouteDraftRow {
  rowExtensions?: Record<string, string[]>;
  rowKey: string;
  id?: Id;
  version?: number;
  subItemId?: Id | null;
  subItemCode?: string | null;
  subItemName?: string | null;
  sortOrder?: number | null;
  outsourceId?: Id | null;
  outsourceCode?: string | null;
  outsourceName?: string | null;
  outsourceType?: number | null;
  factoryId?: Id | null;
  factoryCode?: string | null;
  factoryName?: string | null;
  partId?: Id | null;
  partCode?: string | null;
  partName?: string | null;
  patternCode?: string | null;
  patternName?: string | null;
  currencyId?: Id | null;
  currencyCode?: string | null;
  currencyName?: string | null;
  exchangeRate?: string | null;
  originalPrice?: string | null;
  price?: string | null;
  otherCost?: string | null;
  colorIds: Id[];
  colorNames?: string[] | null;
  craftRemark?: string | null;
  remark?: string | null;
  imageFiles: ProductItemRouteFileVO[];
  colorImageFiles: ProductItemRouteFileVO[];
  positionImageFiles: ProductItemRouteFileVO[];
  attachmentFiles: ProductItemRouteFileVO[];
}

export const ROUTE_FIELD_LABELS: Record<string, string> = {
  subItemId: '子款号',
  sortOrder: '序号',
  outsourceId: '外发工序',
  factoryId: '加工厂',
  partId: '工序部位',
  patternCode: '花型编码',
  patternName: '花型名称',
  currencyId: '币种',
  exchangeRate: '汇率',
  originalPrice: '原币单价',
  price: '工价',
  otherCost: '其他费用',
  colorIds: '成衣颜色',
  craftRemark: '工艺说明',
  remark: '备注',
  imageFileIds: '工艺图',
  colorImageFileIds: '颜色图示',
  positionImageFileIds: '位置图',
  attachmentFileIds: '附件',
};

/** 规范化可空小数字符串，保留有效 '0'，空串/空白转为 null */
export function normalizeDecimalInput(value: string | number | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  try {
    return new Decimal(text).toFixed();
  } catch {
    return text;
  }
}

/** 比较两个高精度小数字符串在数值上是否等价（兼容 0 与 0.0000，null 与空串等价） */
function sameDecimal(a: string | number | null | undefined, b: string | number | null | undefined): boolean {
  const na = a === null || a === undefined || String(a).trim() === '' ? null : String(a).trim();
  const nb = b === null || b === undefined || String(b).trim() === '' ? null : String(b).trim();
  if (na === null && nb === null) return true;
  if (na === null || nb === null) return false;
  try {
    return new Decimal(na).eq(new Decimal(nb));
  } catch {
    return na === nb;
  }
}

/** 原币单价 × 汇率 -> 建议本币工价（四舍五入保留 4 位小数，去除尾零） */
export function calcPriceFromOriginal(
  originalPrice: string | null | undefined,
  exchangeRate: string | null | undefined
): string | null {
  if (!originalPrice?.trim() || !exchangeRate?.trim()) return null;
  try {
    const orig = new Decimal(originalPrice.trim());
    const rate = new Decimal(exchangeRate.trim());
    if (orig.isNegative() || rate.isNegative()) return null;
    return orig.mul(rate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed();
  } catch {
    return null;
  }
}

/** 本币工价 ÷ 汇率 -> 反向建议原币单价（汇率 > 0 时，四舍五入保留 4 位小数） */
export function calcOriginalFromPrice(
  price: string | null | undefined,
  exchangeRate: string | null | undefined
): string | null {
  if (!price?.trim() || !exchangeRate?.trim()) return null;
  try {
    const p = new Decimal(price.trim());
    const rate = new Decimal(exchangeRate.trim());
    if (p.isNegative() || rate.lte(0)) return null;
    return p.div(rate).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed();
  } catch {
    return null;
  }
}

/** 校验单行数值是否合法非负 */
export function isNonNegativeDecimal(value: string | null | undefined): boolean {
  if (value === null || value === undefined || String(value).trim() === '') return true;
  try {
    const d = new Decimal(String(value).trim());
    return !d.isNaN() && d.isFinite() && d.gte(0);
  } catch {
    return false;
  }
}

/** 将后端路线行转为可编辑草稿行 */
export function toRouteDraftRow(vo: ProductItemRouteVO): ProductItemRouteDraftRow {
  return {
    ...(vo.rowExtensions ? {rowExtensions: JSON.parse(JSON.stringify(vo.rowExtensions))} : {}),
    rowKey: vo.id,
    id: vo.id,
    version: vo.version,
    subItemId: vo.subItemId ?? null,
    subItemCode: vo.subItemCode ?? null,
    subItemName: vo.subItemName ?? null,
    sortOrder: vo.sortOrder ?? null,
    outsourceId: vo.outsourceId ?? null,
    outsourceCode: vo.outsourceCode ?? null,
    outsourceName: vo.outsourceName ?? null,
    outsourceType: vo.outsourceType ?? null,
    factoryId: vo.factoryId ?? null,
    factoryCode: vo.factoryCode ?? null,
    factoryName: vo.factoryName ?? null,
    partId: vo.partId ?? null,
    partCode: vo.partCode ?? null,
    partName: vo.partName ?? null,
    patternCode: vo.patternCode ?? null,
    patternName: vo.patternName ?? null,
    currencyId: vo.currencyId ?? null,
    currencyCode: vo.currencyCode ?? null,
    currencyName: vo.currencyName ?? null,
    exchangeRate: vo.exchangeRate ?? null,
    originalPrice: vo.originalPrice ?? null,
    price: vo.price ?? null,
    otherCost: vo.otherCost ?? null,
    colorIds: Array.isArray(vo.colorIds) ? [...vo.colorIds] : [],
    colorNames: vo.colorNames ? [...vo.colorNames] : null,
    craftRemark: vo.craftRemark ?? null,
    remark: vo.remark ?? null,
    imageFiles: Array.isArray(vo.imageFiles) ? vo.imageFiles.map((f) => ({ ...f })) : [],
    colorImageFiles: Array.isArray(vo.colorImageFiles) ? vo.colorImageFiles.map((f) => ({ ...f })) : [],
    positionImageFiles: Array.isArray(vo.positionImageFiles) ? vo.positionImageFiles.map((f) => ({ ...f })) : [],
    attachmentFiles: Array.isArray(vo.attachmentFiles) ? vo.attachmentFiles.map((f) => ({ ...f })) : [],
  };
}

function sameIdList(a: Id[] | null | undefined, b: Id[] | null | undefined): boolean {
  const la = a ?? [];
  const lb = b ?? [];
  if (la.length !== lb.length) return false;
  return la.every((item, idx) => item === lb[idx]);
}

function normalizeText(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** 构造同款唯一键 (subItemId, outsourceId, partId, patternCode) 并找出冲突行号（1-based）；缺少任一键字段查看权时跳过前端预检交由服务端校验 */
export function findDuplicateRouteRows(
  rows: ProductItemRouteDraftRow[],
  options?: { canView?: (field: string) => boolean; canViewSubItem?: boolean }
): number[] {
  if (options) {
    const canView = options.canView ?? (() => true);
    const canViewSub = options.canViewSubItem ?? canView('subItemId');
    if (!canViewSub || !canView('outsourceId') || !canView('partId') || !canView('patternCode')) {
      return [];
    }
  }
  const seen = new Map<string, number>();
  const duplicates: number[] = [];
  rows.forEach((row, index) => {
    const key = [
      row.subItemId || '0',
      row.outsourceId || '0',
      row.partId || '0',
      (row.patternCode || '').trim(),
    ].join('|');
    if (seen.has(key)) {
      duplicates.push(index + 1);
    } else {
      seen.set(key, index + 1);
    }
  });
  return duplicates;
}

/** 校验款工艺路线草稿行：不可查看或不可修改的既有字段不参与前端校验，避免部分授权账号被误阻断 */
export function validateRouteDraftRows(
  rows: ProductItemRouteDraftRow[],
  options?: { canView?: (field: string) => boolean; canEdit?: (field: string) => boolean; canViewSubItem?: boolean }
): string | null {
  const canView = options?.canView ?? (() => true);
  const canEdit = options?.canEdit ?? (() => true);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const isNew = !row.id;
    const prefix = `第 ${i + 1} 行`;
    const shouldCheck = (field: string) => isNew || (canView(field) && canEdit(field));

    if (shouldCheck('outsourceId') && !row.outsourceId) return `${prefix}：请选择外发工序`;
    if (shouldCheck('sortOrder') && row.sortOrder !== null && row.sortOrder !== undefined && row.sortOrder < 0) {
      return `${prefix}：序号不能为负数`;
    }
    if (shouldCheck('exchangeRate') && !isNonNegativeDecimal(row.exchangeRate)) return `${prefix}：汇率必须为非负数值`;
    if (shouldCheck('originalPrice') && !isNonNegativeDecimal(row.originalPrice)) return `${prefix}：原币单价必须为非负数值`;
    if (shouldCheck('price') && !isNonNegativeDecimal(row.price)) return `${prefix}：工价必须为非负数值`;
    if (shouldCheck('otherCost') && !isNonNegativeDecimal(row.otherCost)) return `${prefix}：其他费用必须为非负数值`;
  }

  const duplicates = findDuplicateRouteRows(rows, options);
  if (duplicates.length) {
    return `第 ${duplicates.join('、')} 行存在相同的「子款号 + 外发工序 + 工序部位 + 花型编码」组合，请调整后再保存`;
  }
  return null;
}

/**
 * 依据当前草稿、原基线行和字段修改权构造整款保存载荷。
 * 严格区分省略（保留原值）、显式清空（null/""/[]）、有效 0，并过滤无修改权字段。
 */
export function buildRouteSavePayload(params: {
  patchColumns?: (row:ProductItemRouteDraftRow, original:ProductItemRouteVO|undefined, target:ProductItemRouteRowDTO)=>boolean;
  itemId: Id;
  headerVersion: number;
  draftRows: ProductItemRouteDraftRow[];
  originalRows: ProductItemRouteVO[];
  deletedItems: ProductItemRouteDeleteItemDTO[];
  setFlag: boolean;
  canEdit: (field: string) => boolean;
  canEditSubItem: boolean;
  canEditColors: boolean;
  canDelete: boolean;
}): { payload: ProductItemRouteSaveDTO; changedFields: string[]; hasChanges: boolean } {
  const originalMap = new Map(params.originalRows.map((r) => [r.id, r]));
  const changedFieldSet = new Set<string>();
  const rows: ProductItemRouteRowDTO[] = [];

  for (const row of params.draftRows) {
    const isNew = !row.id;
    const orig = row.id ? originalMap.get(row.id) : undefined;
    const dto: ProductItemRouteRowDTO = isNew ? {} : { id: row.id, version: row.version };
    let rowModified = isNew;

    const assignIfAllowed = <K extends keyof ProductItemRouteRowDTO>(
      field: K,
      canWrite: boolean,
      nextValue: ProductItemRouteRowDTO[K],
      changed: boolean
    ) => {
      if (!canWrite) return;
      if (isNew) {
        if (nextValue !== undefined && nextValue !== null && !(Array.isArray(nextValue) && nextValue.length === 0)) {
          dto[field] = nextValue;
          changedFieldSet.add(String(field));
        }
        return;
      }
      if (changed) {
        dto[field] = nextValue;
        rowModified = true;
        changedFieldSet.add(String(field));
      }
    };

    // 子款号（仅套装款允许写）
    const nextSubItem = params.setFlag ? (row.subItemId || null) : null;
    const origSubItem = orig?.subItemId || null;
    assignIfAllowed('subItemId', params.setFlag && params.canEditSubItem, nextSubItem, nextSubItem !== origSubItem);

    // 序号（0 为有效非空值）
    const nextSort = row.sortOrder === undefined ? null : row.sortOrder;
    const origSort = orig?.sortOrder === undefined ? null : orig.sortOrder;
    assignIfAllowed('sortOrder', params.canEdit('sortOrder'), nextSort, nextSort !== origSort);

    // 外发工序
    const nextOutsource = row.outsourceId || null;
    const origOutsource = orig?.outsourceId || null;
    assignIfAllowed('outsourceId', params.canEdit('outsourceId'), nextOutsource, nextOutsource !== origOutsource);

    // 加工厂
    const nextFactory = row.factoryId || null;
    const origFactory = orig?.factoryId || null;
    assignIfAllowed('factoryId', params.canEdit('factoryId'), nextFactory, nextFactory !== origFactory);

    // 工序部位
    const nextPart = row.partId || null;
    const origPart = orig?.partId || null;
    assignIfAllowed('partId', params.canEdit('partId'), nextPart, nextPart !== origPart);

    // 花型编码、花型名称
    const nextPatternCode = normalizeText(row.patternCode);
    const origPatternCode = normalizeText(orig?.patternCode);
    assignIfAllowed('patternCode', params.canEdit('patternCode'), nextPatternCode, nextPatternCode !== origPatternCode);

    const nextPatternName = normalizeText(row.patternName);
    const origPatternName = normalizeText(orig?.patternName);
    assignIfAllowed('patternName', params.canEdit('patternName'), nextPatternName, nextPatternName !== origPatternName);

    // 币种与数值字段（保留高精度字符串与有效 '0'）
    const nextCurrency = row.currencyId || null;
    const origCurrency = orig?.currencyId || null;
    assignIfAllowed('currencyId', params.canEdit('currencyId'), nextCurrency, nextCurrency !== origCurrency);

    const nextRate = normalizeDecimalInput(row.exchangeRate);
    assignIfAllowed('exchangeRate', params.canEdit('exchangeRate'), nextRate, !sameDecimal(row.exchangeRate, orig?.exchangeRate));

    const nextOriginalPrice = normalizeDecimalInput(row.originalPrice);
    assignIfAllowed('originalPrice', params.canEdit('originalPrice'), nextOriginalPrice, !sameDecimal(row.originalPrice, orig?.originalPrice));

    const nextPrice = normalizeDecimalInput(row.price);
    assignIfAllowed('price', params.canEdit('price'), nextPrice, !sameDecimal(row.price, orig?.price));

    const nextOtherCost = normalizeDecimalInput(row.otherCost);
    assignIfAllowed('otherCost', params.canEdit('otherCost'), nextOtherCost, !sameDecimal(row.otherCost, orig?.otherCost));

    // 成衣颜色（按 productItem.colors + productItemRoute.colorIds）
    const nextColors = [...row.colorIds];
    const origColors = orig?.colorIds ?? [];
    assignIfAllowed('colorIds', params.canEditColors, nextColors, !sameIdList(nextColors, origColors));

    // 工艺说明、备注
    const nextCraftRemark = normalizeText(row.craftRemark);
    const origCraftRemark = normalizeText(orig?.craftRemark);
    assignIfAllowed('craftRemark', params.canEdit('craftRemark'), nextCraftRemark, nextCraftRemark !== origCraftRemark);

    const nextRemark = normalizeText(row.remark);
    const origRemark = normalizeText(orig?.remark);
    assignIfAllowed('remark', params.canEdit('remark'), nextRemark, nextRemark !== origRemark);

    // 4 类受保护文件 ID 集合
    const nextImageIds = row.imageFiles.map((f) => f.id);
    const origImageIds = orig?.imageFileIds ?? orig?.imageFiles?.map((f) => f.id) ?? [];
    assignIfAllowed('imageFileIds', params.canEdit('imageFileIds'), nextImageIds, !sameIdList(nextImageIds, origImageIds));

    const nextColorImageIds = row.colorImageFiles.map((f) => f.id);
    const origColorImageIds = orig?.colorImageFileIds ?? orig?.colorImageFiles?.map((f) => f.id) ?? [];
    assignIfAllowed('colorImageFileIds', params.canEdit('colorImageFileIds'), nextColorImageIds, !sameIdList(nextColorImageIds, origColorImageIds));

    const nextPosImageIds = row.positionImageFiles.map((f) => f.id);
    const origPosImageIds = orig?.positionImageFileIds ?? orig?.positionImageFiles?.map((f) => f.id) ?? [];
    assignIfAllowed('positionImageFileIds', params.canEdit('positionImageFileIds'), nextPosImageIds, !sameIdList(nextPosImageIds, origPosImageIds));

    const nextAttachIds = row.attachmentFiles.map((f) => f.id);
    const origAttachIds = orig?.attachmentFileIds ?? orig?.attachmentFiles?.map((f) => f.id) ?? [];
    assignIfAllowed('attachmentFileIds', params.canEdit('attachmentFileIds'), nextAttachIds, !sameIdList(nextAttachIds, origAttachIds));

    if (params.patchColumns?.(row,orig,dto)) {
      rowModified = true;
      changedFieldSet.add('路线动态列');
    }
    if (rowModified) {
      rows.push(dto);
    }
  }

  const deleteItems = params.canDelete ? [...params.deletedItems] : [];
  if (deleteItems.length > 0) {
    changedFieldSet.add('删除路线');
  }

  const payload: ProductItemRouteSaveDTO = {
    itemId: params.itemId,
    headerVersion: params.headerVersion,
    rows,
    ...(deleteItems.length > 0 ? { deleteItems } : {}),
  };

  return {
    payload,
    changedFields: Array.from(changedFieldSet).map((key) => ROUTE_FIELD_LABELS[key] || key),
    hasChanges: rows.length > 0 || deleteItems.length > 0,
  };
}
