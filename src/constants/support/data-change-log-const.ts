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
  BASIC_COMPANY: { value: 303, desc: '公司档案' },
  PRODUCT_ITEM: { value: 101, desc: '款号档案' },
  MATERIAL_ITEM: { value: 201, desc: '面辅料档案' },
  PROCESS_GROUP: { value: 401, desc: '工序组档案' },
  PROCESS_CATEGORY: { value: 402, desc: '工序分类' },
  PROCESS_OPERATION: { value: 403, desc: '工序档案' },
  PROCESS_PART: { value: 404, desc: '部位档案' },
  PROCESS_OUTSOURCE: { value: 405, desc: '外发工序' },
};

export default { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM };
