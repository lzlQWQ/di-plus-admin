/*
 * 所有常量入口
 *
 * @author lzl
 * @date 2026-08-19
 */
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

export { DATA_SCOPE_VIEW_TYPE_ENUM };

export default {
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
