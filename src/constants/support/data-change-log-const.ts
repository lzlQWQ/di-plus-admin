/* * 数据变动记录 * * @author lzl
 * @date 2026-08-19
 */
import type { EnumDefinition } from '/@/types/enum';

// 数据变更日志业务类型，与后端 DataChangeLogBusinessTypeEnum 严格一致
export const DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM: EnumDefinition<number> = {
  USER_PROFILE: { value: 1, desc: '用户个人资料' },
  USER_GROUP: { value: 2, desc: '用户分组' },
  DEPARTMENT: { value: 3, desc: '部门' },
  PARTNER_FACTORY: { value: 4, desc: '加工厂档案' },
  PARTNER_SUPPLIER: { value: 5, desc: '供应商档案' },
  CUSTOMER_ARCHIVE: { value: 6, desc: '客户档案' },
  BASIC_CURRENCY: { value: 301, desc: '币种档案' },
  BASIC_COUNTRY: { value: 302, desc: '国家地区档案' },
  BASIC_TRANSPORT: { value: 304, desc: '运输方式' },
  BASIC_DELIVERY_ADDRESS: { value: 305, desc: '送货地址' },
  BASIC_DELIVERY_CATEGORY: { value: 306, desc: '送货公司分类' },
  BASIC_DELIVERY_COMPANY: { value: 307, desc: '送货公司' },
  PARTNER_SUPPLIER_ADDRESS: { value: 308, desc: '供应商地址' },
  BASIC_COVENANT: { value: 309, desc: '合同条款' },
  BASIC_BANK_ACCOUNT: { value: 310, desc: '银行账号' },
  PRODUCT_STANDARD: { value: 311, desc: '执行标准' },
  BASIC_COMPANY: { value: 303, desc: '公司档案' },
  BASIC_WAREHOUSE: { value: 312, desc: '仓库档案' },
  BASIC_LOCATION: { value: 313, desc: '库位档案' },
  BASIC_WAREHOUSE_RULE: { value: 314, desc: '默认仓库规则' },
  PRODUCT_ITEM: { value: 101, desc: '款号档案' },
  PRODUCT_SUIT_PART: { value: 102, desc: '套装部位档案' },
  PRODUCT_CRAFT_CATEGORY: { value: 103, desc: '工艺说明分类' },
  PRODUCT_CRAFT: { value: 104, desc: '工艺说明' },
  PRODUCT_SIZE_PART_CATEGORY: { value: 105, desc: '尺寸部位分类' },
  PRODUCT_SIZE_PART: { value: 106, desc: '尺寸部位档案' },
  PRODUCT_ITEM_ROUTE: { value: 107, desc: '款工艺路线' },
  MATERIAL_ITEM: { value: 201, desc: '面辅料档案' },
  MATERIAL_OVERAGE_CONTROL: { value: 202, desc: '物料超数控制' },
  TRADE_ORDER: { value: 401, desc: '采购与生产单据' },
  COOPERATION: { value: 715, desc: '外协单据' },
  STOCK: { value: 716, desc: '库存单据' },
  FINANCE: { value: 717, desc: '往来财务单据' },
  // 销售订单使用独立的变更记录。
  SALES_ORDER: { value: 719, desc: '销售订单' },
  STOCK_MONTH: { value: 718, desc: '成品月结' },
  MPS_ORDER: { value: 720, desc: '生产制单' },
  NOTICE: { value: 721, desc: '领料通知单' },
  STOCK_MATERIAL_MONTH: { value: 722, desc: '物料月结' },
  WORKDAY: { value: 723, desc: '年月周工作日历' },
  PROCESS_GROUP: { value: 406, desc: '工序组档案' },
  PROCESS_CATEGORY: { value: 402, desc: '工序分类' },
  PROCESS_OPERATION: { value: 403, desc: '工序档案' },
  PROCESS_PART: { value: 404, desc: '部位档案' },
  PROCESS_OUTSOURCE: { value: 405, desc: '外发工序' },
};

export default { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM };
