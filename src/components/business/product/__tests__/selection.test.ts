import { afterEach, describe, expect, it, vi } from 'vitest';
import ProductPhoto from '../product-photo.vue';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';

const imageContent = vi.hoisted(() => vi.fn());
vi.mock('/@/api/support/file-api', () => ({ fileApi: { imageContent } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: vi.fn(), isCurrentSession: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: (code: string) => code === 'support:file:upload' }) }));
vi.mock('/@/components/support/file-preview/index.vue', () => ({ default: 'preview' }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: 'upload' }));
vi.mock('@ant-design/icons-vue', () => ({ PictureOutlined: 'picture', CloseOutlined: 'close' }));

const cleanups: (() => void)[] = [];
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));

async function mount(data: { editable?: boolean; file?: UploadPreviewFile }) {
  const root = node('root');
  const app = renderer.createApp(ProductPhoto, data);
  app.component('a-button', container('button'));
  app.component('a-spin', container('spin'));
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  return {
    find: (type: string) => all(root).find((n) => n.type === type),
    expectGuard(stopped: boolean) {
      const photo = all(root).find((n) => n.props.class === 'product-photo')!;
      for (const event of ['onClick', 'onDblclick']) {
        const stopPropagation = vi.fn();
        photo.props[event]?.({ stopPropagation });
        expect(stopPropagation).toHaveBeenCalledTimes(stopped ? 1 : 0);
      }
    },
  };
}

describe('档案图片与表格行操作', () => {
  it('空图占位把单击和双击交给行处理，不增加无效的键盘焦点', async () => {
    const { find, expectGuard } = await mount({});
    expect(find('picture')?.props['aria-label']).toBe('暂无图片');
    expect(find('picture')?.props.tabindex).toBeUndefined();
    expectGuard(false);
  });

  it('隐藏的私有原图不请求也不拦截行操作', async () => {
    const { find, expectGuard } = await mount({ file: { fileKey: 'private/common/demo.png' } });
    expect(find('picture')?.props['aria-label']).toBe('无图片查看权限');
    expect(imageContent).not.toHaveBeenCalled();
    expectGuard(false);
  });

  it('正常预览独立于表格行，失效后回到无图占位', async () => {
    const { find, expectGuard } = await mount({ file: { fileUrl: 'blob:demo', fileType: 'png' } });
    expectGuard(true);
    find('preview')!.props.onErrorCapture();
    await settle();
    expect(find('picture')?.props['aria-label']).toBe('图片加载失败');
    expectGuard(false);
  });

  it('上传、移除图片不触发业务行', async () => {
    const empty = await mount({ editable: true });
    expect(empty.find('upload')).toBeDefined();
    empty.expectGuard(true);
    const filled = await mount({ editable: true, file: { fileUrl: 'blob:demo', fileType: 'png' } });
    expect(filled.find('button')).toBeDefined();
    filled.expectGuard(true);
  });
});