import { effectScope, nextTick, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useProductThumbnail } from '../../product-thumbnail';
import { settle } from '/@/test-utils/renderer';

const imageContent = vi.hoisted(() => vi.fn());
vi.mock('/@/api/support/file-api', () => ({ fileApi: { imageContent } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({ loginStamp: 'session', generation: 1 }), isCurrentSession: () => true }));

const file = { id: '130', fileKey: 'private/common/di-plus-demo/1.png', fileUrl: 'https://invalid.example/image.png' };

describe('款色图受控读取', () => {
  afterEach(() => {
    imageContent.mockReset();
    vi.restoreAllMocks();
  });
  it('缩略图连接失败不自动重发，手动重试一次且重查权限', async () => {
    const scope = effectScope();
    const allowed = ref(true);
    imageContent.mockRejectedValue(new Error('network'));
    const photo = scope.run(() => useProductThumbnail(() => file, () => allowed.value, () => 1))!;
    await settle();
    expect(imageContent).toHaveBeenCalledTimes(1);
    expect(photo.hint.value).toBe('图片加载失败');
    photo.retry();
    photo.retry();
    expect(photo.hint.value).toBe('图片加载中');
    await settle();
    expect(imageContent).toHaveBeenCalledTimes(2);
    expect(photo.preview.value).toBeUndefined();
    allowed.value = false;
    photo.retry();
    await settle();
    expect(photo.hint.value).toBe('无图片查看权限');
    expect(imageContent).toHaveBeenCalledTimes(2);
    scope.stop();
  });
  it('缺少原件时保留占位提示，不回退到私有文件的旧链接', async () => {
    imageContent.mockRejectedValueOnce({ thumbnailMissing: true });
    const source = ref<typeof file>();
    const scope = effectScope();
    const photo = scope.run(() => useProductThumbnail(() => source.value, () => true, () => 1))!;
    expect(photo.hint.value).toBe('暂无图片');
    source.value = file;
    await settle();
    expect(photo.preview.value).toBeUndefined();
    expect(photo.hint.value).toBe('原图文件不存在');
    scope.stop();
  });
  it('同款多尺码只读一次，预览不再请求静态地址，权限变更释放临时资源', async () => {
    imageContent.mockResolvedValue(new Blob(['image']));
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const allowed = ref(true);
    const scope = effectScope();
    const photos = scope.run(() => [1, 2, 3].map(() => useProductThumbnail(() => file, () => allowed.value, () => 1)))!;
    await settle();
    expect(imageContent).toHaveBeenCalledTimes(1);
    for (const photo of photos) {
      expect(photo.preview.value?.url).toMatch(/^blob:/);
      expect(photo.preview.value?.fileKey).toBeUndefined();
    }
    allowed.value = false;
    await nextTick();
    expect(revoke).toHaveBeenCalledTimes(3);
    expect(photos[0].preview.value).toBeUndefined();
    expect(photos[0].hint.value).toBe('无图片查看权限');
    scope.stop();
  });
  it('切换款号后丢弃迟到的响应，图片损坏显示占位', async () => {
    let resolve!: (value: Blob) => void;
    imageContent.mockReturnValueOnce(new Promise<Blob>((ok) => { resolve = ok; }));
    const source = ref(file);
    const scope = effectScope();
    const photo = scope.run(() => useProductThumbnail(() => source.value, () => true, () => 1))!;
    source.value = { id: '131', fileKey: '', fileUrl: 'local.png' };
    await nextTick();
    resolve(new Blob(['old']));
    await settle();
    expect(photo.preview.value?.fileUrl).toBe('local.png');
    photo.failed();
    expect(photo.preview.value).toBeUndefined();
    expect(photo.hint.value).toBe('图片加载失败');
    scope.stop();
  });
});
