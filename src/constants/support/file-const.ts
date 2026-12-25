/* * 文件类型 * * @author lzl
 * @date 2026-08-19
 */
import type { EnumDefinition } from '/@/types/enum';

export const FILE_FOLDER_TYPE_ENUM: EnumDefinition<number> = {
  COMMON: { value: 1, desc: '通用' },
  HELP_DOC: { value: 3, desc: '帮助中心' },
  FEEDBACK: { value: 4, desc: '意见反馈' },
  PARTNER_ARCHIVE: { value: 13, desc: '往来单位档案' },
  CUSTOMER_ARCHIVE: { value: 14, desc: '客户档案' },
  PRODUCT_TECH_ARCHIVE: { value: 15, desc: '产品技术档案' },
};

export default { FILE_FOLDER_TYPE_ENUM };
