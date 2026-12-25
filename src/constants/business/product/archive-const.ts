/*
 * 产品基础档案与款工艺路线共享枚举及受保护文件子目录常量（已展开注册至 src/constants/index.ts）
 *
 * @author lzl
 * @since 2026-12-24
 */
import type { EnumDefinition } from '/@/types/enum';

/** 尺寸部位档案启停状态枚举：0 停用、1 启用 */
export const PRODUCT_SIZE_PART_STATUS_ENUM: EnumDefinition<number> = {
  DISABLED: { value: 0, desc: '停用', color: 'default' },
  ENABLED: { value: 1, desc: '启用', color: 'success' },
};

/** 尺寸部位档案启停状态静态选项 */
export const PRODUCT_SIZE_PART_STATUS_OPTIONS = [
  { value: PRODUCT_SIZE_PART_STATUS_ENUM.ENABLED.value, desc: PRODUCT_SIZE_PART_STATUS_ENUM.ENABLED.desc },
  { value: PRODUCT_SIZE_PART_STATUS_ENUM.DISABLED.value, desc: PRODUCT_SIZE_PART_STATUS_ENUM.DISABLED.desc },
];

/** 款工艺路线单级审核状态枚举：0 未审核、1 已审核 */
export const PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM: EnumDefinition<number> = {
  UNCHECKED: { value: 0, desc: '未审核', color: 'default' },
  CHECKED: { value: 1, desc: '已审核', color: 'green' },
};

/** 款工艺路线审核状态静态选项 */
export const PRODUCT_ITEM_ROUTE_CHECK_STATE_OPTIONS = [
  { value: PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM.UNCHECKED.value, desc: PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM.UNCHECKED.desc },
  { value: PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM.CHECKED.value, desc: PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM.CHECKED.desc },
];

/** 产品技术档案受保护私有文件上传子目录常量（与后端 FileFolderTypeEnum 严格一致） */
export const PRODUCT_TECH_ARCHIVE_SUBFOLDER = {
  CRAFT: 'craft',
  SIZE_PART: 'size-part',
  ITEM_ROUTE: 'item-route',
} as const;

export default {
  PRODUCT_SIZE_PART_STATUS_ENUM,
  PRODUCT_ITEM_ROUTE_CHECK_STATE_ENUM,
};
