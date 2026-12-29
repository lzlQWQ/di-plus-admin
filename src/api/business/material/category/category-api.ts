import { deleteRequest, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { PageParamModel } from '/@/api/base-model/page-param-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { MaterialCategoryVO, MaterialCategoryInput, MaterialCategoryQueryDTO } from './category-model';

/** 物料分类 */
export const materialCategoryApi = {
  updatePosition: (data: Pick<MaterialCategoryVO, 'id' | 'version'> & { direction: 'up' | 'down' }) =>
    putRequest('/admin/material/category/position', { ...data, direction: data.direction.toUpperCase() }) as unknown as Promise<ResponseModel<void>>,
  queryPage: (params: PageParamModel & MaterialCategoryQueryDTO) =>
    getRequest('/admin/material/category/page', params) as unknown as Promise<ResponseModel<PageResultModel<MaterialCategoryVO>>>,
  queryList: (params?: MaterialCategoryQueryDTO) =>
    getRequest('/admin/material/category/list', params) as unknown as Promise<ResponseModel<MaterialCategoryVO[]>>,
  queryDetail: (id: Id) => getRequest(`/admin/material/category/${id}`) as unknown as Promise<ResponseModel<MaterialCategoryVO>>,
  create: (data: MaterialCategoryInput) => postRequest('/admin/material/category', data) as unknown as Promise<ResponseModel<Id>>,
  update: (data: MaterialCategoryInput & Pick<MaterialCategoryVO, 'id' | 'version'>) =>
    putRequest('/admin/material/category', data) as unknown as Promise<ResponseModel<void>>,
  delete: (data: Pick<MaterialCategoryVO, 'id' | 'version'>) =>
    deleteRequest('/admin/material/category', data) as unknown as Promise<ResponseModel<void>>,
  updateDisabled: (data: { id: Id; version: number; disabledFlag: boolean }) =>
    putRequest('/admin/material/category/disabled', data) as unknown as Promise<ResponseModel<void>>,
};
