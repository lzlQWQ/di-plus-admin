import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';

/** 本人资料返回头像访问链接，不包含附件存储键。 */
export function createAvatarFiles(avatarUrl?: string): UploadPreviewFile[] {
  return avatarUrl ? [{ id: 'avatar', fileName: '头像', fileUrl: avatarUrl, type: 'image/*' }] : [];
}

/** 清空传空串；新上传沿用服务端真实存储键，回显项不参与保存。 */
export function getAvatarStorageKey(files: UploadPreviewFile[]): string | undefined {
  return files.length ? files[0].fileKey : '';
}
