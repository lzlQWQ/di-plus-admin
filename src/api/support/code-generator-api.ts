/* * 代码生成器 * * @author lzl
 * @date 2026-08-19
 */ import { getRequest, postRequest, putRequest, getDownload } from '/@/lib/axios';
export const codeGeneratorApi = {
  // 查询数据库的表 @author lzl

  queryPage: (param: object) => {
    return getRequest('/admin/support/codeGenerator/table/page', param);
  }, // 查询表的列 @author lzl

  queryColumns: (table: string) => {
    return getRequest(`/admin/support/codeGenerator/table/${table}/columns`);
  }, // ------------------- 配置 -------------------
  // 获取表的配置信息 @author lzl

  queryConfig: (table: string) => {
    return getRequest(`/admin/support/codeGenerator/table/${table}/config`);
  }, // 更新配置信息 @author lzl

  updateConfig: (param: object) => {
    return putRequest('/admin/support/codeGenerator/table/config', param);
  }, // ------------------- 生成 -------------------
  // 预览代码 @author lzl

  preview: (param: object) => {
    return postRequest('/admin/support/codeGenerator/code/preview', param);
  }, // 下载代码 @author lzl

  download: (tableName: string) => {
    return getDownload(`/admin/support/codeGenerator/code/archive/${tableName}`);
  },
};
