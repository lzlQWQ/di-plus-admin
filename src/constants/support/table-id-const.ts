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
    PRODUCT_CATEGORY: 30001, // 款号分类
    PRODUCT_STYLE: 30002, // 款式风格
    PRODUCT_BRAND: 30003, // 品牌档案
    PRODUCT_COLOR_CATEGORY: 30004, // 颜色分类
    PRODUCT_COLOR: 30005, // 颜色档案
    PRODUCT_SIZE_GROUP: 30006, // 尺码组
    PRODUCT_SIZE: 30007, // 尺码
    PRODUCT_ITEM: 30008, // 款号档案
  },
};
