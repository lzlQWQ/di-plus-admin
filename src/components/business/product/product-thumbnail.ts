import { shallowRef, watch } from 'vue';
import { fileApi } from '/@/api/support/file-api';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { getPreviewUrl, type UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

// 同一款色下的不同尺码共享正在进行的请求，结束后不留存私有文件。
const pending = new Map<string, Promise<Blob>>();

export function useProductThumbnail(file: () => UploadPreviewFile | null | undefined, allowed: () => boolean, revision: () => unknown) {
  const preview = shallowRef<UploadPreviewFile>();
  const hint = shallowRef('');
  const retries = shallowRef(0);
  function retry() {
    if (hint.value !== '图片加载失败' || !file()?.fileKey?.startsWith('private/common/') || !allowed()) return;
    hint.value = '图片加载中';
    retries.value++;
  }
  watch([file, allowed, revision, retries], async ([source, canRead], _, cleanup) => {
    preview.value = undefined;
    hint.value = '暂无图片';
    if (!source) return;
    const key = source.fileKey;
    if (!key?.startsWith('private/common/')) {
      if (getPreviewUrl(source)) preview.value = source;
      return;
    }
    if (!canRead) {
      hint.value = '无图片查看权限';
      return;
    }
    const session = captureSession();
    let current = true;
    let url: string | undefined;
    cleanup(() => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    });
    hint.value = '图片加载中';
    const id = JSON.stringify([session.loginStamp, session.generation, revision(), key]);
    const request = pending.get(id) ?? fileApi.imageContent(key).finally(() => pending.delete(id));
    pending.set(id, request);
    try {
      const blob = await request;
      if (!current || !isCurrentSession(session)) return;
      url = URL.createObjectURL(blob);
      // 预览沿用已鉴权的临时资源，不再向静态地址申请签名。
      preview.value = { ...source, fileKey: undefined, fileUrl: url, url };
    } catch (error) {
      if (!current || !isCurrentSession(session)) return;
      const missing = error instanceof Object && 'thumbnailMissing' in error && error.thumbnailMissing === true;
      hint.value = missing ? '原图文件不存在' : '图片加载失败';
    }
  }, { immediate: true });
  function failed() {
    preview.value = undefined;
    hint.value = '图片加载失败';
  }
  return { preview, hint, failed, retry };
}
