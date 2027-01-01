import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { RatioDocument, RatioInput, RatioKey } from '/@/components/business/stock/components/allocation-ratios';

// 配比操作不走普通库存值映射。按配比转出只提交已保存配货的主键和当前版本。
export const stockRatioApi = {
  detail: (id: string) => getRequest(`/admin/stock/allocate/${id}/ratios`) as unknown as Promise<ResponseModel<RatioDocument>>,
  save: (input: RatioInput) => putRequest('/admin/stock/allocate/ratios', input) as unknown as Promise<ResponseModel<string>>,
  dispatch: (input: RatioKey) => postRequest('/admin/stock/allocate/ratio-dispatches', input) as unknown as Promise<ResponseModel<string[]>>,
};
