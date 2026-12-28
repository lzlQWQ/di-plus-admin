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
    BASIC_WAREHOUSE_RULE: 30038, // 默认仓库规则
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
    COOP_BUY: 30701, // 成品外购单
    COOP_BUYIN: 30702, // 外购入库单
    COOP_BUYRETURN: 30703, // 外购退货单
    COOP_PROCESS: 30704, // 外协加工单
    COOP_FABRICPICK: 30705, // 外协领面料单
    COOP_ACCESSORYPICK: 30706, // 外协领辅料单
    COOP_PROCESSIN: 30707, // 外协入库单
    COOP_PROCESSRETURN: 30708, // 外协退货单
    COOP_SETTLE: 30709, // 外协结算单
    COOP_MATERIAL: 30710, // 物料加工单
    COOP_FABRICISSUE: 30711, // 加工领面料单
    COOP_ACCESSORYISSUE: 30712, // 加工领辅料单
    COOP_FABRICIN: 30713, // 加工面料入库单
    COOP_ACCESSORYIN: 30714, // 加工辅料入库单
    COOP_REFUND: 30715, // 外协退料单
    COOP_CONSUME: 30716, // 外协用料核销单
    COOP_OUTSIDE: 30717, // 外协在外库存
    COOP_OUTSIDE_EVENTS: 30718, // 外协在外流水
    STOCK_TRANSFER: 30721, // 库存调拨单
    STOCK_COUNT: 30722, // 库存盘点单
    STOCK_ADJUST: 30723, // 库存调整单
    STOCK_OTHERIN: 30724, // 其他入库单
    STOCK_OTHEROUT: 30725, // 其他出库单
    STOCK_SALE: 30726, // 成品销售出库单
    STOCK_ROLL: 30727, // 面料卷匹登记
    STOCK_SAFETY: 30728, // 安全库存设置
    STOCK_SELFIN: 30737, // 自制成品入库单
    STOCK_FINISHED: 30729, // 成品库存台账
    STOCK_SUMMARY: 30730, // 库存汇总
    STOCK_REPORT: 30731, // 收发存报表
    STOCK_WARNING: 30732, // 库存预警
    STOCK_EVENTS: 30733, // 批次流水
    STOCK_SUMMARY_LOTS: 30734, // 库存汇总批次
    STOCK_REPORT_LOTS: 30735, // 收发存报表批次
    STOCK_WARNING_LOTS: 30736, // 库存预警批次
    STOCK_FACTORYREJECT: 30738, // 成品次品退厂单
    STOCK_ALLOCATE: 30739, // 配货单
    STOCK_SALERETURN: 30740, // 客户退货单
    STOCK_MONTH: 30741, // 成品月结报表
    SALES_ORDER: 30860, // 销售订单
    SUPPLY_FABRIC_DELIVERY: 30961, // 面料送货单
    SUPPLY_ACCESSORY_DELIVERY: 30962, // 辅料送货单
    FINANCE_RECEIVABLESTATEMENT: 30864, // 应收对账单
    FINANCE_PAYABLESTATEMENT: 30865, // 应付对账单
    FINANCE_RECEIPT: 30866, // 收款单
    FINANCE_PAYOUT: 30867, // 付款单
    FINANCE_PAYABLEOPENING: 30751, // 应付款期初
    FINANCE_PAYABLEADJUST: 30752, // 应付调账单
    FINANCE_PAYABLEEXPENSE: 30753, // 应付异常费用单
    FINANCE_RECEIVABLEOPENING: 30754, // 应收款期初
    FINANCE_ADVANCE: 30755, // 预收款单
    FINANCE_RECEIVABLEADJUST: 30756, // 应收调账单
    SUPPLY_FABRIC_QUALITY: 30761, // 面料检验单
    SUPPLY_ACCESSORY_QUALITY: 30762, // 辅料检验单
    PRODUCT_BARCODE: 30771, // 条码管理
    PRODUCT_PRICE: 30772, // 价格管理
    SKU_CUSTOMER_PRICE: 30861, // 客户授权价
    SKU_LEVEL_PRICE: 30862, // 客户价格类型对应的等级价
    MPS_ORDER: 30970, // 生产制单
    NOTICE_FABRIC: 30971, // 面料领料通知单
    NOTICE_ACCESSORY: 30972, // 辅料领料通知单
    FINANCE_PREPAYMENT: 30973, // 预付款单
    PURCHASE_PROGRESS: 30974, // 采购明细进度表
    PURCHASE_PROGRESS_SOURCE: 30975, // 采购明细来源分摊
    PURCHASE_PROGRESS_HISTORY: 30976, // 采购进度历史
    STOCK_MATERIAL_MONTH: 30977, // 物料月结报表
    WORKDAY: 30978, // 年月周工作日历
    ORDER_TRACK: 30979, // 订单进度汇总
    ORDER_TRACK_LINE: 30980, // 订单分色分码进度
    ORDER_TRACK_DETAIL: 30981, // 单张订单的分色分码明细
    ORDER_TRACK_MATERIAL: 30982, // 齐料明细
    SUPPLY_SCHEDULE: 30983, // 生产排产
    FINANCE_LEDGER: 30984, // 往来台账
    FINANCE_BALANCE: 30985, // 往来余额表
    FINANCE_QUARTER: 30986, // 季度对账
    FINANCE_TURNOVER: 30987, // 应收应付发生额
    MPS_COST: 30988, // 制单成本核算
  },
};
