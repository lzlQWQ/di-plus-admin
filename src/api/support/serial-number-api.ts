/* * 单据序列号 * * @author lzl
 * @date 2026-08-19
 */ import { postRequest, getRequest } from '/@/lib/axios';
export const serialNumberApi = {
  // 生成单号 @author lzl

  generate: (generateForm: object) => {
    return postRequest('/admin/support/serialNumber', generateForm);
  }, // 获取所有单号定义 @author lzl

  queryAll: () => {
    return getRequest('/admin/support/serialNumber/list');
  }, // 获取生成记录 @author lzl

  queryRecord: (form: object) => {
    return getRequest('/admin/support/serialNumber/record', form);
  },
};
