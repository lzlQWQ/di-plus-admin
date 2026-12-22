import { watch } from 'vue';

/** 上传组件同时接收已有访问链接和带存储键的上传结果。 */
export interface UploadPreviewFile {
  id?: string;
  uid?: string;
  fileKey?: string;
  fileName?: string;
  fileUrl?: string;
  fileType?: string;
  type?: string;
  name?: string;
  url?: string;
  preview?: string;
}

export function getPreviewFileType(file: UploadPreviewFile): string {
  const mime = (file.type || file.fileType || '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  return (file.fileType || (file.name || file.fileName || '').split('.').pop() || '').toLowerCase();
}

export function isImagePreview(fileType: string): boolean {
  return ['image', 'jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'].includes(fileType);
}

/** 附件可以为空；有值时保留文件顺序和原始对象。 */
export function normalizePreviewFiles(files: UploadPreviewFile[] | null | undefined): UploadPreviewFile[] {
  return files ?? [];
}

export function getPreviewUrl(file: UploadPreviewFile): string {
  return file.url || file.fileUrl || file.preview || '';
}

/** 只有真实存储键才刷新签发链接；URL 回显项直接使用访问链接。 */
export async function resolveUploadPreviewUrl(
  file: UploadPreviewFile,
  queryUrl: (fileKey: string) => Promise<{ data?: string }>,
): Promise<string> {
  if (!file.fileKey) return getPreviewUrl(file);
  const result = await queryUrl(file.fileKey);
  return result.data || getPreviewUrl(file);
}

/** 预览动画期间焦点还在原行或详情面板。预览接管焦点后交由组件自身处理 Esc。 */
export function useImagePreviewEscape(isOpen: () => boolean, close: () => void) {
  watch(isOpen, (open, _, cleanup) => {
    if (!open || typeof document === 'undefined') return;
    function onKeydown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      if (event.target instanceof Element && event.target.closest('.ant-image-preview-wrap')) return;
      event.preventDefault();
      event.stopPropagation();
      close();
    }
    document.addEventListener('keydown', onKeydown, true);
    cleanup(() => document.removeEventListener('keydown', onKeydown, true));
  });
}
