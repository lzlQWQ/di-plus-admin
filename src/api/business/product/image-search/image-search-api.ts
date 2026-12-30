import type { ResponseModel } from '/@/api/base-model/response-model';
import { getRequest } from '/@/lib/axios';
import type { SessionSnapshot } from '/@/lib/session-response';
import type { Candidate, Library } from './image-search-model';
import type { Id } from '/@/types/id';

type Batch = { nextId?: Id; rows: Candidate[] };
export const imageSearchApi = {
  candidates(source: Library, afterId: Id | undefined, sessionSnapshot: SessionSnapshot, signal: AbortSignal) {
    return getRequest('/admin/product/image-search/candidates', { source, afterId }, { signal, sessionSnapshot }) as unknown as Promise<ResponseModel<Batch>>;
  },
  async content(source: Library, row: Candidate, sessionSnapshot: SessionSnapshot, signal: AbortSignal): Promise<Blob | undefined> {
    try {
      const { data } = await getRequest(`/admin/product/image-search/${source}/${row.id}/${row.fileId}/content`, undefined, {
        responseType: 'blob', signal, sessionSnapshot, privateThumbnail: true,
      });
      if (!(data instanceof Blob)) throw new Error('未取得图片');
      return data;
    } catch (error) {
      // 只允许跳过明确缺失的文件。失权、业务拒绝或网络中断均停止并清空本次结果。
      if ((error as { thumbnailMissing?: boolean })?.thumbnailMissing === true) return;
      throw error;
    }
  },
};
