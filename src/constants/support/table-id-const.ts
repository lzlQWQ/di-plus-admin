/* * 表格id * @author lzl
 * @date 2026-08-19
 */
const systemInitTableId = 10000;
const supportInitTableId = 20000;

export const TABLE_ID_CONST = {
  /** 系统 */
  SYSTEM: {
    USER: systemInitTableId + 1, // 管理员
    MENU: systemInitTableId + 2, // 菜单
    POSITION: systemInitTableId + 3, // 职务
    DEPARTMENT: systemInitTableId + 4, // 部门
    USER_ACCOUNT: systemInitTableId + 5, // 用户端账号
    USER_GROUP: systemInitTableId + 6, // 用户分组
  },

  /** 支撑 */
  SUPPORT: {
    CONFIG: supportInitTableId + 1, // 参数配置
    DICT: supportInitTableId + 2, // 字典
    SERIAL_NUMBER: supportInitTableId + 3, // 序列号
    BIZ_NO: supportInitTableId + 12, // 通用单号
    OPERATE_LOG: supportInitTableId + 4, // 请求监控
    HEART_BEAT: supportInitTableId + 5, // 心跳
    LOGIN_LOG: supportInitTableId + 6, // 登录日志
    RELOAD: supportInitTableId + 7, // reload
    HELP_DOC: supportInitTableId + 8, // 帮助文档
    MAIL: supportInitTableId + 11,
  },

  /** 业务 */
  BUSINESS: {
    MATERIAL_CATEGORY: 30101, // 物料分类
    MATERIAL_CONVERSION: 30103, // 单位换算
    MATERIAL_ITEM: 30104, // 面料档案
    MATERIAL_ACCESSORY: 30105, // 辅料档案
    MATERIAL_OVERAGE_CONTROL_SUPPLIER: 30106, // 物料超数控制供应商列表
    MATERIAL_OVERAGE_CONTROL: 30107, // 物料超数控制规则列表
    PRODUCT_CATEGORY: 30001, // 款号分类
    PRODUCT_STYLE: 30002, // 款式风格
    BASIC_CURRENCY: 30018, // 币种档案
    BASIC_COUNTRY: 30019, // 国家地区档案
    FABRIC_PURCHASE: 30030, // 面料采购单
    ACCESSORY_PURCHASE: 30031, // 辅料采购单
    PRODUCTION_ORDER: 30032, // 生产订单
    FABRIC_REQUISITION: 30033, // 面料申购单
    ACCESSORY_REQUISITION: 30034, // 辅料申购单
    MATERIAL_PLAN: 30035, // 订单物料计划
    MATERIAL_PLAN_ORDER: 30036, // 计划来源订单
    MATERIAL_PLAN_SUMMARY: 30037, // 计划物料汇总
    BASIC_TRANSPORT: 30021, // 运输方式
    BASIC_DELIVERY_ADDRESS: 30022, // 送货地址
    BASIC_DELIVERY_CATEGORY: 30023, // 送货公司分类
    BASIC_DELIVERY_COMPANY: 30024, // 送货公司
    PARTNER_SUPPLIER_ADDRESS: 30025, // 供应商地址
    BASIC_COVENANT: 30027, // 合同条款
    BASIC_BANK_ACCOUNT: 30028, // 银行账号
    PRODUCT_STANDARD: 30029, // 执行标准
    BASIC_WAREHOUSE: 30033, // 仓库档案
    BASIC_LOCATION: 30034, // 库位档案
    BASIC_COMPANY: 30020, // 公司档案
    PRODUCT_BRAND: 30003, // 品牌档案
    PRODUCT_COLOR_CATEGORY: 30004, // 颜色分类
    PRODUCT_COLOR: 30005, // 颜色档案
    PRODUCT_SIZE_GROUP: 30006, // 尺码组
    PRODUCT_SIZE: 30007, // 尺码
    PRODUCT_ITEM: 30008, // 款号档案
    PARTNER_FACTORY_CATEGORY: 30009, // 加工厂分类
    PARTNER_SUPPLIER_CATEGORY: 30010, // 供应商分类
    PARTNER_FACTORY: 30011, // 加工厂档案
    PARTNER_FACTORY_LINE: 30012, // 加工厂生产线
    PARTNER_SUPPLIER: 30013, // 供应商档案
    PARTNER_SUPPLIER_PAY_TYPE: 30014, // 供应商付款方式
    PARTNER_SUPPLIER_ATTACHMENT: 30015, // 供应商附件列表
    PARTNER_ACCOUNT: 30016, // 往来单位收款账户
    PARTNER_BANK: 30017, // 银行目录
    CUSTOMER_ARCHIVE: 30026, // 客户档案
    PROCESS_GROUP: 30301, // 工序组档案
    PROCESS_OPERATION: 30302, // 工序档案
    PROCESS_PART: 30303, // 部位档案
    PROCESS_PART_OPERATION: 30304, // 部位关联工序
    PROCESS_OUTSOURCE: 30305, // 外发工序
    PRODUCT_SUIT_PART: 30401, // 套装部位档案
    PRODUCT_CRAFT: 30402, // 工艺说明
    PRODUCT_SIZE_PART: 30403, // 尺寸部位档案
    PRODUCT_ITEM_ROUTE_ITEMS: 30404, // 款工艺路线款号列表
    PRODUCT_ITEM_ROUTE: 30405, // 款工艺路线明细
  },
};
