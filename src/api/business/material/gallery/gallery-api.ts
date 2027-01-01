import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Gallery, GalleryInput, GalleryKey, GalleryPreview, GalleryQuery } from './gallery-model';

const response = <T = void>(req: unknown) => req as Promise<ResponseModel<T>>;
const archive = '/admin/material/gallery';
const category = '/admin/material/gallery-category';

function createApi(base: string) {
  return {
    queryPage: (query: GalleryQuery) => response<PageResultModel<Gallery>>(getRequest(base + '/page', query)),
    queryDetail: (id: Id) => response<Gallery>(getRequest(base + '/' + id)),
    add: (input: GalleryInput, config?: Parameters<typeof postRequest>[2]) => response<Id>(postRequest(base, input, config)),
    update: (input: GalleryInput & GalleryKey, config?: Parameters<typeof putRequest>[2]) => response(putRequest(base, input, config)),
    remove: (input: GalleryKey) => response(deleteRequest(base, input)),
    exportExcel: (query: GalleryQuery) => getDownload(base + '/exports', query),
    workbook: ({ id, version }: GalleryKey) => response<GalleryPreview>(getRequest(base + '/' + id + '/picture/preview', { version })),
    downloadWorkbook: ({ id, version }: GalleryKey) => getDownload(base + '/' + id + '/picture', { version }),
    upload: (file: File, source?: GalleryKey) => {
      const form = new FormData();
      form.append('file', file);
      if (source) form.append('version', String(source.version));
      return response<Id>(postRequest(source ? base + '/' + source.id + '/pictures' : base + '/pictures', form));
    },
    discard: (fileId: Id, source?: GalleryKey) =>
      response(deleteRequest(base + '/pictures/' + fileId, undefined, source ? { id: source.id, version: source.version } : undefined)),
    picture: async ({ id, version }: GalleryKey) => {
      const result = await getRequest(base + '/' + id + '/picture', { version }, { responseType: 'blob' });
      const blob = result.data as Blob;
      if (!(blob instanceof Blob) || !['image/png', 'image/jpeg'].includes(blob.type)) throw new Error('当前图片不可用');
      return blob;
    },
  };
}
export const galleryCategoryApi = {
  ...createApi(category),
  queryOptions: () => response<SelectOption[]>(getRequest(category + '/options')),
};
export const galleryApi = {
  ...createApi(archive),
  approve: (row: GalleryKey) => response(postRequest(archive + '/approve', row)),
  unapprove: (row: GalleryKey) => response(postRequest(archive + '/unapprove', row)),
};
