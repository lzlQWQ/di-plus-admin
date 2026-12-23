import { getRequest } from '/@/lib/axios';
import type { ResponseModel } from '/@/api/base-model/response-model';

export interface BizNoDefinition {
  id: string;
  name?: string;
  prefix?: string;
  example?: string;
}

export const bizNoApi = {
  queryList: () => getRequest('/admin/support/bizNo/list') as unknown as Promise<ResponseModel<BizNoDefinition[]>>,
};
