import { defineComponent, h, reactive } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Preview from '../index.vue';
import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';

const mocks = vi.hoisted(() => ({ query: vi.fn(), download: vi.fn(), error: vi.fn() }));
// 内存节点没有浏览器 style，跳过只处理显示样式的指令。
vi.mock('vue', async (load) => ({ ...(await load<typeof import('vue')>()), vShow: {} }));
vi.mock('/@/api/support/file-api', () => ({ fileApi: { queryUrl: mocks.query, download: mocks.download } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: mocks.error } }));
vi.mock('/@/components/support/file-preview-modal/index.vue', () => ({ default: { render: () => null } }));
vi.mock('@ant-design/icons-vue', () => ({ PictureOutlined: () => null, EyeOutlined: () => null }));

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((fn) => fn());
});

async function mount(fileList: UploadPreviewFile[]) {
  const root = node('root');
  const app = renderer.createApp(Preview, { fileList, type: 'image' });
  app.component('a-image-preview-group', container('group'));
  app.component('a-image', defineComponent({
    inheritAttrs: false,
    setup: (_, { attrs, slots }) => () => h('image', attrs, slots.previewMask?.()),
  }));
  app.mount(root);
  cleanups.push(() => app.unmount());
  await settle();
  return {
    images: () => all(root).filter((n) => n.type === 'image'),
    triggers: () => all(root).filter((n) => n.props.class === 'preview-icon'),
    placeholder: () => all(root).find((n) => n.props.class === 'missing-image'),
    preview: () => all(root).find((n) => n.type === 'group')!.props.preview,
  };
}

describe('公共图片缺失与受控重试', () => {
  it('预览使用具名原生按钮，双击只申请一次，事件不传给表格行', async () => {
    const { triggers, preview } = await mount([
      { fileType: 'png', fileName: '色图', fileKey: 'private/common/example.png', fileUrl: 'blob:previous' },
      { fileType: 'jpg', fileUrl: 'blob:other' },
    ]);
    const button = triggers()[0];
    expect(button.type).toBe('button');
    expect(button.props).toMatchObject({ type: 'button', 'aria-label': '放大预览色图' });
    expect(triggers()[1].props['aria-label']).toBe('放大预览图片 2');
    mocks.query.mockResolvedValueOnce({ data: 'blob:fresh' });
    const stopPropagation = vi.fn();
    const pending = button.props.onClick({ detail: 1, stopPropagation });
    button.props.onClick({ detail: 2, stopPropagation });
    button.props.onDblclick({ stopPropagation });
    await pending;
    await settle();
    expect(stopPropagation).toHaveBeenCalledTimes(3);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(preview()).toMatchObject({ visible: true, current: 0 });
  });

  it('失效的临时图片退出预览，不尝试换地址或下载，下一张仍能打开', async () => {
    const source = { fileType: 'png', fileUrl: 'blob:failed' };
    const { images, placeholder, preview } = await mount([source, { fileType: 'jpg', fileUrl: 'blob:valid' }]);
    images()[0].props.onError();
    await settle();
    expect(placeholder()?.props).toMatchObject({ disabled: true, title: '图片不可用' });
    expect(images().map((image) => image.props.src)).toEqual(['blob:valid']);
    await images()[0].props.onClick();
    await settle();
    expect(preview()).toMatchObject({ visible: true, current: 0 });
    expect(source.fileUrl).toBe('blob:failed');
    expect(mocks.query).not.toHaveBeenCalled();
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('仅手动重试才续签，拒绝和空结果都不使用旧地址，成功后恢复原顺序', async () => {
    const source = { fileType: 'png', fileKey: 'private/common/example.png', fileUrl: 'blob:expired' };
    const { images, placeholder, preview } = await mount([source, { fileType: 'jpg', fileUrl: 'blob:other' }]);
    images()[0].props.onError();
    await settle();
    expect(mocks.query).not.toHaveBeenCalled();
    mocks.query.mockRejectedValueOnce(new Error('无权查看')).mockResolvedValueOnce({ data: '' }).mockResolvedValueOnce({ data: 'blob:updated' });
    for (let attempt = 0; attempt < 2; attempt++) {
      await placeholder()!.props.onClick();
      await settle();
      expect(images().map((image) => image.props.src)).toEqual(['blob:other']);
      expect(preview().visible).toBe(false);
    }
    await placeholder()!.props.onClick();
    await settle();
    expect(mocks.query).toHaveBeenCalledTimes(3);
    expect(mocks.query).toHaveBeenCalledWith(source.fileKey);
    expect(images().map((image) => image.props.src)).toEqual(['blob:updated', 'blob:other']);
    expect(preview()).toMatchObject({ visible: true, current: 0 });
    expect(mocks.download).not.toHaveBeenCalled();
  });

  it('同一行更换附件后丢弃旧签名的迟到响应', async () => {
    const source = reactive({ fileType: 'png', fileKey: 'private/common/example.png', fileUrl: 'blob:old' });
    const { images, preview } = await mount([source]);
    let resolve!: (result: { data: string }) => void;
    mocks.query.mockReturnValueOnce(new Promise((accept) => (resolve = accept)));
    const pending = images()[0].props.onClick();
    source.fileKey = 'private/common/new.png';
    source.fileUrl = 'blob:new';
    resolve({ data: 'blob:expired' });
    await pending;
    await settle();
    expect(images()[0].props.src).toBe('blob:new');
    expect(preview().visible).toBe(false);
  });
});
