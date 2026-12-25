/*
 * 物料超数控制管理端接口契约模型与纯函数校验（Long -> Id，BigDecimal -> string | null）
 *
 * @author lzl
 * @since 2026-12-24
 */
import Decimal from 'decimal.js';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import {
  MATERIAL_OVERAGE_ACCESSORY_DATA_TYPES,
  MATERIAL_OVERAGE_BILL_TYPE_ENUM,
  MATERIAL_OVERAGE_CONTROL_TYPE_ENUM,
  MATERIAL_OVERAGE_DATA_TYPE_OPTIONS,
  MATERIAL_OVERAGE_FABRIC_DATA_TYPES,
  MATERIAL_OVERAGE_MATE_TYPE_ENUM,
  MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM,
  MATERIAL_OVERAGE_SUPPLIER_ALLOWED_DATA_TYPES,
} from '/@/constants/business/material/overage-control/overage-control-const';

/** 零值占位标识（表示不按供应商、全物料兜底或按物料不指定分类） */
export const OVERAGE_NONE_ID: Id = '0';

/** 左侧供应商分页查询参数 */
export interface MaterialOverageSupplierQueryDTO extends PageParamModel {
  keyword?: string;
}

/** 左侧供应商摘要视图（复用 partnerSupplier.code/name 查看权） */
export interface MaterialOverageSupplierVO {
  id: Id;
  code?: string | null;
  name?: string | null;
  status?: number | null;
}

/** 物料超数控制规则列表与导出查询参数 */
export interface MaterialOverageControlQueryDTO extends PageParamModel {
  billType: number;
  mateType?: number;
  providerId?: Id;
  checkState?: number;
  keyword?: string;
  headerFilters?: Array<{ field: string; value: string }>;
  headerSort?: { field: string; asc: boolean };
}

/** 物料超数控制规则受控视图（全部业务字段可选，数值字段按 string | null 建模） */
export interface MaterialOverageControlVO {
  id: Id;
  version: number;
  billType?: number | null;
  providerId?: Id | null;
  providerCode?: string | null;
  providerName?: string | null;
  mateType?: number | null;
  materialId?: Id | null;
  materialCode?: string | null;
  materialName?: string | null;
  /** 关联具体物料的品类标记：0 面料，1 辅料，null 全物料/分类/受限 */
  accessoryFlag?: number | null;
  /** 当账号对具体面辅料无查看权或超出 201/202 数据范围时为 true，禁泄码名且禁改物料关联 */
  materialReadonly?: boolean;
  categoryId?: Id | null;
  categoryCode?: string | null;
  categoryName?: string | null;
  /** 物料分类对应品类标记：0 面料，1 辅料，null 未区分 */
  categoryAccessoryFlag?: number | null;
  dataType?: number | null;
  superNumberType?: number | null;
  sortOrder?: number | null;
  minQty?: string | null;
  maxQty?: string | null;
  controlType?: number | null;
  overRate?: string | null;
  overQty?: string | null;
  overLimit?: string | null;
  remark?: string | null;
  checkState?: number | null;
  checkBy?: Id | null;
  checkByName?: string | null;
  checkTime?: string | null;
  createBy?: Id | null;
  createByName?: string | null;
  createTime?: string | null;
  updateBy?: Id | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

/** 批量保存（仅增改）单行提交载荷 */
export interface MaterialOverageControlRowDTO {
  extensions?: Record<string, string[]>;
  id?: Id;
  version?: number;
  billType?: number | null;
  providerId?: Id | null;
  mateType?: number | null;
  materialId?: Id | null;
  categoryId?: Id | null;
  dataType?: number | null;
  superNumberType?: number | null;
  sortOrder?: number | null;
  minQty?: string | null;
  maxQty?: string | null;
  controlType?: number | null;
  overRate?: string | null;
  overQty?: string | null;
  overLimit?: string | null;
  remark?: string | null;
}

/** 批量保存请求体（PUT /admin/material/overage-control/batch，仅增改不含删除） */
export interface MaterialOverageControlBatchSaveDTO {
  billType: number;
  mateType: number;
  providerId?: Id;
  rows: MaterialOverageControlRowDTO[];
}

/** 乐观锁目标定位项 */
export interface MaterialOverageTargetItemDTO {
  id: Id;
  version: number;
}

/** 独立删除与审核/撤审请求体 */
export interface MaterialOverageControlActionDTO {
  items: MaterialOverageTargetItemDTO[];
}

/** 15 列同步 Excel 导入原始字符串模型（与后端 MaterialOverageControlImportDTO 严格一致） */
export type MaterialOverageControlImportDTO = Record<
  | 'billType'
  | 'providerCode'
  | 'mateType'
  | 'materialCode'
  | 'categoryCode'
  | 'dataType'
  | 'superNumberType'
  | 'minQty'
  | 'maxQty'
  | 'controlType'
  | 'overRate'
  | 'overQty'
  | 'overLimit'
  | 'sortOrder'
  | 'remark',
  string
>;

/** 物料超数控制变更记录查询参数 */
export interface MaterialOverageControlLogQueryDTO extends PageParamModel {
  keywords?: string;
}

/** 物料超数控制变更记录视图 */
export interface MaterialOverageControlLogVO {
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

/** 前端行内编辑草稿行 */
export interface MaterialOverageDraftRow {
  rowKey: string;
  id?: Id;
  version?: number;
  billType: number;
  providerId: Id;
  providerCode?: string | null;
  providerName?: string | null;
  mateType: number;
  materialId: Id;
  materialCode?: string | null;
  materialName?: string | null;
  accessoryFlag?: number | null;
  materialReadonly?: boolean;
  categoryId: Id;
  categoryCode?: string | null;
  categoryName?: string | null;
  categoryAccessoryFlag?: number | null;
  dataType?: number | null;
  superNumberType: number;
  sortOrder?: number | null;
  minQty?: string | null;
  maxQty?: string | null;
  controlType?: number | null;
  overRate?: string | null;
  overQty?: string | null;
  overLimit?: string | null;
  remark?: string | null;
  checkState: number;
  checkBy?: Id | null;
  checkByName?: string | null;
  checkTime?: string | null;
  createByName?: string | null;
  createTime?: string | null;
  updateByName?: string | null;
  updateTime?: string | null;
}

export const OVERAGE_FIELD_LABELS: Record<string, string> = {
  billType: '控制主体',
  providerId: '供应商',
  mateType: '物料维度',
  materialId: '物料',
  categoryId: '物料分类',
  dataType: '单据类别',
  superNumberType: '超数类型',
  sortOrder: '序号',
  minQty: '最小数量',
  maxQty: '最大数量',
  controlType: '控制方式',
  overRate: '超数率(%)',
  overQty: '超数值',
  overLimit: '超数上限',
  remark: '备注',
};

/** 将后端规则视图转为可编辑草稿行 */
export function toOverageDraftRow(vo: MaterialOverageControlVO, fallbackBillType: number, fallbackMateType: number, fallbackProviderId: Id): MaterialOverageDraftRow {
  return {
    rowKey: vo.id,
    id: vo.id,
    version: vo.version,
    billType: vo.billType ?? fallbackBillType,
    providerId: vo.providerId ?? fallbackProviderId,
    providerCode: vo.providerCode ?? null,
    providerName: vo.providerName ?? null,
    mateType: vo.mateType ?? fallbackMateType,
    materialId: vo.materialId ?? OVERAGE_NONE_ID,
    materialCode: vo.materialCode ?? null,
    materialName: vo.materialName ?? null,
    accessoryFlag: vo.accessoryFlag ?? null,
    materialReadonly: Boolean(vo.materialReadonly),
    categoryId: vo.categoryId ?? OVERAGE_NONE_ID,
    categoryCode: vo.categoryCode ?? null,
    categoryName: vo.categoryName ?? null,
    categoryAccessoryFlag: vo.categoryAccessoryFlag ?? null,
    dataType: vo.dataType ?? null,
    superNumberType: vo.superNumberType ?? MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_QTY.value,
    sortOrder: vo.sortOrder ?? null,
    minQty: vo.minQty ?? null,
    maxQty: vo.maxQty ?? null,
    controlType: vo.controlType ?? null,
    overRate: vo.overRate ?? null,
    overQty: vo.overQty ?? null,
    overLimit: vo.overLimit ?? null,
    remark: vo.remark ?? null,
    checkState: vo.checkState ?? 0,
    checkBy: vo.checkBy ?? null,
    checkByName: vo.checkByName ?? null,
    checkTime: vo.checkTime ?? null,
    createByName: vo.createByName ?? null,
    createTime: vo.createTime ?? null,
    updateByName: vo.updateByName ?? null,
    updateTime: vo.updateTime ?? null,
  };
}

/**
 * 按控制主体和物料/分类品类过滤 12 种单据类别候选。
 * - 控制主体 = 供应商（1）时禁用出库与领料 6 项（5,6,7,8,9,10）
 * - 面料（accessoryFlag = 0）仅允许面料类单据（1,3,5,7,9,11）
 * - 辅料（accessoryFlag = 1）仅允许辅料类单据（2,4,6,8,10,12）
 */
export function getAllowedDataTypeOptions(billType: number, accessoryFlag?: number | null) {
  return MATERIAL_OVERAGE_DATA_TYPE_OPTIONS.map((option) => {
    const supplierBlocked =
      billType === MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value &&
      !MATERIAL_OVERAGE_SUPPLIER_ALLOWED_DATA_TYPES.includes(option.value);
    const categoryBlocked =
      (accessoryFlag === 0 && !MATERIAL_OVERAGE_FABRIC_DATA_TYPES.includes(option.value)) ||
      (accessoryFlag === 1 && !MATERIAL_OVERAGE_ACCESSORY_DATA_TYPES.includes(option.value));
    return {
      ...option,
      disabled: supplierBlocked || categoryBlocked,
    };
  });
}

/** 判断数值字符串是否属于非空业务值（'0' 属有效非空值，null/undefined/空白视为空） */
export function hasNonEmptyDecimal(value: string | number | null | undefined): boolean {
  return value !== null && value !== undefined && String(value).trim() !== '';
}

/**
 * 校验切换控制方式是否满足 D01 特殊清空权限规则：
 * - 切换至 1（物料数量）若原 overRate 非空（含 '0'），必须具备 overRate 修改权
 * - 切换至 2/3（比例/订单数量）若原 overQty 非空（含 '0'），必须具备 overQty 修改权
 */
export function canSwitchControlType(
  row: Pick<MaterialOverageDraftRow, 'controlType' | 'overQty' | 'overRate'>,
  nextControlType: number | null | undefined,
  canEdit: (field: string) => boolean
): { allowed: boolean; reason?: string } {
  if (!canEdit('controlType')) {
    return { allowed: false, reason: '缺少控制方式修改权限' };
  }
  if (nextControlType === null || nextControlType === undefined || nextControlType === row.controlType) {
    return { allowed: true };
  }
  if (nextControlType === MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value) {
    if (hasNonEmptyDecimal(row.overRate) && !canEdit('overRate')) {
      return { allowed: false, reason: '切换为“物料数量”将清空已有超数率，但当前账号缺少「超数率(%)」修改权限' };
    }
  } else if (
    nextControlType === MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.RATIO.value ||
    nextControlType === MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.ORDER_QTY.value
  ) {
    if (hasNonEmptyDecimal(row.overQty) && !canEdit('overQty')) {
      return { allowed: false, reason: '切换为比例/订单数量将清空已有超数值，但当前账号缺少「超数值」修改权限' };
    }
  }
  return { allowed: true };
}

function normalizeDecimalOrNull(value: string | number | null | undefined): string | null {
  if (!hasNonEmptyDecimal(value)) return null;
  const text = String(value).trim();
  try {
    return new Decimal(text).toFixed();
  } catch {
    return text;
  }
}

function sameDecimal(a: string | number | null | undefined, b: string | number | null | undefined): boolean {
  const hasA = hasNonEmptyDecimal(a);
  const hasB = hasNonEmptyDecimal(b);
  if (!hasA && !hasB) return true;
  if (!hasA || !hasB) return false;
  try {
    return new Decimal(String(a).trim()).eq(new Decimal(String(b).trim()));
  } catch {
    return String(a).trim() === String(b).trim();
  }
}

/**
 * 校验全部未审核草稿行的单行约束与前端可见行同维度区间 (minQty, maxQty] 重叠。
 * - 不可查看或不可修改的既有字段不参与前端校验，避免部分授权账号被误阻断；
 * - 同维度区间重叠预检仅在维度构成字段与区间字段均具备查看权时执行，否则交由服务端在完整持久化视图校验。
 */
export function validateOverageDraftRows(
  rows: MaterialOverageDraftRow[],
  options?: { canView?: (field: string) => boolean; canEdit?: (field: string) => boolean }
): string | null {
  const canView = options?.canView ?? (() => true);
  const canEdit = options?.canEdit ?? (() => true);
  type IntervalEntry = { rowNo: number; low: Decimal; high: Decimal | null };
  const dimensionMap = new Map<string, IntervalEntry[]>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const isNew = !row.id;
    const rowNo = i + 1;
    const label = `第 ${rowNo} 行`;
    const shouldCheck = (field: string) => isNew || (canView(field) && canEdit(field));

    if (
      shouldCheck('categoryId') &&
      row.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_CATEGORY.value &&
      (!row.categoryId || row.categoryId === OVERAGE_NONE_ID)
    ) {
      return `${label}：按物料分类维度必须指定具体物料分类`;
    }
    if (shouldCheck('dataType')) {
      if (!row.dataType) {
        return `${label}：请选择单据类别`;
      }
      const allowedOptions = getAllowedDataTypeOptions(
        row.billType,
        row.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value ? row.accessoryFlag : row.categoryAccessoryFlag
      );
      const matched = allowedOptions.find((o) => o.value === row.dataType);
      if (!matched || matched.disabled) {
        return `${label}：所选单据类别与当前控制主体或物料品类不匹配`;
      }
    }
    if (shouldCheck('controlType') && !row.controlType) {
      return `${label}：请选择控制方式`;
    }

    let minDec: Decimal | null = null;
    let maxDec: Decimal | null = null;
    let intervalParseOk = true;
    if (canView('minQty') && hasNonEmptyDecimal(row.minQty)) {
      try {
        minDec = new Decimal(String(row.minQty).trim());
        if (shouldCheck('minQty') && minDec.isNegative()) return `${label}：最小数量不能为负数`;
      } catch {
        intervalParseOk = false;
        if (shouldCheck('minQty')) return `${label}：最小数量格式不正确`;
      }
    }
    if (canView('maxQty') && hasNonEmptyDecimal(row.maxQty)) {
      try {
        maxDec = new Decimal(String(row.maxQty).trim());
        if (shouldCheck('maxQty') && maxDec.lte(0)) return `${label}：最大数量必须大于 0`;
      } catch {
        intervalParseOk = false;
        if (shouldCheck('maxQty')) return `${label}：最大数量格式不正确`;
      }
    }
    if (
      canView('minQty') &&
      canView('maxQty') &&
      (isNew || canEdit('minQty') || canEdit('maxQty')) &&
      minDec &&
      maxDec &&
      minDec.gte(maxDec)
    ) {
      return `${label}：最小数量（不包含）必须小于最大数量（包含）`;
    }

    if (canView('controlType') && row.controlType != null) {
      if (row.controlType === MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value) {
        if (shouldCheck('overQty')) {
          if (!hasNonEmptyDecimal(row.overQty)) return `${label}：控制方式为“物料数量”时请填写超数值`;
          try {
            if (new Decimal(String(row.overQty).trim()).isNegative()) return `${label}：超数值不能为负数`;
          } catch {
            return `${label}：超数值格式不正确`;
          }
        }
      } else if (shouldCheck('overRate')) {
        if (!hasNonEmptyDecimal(row.overRate)) return `${label}：控制方式为比例/订单数量时请填写超数率(%)`;
        try {
          if (new Decimal(String(row.overRate).trim()).isNegative()) return `${label}：超数率(%)不能为负数`;
        } catch {
          return `${label}：超数率(%)格式不正确`;
        }
      }
    }

    if (shouldCheck('overLimit') && hasNonEmptyDecimal(row.overLimit)) {
      try {
        if (new Decimal(String(row.overLimit).trim()).lte(0)) return `${label}：超数上限留空表示不封顶，填写时必须大于 0`;
      } catch {
        return `${label}：超数上限格式不正确`;
      }
    }

    const dimTargetVisible =
      row.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value ? canView('materialId') : canView('categoryId');
    const canCheckOverlap =
      intervalParseOk && canView('dataType') && canView('minQty') && canView('maxQty') && dimTargetVisible && row.dataType != null;
    if (!canCheckOverlap) {
      continue;
    }

    const dimKey = [
      row.billType,
      row.billType === MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value ? row.providerId : OVERAGE_NONE_ID,
      row.mateType,
      row.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value ? row.materialId || OVERAGE_NONE_ID : OVERAGE_NONE_ID,
      row.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_CATEGORY.value ? row.categoryId || OVERAGE_NONE_ID : OVERAGE_NONE_ID,
      row.dataType,
    ].join('|');

    const bucket = dimensionMap.get(dimKey) ?? [];
    bucket.push({ rowNo, low: minDec ?? new Decimal(-1), high: maxDec });
    dimensionMap.set(dimKey, bucket);
  }

  for (const intervals of dimensionMap.values()) {
    if (intervals.length < 2) continue;
    intervals.sort((a, b) => {
      const cmp = a.low.cmp(b.low);
      if (cmp !== 0) return cmp;
      if (a.high === null && b.high === null) return 0;
      if (a.high === null) return 1;
      if (b.high === null) return -1;
      return a.high.cmp(b.high);
    });
    for (let i = 0; i < intervals.length - 1; i++) {
      const cur = intervals[i];
      const next = intervals[i + 1];
      if (cur.high === null || cur.high.gt(next.low)) {
        return `第 ${cur.rowNo} 行与第 ${next.rowNo} 行在同一控制维度下数量区间存在重叠`;
      }
    }
  }
  return null;
}

/**
 * 构造批量保存（仅增改）请求载荷。
 * - 跳过已审核行（只读锁定）
 * - 对 materialReadonly=true 的受限物料行严禁提交 materialId 改动
 * - 按行仅提交变更且具备修改权的字段，保留显式清空与有效 '0'
 */
export function buildOverageBatchSavePayload(params: {
  extensionsOf?: (row: MaterialOverageDraftRow) => Record<string, string[]> | undefined;
  billType: number;
  mateType: number;
  providerId: Id;
  draftRows: MaterialOverageDraftRow[];
  originalRows: MaterialOverageControlVO[];
  canEdit: (field: string) => boolean;
}): { payload: MaterialOverageControlBatchSaveDTO; changedFields: string[]; hasChanges: boolean } {
  const originalMap = new Map(params.originalRows.map((r) => [r.id, r]));
  const changedFieldSet = new Set<string>();
  const rows: MaterialOverageControlRowDTO[] = [];

  for (const row of params.draftRows) {
    if (row.id && row.checkState === 1) continue;
    const isNew = !row.id;
    const orig = row.id ? originalMap.get(row.id) : undefined;
    const dto: MaterialOverageControlRowDTO = isNew ? {} : { id: row.id, version: row.version };
    const extensions = params.extensionsOf?.(row);
    if (extensions) {
      dto.extensions = extensions;
      changedFieldSet.add('动态字段');
    }
    let modified = isNew || !!extensions;

    const assign = <K extends keyof MaterialOverageControlRowDTO>(
      field: K,
      writable: boolean,
      nextValue: MaterialOverageControlRowDTO[K],
      changed: boolean
    ) => {
      if (!writable) return;
      if (isNew) {
        if (nextValue !== undefined && nextValue !== null && nextValue !== '') {
          dto[field] = nextValue;
          changedFieldSet.add(String(field));
        }
        return;
      }
      if (changed) {
        dto[field] = nextValue;
        modified = true;
        changedFieldSet.add(String(field));
      }
    };

    if (isNew) {
      assign('billType', params.canEdit('billType'), params.billType, true);
      if (params.billType === MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value) {
        assign('providerId', params.canEdit('providerId'), params.providerId, true);
      }
      assign('mateType', params.canEdit('mateType'), params.mateType, true);
      if (params.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value) {
        assign('materialId', params.canEdit('materialId'), row.materialId || OVERAGE_NONE_ID, true);
      } else {
        assign('categoryId', params.canEdit('categoryId'), row.categoryId || OVERAGE_NONE_ID, true);
      }
    } else if (!row.materialReadonly) {
      if (params.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value) {
        const nextMat = row.materialId || OVERAGE_NONE_ID;
        const origMat = orig?.materialId || OVERAGE_NONE_ID;
        assign('materialId', params.canEdit('materialId'), nextMat, nextMat !== origMat);
      } else {
        const nextCat = row.categoryId || OVERAGE_NONE_ID;
        const origCat = orig?.categoryId || OVERAGE_NONE_ID;
        assign('categoryId', params.canEdit('categoryId'), nextCat, nextCat !== origCat);
      }
    }

    const nextDataType = row.dataType ?? null;
    assign('dataType', params.canEdit('dataType'), nextDataType, nextDataType !== (orig?.dataType ?? null));

    const nextSuperType =
      params.mateType === MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_CATEGORY.value
        ? row.superNumberType
        : MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_QTY.value;
    assign(
      'superNumberType',
      params.canEdit('superNumberType'),
      nextSuperType,
      nextSuperType !== (orig?.superNumberType ?? MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_QTY.value)
    );

    const nextSort = row.sortOrder === undefined ? null : row.sortOrder;
    assign('sortOrder', params.canEdit('sortOrder'), nextSort, nextSort !== (orig?.sortOrder ?? null));

    assign('minQty', params.canEdit('minQty'), normalizeDecimalOrNull(row.minQty), !sameDecimal(row.minQty, orig?.minQty));
    assign('maxQty', params.canEdit('maxQty'), normalizeDecimalOrNull(row.maxQty), !sameDecimal(row.maxQty, orig?.maxQty));

    const nextControlType = row.controlType ?? null;
    assign('controlType', params.canEdit('controlType'), nextControlType, nextControlType !== (orig?.controlType ?? null));

    const nextOverRate =
      nextControlType === MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value ? null : normalizeDecimalOrNull(row.overRate);
    assign('overRate', params.canEdit('overRate'), nextOverRate, !sameDecimal(nextOverRate, orig?.overRate));

    const nextOverQty =
      nextControlType === MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value ? normalizeDecimalOrNull(row.overQty) : null;
    assign('overQty', params.canEdit('overQty'), nextOverQty, !sameDecimal(nextOverQty, orig?.overQty));

    assign('overLimit', params.canEdit('overLimit'), normalizeDecimalOrNull(row.overLimit), !sameDecimal(row.overLimit, orig?.overLimit));

    const nextRemark = row.remark === null || row.remark === undefined || row.remark.trim() === '' ? null : row.remark.trim();
    const origRemark = orig?.remark === null || orig?.remark === undefined || orig.remark.trim() === '' ? null : orig.remark.trim();
    assign('remark', params.canEdit('remark'), nextRemark, nextRemark !== origRemark);

    if (modified) {
      rows.push(dto);
    }
  }

  return {
    payload: {
      billType: params.billType,
      mateType: params.mateType,
      providerId: params.billType === MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value ? params.providerId : OVERAGE_NONE_ID,
      rows,
    },
    changedFields: Array.from(changedFieldSet).map((key) => OVERAGE_FIELD_LABELS[key] || key),
    hasChanges: rows.length > 0,
  };
}
