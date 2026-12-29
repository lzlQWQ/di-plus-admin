import { postRequest } from '/@/lib/axios';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';

interface PreviewInput { id: Id; version: number; target?: string }
type Preview = Promise<ResponseModel<number>>;
export const dispatchApi = {
  itemSend: (input: PreviewInput) => postRequest('/admin/product/item/dispatch-preview', input) as unknown as Preview,
  brandSync: (input: PreviewInput) => postRequest('/admin/product/brand/sync-preview', input) as unknown as Preview,
  categorySync: (input: PreviewInput) => postRequest('/admin/product/category/sync-preview', input) as unknown as Preview,
  categorySend: (input: PreviewInput) => postRequest('/admin/product/category/dispatch-preview', input) as unknown as Preview,
  colorSync: (input: PreviewInput) => postRequest('/admin/product/color/sync-preview', input) as unknown as Preview,
  colorSend: (input: PreviewInput) => postRequest('/admin/product/color/dispatch-preview', input) as unknown as Preview,
  colorcategorySend: (input: PreviewInput) => postRequest('/admin/product/color-category/dispatch-preview', input) as unknown as Preview,
  sizegroupSend: (input: PreviewInput) => postRequest('/admin/product/size-group/dispatch-preview', input) as unknown as Preview,
  sizeSend: (input: PreviewInput) => postRequest('/admin/product/size/dispatch-preview', input) as unknown as Preview,
};
