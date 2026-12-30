import { readFileSync } from 'node:fs';
import { compileScript, parse } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import { createRenderer, defineComponent, h, nextTick, reactive } from 'vue';
import ts from 'typescript';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const imageContent = vi.hoisted(() => vi.fn());
vi.mock('/@/api/support/file-api', () => ({ fileApi: { imageContent } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({ loginStamp: 'test', generation: 1 }), isCurrentSession: () => true }));
import { useProductThumbnail } from '/@/components/business/product/product-thumbnail';

const state = reactive({ uploadAllowed: false, readAllowed: false, permissionVersion: 1 });
const upload = vi.fn();
const queryUrl = vi.fn();
const download = vi.fn();
const loading = { show: vi.fn(), hide: vi.fn() };

// 编译真实组件并在内存中渲染，不依赖浏览器和额外的测试配置。
const descriptor = parse(readFileSync(new URL('../index.vue', import.meta.url), 'utf8')).descriptor;
const compiled = compileScript(descriptor, { id: 'upload-permissions', inlineTemplate: true });
const code = ts.transpileModule(compiled.content, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const modules: Record<string, unknown> = {
  vue: Vue,
  '/@/components/business/product/product-thumbnail': { useProductThumbnail },
  '/@/lib/session-response': { captureSession: () => ({}), isCurrentSession: () => true },
  '/@/components/framework/record-panel/index.vue': { default: defineComponent({
    inheritAttrs: false,
    setup: (_props, { attrs, slots }) => () => h('modal', attrs, slots.default?.()),
  }) },
  '/@/components/support/file-preview-modal/index.vue': { default: defineComponent({ setup: () => () => null }) },
  'ant-design-vue': { Modal: { error: vi.fn() } },
  '/@/api/support/file-api': { fileApi: { upload, queryUrl, download } },
  '/@/store/modules/system/user': { useUserStore: () => ({ getToken: '测试会话', get loginStamp() { return 'test'; },
    get permissionVersion() { return state.permissionVersion; },
    hasPermission: (permission: string) => permission === 'support:file:query' ? state.readAllowed : state.uploadAllowed }) },
  '/@/components/framework/loading': { Loading: loading },
  '/@/constants/support/file-const': { FILE_FOLDER_TYPE_ENUM: { COMMON: { value: 1 } } },
  '/@/lib/error-reporter': { errorReporter: { captureError: vi.fn() } },
  './file-preview': {
    getPreviewFileType: () => 'png',
    getPreviewUrl: (file: { fileUrl: string }) => file.fileUrl,
    isImagePreview: () => true,
    resolveUploadPreviewUrl: async (...args: unknown[]) => { queryUrl(...args); return 'https://files.example.test/current.png'; },
  },
};
const exports: { default?: Vue.Component } = {};
new Function('require', 'exports', code)((name: string) => {
  if (!(name in modules)) throw new Error(`测试未配置依赖：${name}`);
  return modules[name];
}, exports);
const FileUpload = exports.default!;

interface TestNode {
  type: string;
  text: string;
  props: Record<string, any>;
  children: TestNode[];
  parent: TestNode | null;
}
const node = (type: string, text = ''): TestNode => ({ type, text, props: {}, children: [], parent: null });
const renderer = createRenderer<TestNode, TestNode>({
  createElement: type => node(type),
  createText: text => node('text', text),
  createComment: text => node('comment', text),
  setText: (target, text) => { target.text = text; },
  setElementText: (target, text) => { target.text = text; target.children = []; },
  patchProp: (target, key, _old, value) => { target.props[key] = value; },
  parentNode: target => target.parent,
  nextSibling: target => target.parent?.children[target.parent.children.indexOf(target) + 1] || null,
  insert(target, parent, anchor = null) {
    if (target.parent) target.parent.children.splice(target.parent.children.indexOf(target), 1);
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, target);
    target.parent = parent;
  },
  remove(target) {
    target.parent?.children.splice(target.parent.children.indexOf(target), 1);
    target.parent = null;
  },
});
function find(root: TestNode, type: string): TestNode | undefined {
  return root.type === type ? root : root.children.map(child => find(child, type)).find(Boolean);
}
function mount(props: Record<string, unknown> = {}) {
  const root = node('root');
  const changes = vi.fn();
  const app = renderer.createApp({ render: () => h(FileUpload, { listType: 'text', ...props, onChange: changes }) });
  app.component('a-upload', defineComponent({
    inheritAttrs: false,
    props: ['beforeUpload', 'customRequest', 'fileList', 'disabled', 'showUploadList'],
    setup: (props, { attrs, slots }) => () => h('upload', { ...attrs, ...props }, slots.default?.()),
  }));
  app.component('a-button', defineComponent({ setup: (_props, { slots }) => () => h('button', {}, slots.default?.()) }));
  app.component('upload-outlined', { render: () => null });
  app.component('PlusOutlined', { render: () => null });
  app.mount(root);
  return { root, changes, uploader: () => find(root, 'upload')!, unmount: () => app.unmount() };
}
beforeEach(() => {
  vi.clearAllMocks();
  imageContent.mockReset();
  state.readAllowed = false;
  state.permissionVersion = 1;
  state.uploadAllowed = false;
  upload.mockResolvedValue({ data: { id: '123', fileKey: 'test/new.png', fileName: 'new.png', fileUrl: 'https://files.example.test/new.png' } });
});

describe('普通上传权限与自定义文件选择', () => {
  it('显式业务结果回显加入有ID附件，大小上限拒绝且旧handler不自动入列表', async () => {
    const file = new File(['合成附件'], '合成.pdf', { type: 'application/pdf' });
    const result = { id: '9007199254740993', fileName: file.name, fileType: 'pdf' };
    const handler = vi.fn().mockResolvedValue(result);
    const view = mount({ uploadHandler: handler, appendUploadResult: true, accept: '.pdf', maxSize: 10 });
    expect(view.uploader().props.beforeUpload({ name: '合成.pdf', size: 10 * 1024 * 1024 }, [file])).toBe(false);
    await view.uploader().props.customRequest({ file }); await nextTick();
    expect(view.changes).toHaveBeenCalledWith([expect.objectContaining(result)]);
    view.unmount();
    const legacy = mount({ uploadHandler: handler });
    await legacy.uploader().props.customRequest({ file });
    expect(legacy.changes).not.toHaveBeenCalled(); legacy.unmount();
  });
  it('单图替换走文件管理，连续上传不积累附件，完成后解除保存锁', async () => {
    state.uploadAllowed = true;
    const onUploaded = vi.fn();
    const onPending = vi.fn();
    const view = mount({ singleSlot: true, maxUploadSize: 1, onUploaded, onPending });
    const file = new File(['图片'], 'test.png');
    await view.uploader().props.customRequest({ file });
    await view.uploader().props.customRequest({ file });
    expect(upload).toHaveBeenCalledTimes(2);
    expect(onUploaded).toHaveBeenCalledWith(expect.objectContaining({ id: '123' }));
    expect(onPending.mock.calls).toEqual([[true], [false], [true], [false]]);
    expect(view.uploader().props.fileList).toEqual([]);
    view.unmount();
  });
  it('没有文件上传权限时隐藏上传按钮，两个上传入口都不发送请求', async () => {
    const view = mount();
    const error = vi.fn();
    expect(find(view.root, 'button')).toBeUndefined();
    const file = new File(['测试图片'], 'test.png', { type: 'image/png' });
    expect(view.uploader().props.beforeUpload(file, [file])).toBe(false);
    await view.uploader().props.customRequest({ file, onError: error });
    expect(upload).not.toHaveBeenCalled();
    expect(loading.show).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith(expect.objectContaining({ message: '没有文件上传权限' }));
    view.unmount();
  });

  it('获得权限后显示按钮，保留文件上传参数和列表更新', async () => {
    const view = mount({ folder: 5, subFolder: 'demo', businessId: '999' });
    state.uploadAllowed = true;
    await nextTick();
    expect(find(view.root, 'button')).toBeDefined();
    const file = new File(['测试图片'], 'test.png', { type: 'image/png' });
    expect(view.uploader().props.beforeUpload(file, [file])).toBe(true);
    await view.uploader().props.customRequest({ file });
    expect(upload).toHaveBeenCalledWith(expect.any(FormData), 5, 'demo', '999');
    expect(view.changes).toHaveBeenCalledWith([expect.objectContaining({ fileKey: 'test/new.png' })]);
    view.unmount();
  });

  it('权限收回后即时隐藏按钮并阻止已选文件发送', async () => {
    state.uploadAllowed = true;
    const view = mount();
    const file = new File(['测试图片'], 'test.png');
    expect(view.uploader().props.beforeUpload(file, [file])).toBe(true);
    state.uploadAllowed = false;
    await nextTick();
    expect(find(view.root, 'button')).toBeUndefined();
    await view.uploader().props.customRequest({ file });
    expect(upload).not.toHaveBeenCalled();
    view.unmount();
  });

  it('自定义文件选择不要求普通上传权限，继续执行类型、数量和大小检查', async () => {
    const handler = vi.fn();
    const success = vi.fn();
    const view = mount({ uploadHandler: handler, accept: '.xlsx', maxUploadSize: 1, maxSize: 10 });
    const file = new File(['测试表格'], 'test.xlsx');
    expect(find(view.root, 'button')).toBeDefined();
    expect(view.uploader().props.beforeUpload(file, [file])).toBe(true);
    expect(view.uploader().props.beforeUpload(new File([''], 'test.png'), [file])).toBe(false);
    expect(view.uploader().props.beforeUpload(file, [file, file])).toBe(false);
    expect(view.uploader().props.beforeUpload({ name: 'test.xlsx', size: 11 * 1024 * 1024 }, [file])).toBe(false);
    await view.uploader().props.customRequest({ file, onSuccess: success });
    expect(handler).toHaveBeenCalledWith(file);
    expect(success).toHaveBeenCalledWith({});
    expect(upload).not.toHaveBeenCalled();
    view.unmount();
  });

  it('没有上传权限时仍展示已有附件，预览和移除沿用业务disabled规则', async () => {
    const file = { id: 'old', fileName: 'old.png', fileUrl: 'https://files.example.test/old.png' };
    const view = mount({ defaultFileList: [file] });
    expect(view.uploader().props.fileList).toEqual([expect.objectContaining({ id: 'old' })]);
    expect(view.uploader().props.disabled).toBe(false);
    expect(view.uploader().props.showUploadList).toEqual({ showRemoveIcon: true });
    await view.uploader().props.onPreview(file);
    await nextTick();
    expect(find(view.root, 'modal')!.props.open).toBe(true);
    view.uploader().props.onChange({ file: { ...file, status: 'removed' } });
    expect(view.changes).toHaveBeenCalledWith([]);
    view.unmount();
    const readonlyView = mount({ disabled: true, defaultFileList: [file] });
    expect(readonlyView.uploader().props.disabled).toBe(true);
    expect(readonlyView.uploader().props.showUploadList).toEqual({ showRemoveIcon: false });
    readonlyView.unmount();
  });
});

const privateImage = (id = 'one') => ({
  id, fileName: id + '.png', fileKey: 'private/common/' + id + '.png',
  fileUrl: 'https://media.example.invalid/signed.png', preview: 'https://media.example.invalid/pre.png',
  thumbUrl: 'https://media.example.invalid/thumb.png',
});
const picture = () => new Blob(['demo'], { type: 'image/png' });
async function settled() {
  await nextTick();
  await new Promise<void>(done => setTimeout(done, 0));
  await nextTick();
}

describe('普通私有图片卡片', () => {
  it('默认卡片无读取权时不暴露备用地址，授权后只用本地预览，收权后关闭并释放', async () => {
    imageContent.mockResolvedValue(picture());
    const source = privateImage();
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    const view = mount({ listType: undefined, disabled: true, defaultFileList: [source] });
    try {
      await settled();
      const denied = view.uploader().props.fileList[0];
      expect(JSON.stringify(denied)).not.toContain('media.example.invalid');
      expect(denied.url).toBeUndefined();
      expect(denied.thumbUrl).toBeUndefined();
      expect(imageContent).not.toHaveBeenCalled();
      await view.uploader().props.onPreview(denied);
      expect(find(view.root, 'modal')).toBeUndefined();
      state.readAllowed = true;
      await settled();
      const shown = view.uploader().props.fileList[0];
      expect(shown.url).toMatch(/^blob:/);
      expect(shown.thumbUrl).toBe(shown.url);
      expect(JSON.stringify(shown)).not.toContain('media.example.invalid');
      expect(imageContent).toHaveBeenCalledWith(source.fileKey);
      await view.uploader().props.onPreview(shown);
      await nextTick();
      expect(find(view.root, 'img')?.props.src).toBe(shown.url);
      expect(imageContent).toHaveBeenCalledTimes(1);
      expect(source.fileUrl).toContain('media.example.invalid');
      state.readAllowed = false;
      await nextTick();
      expect(find(view.root, 'modal')).toBeUndefined();
      expect(revoke).toHaveBeenCalledWith(shown.url);
      await view.uploader().props.onPreview(shown);
      expect(find(view.root, 'modal')).toBeUndefined();
      expect(queryUrl).not.toHaveBeenCalled();
      expect(download).not.toHaveBeenCalled();
      expect(view.changes).not.toHaveBeenCalled();
    } finally { view.unmount(); revoke.mockRestore(); }
  });

  it('同键主图和两张上传卡共享一次在途读取，权限版本改变后旧预览失效', async () => {
    state.readAllowed = true;
    const source = privateImage();
    let finish!: (blob: Blob) => void;
    imageContent.mockImplementationOnce(() => new Promise<Blob>(resolve => { finish = resolve; })).mockResolvedValue(picture());
    const scope = Vue.effectScope();
    const photo = scope.run(() => useProductThumbnail(() => source, () => state.readAllowed, () => 'test/' + state.permissionVersion))!;
    const view = mount({ listType: 'picture-card', defaultFileList: [source, { ...source, id: 'two' }] });
    try {
      await nextTick();
      expect(imageContent).toHaveBeenCalledTimes(1);
      finish(picture());
      await settled();
      const [first, second] = view.uploader().props.fileList;
      expect(first.url).toMatch(/^blob:/);
      expect(first.url).toBe(second.url);
      expect(photo.preview.value?.url).toMatch(/^blob:/);
      await view.uploader().props.onPreview(first);
      await nextTick();
      expect(find(view.root, 'img')?.props.src).toBe(first.url);
      state.permissionVersion++;
      await settled();
      expect(imageContent).toHaveBeenCalledTimes(2);
      expect(find(view.root, 'modal')).toBeUndefined();
      const updated = view.uploader().props.fileList[0];
      expect(updated.url).toMatch(/^blob:/);
      expect(updated.url).not.toBe(first.url);
      await view.uploader().props.onPreview(first);
      await nextTick();
      expect(find(view.root, 'modal')).toBeUndefined();
      expect(queryUrl).not.toHaveBeenCalled();
    } finally { view.unmount(); scope.stop(); }
  });

  it('更换记录后丢弃迟到响应，旧卡片的事件也不能打开新记录或重新签发', async () => {
    state.readAllowed = true;
    let finish!: (blob: Blob) => void;
    imageContent.mockImplementationOnce(() => new Promise<Blob>(resolve => { finish = resolve; })).mockResolvedValue(picture());
    const props = reactive({ listType: 'picture-card', defaultFileList: [privateImage()] });
    const create = vi.spyOn(URL, 'createObjectURL');
    const view = mount(props);
    try {
      await nextTick();
      const old = view.uploader().props.fileList[0];
      expect(old.url).toBeUndefined();
      props.defaultFileList = [privateImage('two')];
      await settled();
      const current = view.uploader().props.fileList[0];
      expect(current.url).toMatch(/^blob:/);
      finish(picture());
      await settled();
      expect(create).toHaveBeenCalledTimes(1);
      expect(view.uploader().props.fileList[0].url).toBe(current.url);
      await view.uploader().props.onPreview(old);
      props.listType = 'text';
      await nextTick();
      await view.uploader().props.onPreview(current);
      await nextTick();
      expect(find(view.root, 'modal')).toBeUndefined();
      expect(queryUrl).not.toHaveBeenCalled();
    } finally { view.unmount(); create.mockRestore(); }
  });

  it('读取失败只能主动重试一次，文件缺失时不重复请求或退回签名链接', async () => {
    state.readAllowed = true;
    imageContent.mockRejectedValueOnce(new Error('读取失败')).mockRejectedValueOnce({ thumbnailMissing: true });
    const view = mount({ listType: 'picture-card', disabled: true, defaultFileList: [privateImage()] });
    try {
      await settled();
      expect(imageContent).toHaveBeenCalledTimes(1);
      expect(find(view.root, 'span')?.text).toContain('图片加载失败');
      const retry = find(view.root, 'button')!.props.onClick;
      retry(); retry();
      await settled();
      expect(imageContent).toHaveBeenCalledTimes(2);
      expect(find(view.root, 'span')?.text).toContain('原图文件不存在');
      expect(find(view.root, 'button')).toBeUndefined();
      const failed = view.uploader().props.fileList[0];
      expect(JSON.stringify(failed)).not.toContain('media.example.invalid');
      await view.uploader().props.onPreview(failed);
      expect(queryUrl).not.toHaveBeenCalled();
      expect(find(view.root, 'modal')).toBeUndefined();
    } finally { view.unmount(); }
  });

  it('上传保留原始数据，列表只给本地预览，移除时关闭弹窗并释放地址', async () => {
    state.readAllowed = true;
    state.uploadAllowed = true;
    imageContent.mockResolvedValue(picture());
    const source = privateImage();
    upload.mockResolvedValueOnce({ data: { ...source } });
    const view = mount({ listType: 'picture-card' });
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    try {
      await view.uploader().props.customRequest({ file: new File(['demo'], 'one.png') });
      await settled();
      expect(view.changes).toHaveBeenCalledWith([expect.objectContaining(source)]);
      const shown = view.uploader().props.fileList[0];
      expect(shown.url).toMatch(/^blob:/);
      expect(JSON.stringify(shown)).not.toContain('media.example.invalid');
      await view.uploader().props.onPreview(shown);
      await nextTick();
      expect(find(view.root, 'img')?.props.src).toBe(shown.url);
      view.uploader().props.onChange({ file: { ...shown, status: 'removed' } });
      await nextTick();
      expect(view.changes).toHaveBeenLastCalledWith([]);
      expect(find(view.root, 'modal')).toBeUndefined();
      expect(revoke).toHaveBeenCalledWith(shown.url);
      expect(queryUrl).not.toHaveBeenCalled();
      expect(imageContent).toHaveBeenCalledTimes(1);
    } finally { view.unmount(); revoke.mockRestore(); }
  });
});
