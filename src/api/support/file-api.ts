/* * 文件上传 * * @author lzl
 * @date 2026-08-19
 */ import { getRequest, getDownload, request } from '/@/lib/axios';
export const fileApi = {
  // 文件上传 @author lzl

  uploadUrl: '/admin/support/file/upload',
  // 业务主键按字符串传递，与存储子目录独立。
  upload: (param: FormData, folder: number, subFolder?: string, businessId?: string) => {
    return request({
      url: '/admin/support/file/upload',
      method: 'post',
      data: param,
      params: { folder, subFolder: subFolder || undefined, businessId: businessId || undefined },
    });
  },
  /**   * 分页查询  @author lzl
   */ queryPage: (param: object) => {
    return getRequest('/admin/support/file/page', param);
  },
  /**   * 获取文件URL：根据fileKey @author lzl
   */ queryUrl: (fileKey: string) => {
    return getRequest(`/admin/support/file/url/${fileKey}`);
  },
  /**   * 下载文件流（根据fileKey） @author lzl
   */ download: (fileKey: string) => {
    return getDownload(`/admin/support/file/${fileKey}/content`);
  },
  /** 带目录的通用私有图片经鉴权读取，不把凭据拼进图片链接。 */
  imageContent: async (fileKey: string): Promise<Blob> => {
    if (!fileKey.startsWith('private/common/') || fileKey.split('/').some((part) => !part || part === '.' || part === '..'))
      throw new Error('图片路径无效');
    const path = fileKey.split('/').map(encodeURIComponent).join('/');
    const { data } = await getRequest('/admin/support/file/content/' + path, undefined, { responseType: 'blob', privateThumbnail: true });
    if (!(data instanceof Blob) || !data.size || data.type.includes('json')) throw new Error('图片不可用');
    return data;
  },
};

/** 将持久文件标识或管理端内容路径换成访问链接。 */
export async function resolveFileUrl(reference?: string): Promise<string | undefined> {
  if (!reference) return undefined;
  if (/^https?:\/\//i.test(reference)) return reference;
  const contentPath = reference.match(/^\/admin\/support\/file\/(.+)\/content$/);
  const fileKey = contentPath ? decodeURIComponent(contentPath[1]) : reference;
  const result = await fileApi.queryUrl(fileKey.split('/').map(encodeURIComponent).join('/'));
  return result.data;
}
