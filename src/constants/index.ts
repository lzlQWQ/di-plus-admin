/*
 * 所有常量入口
 *
 * @author lzl
 * @date 2026-08-19
 */
import {
  APS_NODE_ACTUAL_RATE_TYPE_OPTIONS,
  APS_NODE_DATE_SOURCE_OPTIONS,
  APS_NODE_DATE_TYPE_OPTIONS,
  APS_NODE_FINISH_PERCENT_TYPE_OPTIONS,
  APS_NODE_HANDOVER_QTY_TYPE_OPTIONS,
  APS_NODE_MAIN_MATERIAL_FLAG_OPTIONS,
  APS_NODE_MATERIAL_SOURCE_OPTIONS,
  APS_NODE_ORDER_TYPE_OPTIONS,
  APS_NODE_PROCESS_GROUP_TYPE_OPTIONS,
  APS_NODE_PROCESS_MATCH_TYPE_OPTIONS,
  APS_NODE_QTY_SOURCE_OPTIONS,
  APS_NODE_RELEASE_STOCK_TYPE_OPTIONS,
  APS_NODE_SEND_TYPE_OPTIONS,
  APS_NODE_SOURCE_TYPE_OPTIONS,
  APS_NODE_TERM_TYPE_OPTIONS,
  APS_NODE_TYPE_OPTIONS,
  APS_NODE_YES_NO_ENUM,
} from '/@/constants/business/aps/node/node-const';
import {
  APS_PERIOD_DISABLED_OPTIONS,
  APS_PERIOD_ORDER_TYPE_OPTIONS,
  APS_PERIOD_PARALLEL_OPTIONS,
  APS_PERIOD_SCHEDULE_TYPE_OPTIONS,
  APS_PERIOD_SELECTED_OPTIONS,
} from '/@/constants/business/aps/period/period-const';
import {
  APS_WORKFLOW_BILL_TAG_OPTIONS,
  APS_WORKFLOW_CALC_START_TYPE_OPTIONS,
  APS_WORKFLOW_CALC_TERM_MODE_OPTIONS,
  APS_WORKFLOW_CHILD_SCHEDULE_TYPE_OPTIONS,
  APS_WORKFLOW_DELAY_DAY_TYPE_OPTIONS,
  APS_WORKFLOW_FORWARD_DATE_TYPE_OPTIONS,
  APS_WORKFLOW_ORDER_TYPE_OPTIONS,
  APS_WORKFLOW_REPORT_TYPE_OPTIONS,
  APS_WORKFLOW_REVERSE_DATE_TYPE_OPTIONS,
  APS_WORKFLOW_SCHEDULE_TYPE_OPTIONS,
  APS_WORKFLOW_START_DATE_CALC_OPTIONS,
  APS_WORKFLOW_YES_NO_OPTIONS,
} from '/@/constants/business/aps/workflow/workflow-const';
import { WAREHOUSE_TYPE_ENUM, WAREHOUSE_QUALITY_ENUM } from '/@/constants/business/basic/warehouse/warehouse-const';
import { WAREHOUSE_BUSINESS_ENUM } from '/@/constants/business/basic/warehouse-rule/warehouse-rule-const';
import { WORKDAY_KIND_ENUM } from '/@/constants/business/workday/workday-const';
import { SUPPLY_INSPECTION_TYPE_ENUM } from '/@/constants/business/supply/quality/quality-const';
import { LOCATION_ORDER_ENUM } from '/@/constants/business/basic/location/location-const';
import { ORDER_REQUEST_TYPE_ENUM } from '/@/constants/business/order/requisition-const';
import { PRODUCT_PRODUCTION_ENUM } from '/@/constants/business/product/item/item-const';
import productArchiveConst from '/@/constants/business/product/archive-const';
import materialOverageControlConst from '/@/constants/business/material/overage-control/overage-control-const';
import customerConst from '/@/constants/business/customer/customer-const';
import processConst from '/@/constants/business/process/process-const';
import partnerAccountConst from '/@/constants/business/partner/account/account-const';
import partnerFactoryConst from '/@/constants/business/partner/factory/factory-const';
import partnerSupplierConst from '/@/constants/business/partner/supplier/supplier-const';
import srmProfileConst from '/@/constants/business/srm/profile/profile-const';
import srmRelationConst from '/@/constants/business/srm/relation/relation-const';
import srmRulesConst from '/@/constants/business/srm/rules/rules-const';
import srmScoreConst from '/@/constants/business/srm/score/score-const';
import srmReviewConst from '/@/constants/business/srm/review/review-const';
import mpsSampleConst from '/@/constants/business/mps/sample/sample-const';
import srmBidConst from '/@/constants/business/srm/bid/bid-const';
import srmMigrationConst from '/@/constants/business/srm/migration/migration-const';
import menu from '/@/constants/system/menu-const';
import { LOGIN_DEVICE_ENUM } from '/@/constants/system/login-device-const';
import userConst from '/@/constants/system/user-const';
import userGroupConst from '/@/constants/system/user-group-const';
import roleConst, { DATA_SCOPE_VIEW_TYPE_ENUM } from '/@/constants/system/role-const';
import { ENABLE_STATUS_ENUM, FLAG_NUMBER_ENUM, GENDER_ENUM, USER_TYPE_ENUM } from '/@/constants/common-const';
import { LAYOUT_ENUM } from '/@/constants/layout-const';
import file from '/@/constants/support/file-const';
import loginLog from '/@/constants/support/login-log-const';
import message from '/@/constants/support/message-const';
import codeGeneratorConst from '/@/constants/support/code-generator-const';
import changeLogConst from '/@/constants/support/change-log-const';
import dictConst from '/@/constants/support/dict-const';
import dataChangeLogConst from '/@/constants/support/data-change-log-const';
import type { EnumDefinition } from '/@/types/enum';

/** 将选项数组转换为保留原顺序的 EnumDefinition 注册对象，避免数值键重排。 */
function toEnumDefinition<T extends number | string>(
  options: ReadonlyArray<{ value: T; desc: string }>
): EnumDefinition<T> {
  return Object.fromEntries(options.map((item) => [`V_${item.value}`, item]));
}

const apsConst = {
  APS_NODE_YES_NO_ENUM,
  APS_NODE_TYPE_ENUM: toEnumDefinition(APS_NODE_TYPE_OPTIONS),
  APS_NODE_ORDER_TYPE_ENUM: toEnumDefinition(APS_NODE_ORDER_TYPE_OPTIONS),
  APS_NODE_SOURCE_TYPE_ENUM: toEnumDefinition(APS_NODE_SOURCE_TYPE_OPTIONS),
  APS_NODE_DATE_TYPE_ENUM: toEnumDefinition(APS_NODE_DATE_TYPE_OPTIONS),
  APS_NODE_DATE_SOURCE_ENUM: toEnumDefinition(APS_NODE_DATE_SOURCE_OPTIONS),
  APS_NODE_TERM_TYPE_ENUM: toEnumDefinition(APS_NODE_TERM_TYPE_OPTIONS),
  APS_NODE_MATERIAL_SOURCE_ENUM: toEnumDefinition(APS_NODE_MATERIAL_SOURCE_OPTIONS),
  APS_NODE_MAIN_MATERIAL_FLAG_ENUM: toEnumDefinition(APS_NODE_MAIN_MATERIAL_FLAG_OPTIONS),
  APS_NODE_PROCESS_GROUP_TYPE_ENUM: toEnumDefinition(APS_NODE_PROCESS_GROUP_TYPE_OPTIONS),
  APS_NODE_SEND_TYPE_ENUM: toEnumDefinition(APS_NODE_SEND_TYPE_OPTIONS),
  APS_NODE_PROCESS_MATCH_TYPE_ENUM: toEnumDefinition(APS_NODE_PROCESS_MATCH_TYPE_OPTIONS),
  APS_NODE_FINISH_PERCENT_TYPE_ENUM: toEnumDefinition(APS_NODE_FINISH_PERCENT_TYPE_OPTIONS),
  APS_NODE_QTY_SOURCE_ENUM: toEnumDefinition(APS_NODE_QTY_SOURCE_OPTIONS),
  APS_NODE_ACTUAL_RATE_TYPE_ENUM: toEnumDefinition(APS_NODE_ACTUAL_RATE_TYPE_OPTIONS),
  APS_NODE_HANDOVER_QTY_TYPE_ENUM: toEnumDefinition(APS_NODE_HANDOVER_QTY_TYPE_OPTIONS),
  APS_NODE_RELEASE_STOCK_TYPE_ENUM: toEnumDefinition(APS_NODE_RELEASE_STOCK_TYPE_OPTIONS),
  APS_WORKFLOW_ORDER_TYPE_ENUM: toEnumDefinition(APS_WORKFLOW_ORDER_TYPE_OPTIONS),
  APS_WORKFLOW_REVERSE_DATE_TYPE_ENUM: toEnumDefinition(APS_WORKFLOW_REVERSE_DATE_TYPE_OPTIONS),
  APS_WORKFLOW_START_DATE_CALC_ENUM: toEnumDefinition(APS_WORKFLOW_START_DATE_CALC_OPTIONS),
  APS_WORKFLOW_BILL_TAG_ENUM: toEnumDefinition(APS_WORKFLOW_BILL_TAG_OPTIONS),
  APS_WORKFLOW_REPORT_TYPE_ENUM: toEnumDefinition(APS_WORKFLOW_REPORT_TYPE_OPTIONS),
  APS_WORKFLOW_FORWARD_DATE_TYPE_ENUM: toEnumDefinition(APS_WORKFLOW_FORWARD_DATE_TYPE_OPTIONS),
  APS_WORKFLOW_DELAY_DAY_TYPE_ENUM: toEnumDefinition(APS_WORKFLOW_DELAY_DAY_TYPE_OPTIONS),
  APS_WORKFLOW_SCHEDULE_TYPE_ENUM: toEnumDefinition(APS_WORKFLOW_SCHEDULE_TYPE_OPTIONS),
  APS_WORKFLOW_CHILD_SCHEDULE_TYPE_ENUM: toEnumDefinition(APS_WORKFLOW_CHILD_SCHEDULE_TYPE_OPTIONS),
  APS_WORKFLOW_CALC_START_TYPE_ENUM: toEnumDefinition(APS_WORKFLOW_CALC_START_TYPE_OPTIONS),
  APS_WORKFLOW_CALC_TERM_MODE_ENUM: toEnumDefinition(APS_WORKFLOW_CALC_TERM_MODE_OPTIONS),
  APS_WORKFLOW_YES_NO_ENUM: toEnumDefinition(APS_WORKFLOW_YES_NO_OPTIONS),
  APS_PERIOD_DISABLED_ENUM: toEnumDefinition(APS_PERIOD_DISABLED_OPTIONS),
  APS_PERIOD_PARALLEL_ENUM: toEnumDefinition(APS_PERIOD_PARALLEL_OPTIONS),
  APS_PERIOD_SELECTED_ENUM: toEnumDefinition(APS_PERIOD_SELECTED_OPTIONS),
  APS_PERIOD_ORDER_TYPE_ENUM: toEnumDefinition(APS_PERIOD_ORDER_TYPE_OPTIONS),
  APS_PERIOD_SCHEDULE_TYPE_ENUM: toEnumDefinition(APS_PERIOD_SCHEDULE_TYPE_OPTIONS),
};

export { DATA_SCOPE_VIEW_TYPE_ENUM };

export default {
  ...apsConst,
  WAREHOUSE_TYPE_ENUM,
  WAREHOUSE_BUSINESS_ENUM,
  WORKDAY_KIND_ENUM,
  SUPPLY_INSPECTION_TYPE_ENUM,
  WAREHOUSE_QUALITY_ENUM,
  LOCATION_ORDER_ENUM,
  ORDER_REQUEST_TYPE_ENUM,
  PRODUCT_PRODUCTION_ENUM,
  ...productArchiveConst,
  ...materialOverageControlConst,
  ...customerConst,
  ...processConst,
  ...partnerAccountConst,
  ...partnerFactoryConst,
  ...partnerSupplierConst,
  ...srmProfileConst,
  ...srmRelationConst,
  ...srmRulesConst,
  ...srmScoreConst,
  ...srmReviewConst,
  ...mpsSampleConst,
  ...srmBidConst,
  ...srmMigrationConst,
  ...userConst,
  ...userGroupConst,
  ...roleConst,
  ENABLE_STATUS_ENUM,
  FLAG_NUMBER_ENUM,
  LOGIN_DEVICE_ENUM,
  GENDER_ENUM,
  USER_TYPE_ENUM,
  LAYOUT_ENUM,
  ...loginLog,
  ...menu,
  ...file,
  ...message,
  ...codeGeneratorConst,
  ...changeLogConst,
  ...dictConst,
  ...dataChangeLogConst,
};
