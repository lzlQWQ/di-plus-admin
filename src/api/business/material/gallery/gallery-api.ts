import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { Id } from '/@/types/id';
import type { SelectOption } from '/@/types/select-option';
import { deleteRequest, getDownload, getRequest, postRequest, putRequest } from '/@/lib/axios';
import type { Gallery, GalleryInput, GalleryKey, GalleryPreview, GalleryQuery } from './gallery-model';

const response = <T = void>(req: unknown) => req as Promise<ResponseModel<T>>;
const archive = '/admin/material/gallery';
const category = '/admin/material/gallery-category';

function createApi(isCategory: boolean) {
  return {
    queryPage: (query: GalleryQuery) =>
      response<PageResultModel<Gallery>>(isCategory ? getRequest(`${category}/page`, query) : getRequest(`${archive}/page`, query)),
    queryDetail: (id: Id) => response<Gallery>(isCategory ? getRequest(`${category}/${id}`) : getRequest(`${archive}/${id}`)),
    add: (input: GalleryInput, config?: Parameters<typeof postRequest>[2]) =>
      response<Id>(isCategory ? postRequest(category, input, config) : postRequest(archive, input, config)),
    update: (input: GalleryInput & GalleryKey, config?: Parameters<typeof putRequest>[2]) =>
      response(isCategory ? putRequest(category, input, config) : putRequest(archive, input, config)),
    remove: (input: GalleryKey) => response(isCategory ? deleteRequest(category, input) : deleteRequest(archive, input)),
    exportExcel: (query: GalleryQuery) => isCategory ? getDownload(`${category}/exports`, query) : getDownload(`${archive}/exports`, query),
    workbook: ({ id, version }: GalleryKey) =>
      response<GalleryPreview>(
        isCategory ? getRequest(`${category}/${id}/picture/preview`, { version }) : getRequest(`${archive}/${id}/picture/preview`, { version })
      ),
    downloadWorkbook: ({ id, version }: GalleryKey) =>
      isCategory ? getDownload(`${category}/${id}/picture`, { version }) : getDownload(`${archive}/${id}/picture`, { version }),
    upload: (file: File, source?: GalleryKey) => {
      const form = new FormData();
      form.append('file', file);
      if (!source) return response<Id>(isCategory ? postRequest(`${category}/pictures`, form) : postRequest(`${archive}/pictures`, form));
      form.append('version', String(source.version));
      return response<Id>(
        isCategory ? postRequest(`${category}/${source.id}/pictures`, form) : postRequest(`${archive}/${source.id}/pictures`, form)
      );
    },
    discard: (fileId: Id, source?: GalleryKey) => {
      const params = source ? { id: source.id, version: source.version } : undefined;
      return response(
        isCategory
          ? deleteRequest(`${category}/pictures/${fileId}`, undefined, params)
          : deleteRequest(`${archive}/pictures/${fileId}`, undefined, params)
      );
    },
    picture: async ({ id, version }: GalleryKey) => {
      const config = { responseType: 'blob' as const };
      const result = await (isCategory
        ? getRequest(`${category}/${id}/picture`, { version }, config)
        : getRequest(`${archive}/${id}/picture`, { version }, config));
      const blob = result.data as Blob;
      if (!(blob instanceof Blob) || !['image/png', 'image/jpeg'].includes(blob.type)) throw new Error('当前图片不可用');
      return blob;
    },
  };
}
export const galleryCategoryApi = {
  ...createApi(true),
  queryOptions: () => response<SelectOption[]>(getRequest(`${category}/options`)),
};
export const galleryApi = {
  ...createApi(false),
  approve: (row: GalleryKey) => response(postRequest(`${archive}/approve`, row)),
  unapprove: (row: GalleryKey) => response(postRequest(`${archive}/unapprove`, row)),
};
