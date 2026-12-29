import { reactive, ssrContextKey, type Component } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';
import Editor from '../components/form/code-generator-table-config-form.vue';
import Preview from '../components/preview/code-generator-preview-modal.vue';
import type { GeneratorTable } from '../generator-model';

const api = vi.hoisted(() => ({
  queryColumns: vi.fn(),
  queryConfig: vi.fn(),
  queryPage: vi.fn(),
  updateConfig: vi.fn(),
  preview: vi.fn(),
  download: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
const state = reactive({ granted: true, session: 1 });
const row = { tableName: 'demo_item', tableComment: '测试表', createTime: '' };
const selected = reactive({ single: row });
const config = { data: { basic: { frontLanguage: 'ts' }, fields: [{ columnName: 'id' }] } };
vi.mock('/@/api/support/code-generator-api', () => ({ codeGeneratorApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: (key: string) => key === 'support:codeGenerator:manage' && state.granted }),
}));
vi.mock('/@/lib/session-response', async (real) => ({
  ...await real<typeof import('/@/lib/session-response')>(),
  captureSession: () => state.session,
  isCurrentSession: (id: number) => id === state.session,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.error } }));
vi.mock('/@/lib/highlight-line-number', () => ({ lineNumbersBlock: vi.fn() }));
vi.mock('highlight.js', () => ({ default: { registerLanguage: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: api }));
vi.mock('/@/components/framework/record-list', () => ({ useRecordList: () => selected }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: {} }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: {} }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: {} }));
vi.mock('/@/components/framework/copy-icon/index.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-basic.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-field.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-insert-and-update.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-delete.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-query-field.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-table-field.vue', () => ({ default: {} }));

// 运行原组件的 setup 与挂载/卸载钩子，独立控制接口和子表单校验的完成顺序。
const unmounts: (() => void)[] = [];
function mount<T>(component: Component) {
  const app = renderer.createApp({ ...component, render: () => null });
  app.provide(ssrContextKey, { modules: new Set() });
  const vm = app.mount(node('root'));
  unmounts.push(() => app.unmount());
  return (vm.$ as unknown as { setupState: T }).setupState;
}

function pending<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}

interface Panel {
  showModal: (table: GeneratorTable) => Promise<void>;
  visibleFlag: boolean;
  onClose: () => void;
}
interface PreviewState extends Panel {
  resultCode: string;
  configState: string;
  onChangeTab: (file: string) => void;
  download: () => Promise<void>;
}
function editor() {
  const form = mount<Panel & { submitOnce: () => Promise<void>; unknownResult: boolean; submitting: boolean }>(Editor);
  const validateForm = vi.fn().mockResolvedValue(true);
  const step = { validateForm, setData: vi.fn(), getBasicForm: () => ({}), getFieldsForm: () => [], getForm: () => ({}), getTaleFieldsForm: () => [] };
  Object.assign(form, { basicRef: step, fieldRef: step, insertAndUpdateRef: step, deleteRef: step, queryRef: step, tableFieldRef: step });
  return { form, step };
}

beforeEach(() => {
  state.granted = true;
  state.session = 1;
  selected.single = row;
  vi.resetAllMocks();
  api.queryColumns.mockResolvedValue({ data: [] });
  api.queryConfig.mockResolvedValue(config);
  api.queryPage.mockResolvedValue({ data: { list: [row], total: 1 } });
  api.preview.mockResolvedValue({ data: '新代码' });
});
afterEach(() => unmounts.splice(0).forEach((stop) => stop()));

describe('代码生成器管理边界', () => {
  it('没有管理权限时不请求表结构、配置、预览或下载', async () => {
    state.granted = false;
    const list = mount<{ download: (table: GeneratorTable) => Promise<void> }>(List);
    const preview = mount<PreviewState>(Preview);
    await editor().form.showModal(row);
    await preview.showModal(row);
    await preview.download();
    await list.download(row);
    for (const method of [api.queryPage, api.queryColumns, api.queryConfig, api.download, api.preview]) expect(method).not.toHaveBeenCalled();
  });

  it('切换所选表时取消原下载，权限收回立即清空列表', async () => {
    const list = mount<{ tableData: GeneratorTable[]; download: (table: GeneratorTable) => Promise<void> }>(List);
    await settle();
    expect(list.tableData).toEqual([row]);
    const download = list.download(row);
    selected.single = { ...row, tableName: 'second' };
    await download;
    expect(api.download).not.toHaveBeenCalled();
    state.granted = false;
    expect(list.tableData).toEqual([]);
  });

  it('新查询覆盖旧查询，登录失效后即使旧权限值仍在也不允许下载', async () => {
    const first = pending<object>();
    api.queryPage.mockReturnValueOnce(first.promise);
    const list = mount<{ tableData: GeneratorTable[]; ajaxQuery: () => Promise<void>; download: (table: GeneratorTable) => Promise<void> }>(List);
    await list.ajaxQuery();
    first.resolve({ data: { list: [{ ...row, tableName: 'old' }], total: 1 } });
    await settle();
    expect(list.tableData).toEqual([row]);
    state.session++;
    await list.download(row);
    expect(list.tableData).toEqual([]);
    expect(api.queryConfig).not.toHaveBeenCalled();
    expect(api.download).not.toHaveBeenCalled();
  });

  it('切换预览对象后迟到的配置不会生成错误表的代码', async () => {
    const first = pending<object>();
    api.queryConfig.mockReturnValueOnce(first.promise);
    const preview = mount<PreviewState>(Preview);
    const old = preview.showModal(row);
    await preview.showModal({ ...row, tableName: 'next' });
    first.resolve(config);
    await old;
    expect(api.preview).toHaveBeenCalledTimes(1);
    expect(api.preview).toHaveBeenCalledWith(expect.objectContaining({ tableName: 'next' }));
  });

  it('旧会话的列信息到达时不再读取配置', async () => {
    const columns = pending<object>();
    api.queryColumns.mockReturnValueOnce(columns.promise);
    const { form } = editor();
    const load = form.showModal(row);
    await settle();
    expect(api.queryColumns).toHaveBeenCalledTimes(1);
    state.session++;
    columns.resolve({ data: [] });
    await load;
    expect(api.queryConfig).not.toHaveBeenCalled();
    expect(form.visibleFlag).toBe(false);
  });

  it('校验中会话失效不发送配置，下一步校验也不会再执行', async () => {
    const { form, step } = editor();
    await form.showModal(row);
    const validation = pending<boolean>();
    step.validateForm.mockReturnValueOnce(validation.promise);
    const save = form.submitOnce();
    state.session++;
    validation.resolve(true);
    await save;
    expect(step.validateForm).toHaveBeenCalledTimes(1);
    expect(api.updateConfig).not.toHaveBeenCalled();
    expect(form.submitting).toBe(false);
  });

  it('校验前锁住提交，写入完成前收回权限时不显示成功', async () => {
    const { form, step } = editor();
    await form.showModal(row);
    const write = pending<object>();
    api.updateConfig.mockReturnValueOnce(write.promise);
    const save = form.submitOnce();
    await form.submitOnce();
    await settle();
    expect(step.validateForm).toHaveBeenCalledTimes(3);
    expect(api.updateConfig).toHaveBeenCalledTimes(1);
    state.granted = false;
    write.resolve({});
    await save;
    expect(api.success).not.toHaveBeenCalled();
    expect(form.submitting).toBe(false);
  });

  it('业务失败允许修改重提，结果未明暂停写入，重新打开后才能再保存', async () => {
    const { form } = editor();
    await form.showModal(row);
    api.updateConfig.mockRejectedValueOnce({ code: 30004 }).mockRejectedValueOnce(new Error('network'));
    await form.submitOnce();
    expect(form.unknownResult).toBe(false);
    await form.submitOnce();
    expect(form.unknownResult).toBe(true);
    await form.submitOnce();
    expect(api.updateConfig).toHaveBeenCalledTimes(2);
    form.onClose();
    await form.showModal(row);
    await form.submitOnce();
    expect(api.success).toHaveBeenCalledTimes(1);
  });

  it('未配置时不生成，预览中的旧标签响应不能覆盖当前代码或跨会话保留', async () => {
    const preview = mount<PreviewState>(Preview);
    api.queryConfig.mockResolvedValueOnce({ data: {} });
    await preview.showModal(row);
    expect(preview.configState).toBe('missing');
    await preview.download();
    expect(api.preview).not.toHaveBeenCalled();
    expect(api.download).not.toHaveBeenCalled();
    const old = pending<object>();
    api.preview.mockReturnValueOnce(old.promise);
    await preview.showModal(row);
    preview.onChangeTab('ts/api.ts');
    await settle();
    old.resolve({ data: '旧代码' });
    await settle();
    expect(preview.resultCode).toBe('新代码');
    state.session++;
    expect(preview.resultCode).toBe('');
    expect(preview.visibleFlag).toBe(false);
  });

  it('下载期间防连点，请求异常后恢复', async () => {
    const preview = mount<PreviewState>(Preview);
    await preview.showModal(row);
    api.download.mockRejectedValueOnce(new Error('network'));
    await Promise.all([preview.download(), preview.download()]);
    expect(api.download).toHaveBeenCalledTimes(1);
    await preview.download();
    expect(api.download).toHaveBeenCalledTimes(2);
  });
});
