import { getRequest, postRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { ProcessingRequest, ProcessingSource } from './sample-processing';

/** 专用转单入口。保留外协表单传入的页面版本与配置请求头。 */
export const sampleProcessingApi = {
  source: (id: string) =>
    getRequest(`/admin/sample/order/${id}/processing-source`) as unknown as Promise<ResponseModel<ProcessingSource>>,
  save: (input: ProcessingRequest, config?: Parameters<typeof postRequest>[2]) =>
    postRequest('/admin/sample/order/processing-drafts', input, config) as unknown as Promise<ResponseModel<string>>,
};
