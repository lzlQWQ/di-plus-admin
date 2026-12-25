/*
 * 物料超数控制枚举、单据类别分组与选项常量（已展开注册至 src/constants/index.ts）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { EnumDefinition } from '/@/types/enum';

/** 物料超数控制主体枚举：1 供应商、2 物料 */
export const MATERIAL_OVERAGE_BILL_TYPE_ENUM: EnumDefinition<number> = {
  SUPPLIER: { value: 1, desc: '供应商', color: 'blue' },
  MATERIAL: { value: 2, desc: '物料', color: 'cyan' },
};

/** 物料超数控制主体静态选项 */
export const MATERIAL_OVERAGE_BILL_TYPE_OPTIONS = [
  { value: MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.value, desc: MATERIAL_OVERAGE_BILL_TYPE_ENUM.SUPPLIER.desc },
  { value: MATERIAL_OVERAGE_BILL_TYPE_ENUM.MATERIAL.value, desc: MATERIAL_OVERAGE_BILL_TYPE_ENUM.MATERIAL.desc },
];

/** 物料超数控制物料维度枚举：1 按物料、2 按物料分类 */
export const MATERIAL_OVERAGE_MATE_TYPE_ENUM: EnumDefinition<number> = {
  BY_MATERIAL: { value: 1, desc: '按物料', color: 'blue' },
  BY_CATEGORY: { value: 2, desc: '按物料分类', color: 'purple' },
};

/** 物料超数控制物料维度静态选项 */
export const MATERIAL_OVERAGE_MATE_TYPE_OPTIONS = [
  { value: MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.value, desc: MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_MATERIAL.desc },
  { value: MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_CATEGORY.value, desc: MATERIAL_OVERAGE_MATE_TYPE_ENUM.BY_CATEGORY.desc },
];

/** 物料超数控制 12 种单据类别枚举（与后端 MaterialOverageControlEnums.DataType 严格一致） */
export const MATERIAL_OVERAGE_DATA_TYPE_ENUM: EnumDefinition<number> = {
  FABRIC_PURCHASE: { value: 1, desc: '面料采购', color: 'blue' },
  ACCESSORY_PURCHASE: { value: 2, desc: '辅料采购', color: 'cyan' },
  FABRIC_IN: { value: 3, desc: '面料入库', color: 'geekblue' },
  ACCESSORY_IN: { value: 4, desc: '辅料入库', color: 'green' },
  FABRIC_OUT: { value: 5, desc: '面料出库', color: 'orange' },
  ACCESSORY_OUT: { value: 6, desc: '辅料出库', color: 'gold' },
  OUTSOURCE_FABRIC_PICK: { value: 7, desc: '外协领面料单', color: 'purple' },
  OUTSOURCE_ACCESSORY_PICK: { value: 8, desc: '外协领辅料单', color: 'magenta' },
  PROCESS_FABRIC_PICK: { value: 9, desc: '加工领面料', color: 'volcano' },
  PROCESS_ACCESSORY_PICK: { value: 10, desc: '加工领辅料', color: 'red' },
  PROCESS_FABRIC_IN: { value: 11, desc: '加工面料入库单', color: 'lime' },
  PROCESS_ACCESSORY_IN: { value: 12, desc: '加工辅料入库单', color: 'teal' },
};

/** 物料超数控制 12 种单据类别静态选项 */
export const MATERIAL_OVERAGE_DATA_TYPE_OPTIONS = [
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.FABRIC_PURCHASE.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.FABRIC_PURCHASE.desc },
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.ACCESSORY_PURCHASE.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.ACCESSORY_PURCHASE.desc },
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.FABRIC_IN.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.FABRIC_IN.desc },
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.ACCESSORY_IN.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.ACCESSORY_IN.desc },
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.FABRIC_OUT.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.FABRIC_OUT.desc },
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.ACCESSORY_OUT.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.ACCESSORY_OUT.desc },
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.OUTSOURCE_FABRIC_PICK.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.OUTSOURCE_FABRIC_PICK.desc },
  {
    value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.OUTSOURCE_ACCESSORY_PICK.value,
    desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.OUTSOURCE_ACCESSORY_PICK.desc,
  },
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.PROCESS_FABRIC_PICK.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.PROCESS_FABRIC_PICK.desc },
  {
    value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.PROCESS_ACCESSORY_PICK.value,
    desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.PROCESS_ACCESSORY_PICK.desc,
  },
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.PROCESS_FABRIC_IN.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.PROCESS_FABRIC_IN.desc },
  { value: MATERIAL_OVERAGE_DATA_TYPE_ENUM.PROCESS_ACCESSORY_IN.value, desc: MATERIAL_OVERAGE_DATA_TYPE_ENUM.PROCESS_ACCESSORY_IN.desc },
];

/** 控制主体为供应商时允许选择的单据类别编码集合（仅采购与入库类） */
export const MATERIAL_OVERAGE_SUPPLIER_ALLOWED_DATA_TYPES: readonly number[] = [1, 2, 3, 4, 11, 12];

/** 面料类单据类别编码集合（对应 accessoryFlag = 0） */
export const MATERIAL_OVERAGE_FABRIC_DATA_TYPES: readonly number[] = [1, 3, 5, 7, 9, 11];

/** 辅料类单据类别编码集合（对应 accessoryFlag = 1） */
export const MATERIAL_OVERAGE_ACCESSORY_DATA_TYPES: readonly number[] = [2, 4, 6, 8, 10, 12];

/** 物料超数类型枚举：1 按明细数量、2 按分类合计、3 按明细汇总 */
export const MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM: EnumDefinition<number> = {
  BY_DETAIL_QTY: { value: 1, desc: '按明细数量', color: 'blue' },
  BY_CATEGORY_TOTAL: { value: 2, desc: '按分类合计', color: 'purple' },
  BY_DETAIL_SUMMARY: { value: 3, desc: '按明细汇总', color: 'cyan' },
};

/** 物料超数类型静态选项 */
export const MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_OPTIONS = [
  {
    value: MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_QTY.value,
    desc: MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_QTY.desc,
  },
  {
    value: MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_CATEGORY_TOTAL.value,
    desc: MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_CATEGORY_TOTAL.desc,
  },
  {
    value: MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_SUMMARY.value,
    desc: MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM.BY_DETAIL_SUMMARY.desc,
  },
];

/** 物料超数控制方式枚举：1 物料数量、2 比例、3 订单数量 */
export const MATERIAL_OVERAGE_CONTROL_TYPE_ENUM: EnumDefinition<number> = {
  MATERIAL_QTY: { value: 1, desc: '物料数量', color: 'blue' },
  RATIO: { value: 2, desc: '比例', color: 'green' },
  ORDER_QTY: { value: 3, desc: '订单数量', color: 'orange' },
};

/** 物料超数控制方式静态选项 */
export const MATERIAL_OVERAGE_CONTROL_TYPE_OPTIONS = [
  { value: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.value, desc: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.MATERIAL_QTY.desc },
  { value: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.RATIO.value, desc: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.RATIO.desc },
  { value: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.ORDER_QTY.value, desc: MATERIAL_OVERAGE_CONTROL_TYPE_ENUM.ORDER_QTY.desc },
];

/** 物料超数控制审核状态枚举：0 待审核、1 已审核 */
export const MATERIAL_OVERAGE_CHECK_STATE_ENUM: EnumDefinition<number> = {
  PENDING: { value: 0, desc: '待审核', color: 'default' },
  APPROVED: { value: 1, desc: '已审核', color: 'green' },
};

/** 物料超数控制审核状态静态选项 */
export const MATERIAL_OVERAGE_CHECK_STATE_OPTIONS = [
  { value: MATERIAL_OVERAGE_CHECK_STATE_ENUM.PENDING.value, desc: MATERIAL_OVERAGE_CHECK_STATE_ENUM.PENDING.desc },
  { value: MATERIAL_OVERAGE_CHECK_STATE_ENUM.APPROVED.value, desc: MATERIAL_OVERAGE_CHECK_STATE_ENUM.APPROVED.desc },
];

export default {
  MATERIAL_OVERAGE_BILL_TYPE_ENUM,
  MATERIAL_OVERAGE_MATE_TYPE_ENUM,
  MATERIAL_OVERAGE_DATA_TYPE_ENUM,
  MATERIAL_OVERAGE_SUPER_NUMBER_TYPE_ENUM,
  MATERIAL_OVERAGE_CONTROL_TYPE_ENUM,
  MATERIAL_OVERAGE_CHECK_STATE_ENUM,
};
