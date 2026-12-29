import { getRequest, postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { BidQuery, BidVO, BidAdd, Operation } from './bid-model';

const base = '/admin/srm/bid';
/** 每张已保存询价共用稳定的读取函数。已有访问地址的通用附件沿用原预览逻辑。 */
export function createBidFileReader(id?: Id) {
  const read = async (file: UploadPreviewFile) => {
    const fileId = file.id;
    if (!id || !fileId) throw new Error('请重新打开询价详情后预览附件');
    const result = await getRequest(`${base}/${id}/files/${fileId}`, undefined, { responseType: 'blob' });
    return result.data as Blob;
  };
  return (file?: UploadPreviewFile) => (id && file?.id && !file.fileUrl && !file.url && !file.preview && !file.fileKey ? read : undefined);
}

const response = <T>(req: unknown) => req as Promise<ResponseModel<T>>;
export const bidApi = {
  page: (query: BidQuery) => response<PageResultModel<BidVO>>(getRequest(`${base}/page`, query)),
  detail: (id: Id) => response<BidVO>(getRequest(`${base}/${id}`)),
  add: (body: BidAdd, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(base, body, config)),
  assign: (body: Operation) => response<Id>(postRequest(`${base}/assign`, body)),
  withdraw: (body: Operation) => response<Id>(postRequest(`${base}/withdraw`, body)),
  quote: (body: Operation) => response<Id>(postRequest(`${base}/quote`, body)),
  award: (body: Operation) => response<Id>(postRequest(`${base}/award`, body)),
  reopen: (body: Operation) => response<Id>(postRequest(`${base}/reopen`, body)),
  change: (body: Operation) => response<Id>(postRequest(`${base}/change`, body)),
  approve: (body: Operation) => response<Id>(postRequest(`${base}/approve`, body)),
  transfer: (body: Operation) => response<Id>(postRequest(`${base}/transfer`, body)),
  close: (body: Operation) => response<Id>(postRequest(`${base}/close`, body)),
  void: (body: Operation) => response<Id>(postRequest(`${base}/void`, body)),
};
