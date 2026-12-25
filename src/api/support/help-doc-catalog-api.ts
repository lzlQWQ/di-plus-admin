export interface HelpCatalog {
  id: string;
  parentId: string;
  name: string;
  sort: number;
  children?: HelpCatalog[];
  preId?: string;
  nextId?: string;
}

/* * 帮助文档 目录 * * @author lzl
 * @date 2026-08-19
 */ import { postRequest, getRequest, putRequest, deleteRequest } from '/@/lib/axios';
import { toId, type IdInput } from '/@/types/id';
export const helpDocCatalogApi = {
  //帮助文档目录-获取全部 @author lzl

  queryAll: () => {
    return getRequest('/admin/support/helpDoc/catalog');
  }, //帮助文档目录-添加 @author lzl

  create: (param: object) => {
    return postRequest('/admin/support/helpDoc/catalog', param);
  }, //帮助文档目录-更新 @author lzl

  update: (param: object) => {
    return putRequest('/admin/support/helpDoc/catalog', param);
  }, //帮助文档目录-删除 @author lzl

  delete: (id: IdInput) => {
    return deleteRequest(`/admin/support/helpDoc/catalog/${toId(id)}`);
  },
};
