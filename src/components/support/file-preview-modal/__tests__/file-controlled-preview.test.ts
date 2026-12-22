vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
import { afterEach, describe, expect, it, vi } from 'vitest';
import Preview from '../index.vue';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
const mocks = vi.hoisted(() => ({ query: vi.fn(), download: vi.fn(), error: vi.fn() }));
vi.mock('/@/api/support/file-api', () => ({ fileApi: { queryUrl: mocks.query, download: mocks.download } }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: mocks.error } }));
const cleanups: (() => void)[] = [];
afterEach(() => { cleanups.splice(0).forEach(fn => fn()); vi.restoreAllMocks(); });
async function mount(reader: () => Promise<Blob>) {
  const root = node('root'); const app = renderer.createApp(Preview, { contentReader: reader });
  app.component('a-modal', container('a-modal')); app.component('a-spin', container('a-spin')); app.component('a-image', container('a-image'));
  const vm = app.mount(root) as unknown as { showPreview(file: unknown): Promise<void>; close(): void };
  cleanups.push(() => app.unmount()); await settle(); return { root, vm, app };
}
describe('受控内容预览', () => {
  it('每次重新读取，切换和关闭释放Blob地址，不调用通用签名或下载', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValueOnce('blob:one').mockReturnValueOnce('blob:two');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const reader = vi.fn()
      .mockResolvedValueOnce(new Blob(['合成PDF'], { type: 'application/pdf' }))
      .mockResolvedValueOnce(new Blob(['合成图片'], { type: 'image/png' }));
    const { root, vm } = await mount(reader);
    await vm.showPreview({ id: '81', fileName: '合成.pdf', fileType: 'pdf' }); await settle();
    expect(all(root).find(n => n.type === 'iframe')!.props.src).toBe('blob:one');
    await vm.showPreview({ id: '82', fileName: '身份证人像面1' }); await settle();
    expect(revoke).toHaveBeenCalledWith('blob:one');
    expect(all(root).some(n => n.type === 'record-panel')).toBe(false);
    expect(all(root).find(n => n.type === 'a-image')!.props).toMatchObject({ src: 'blob:two', preview: { visible: true } });
    vm.close(); await settle(); expect(revoke).toHaveBeenCalledWith('blob:two');
    expect(create).toHaveBeenCalledTimes(2); expect(reader).toHaveBeenCalledTimes(2);
    expect(mocks.query).not.toHaveBeenCalled(); expect(mocks.download).not.toHaveBeenCalled();
  });
  it('关闭后的迟到响应不创建地址，卸载会释放已展示内容', async () => {
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:owned');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    let resolve!: (blob: Blob) => void;
    const reader = vi.fn().mockImplementationOnce(() => new Promise(r => { resolve = r; })).mockResolvedValue(new Blob(['x']));
    const { vm, app } = await mount(reader);
    const pending = vm.showPreview({ id: '81', fileType: 'png' }); vm.close(); resolve(new Blob(['x'])); await pending;
    expect(create).not.toHaveBeenCalled();
    await vm.showPreview({ id: '82', fileType: 'pdf' }); app.unmount(); cleanups.pop();
    expect(revoke).toHaveBeenCalledWith('blob:owned');
  });
});
