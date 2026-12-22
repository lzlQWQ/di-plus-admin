import { describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { getPreviewFileType, isImagePreview, normalizePreviewFiles, resolveUploadPreviewUrl, useImagePreviewEscape } from '../file-preview';
import { createAvatarFiles, getAvatarStorageKey } from '/@/views/system/account/components/center/avatar-file';

describe('公共上传预览与头像文件契约', () => {
  it('大图在获取焦点前也可用 Esc 关闭，预览关闭或卸载后释放监听', async () => {
    const scope = effectScope();
    const visible = ref(false);
    const close = vi.fn(() => { visible.value = false; });
    const add = vi.fn();
    const remove = vi.fn();
    vi.stubGlobal('document', { addEventListener: add, removeEventListener: remove });
    vi.stubGlobal('Element', class {});
    try {
      scope.run(() => useImagePreviewEscape(() => visible.value, close));
      expect(add).not.toHaveBeenCalled();
      visible.value = true;
      await nextTick();
      const handle = add.mock.calls[0][1];
      const event = { key: 'Escape', preventDefault: vi.fn(), stopPropagation: vi.fn() };
      handle({ ...event, key: 'Enter' });
      handle({ ...event, defaultPrevented: true });
      handle({ ...event, target: Object.assign(new Element(), { closest: () => true }) });
      expect(close).not.toHaveBeenCalled();
      handle(event);
      expect(event.stopPropagation).toHaveBeenCalledOnce();
      expect(close).toHaveBeenCalledOnce();
      await nextTick();
      expect(remove).toHaveBeenCalledWith('keydown', handle, true);
      visible.value = true;
      await nextTick();
      scope.stop();
      expect(remove).toHaveBeenLastCalledWith('keydown', add.mock.calls[1][1], true);
    } finally {
      scope.stop();
      vi.unstubAllGlobals();
    }
  });

  it('空附件按空列表展示，有附件时保留顺序和原对象', () => {
    expect(normalizePreviewFiles(null)).toEqual([]);
    expect(normalizePreviewFiles(undefined)).toEqual([]);
    const files = [{ fileName: '图标.webp' }, { fileName: '说明.pdf' }];
    expect(normalizePreviewFiles(files)).toBe(files);
    expect(normalizePreviewFiles(files).filter((file) => isImagePreview(getPreviewFileType(file)))).toEqual([files[0]]);
  });
  it('已有头像以图片访问 URL 回显和预览，不向存储键接口请求 URL', async () => {
    const url = 'https://images.example.test/avatar/access?signature=synthetic';
    const [avatar] = createAvatarFiles(url);
    const queryUrl = vi.fn().mockResolvedValue({ data: 'unexpected' });
    expect(avatar).not.toHaveProperty('fileKey');
    expect(isImagePreview(getPreviewFileType(avatar))).toBe(true);
    expect(await resolveUploadPreviewUrl(avatar, queryUrl)).toBe(url);
    expect(queryUrl).not.toHaveBeenCalled();
    expect(getAvatarStorageKey([avatar])).toBeUndefined();
  });

  it('真实上传保留存储键，预览按真实键刷新访问链接', async () => {
    const uploaded = {
      id: '9007199254740993333',
      fileKey: 'private/avatar/new.png',
      fileName: 'new.png',
      fileType: 'png',
      fileUrl: 'https://images.example.test/old',
    };
    const queryUrl = vi.fn().mockResolvedValue({ data: 'https://images.example.test/current' });
    expect(getAvatarStorageKey([uploaded])).toBe(uploaded.fileKey);
    expect(await resolveUploadPreviewUrl(uploaded, queryUrl)).toBe('https://images.example.test/current');
    expect(queryUrl).toHaveBeenCalledTimes(1);
    expect(queryUrl).toHaveBeenCalledWith(uploaded.fileKey);
    expect(isImagePreview(getPreviewFileType(uploaded))).toBe(true);
  });

  it('移除、替换与资料刷新分别保持空值、真实键和 URL 回显边界', async () => {
    expect(getAvatarStorageKey([])).toBe('');
    expect(createAvatarFiles('')).toEqual([]);
    expect(getAvatarStorageKey([{ fileKey: 'private/avatar/replaced.jpg' }])).toBe('private/avatar/replaced.jpg');
    const refreshed = createAvatarFiles('https://images.example.test/refreshed');
    const queryUrl = vi.fn();
    expect(getAvatarStorageKey(refreshed)).toBeUndefined();
    expect(await resolveUploadPreviewUrl(refreshed[0], queryUrl)).toBe('https://images.example.test/refreshed');
    expect(queryUrl).not.toHaveBeenCalled();
  });

  it('历史文件名和 PDF 沿用预览类型，刷新无新链接时保留已知地址', async () => {
    expect(isImagePreview(getPreviewFileType({ fileName: '历史照片.JPG' }))).toBe(true);
    expect(getPreviewFileType({ name: 'document.pdf' })).toBe('pdf');
    expect(getPreviewFileType({ type: 'application/pdf' })).toBe('pdf');
    const file = { fileKey: 'private/document.pdf', fileUrl: 'https://files.example.test/current.pdf' };
    expect(await resolveUploadPreviewUrl(file, vi.fn().mockResolvedValue({ data: '' }))).toBe(file.fileUrl);
  });
  it('WebP扩展名和MIME共用图片判定，并按对象键刷新签发链接', async () => {
    for (const file of [{ fileType: 'webp' }, { fileName: '图标.WEBP' }, { type: 'image/webp' }]) {
      expect(isImagePreview(getPreviewFileType(file))).toBe(true);
    }
    const query = vi.fn().mockResolvedValue({ data: 'https://files.example.test/current.webp' });
    expect(await resolveUploadPreviewUrl({ fileKey: 'private/product/category/icon.webp', fileUrl: 'expired' }, query)).toBe(
      'https://files.example.test/current.webp'
    );
    expect(query).toHaveBeenCalledWith('private/product/category/icon.webp');
  });
});
