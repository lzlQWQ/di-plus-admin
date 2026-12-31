import { beforeEach, describe, expect, it, vi } from 'vitest';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc';
import * as vue from 'vue';
import { reactive } from 'vue';
import { PAGE_SIZE } from '/@/constants/common-const';
import { archive, availableLibraries, features, readImage, similarity } from '/@/api/business/product/image-search/image-search-model';
import Search from '../list.vue';

const mocks = vi.hoisted(() => ({
  candidates: vi.fn(), content: vi.fn(), push: vi.fn(), decode: vi.fn(), store: vi.fn(),
}));
vi.mock('/@/api/business/product/image-search/image-search-api', () => ({ imageSearchApi: mocks }));
vi.mock('/@/api/business/product/image-search/image-search-model', async (original) => ({
  ...await original<typeof import('/@/api/business/product/image-search/image-search-model')>(),
  readImage: mocks.decode,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: mocks.store }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: 'photo' }));
vi.mock('@ant-design/icons-vue', () => ({ FileImageOutlined: 'picture-icon' }));
vi.mock('/@/components/business/design/modules', () => ({ modules: { productItem: { path: '/business/product/item/list' } } }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }));

const user = reactive({
  loginStamp: 'session', permissionVersion: '1', permissionsReady: true,
  hasPermission: (permission: string) => !!permission,
  canViewField: (resource: string, key: string) => !!resource && !!key,
});
const sample = (color: number) => features(new Uint8ClampedArray(4096).fill(color));
const row = { id: '9007199254740999', fileId: '77', kind: '正面', code: 'A001' };

beforeEach(() => {
  vi.resetAllMocks();
  user.permissionVersion = '1';
  mocks.store.mockReturnValue(user);
  mocks.candidates.mockResolvedValue({ data: { rows: [row] } });
  mocks.content.mockResolvedValue(new Blob(['candidate']));
  mocks.decode.mockResolvedValue({ fingerprint: sample(20), preview: 'data:image/png;base64,AA==' });
});

describe('图库授权', () => {
  it('未加载及缺文件权均不展示来源', () => {
    expect(availableLibraries({ ...user, permissionsReady: false })).toEqual([]);
    const denied = new Set(['product:item:queryFormalItem', 'product:item:queryDesignItem']);
    const limited = { ...user, hasPermission: (key: string) => !denied.has(key) };
    expect(availableLibraries(limited)).toEqual(['fabric', 'accessory']);
    denied.delete('product:item:queryDesignItem');
    expect(availableLibraries(limited)).toContain('style');
    expect(availableLibraries({ ...user, hasPermission: (key) => key !== 'support:file:query' })).toEqual([]);
  });
  it('图片组与技术资料分别复核，辅料与面料区分', () => {
    const allowed = availableLibraries({ ...user, hasPermission: (key) => key !== 'product:item:techQuery',
      canViewField: (resource, key) => resource !== 'materialItem' && key !== 'images' });
    expect(allowed).toEqual(['color', 'accessory']);
    expect(archive('paper')).toBe('productItem');
    expect(archive('accessory')).toBe('materialAccessory');
  });
});

describe('本地特征', () => {
  it('同图为满分，纯色图按色差区分', () => {
    expect(similarity(sample(40), sample(40))).toBe(100);
    expect(similarity(sample(40), sample(42))).toBeGreaterThan(similarity(sample(40), sample(180)));
  });
  it('区分均值相同、布局相反的图', () => {
    const pixels = new Uint8ClampedArray(4096);
    pixels.fill(255, 2048);
    const inverse = new Uint8ClampedArray(4096);
    inverse.fill(255, 0, 2048);
    expect(similarity(features(pixels), features(inverse))).toBeLessThan(84.375);
    expect(similarity(features(pixels), features(pixels))).toBe(100);
  });
  it('拒绝伪装为 PNG 的 SVG 和空内容', async () => {
    const actual = await vi.importActual<{ readImage: typeof readImage }>('/@/api/business/product/image-search/image-search-model');
    await expect(actual.readImage(new Blob([]))).rejects.toThrow();
    await expect(actual.readImage(new Blob(['<svg/>'], { type: 'image/png' }))).rejects.toThrow();
  });
});

async function start(waitForCompletion = true) {
  const component: Record<string, unknown> = Search;
  if (!component.render && component.ssrRender) {
    const filename = fileURLToPath(new URL('../list.vue', import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: 'image-search' });
    const compiled = compileTemplate({ source: descriptor.template!.content, filename, id: 'image-search',
      compilerOptions: { mode: 'function', bindingMetadata: bindings } });
    component.render = new Function('Vue', compiled.code)(vue);
  }
  const root = node('root');
  const app = renderer.createApp(Search);
  app.provide(Symbol.for('v-scx'), { modules: new Set() });
  for (const type of ['a-space', 'a-checkbox', 'a-alert', 'a-radio-group', 'a-radio-button', 'a-button', 'a-empty', 'a-spin', 'a-pagination']) app.component(type, container(type));
  app.mount(root);
  all(root).find((item) => item.type === 'section')!.props.onPaste({ preventDefault: vi.fn(), clipboardData: { files: [new Blob(['source'])] } });
  await settle();
  const done = click(root, '开始检索');
  if (waitForCompletion) await done;
  else await settle();
  return { root, done, unmount: () => app.unmount() };
}

describe('检索过程', () => {
  it('并行读取至多三张，停止后不再读取后续图片或回填结果', async () => {
    const rows = Array.from({ length: 5 }, (_, index) => ({ ...row, fileId: String(index + 1) }));
    mocks.candidates.mockResolvedValue({ data: { rows } });
    const pending = Promise.withResolvers<Blob>();
    mocks.content.mockReturnValue(pending.promise);
    const wrapper = await start(false);
    expect(mocks.content).toHaveBeenCalledTimes(3);
    await click(wrapper.root, '停止检索');
    pending.resolve(new Blob(['late image']));
    await wrapper.done;
    expect(mocks.content).toHaveBeenCalledTimes(3);
    expect(all(wrapper.root).filter((item) => item.type === 'article')).toHaveLength(0);
    wrapper.unmount();
  });

  it('跨空批次、按相似度排序，点击回到原档案，撤权清空', async () => {
    mocks.candidates.mockResolvedValueOnce({ data: { nextId: '100', rows: [] } })
      .mockResolvedValueOnce({ data: { rows: [{ ...row, fileId: '76', code: 'B002' }, row] } });
    mocks.decode.mockResolvedValueOnce({ fingerprint: sample(20) }).mockResolvedValueOnce({ fingerprint: sample(40) });
    const wrapper = await start();
    expect(mocks.candidates.mock.calls[1][1]).toBe('100');
    expect(all(wrapper.root).filter((element) => element.props.class === 'code').map(content)).toEqual(['A001', 'B002']);
    await click(wrapper.root, '查看原档案');
    expect(mocks.push).toHaveBeenCalledWith({ path: '/business/product/item/list', query: { usageId: row.id } });
    user.permissionVersion = '2';
    await settle();
    expect(all(wrapper.root).filter((item) => item.type === 'article')).toHaveLength(0);
    wrapper.unmount();
  });
  it('归属复核拒绝即清除已展示结果', async () => {
    mocks.candidates.mockResolvedValue({ data: { rows: [row, { ...row, fileId: '88' }] } });
    mocks.content.mockResolvedValueOnce(new Blob(['1'])).mockRejectedValueOnce(new Error('失权'));
    const wrapper = await start();
    expect(all(wrapper.root).filter((item) => item.type === 'article')).toHaveLength(0);
    expect(all(wrapper.root).find((item) => item.type === 'a-alert')?.props.message).toContain('检索中断');
    wrapper.unmount();
  });
  it('解除高相似筛选无需重新读取原图', async () => {
    mocks.decode.mockResolvedValueOnce({ fingerprint: sample(20) }).mockResolvedValueOnce({ fingerprint: sample(210) });
    const wrapper = await start();
    expect(all(wrapper.root).filter((item) => item.type === 'article')).toHaveLength(0);
    all(wrapper.root).find((item) => item.type === 'a-checkbox')!.props['onUpdate:checked'](false);
    await settle();
    expect(all(wrapper.root).filter((item) => item.type === 'article')).toHaveLength(1);
    expect(mocks.content).toHaveBeenCalledTimes(1);
    wrapper.unmount();
  });
  it('已缺失文件继续扫描并计数', async () => {
    mocks.content.mockResolvedValueOnce(undefined);
    const wrapper = await start();
    expect(content(wrapper.root)).toContain('跳过 1 张');
    expect(content(wrapper.root)).toContain('原图已失效');
    expect(all(wrapper.root).filter((item) => item.type === 'article')).toHaveLength(0);
    await click(wrapper.root, '查看原档案');
    expect(mocks.push).toHaveBeenCalledWith({ path: '/business/product/item/list', query: { usageId: row.id } });
    wrapper.unmount();
  });
  it('缺图与解码错误分开定位，禁看编码时不显示编码、文件键和主键，清空后旧操作失效', async () => {
    mocks.store.mockReturnValue({ ...user, canViewField: (_resource: string, field: string) => field !== 'code' });
    mocks.candidates.mockResolvedValue({ data: { rows: [row, { ...row, id: '9007199254740998', fileId: '550001' }] } });
    mocks.content.mockResolvedValueOnce(undefined);
    mocks.decode.mockResolvedValueOnce({ fingerprint: sample(20), preview: 'sample' }).mockRejectedValueOnce(new Error('bad'));
    const wrapper = await start();
    expect(content(wrapper.root)).toContain('原图已失效');
    expect(content(wrapper.root)).toContain('无法解码');
    expect(content(wrapper.root)).not.toMatch(/A001|900719925474099|550001/);
    const stale = all(wrapper.root).find((el) => el.type === 'a-button' && content(el) === '查看原档案')!;
    await click(wrapper.root, '清空');
    await stale.props.onClick();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(content(wrapper.root)).not.toContain('查看原档案');
    wrapper.unmount();
  });
  it('分批浏览所有缺图，切页无需下载，撤权后原分页和旧行都不能再定位', async () => {
    const rows = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => ({ ...row, id: '1' + i, code: 'ABC-' + (1000 + i) }));
    mocks.candidates.mockResolvedValue({ data: { rows } });
    mocks.content.mockResolvedValue(undefined);
    const wrapper = await start();
    const list = () => all(wrapper.root).filter((el) => el.type === 'li');
    expect(list()).toHaveLength(PAGE_SIZE);
    all(wrapper.root).find((el) => el.type === 'a-pagination')!.props['onUpdate:current'](2);
    await settle();
    expect(list()).toHaveLength(1);
    expect(content(list()[0])).toContain(rows.at(-1)!.code);
    expect(mocks.content).toHaveBeenCalledTimes(PAGE_SIZE + 1);
    const stale = all(list()[0]).find((el) => el.type === 'a-button')!;
    user.permissionVersion = 'updated';
    await settle();
    expect(list()).toHaveLength(0);
    await stale.props.onClick();
    expect(mocks.push).not.toHaveBeenCalled();
    wrapper.unmount();
  });
  it('停止时未完成的批次不能将缺图回填到重试结果', async () => {
    const pending = Promise.withResolvers<Blob | undefined>();
    mocks.content.mockReturnValueOnce(pending.promise);
    const wrapper = await start(false);
    await click(wrapper.root, '停止检索');
    await click(wrapper.root, '开始检索');
    pending.resolve(undefined);
    await wrapper.done;
    expect(content(wrapper.root)).toContain('已比对 1 张，跳过 0 张');
    expect(all(wrapper.root).filter((el) => el.type === 'article')).toHaveLength(1);
    expect(content(wrapper.root)).not.toContain('原图已失效');
    wrapper.unmount();
  });
});
