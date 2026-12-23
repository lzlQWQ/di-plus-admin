/* * 数据变动记录 * * @author lzl
 * @date 2026-08-19
 */ import { EnumDefinition } from '/@/types/enum'; // 业务类型
export const DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM: EnumDefinition<number> = {
  MATERIAL_ITEM: { value: 201, desc: '面辅料档案' },
  PRODUCT_ITEM: { value: 101, desc: '款号档案' },
  PAY_WITHDRAWAL_RULE: { value: 33, desc: '映币提现规则' },
  VIP_CONFIG: { value: 13, desc: '会员配置' },
  VIP_CASHBACK: { value: 18, desc: '服务费异常处理' },
  USER_PROFILE: { value: 6, desc: '用户个人资料' },
  POLICY: { value: 7, desc: '协议配置' },
  PRODUCT_CATEGORY: { value: 5, desc: '产品分类' },
  GOODS: { value: 1, desc: '商品' },
  CATEGORY: { value: 4, desc: '商品分类' },
};
export default { DATA_CHANGE_LOG_BUSINESS_TYPE_ENUM };
