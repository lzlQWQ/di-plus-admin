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
    OPEN_APP: 31167, // 开放平台应用
    OPEN_CALL: 31168, // 开放平台调用日志
    EXTERNAL_RECORD: 31177, // 外部已办记录
    EXTERNAL_RECORD_LINES: 31178, // 外部已办记录明细
    WEBHOOK: 31169, // Webhook 配置
    USER_GROUP_MEMBER: 31170, // 分组成员
    ROLE_USER: 31171, // 角色成员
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
    CACHE: 31160, // 缓存
    DATA_CHANGE_LOG: 31161, // 数据变更日志
    ERROR_LOG: 31162, // 错误日志
    FEEDBACK: 31163, // 意见反馈
    DATA_MASKING: 31164, // 数据脱敏
    RELOAD_RESULT: 31165, // 重载结果
    SERIAL_NUMBER_RECORD: 31166, // 单号生成记录
    DICT_DATA: 31172, // 字典值
    CODE_GENERATOR: 31173, // 代码生成器
    LOGIN_FAIL: 31174, // 登录失败
    FILE: 31175, // 文件管理
    CHANGE_LOG: 31176, // 版本更新日志
  },

  /** 生成页按模块和目录登记表号，例如 'sample/sample-record'。 */
  GENERATED: {} as Partial<Record<string, number>>,

  /** 嵌入式表格。不同业务的明细、选择器及快照独立保存列设置。 */
  FABRIC_DETAILS: {
    specs: 31910,
    seasons: 31911,
    units: 31912,
    locations: 31913,
    elements: 31914,
    attributes: 31915,
    risks: 31916,
  },
  ACCESSORY_DETAILS: {
    specs: 31917,
    seasons: 31918,
    units: 31919,
    locations: 31920,
    elements: 31921,
    attributes: 31922,
    risks: 31923,
  },
  ORDER_SHEET_PICK: {
    ratioPlans: 31944, // 按款号生成尺码组
    productionBom: 31945, // 带入生产用料
    measurements: 31946, // 带入生产尺寸
  },
  ORDER_RATE_REVIEW: {
    fabricRequisition: 31968, // 面料申购供应商单位换算预览
    accessoryRequisition: 31969, // 辅料申购供应商单位换算预览
    fabricPurchase: 31970, // 面料采购供应商单位换算预览
    accessoryPurchase: 31971, // 辅料采购供应商单位换算预览
  },
  ORDER_PRICE_REVIEW: {
    fabricRequisition: 31972, // 面料申购档案单价更新预览
    accessoryRequisition: 31973, // 辅料申购档案单价更新预览
    fabricPurchase: 31974, // 面料采购档案单价更新预览
    accessoryPurchase: 31975, // 辅料采购档案单价更新预览
  },
  MPS_PICK: {
    lines: 31500,
    steps: 31501,
  },
  MPS_SHEET: {
    lines: 31502,
    steps: 31503,
    materials: 31504,
    measurements: 31505,
    crafts: 31506,
    routes: 31507,
    packs: 31508,
  },
  ITEM_MEASURE: {
    gradeSource: 31942, // 尺寸推码带入尺寸表
    gradePlan: 31943, // 按基码推算
    grade: 31509,
    fitting: 31510,
    fill: 31511,
    customer: 31635, // 客户尺寸
  },
  ITEM_TECH: {
    copyPack: 31932, // 复制包装
    copyWash: 31933, // 复制洗唛
    copyFee: 31934, // 复制费用
    copyStandard: 31935, // 复制标准包装
    copyCustoms: 31936, // 复制报关
    copyPaper: 31937, // 复制纸样
    copyPattern: 31938, // 复制图样
    expandColor: 31939, // 展开款色
    expandSize: 31940, // 展开款码
    expandPack: 31941, // 展开套装
    measurements: 31924, // 款号部位与尺寸
    crafts: 31925, // 款号工艺说明
    operations: 31926, // 款号工序
    measurementPicker: 31927, // 款号尺寸引用
    craftPicker: 31928, // 款号工艺引用
    packingSizePicker: 31947, // 款号箱规展开款码
    consumption: 31512,
    pack: 31513,
    wash: 31514,
    fee: 31515,
    standard: 31636, // 标准包装
    customs: 31637, // 报关资料
    paper: 31638, // 纸样
    pattern: 31639, // 图样
  },
  ADJUST_LINES: {
    process: 31516,
    material: 31517,
  },
  ADJUST_CRAFTS: {
    process: 31518,
    material: 31519,
  },
  ADJUST_FEES: {
    process: 31640,
    material: 31641,
  },
  ADJUST_TERMS: {
    process: 31520,
    material: 31521,
  },
  COOPERATION_LINES: {
    buy: 31522,
    buyin: 31523,
    buyreturn: 31524,
    process: 31525,
    fabricpick: 31526,
    accessorypick: 31527,
    processin: 31528,
    processreturn: 31529,
    settle: 31530,
    material: 31531,
    fabricissue: 31532,
    accessoryissue: 31533,
    fabricin: 31534,
    accessoryin: 31535,
    refund: 31536,
    consume: 31537,
  },
  FINANCE_LINES: {
    receivableexpense: 31661,
    payableopening: 31538,
    payableadjust: 31539,
    payableexpense: 31540,
    receivableopening: 31541,
    advance: 31542,
    prepayment: 31543,
    receivableadjust: 31544,
    receivablestatement: 31545,
    payablestatement: 31546,
    receipt: 31547,
    payout: 31548,
  },
  MPS_SOURCE: {
    order: 31549,
    single: 31550,
    multiple: 31551,
  },
  NOTICE_PICK: {
    fabric: 31552,
    accessory: 31553,
  },
  NOTICE_HISTORY: {
    fabric: 31554,
    accessory: 31555,
  },
  NOTICE_DEMAND: {
    fabric: 31556,
    accessory: 31557,
  },
  NOTICE_LINES: {
    fabric: 31558,
    accessory: 31559,
  },
  ORDER_SHEET: {
    productionBom: 31560,
    measurements: 31561,
    ratioPlans: 31562,
    milestones: 31563,
  },
  ORDER_SETTLEMENT: {
    expenses: 31564,
    installments: 31565,
  },
  ORDER_LINES: {
    fabricRequisition: 31566,
    accessoryRequisition: 31567,
    fabricPurchase: 31568,
    accessoryPurchase: 31569,
    productionOrder: 31570,
  },
  SAMPLE_LINES: {
    quote: 31571,
    order: 31572,
    schedule: 31573,
    review: 31574,
    loan: 31575,
    progress: 31576,
    capacity: 31577,
    wage: 31578,
  },
  STOCK_LINES: {
    frame: 31667,
    toolin: 31650,
    toolout: 31651,
    tooltransfer: 31652,
    toolcount: 31653,
    consumein: 31654,
    consumeout: 31655,
    consumetransfer: 31656,
    consumecount: 31657,
    transfer: 31579,
    count: 31580,
    adjust: 31581,
    otherin: 31582,
    otherout: 31583,
    sale: 31584,
    roll: 31585,
    safety: 31586,
    selfin: 31587,
    factoryreject: 31588,
    allocate: 31589,
    salereturn: 31590,
  },
  INSPECTION_BATCH: {
    FabricQuality: 31591,
    AccessoryQuality: 31592,
  },
  INSPECTION_RECEIPTS: {
    FabricQuality: 31593,
    AccessoryQuality: 31594,
  },
  FABRIC_INSPECTION: {
    rolls: 31595,
    flaws: 31596,
    tests: 31597,
  },
  ACCESSORY_INSPECTION: {
    rolls: 31598,
    flaws: 31599,
    tests: 31600,
  },
  INSPECTION_HISTORY: {
    FabricQuality: 31601,
    AccessoryQuality: 31602,
  },
  EMBEDDED: {
    ITEM_FACTORIES: 31996, // 款号指定加工厂
    SUPPLY_SCHEDULE_MACRO: 31900, // 生产排产宏观计划
    SUPPLY_SCHEDULE_PLANS: 31901, // 宏观计划排产明细
    SAMPLE_PROGRESS_TRACK: 31902, // 样板生产进度节点跟踪
    PRODUCT_PATTERN_SIZE_RATIOS: 32274, // 版单尺码比
    SAMPLE_PROGRESS_REPORTS: 32273, // 样板生产进度逐次报工
    MPS_SUIT: 31603,
    ITEM_PACK_PREVIEW: 31604,
    ITEM_PACK_LINES: 31605,
    ITEM_COLORS: 31606,
    ITEM_SIZES: 31607,
    FINISHED_LINES: 31608,
    SALES_LINES: 31609,
    CAPACITY_CALENDAR: 31610,
    CAPACITY_DAYS: 31611,
    COOPERATION_SOURCE: 31612,
    FINANCE_MATCH: 31613,
    FINANCE_CANDIDATES: 31614,
    FINANCE_SOURCE: 31615,
    ORDER_BOM: 31616,
    ORDER_DEMAND: 31617,
    ORDER_SUMMARY: 31618,
    ORDER_REQUISITION: 31619,
    ORDER_TRANSFER: 31620,
    SAMPLE_PIECES: 31621,
    SAMPLE_RETURNS: 31622,
    SAMPLE_QUOTES: 31623,
    SAMPLE_TRANSFER: 31624,
    SAMPLE_PLAN: 31625,
    STOCK_LOT: 31626,
    STOCK_SALE_QUOTE: 31627,
    INSPECTION_LINKS: 31628,
    SUPPLY_REVISION: 31629,
    SUPPLY_MOVEMENTS: 31630,
    SUPPLY_HISTORY: 31631,
    COOPERATION_PROCESS_BOM: 31632,
    COOPERATION_MATERIAL_BOM: 31633,
    SAMPLE_RETURN_HISTORY: 31634,
    SAMPLE_MATERIALS: 31642,
    SAMPLE_CRAFTS: 31643,
    SAMPLE_MEASUREMENTS: 31644,
    SAMPLE_PACKAGING: 31645,
    SAMPLE_PICTURES: 31646,
    SAMPLE_EXPERIMENTS: 31647,
    SALES_ORDER_COST: 31648,
    SALES_ORDER_CLOSING_TRANSFERS: 32268, // 销售明细结案调拨追溯
    SALES_ORDER_DELIVERY: 31649,
    STOCK_FINISHED_SKC: 31658,
    STOCK_FINISHED_SKC_LOTS: 31659,
    STOCK_FINISHED_TRACE: 31660,
    SAMPLE_QUOTE_SCHEMES: 31662,
    SAMPLE_QUOTE_CRAFTS: 31663,
    SAMPLE_QUOTE_PICTURES: 31664,
    SAMPLE_STOCK: 31665,
    ORDER_HOLD_LOTS: 31666,
    STOCK_COUNT_COLLECTION: 31952, // 按条件建盘明细
    CUSTOMER_ADDRESSES: 31981, // 客户收货地址明细
    APS_WORKFLOW_NODES: 32001, // 流程生产节点
    APS_WORKFLOW_CALCULATIONS: 32002, // 流程推算目标
    APS_WORKFLOW_TERMS: 32003, // 流程推算周期节点
    APS_WORKFLOW_CHILDREN: 32004, // 子流程节点
    PROJECT_BID_CLOSING: 32005, // 中标合同明细
    PROJECT_DESIGN_ALLOCATION: 32006, // 设计分配明细
    CRITERION_TREE_COPY: 32007, // 检验参数整树复制
    SRM_REVIEW_TASKS: 32008, // 评估任务批量核对
    SRM_REVIEW_RESULTS: 32009, // 评估任务逐行结果
    STOCK_PACKING_BUNDLE: 32010, // 装箱计划合并与拆分
    ORDER_STYLE_BROWSER: 32011, // 生产订单主款浏览
    ORDER_CUSTOMER_BROWSER: 32012, // 生产订单客户浏览
    SALES_CUSTOMER_BROWSER: 32013, // 销售订单客户
    SALES_SKU_BROWSER: 32014, // 销售订单款色尺码
    MPS_ORDER_BROWSER: 32015, // 下达制单生产订单
    SAMPLE_ITEM_BROWSER: 32016, // 样品与报价款号
    SAMPLE_CUSTOMER_BROWSER: 32017, // 样品与报价客户
    SAMPLE_FACTORY_BROWSER: 32018, // 样品加工厂
    SAMPLE_ORDER_BROWSER: 32019, // 已审样品订单
    SAMPLE_COLOR_BROWSER: 32020, // 样品款色
    SAMPLE_SIZE_BROWSER: 32021, // 样品尺码
    SAMPLE_ORDER_LINE_BROWSER: 32086, // 排期选择已审样单配码行
    ORDER_FACTORY_BROWSER: 32022, // 订单加工厂
    ORDER_SUPPLIER_BROWSER: 32023, // 申购与采购供应商
    ORDER_FABRIC_BROWSER: 32024, // 申购与采购面料
    ORDER_ACCESSORY_BROWSER: 32025, // 申购与采购辅料
    COOP_FACTORY_BROWSER: 32026, // 加工单加工厂
    COOP_SUPPLIER_BROWSER: 32027, // 外购供应商
    COOP_EMPLOYEE_BROWSER: 32028, // 外协跟单员
    COOP_PROCESS_BROWSER: 32029, // 外发工序
    COOP_CONTRACT_BROWSER: 32030, // 外协合同条款
    COOP_PRODUCTION_BROWSER: 32031, // 加工来源生产订单
    COOP_MPS_BROWSER: 32032, // 加工来源制单
    COOP_SOURCE_BROWSER: 32033, // 外协来源单据
    COOP_WAREHOUSE_BROWSER: 32034, // 外协出入库仓库
    COOP_BIN_BROWSER: 32035, // 外协入库库位
    COOP_CUSTOMER_BROWSER: 32036, // 加工与外购入库客户
    COOP_STYLE_BROWSER: 32037, // 外协款号
    COOP_MATERIAL_BROWSER: 32038, // 外协加工物料
    COOP_SKU_BROWSER: 32039, // 外协入库款色尺码
    COOP_STOCK_BROWSER: 32040, // 外协领用库存批次
    ALLOCATE_CUSTOMER_BROWSER: 32041, // 配货单客户
    ALLOCATE_WAREHOUSE_BROWSER: 32042, // 配货单可操作仓库
    CUSTOMER_BRAND_BROWSER: 32043, // 客户品牌多选
    PARTNER_COVENANT_BROWSER: 32044, // 往来档案合同条款
    PARTNER_CURRENCY_BROWSER: 32045, // 往来档案币种
    PURCHASE_DEMAND: 32066, // 采购草稿选尚未覆盖的生产需求
  },

  /** 档案使用记录。各目标同名列含义不同，按目标模块独立保存。 */
  ARCHIVE_USAGE: {
    productionOrder: 31222,
    supplyBom: 31223,
    cooperationProcess: 31224,
    stockFinished: 31225,
    salesOrder: 31226,
    stockSelfin: 31240,
    stockAllocate: 31227,
    stockSale: 31228,
    stockSalereturn: 31229,
    productBarcode: 31230,
    productPrice: 31231,
    productItem: 31232,
    materialPlan: 31233,
    fabricRequisition: 31234,
    fabricPurchase: 31235,
    supplyFabricQuality: 31236,
    accessoryRequisition: 31237,
    accessoryPurchase: 31238,
    supplyAccessoryQuality: 31239,
  },

  /** 供应商管理。列表、选择器、历史明细各自保存个人列设置。 */
  SRM: {
    DIRECTORY_LIST: 31800, // 供货分类
    DIRECTORY_PARTNERS: 31801, // 分类供方
    DIRECTORY_CRAFTS: 31802, // 工艺映射
    PROFILE: 31803, // 供方资料
    PROFILE_CHANGE: 31804, // 准入与资料变更
    RELATION: 31805, // 供货组合
    RELATION_CHANGE: 31806, // 组合变更
    RULES: 31807, // 规则版本
    RULES_ITEMS: 31808, // 评分项目
    RULES_GRADES: 31809, // 等级门槛
    RULES_SAMPLES: 31810, // 试算样本
    SCORE: 31811, // 分类评分档案
    SCORE_APPLICATION: 31812, // 评分申请
    REVIEW: 31813, // 评估任务
    SELECTION: 31814, // 选商明细
    SELECTION_PICKER: 31815, // 候选供方
    SELECTION_RATIO: 31816, // 采购未选比例
    SELECTION_DISTRIBUTION: 31817, // 等级分布
    SELECTION_PARTNERS: 31818, // 分布明细
    SELECTION_HISTORY: 31819, // 选商历史
    SELECTION_EXCEPTION: 31820, // 选商异常
    BID: 31821, // 内部询价
    BID_SAMPLE: 31822, // 选择样单
    BID_QUOTES: 31823, // 报价
    BID_EVENTS: 31824, // 询价记录
    BID_ASSIGNMENTS: 31825, // 需求分配
    MIGRATION: 31826, // 迁移批次
    MIGRATION_LINES: 31827, // 批次明细
    MATERIAL_PURCHASE_FABRIC: 31828, // 面料采购历史
    MATERIAL_PURCHASE_ACCESSORY: 31829, // 辅料采购历史
    MATERIAL_BID: 31830, // 物料询价历史
    EVIDENCE: 31831, // 评分依据
    BID_COOPERATION: 31832, // 询价选择已审核外协加工单
    RULES_ROUTES: 31833, // 实际审批路由
  },

  /** 业务 */
  BUSINESS: {
    QUALITY_CRITERION_PICKER: 31929, // 检验项目候选
    QUALITY_CRITERION_SELECTED: 31930, // 待带入检验项目
    PRODUCT_SIZE_GROUP_PICKER: 31931, // 款号组内尺码候选
    PIECE_STOCK_RECEIPTS: 31903, // 裁片半成品按箱收货工票
    MATERIAL_CATEGORY: 30101, // 物料分类
    MATERIAL_CONVERSION: 30103, // 单位换算
    MATERIAL_ITEM: 30104, // 面料档案
    MATERIAL_ACCESSORY: 30105, // 辅料档案
    MATERIAL_OVERAGE_CONTROL_SUPPLIER: 30106, // 物料超数控制供应商列表
    MATERIAL_OVERAGE_CONTROL: 30107, // 物料超数控制规则列表
    MATERIAL_OVERAGE_FABRIC_PICKER: 31220, // 物料超数控制选择面料
    MATERIAL_OVERAGE_ACCESSORY_PICKER: 31221, // 物料超数控制选择辅料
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
    BASIC_WAREHOUSE: 31301, // 仓库档案
    BASIC_LOCATION: 31302, // 库位档案
    ORDER_ADJUSTMENT_LINES: 31401, // 订单调整明细
    ORDER_ADJUSTMENT_LOG: 31402, // 订单调整历史
    SUPPLY_FABRIC_DELIVERY_BATCH: 31403, // 面料批量送货
    SUPPLY_ACCESSORY_DELIVERY_BATCH: 31404, // 辅料批量送货
    PRODUCT_MATERIAL_PREVIEW: 31405, // 款号用料试算
    PRODUCT_MATERIAL_LINES: 31406, // 款号面辅料明细
    PRODUCT_MATERIAL_PICKER: 31407, // 款号引用面辅料
    WARNING_PURCHASE_OVERVIEW: 31408, // 预警转采购测算明细
    NOTICE_ALLOCATION_OVERVIEW: 31409, // 通知手工选批明细
    SRM_BID_DEMAND: 31497, // 内部询价需求明细
    PROGRESS_BATCH_NOTE: 31498, // 采购进度批量跟进备注
    STOCK_BATCH_NOTE: 31499, // 成品库存批量备注
    SALES_ALLOCATION_QUOTAS: 31904, // 销售订单转配货额度对照
    SAMPLE_DISPATCH_TASKS: 31905, // 样板排期派工任务
    SAMPLE_BATCH_STYLES: 31906, // 批量报价款号对照
    SAMPLE_QUOTE_MATERIALS_PICKER: 31907, // 样板报价引用用料
    TRADE_FEE_INVOICE_LINES: 31908, // 合票明细
    TRADE_FEE_ALLOCATIONS: 31909, // 多批费用分摊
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
    PROCESS_INCOMING: 32240, // 来料加工工序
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
    STOCK_SELFIN: 30737, // 成品入库单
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
    PRODUCT_ITEM_SKUS: 30773, // 款号档案 · 货品规格
    PRODUCT_SET_PICKER: 30774, // 套装组成 · 选择独立普通款
    PRODUCT_BARCODE_PICKER: 30775, // 条码管理 · 选择款色码组合
    PRODUCT_PRICE_PICKER: 30776, // 价格管理 · 选择规格
    SKU_CUSTOMER_PRICE: 30861, // 客户授权价
    SKU_LEVEL_PRICE: 30862, // 客户价格类型对应的等级价
    MPS_ORDER: 30970, // 生产制单
    MPS_SAMPLE: 30989, // 制单样衣账
    MPS_SAMPLE_LOT: 30990, // 制单样衣账 · 成品批次
    NOTICE_FABRIC: 30971, // 面料领料通知单
    NOTICE_ACCESSORY: 30972, // 辅料领料通知单
    FINANCE_PREPAYMENT: 30973, // 预付款单
    PURCHASE_PROGRESS: 30974, // 采购明细进度表
    PURCHASE_PROGRESS_SOURCE: 30975, // 采购明细来源分摊
    PURCHASE_PROGRESS_HISTORY: 30976, // 采购进度历史
    PURCHASE_PRICE_LOG: 31416, // 采购调价历史
    PURCHASE_PRICE_LINES: 31417, // 采购调价明细
    STOCK_MATERIAL_MONTH: 30977, // 物料月结报表
    WORKDAY: 30978, // 年月周工作日历
    ORDER_TRACK: 30979, // 订单进度汇总
    ORDER_TRACK_LINE: 30980, // 订单分色分码进度
    ORDER_TRACK_SKU: 32065, // 订单原行选定的货品规格
    ORDER_TRACK_DETAIL: 30981, // 单张订单的分色分码明细
    ORDER_TRACK_SELF_RECEIPTS: 32275, // 生产订单 · 自制整件入库核对
    ORDER_TRACK_MATERIAL: 30982, // 齐料明细
    ORDER_TRACK_TASK: 31414, // 生产订单进度 · 订单任务
    ORDER_TRACK_FACTORY: 31415, // 生产订单进度 · 加工厂汇总
    SUPPLY_SCHEDULE: 30983, // 生产排产
    FINANCE_LEDGER: 30984, // 往来台账
    FINANCE_LEDGER_DOCUMENT: 31711, // 往来台账 · 单据分组
    FINANCE_LEDGER_OPEN: 31712, // 往来台账 · 未结构成
    FINANCE_LEDGER_SEASON: 31713, // 往来台账 · 季节对账
    PRODUCT_PRICE_RATIO: 31714, // 价格系数
    PRODUCT_SIZE_TRANSLATE: 31715, // 码制翻译
    STOCK_TOOL_LOTS: 31716, // 工具台账批次
    STOCK_CONSUME_LOTS: 31717, // 易耗品台账批次
    SALES_PACKAGING_LINES: 31718, // 多行包装物
    ACCOUNTING_BOOK_PICKER: 31719, // 账套选择
    ACCOUNTING_TEMPLATE_PICKER: 31720, // 制证模板选择
    ACCOUNTING_SOURCE_PICKER: 31721, // 记账凭证来源选择
    FINANCE_BALANCE: 30985, // 往来余额表
    FINANCE_QUARTER: 30986, // 季度对账
    FINANCE_TURNOVER: 30987, // 应收应付发生额
    MPS_COST: 30988, // 制单成本核算
    ORDER_TASK: 31000, // 订单任务
    ORDER_TASK_APPROVAL: 31001, // 审批待办
    ORDER_TASK_FABRIC_PURCHASE_APPROVAL: 31410, // 面料采购审批待办
    ORDER_TASK_ACCESSORY_PURCHASE_APPROVAL: 31411, // 辅料采购审批待办
    ORDER_TASK_FABRIC_REQUISITION_APPROVAL: 31412, // 面料申购审批待办
    ORDER_TASK_ACCESSORY_REQUISITION_APPROVAL: 31413, // 辅料申购审批待办
    FINISHED_INSPECTION: 31010, // 成品检验单
    COOPERATION_MATERIAL_BOM_PICKER: 31030, // 物料加工选择用料
    COOPERATION_MATERIAL_PROGRESS: 31031, // 物料加工进度
    COOPERATION_MATERIAL_RECEIPTS: 32276, // 物料加工产出入库核对
    MATERIAL_PRICING: 31040, // 阶梯损耗与采购价
    MATERIAL_PRICING_HISTORY: 31041, // 历史采购价
    MATERIAL_PRICING_PARTS: 31418, // 采购报价分项
    QUALITY_PHYSICAL: 31419, // 理化单
    QUALITY_PHYSICAL_SOURCE: 31420, // 理化单来源选择
    QUALITY_PHYSICAL_LINES: 31421, // 理化检验项目
    ATTENDANCE_RULE: 31422, // 考勤规则
    ATTENDANCE_RECORD: 31423, // 考勤业务
    ATTENDANCE_SUMMARY: 31424, // 日月考勤
    QUALITY_CRITERION: 31425, // 检验项目与工艺不良
    BASIC_FREIGHT: 31426, // 分段运价
    BASIC_TRADE: 31427, // 港口与进出口费用
    PERFORMANCE_RULE: 31428, // 岗位绩效与工龄奖
    PERFORMANCE_RECORD: 31429, // 绩效与额外奖励
    PERFORMANCE_TASK: 31430, // 待核算任务
    BASIC_PURPOSE: 31431, // 结算用途
    BASIC_PAY_METHOD: 31432, // 付款方式
    PARTNER_ACCOUNT_CHANGE: 31433, // 收款账户变更
    QUALITY_WORKSHOP: 31434, // 车间质检任务
    QUALITY_WORKSHOP_SUMMARY: 31435, // 车间质检制单汇总
    SALES_PACKAGING: 31436, // 客户包装与短溢
    PERSONNEL_EMPLOYEE: 31437, // 员工
    PERSONNEL_EMPLOYEE_OPERATION: 32243, // 员工工序技能
    PERSONNEL_GRADE: 32262, // 职务等级
    PERSONNEL_EMPLOYEE_GRADE: 32263, // 员工职务等级变更历史
    PERSONNEL_TEAM: 31438, // 班组
    PERSONNEL_CAPACITY: 31439, // 人力
    WORK_HOURS: 32245, // 计时工单
    WORKPAY_SHEET: 31440, // 工票计件与工资月结
    WORKPAY_ITEMS: 31441, // 工票工资明细
    CUTTING: 31442, // 裁剪计划
    ANNUAL_PLAN: 32220, // 年度企划
    ANNUAL_PLAN_LINES: 32221, // 企划额度
    ANNUAL_ALLOCATION: 32222, // 企划分配
    ANNUAL_ALLOCATION_LINES: 32223, // 设计师分配
    CUTTING_LINES: 31443, // 工票明细
    CUTTING_SOURCE: 31444, // 裁剪来源选择
    BASIC_CONTRACT_PARTY: 31445, // 合同主体
    BASIC_CONTRACT_TITLE: 31446, // 合同抬头
    BASIC_AGREEMENT: 31447, // 往来框架协议
    BASIC_CAPACITY: 31448, // 月度产能
    WORKSTATION_PLAN: 32200, // 工位方案
    WORKSTATION_PLAN_LINES: 32201, // 工位分配
    WORKSTATION_EQUIPMENT: 32202, // 设备组
    WORKSTATION_EQUIPMENT_DETAIL: 32203, // 机台
    DISPATCH_JOB: 31449, // 工序派工
    STOCK_TOOLIN: 31450, // 工具入库
    STOCK_TOOLOUT: 31451, // 工具出库
    STOCK_TOOLTRANSFER: 31452, // 工具调拨
    STOCK_TOOLCOUNT: 31453, // 工具盘点
    STOCK_CONSUMEIN: 31454, // 易耗品入库
    STOCK_CONSUMEOUT: 31455, // 易耗品出库
    STOCK_CONSUMETRANSFER: 31456, // 易耗品调拨
    STOCK_CONSUMECOUNT: 31457, // 易耗品盘点
    STOCK_TOOL: 31458, // 工具
    STOCK_CONSUME: 31459, // 易耗品
    STOCK_FRAME: 31460, // 辅料唯一码与装框
    PIECE_STOCK: 31461, // 单件库存单据
    PIECE_STOCK_FLOW: 31462, // 单件库存流水
    PIECE_STOCK_KITS: 31463, // 单件库存齐套
    STOCK_INCOMING: 31464, // 客供来料加工
    STOCK_PACKING: 31465, // 装箱单
    STOCK_PACKING_LABELS: 31466, // 箱贴
    STOCK_PACKING_CODES: 31467, // 单件码
    IMPORT_BILL: 30991, // 进口单
    IMPORT_BILL_SOURCE: 30992, // 进口单 · 采购入库候选
    IMPORT_BILL_LINES: 30993, // 进口单 · 报关明细
    IMPORT_BILL_PACKING: 30994, // 进口单 · 装箱明细
    TRADE_FEE: 31468, // 进出口发票与费用申请
    TRADE_FEE_SOURCE: 31469, // 费用申请来源
    STOCK_TRANSPORT: 31470, // 预约与装运
    STOCK_TRANSPORT_LINES: 31471, // 装运货品
    FINANCE_RECEIVABLEEXPENSE: 31472, // 应收异常费用单
    FINANCE_ADVANCE_POOL: 31473, // 预收款待收来源
    STOCK_MOVEMENT: 31474, // 收发单据分析
    PRODUCT_PATTERN: 31475, // 版单与版型
    PRODUCT_CRAFT_BANK: 31476, // 工艺库
    PRODUCT_PATTERN_SIZES: 31477, // 版单尺寸
    PRODUCT_PATTERN_COPY_SOURCE: 32266, // 版单工时来源动作
    PRODUCT_PATTERN_COPY_TARGET: 32267, // 版单工时目标对照
    PRODUCT_PATTERN_ACTIONS: 31478, // 版单操作记录
    PRODUCT_CRAFT_BANK_ACTIONS: 31479, // 工艺库操作记录
    SETTLEMENT_SALE: 31480, // 成品出货结算
    SETTLEMENT_COOP: 31481, // 外协结算复核
    PRODUCT_APPLICATION: 31482, // 款式申请
    ACCOUNTING_BOOK: 31483, // 账套
    ACCOUNTING_TEMPLATE: 31484, // 制证模板
    ACCOUNTING_VOUCHER: 31485, // 记账凭证
    ACCOUNTING_LINES: 31486, // 凭证明细
    ACCOUNTING_SUBJECT_TREE: 31487, // 科目层级
    COST_SHARE: 31488, // 成本分摊
    COST_SHARE_PROJECT: 31489, // 分摊项目
    FINANCE_MONTH_COST: 31490, // 成本盘点与金额月结
    PRINT_WORKBENCH: 31491, // 打印工作台
    ORDER_CUSTOM: 31492, // 定制与通知
    ORDER_CUSTOM_LINE: 31493, // 定制明细
    ORDER_CUSTOM_SOURCE: 31494, // 定制销售来源
    SALES_ORDER_SUBITEM: 31495, // 销售子款明细
    MATERIAL_DEVELOPMENT: 31496, // 面料开发单
    MATERIAL_PROCESS: 32184, // 面料加工工序
    MATERIAL_PROCESS_STEPS: 32185, // 面料加工工序明细
    MATERIAL_PROCESS_MATERIALS: 32186, // 面料加工用料明细
    MATERIAL_PROCESS_CRAFTS: 32187, // 面料加工工艺明细
    MATERIAL_TECHNIQUE: 32180, // 面料工艺目录主级
    MATERIAL_TECHNIQUE_DETAIL: 32181, // 面料工艺目录二级
    MATERIAL_GALLERY: 32182, // 材质图册
    MATERIAL_GALLERY_CATEGORY: 32183, // 材质分类
    DESIGN_TASK: 31700, // 设计任务
    DESIGN_TASK_LINE: 31701, // 设计任务明细
    BID_PROJECT: 31702, // 投标项目
    BID_PROJECT_LINE: 31703, // 投标项目明细
    BASIC_PALLET: 31704, // 托盘
    BASIC_PALLET_LINES: 31705, // 托盘明细
    BASIC_PALLET_REPORT: 31706, // 仓位报表
    PRODUCT_LABEL: 31707, // 条码打印单
    PRODUCT_LABEL_LINES: 31708, // 打印明细
    PRODUCT_LABEL_PREVIEW: 31709, // 模拟预览
    PRODUCT_LABEL_PICKER: 31710, // 条码选择
    STOCK_WARNING_PURCHASE: 31050, // 库存预警转单历史
    QUALITY_PLAN: 31060, // 品质参数与抽检方案
    QUALITY_BASELINE: 31061, // 抽检档位
    SUPPLY_FABRIC_QUALITY_STATS: 31070, // 面料检验统计
    SUPPLY_ACCESSORY_QUALITY_STATS: 31071, // 辅料检验统计
    SAMPLE_QUOTE: 31130, // 报价单
    SAMPLE_ORDER: 31131, // 样品订单
    SAMPLE_SCHEDULE: 31132, // 样板排期
    SAMPLE_REVIEW: 31133, // 样衣评审
    SAMPLE_LOAN: 31134, // 样衣借还
    SAMPLE_PROGRESS: 31135, // 样板生产进度
    SAMPLE_CAPACITY: 31136, // 样衣产能登记
    SAMPLE_WAGE: 31137, // 样衣工工资
    SUPPLY_SUBJECT: 31100, // 凭证科目
    SUPPLY_RECEIPT: 31101, // 采购收货
    SUPPLY_QUALITY: 31102, // 来料质检
    SUPPLY_INBOUND: 31103, // 采购入库
    SUPPLY_REJECT: 31104, // 不良退货
    SUPPLY_RETURN: 31105, // 采购退货
    SUPPLY_HOLD: 31106, // 库存抵扣
    SUPPLY_TRANSIT: 31107, // 在途抵扣
    SUPPLY_ISSUE: 31108, // 生产领料
    SUPPLY_EXTRA: 31109, // 生产补料
    SUPPLY_REFUND: 31110, // 生产退料
    SUPPLY_BOM: 31111, // BOM 版本
    SUPPLY_SUBSTITUTE: 31112, // 替代料审批
    SUPPLY_RATE: 31113, // 工价审批
    SUPPLY_PROGRESS: 31114, // 生产报工
    SUPPLY_OUTSOURCE: 31115, // 外发加工
    SUPPLY_ACCEPT: 31116, // 外发验收
    SUPPLY_SETTLEMENT: 31117, // 应付结算
    SUPPLY_PAYMENT: 31118, // 付款登记
    SUPPLY_INVENTORY: 31119, // 库存台账
    AUTOMATION: 31210, // 公司自动化配置
    COOPERATION_PROCESSING_PICK: 31290, // 加工审核领料批次
    MPS_COST_LINES: 31291, // 制单成本费用明细
    MPS_COST_ALLOCATIONS: 32269, // 制单成本归集分摊依据
    SKU_CUSTOMER_PRICE_PICKER: 31292, // 客户授权价选择规格
    SKU_TIER_PRICE_PICKER: 31293, // 等级价选择规格
    APS_NODE: 30801, // 生产节点
    APS_WORKFLOW: 30802, // 生产流程
    APS_PERIOD: 30803, // 生产周期
    ORDER_CUSTOM_TECHNICAL: 31948, // 定制与生产通知按款技术资料
    ORDER_CUSTOM_MEASUREMENTS: 31949, // 定制与生产通知按款尺寸
    ORDER_CUSTOM_CRAFTS: 31950, // 定制与生产通知按款工艺说明
    ORDER_CUSTOM_OPERATIONS: 31951, // 定制与生产通知按款工序
    FINANCE_SUBJECT_PREVIEW: 31953, // 财务往来科目带入核对
    STOCK_TRANSPORT_SOURCE: 31954, // 预约与装运货品候选
    STOCK_TRANSPORT_SELECTED: 31955, // 预约与装运已勾选
    INBOUND_FRAME_RECEIPTS: 31956, // 辅料多框入库明细
    PRODUCT_ITEM_SKU_GENERATION: 31957, // 按品牌与款色款码选择生成规格
    PRODUCT_ITEM_SKU_PRICE_REFRESH: 31958, // 未审规格价格刷新预览
    MATERIAL_PRICING_SOURCE_ORDERS: 31959, // 阶梯损耗与采购价来源单据
    MATERIAL_PRICING_SOURCE_LINES: 31960, // 阶梯损耗与采购价来源明细
    COOPERATION_PRICE_SOURCE: 31961, // 外协加工工价来源
    COOPERATION_PRICE_PREVIEW: 31962, // 外协加工工价核对
    SAMPLE_QUOTE_PRODUCTION_SOURCE: 32241, // 按生产单刷新报价·生产单选择
    SAMPLE_QUOTE_PRODUCTION_LINES: 32242, // 按生产单刷新报价·用料核对
    SAMPLE_CRAFT_SOURCE: 31963, // 样品订单来源
    SAMPLE_CRAFT_PREVIEW: 31964, // 报价复制工序预览
    SAMPLE_HISTORY_MATERIAL: 31965, // 历史报价用料选择
    SAMPLE_SCHEDULE_TASK_PICK: 31966, // 排期转填报选择
    MPS_COLOR_ISSUE: 31967, // 生产制单按色下达
    BID_AWARD_RESULT: 31976, // 投标项目标段结果登记
    SAMPLE_HISTORY_SOURCE: 31977, // 历史报价来源
    SAMPLE_WAGE_PROGRESS_SOURCE: 31978, // 计件进度来源
    SAMPLE_WAGE_CAPACITY_SOURCE: 31979, // 计件产能来源
    PRODUCT_SIZE_PART_GENERATE_PREVIEW: 31980, // 尺寸部位生成尺寸差异预览
    ITEM_SIZE_GROUP_SWITCH: 31982, // 款号换组来源核对
    SAMPLE_BATCH_VARIANTS: 31983, // 同款批量报价色码选择
    DISPATCH_TICKET_PROCESSES: 31984, // 扫码派工选择本制单工序
    TRADE_INVOICE_ITEMS: 31985, // 出口合票逐行来源与申报金额
    MATERIAL_DEVELOPMENT_SOURCE: 31986, // 面料开发来源
    MATERIAL_DEVELOPMENT_SPEC: 31987, // 来源规格明细
    MATERIAL_DEVELOPMENT_TEMPORARY: 31988, // 临时物料
    MATERIAL_DEVELOPMENT_LINES: 31989, // 开发用料明细
    MATERIAL_DEVELOPMENT_DECISION: 31990, // 开发物料决策
    STOCK_ALLOCATION_RATIOS: 32265, // 配货单按原行编辑箱规配比
    STOCK_RECEIPT_CARTON_PREVIEW: 31991, // 成品入库按箱试算
    PERSONNEL_CAPACITY_STANDARDS: 31992, // 班组标准工时预览
    PERSONNEL_CAPACITY_SCHEDULE: 31993, // 班组人力刷新产能预览
    MATERIAL_DEVELOPMENT_COLORS: 31994, // 开发临时料颜色
    MATERIAL_DEVELOPMENT_FABRIC: 31995, // 开发面料选择
  },
};
