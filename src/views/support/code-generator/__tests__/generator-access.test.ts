import { reactive, ssrContextKey, type Component } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';
import Editor from '../components/form/code-generator-table-config-form.vue';
import Preview from '../components/preview/code-generator-preview-modal.vue';
import { refreshGeneratorRows, type GeneratorTable, type GeneratorConfig } from '../generator-model';
import JsonEditor from '../components/form/code-generator-json-field-config-modal.vue';
import QueryEditor from '../components/form/code-generator-table-config-form-query-field.vue';

const api = vi.hoisted(() => ({
  queryColumns: vi.fn(),
  queryConfig: vi.fn(),
  queryPage: vi.fn(),
  updateConfig: vi.fn(),
  preview: vi.fn(),
  download: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
}));
const state = reactive({ granted: true, session: 1 });
const row = { tableName: 'demo_item', tableComment: '测试表', createTime: '' };
const selected = reactive({ single: row, closePreview: vi.fn(), clear: vi.fn(), locate: vi.fn() });
const config = {
  data: {
    basic: { frontLanguage: 'ts' },
    fields: [{ columnName: 'id' }],
    insertAndUpdate: { fieldList: [{ columnName: 'id' }], isSupportInsertAndUpdate: true },
    deleteInfo: { isSupportDelete: false },
    queryFields: [],
    tableFields: [{ columnName: 'id' }],
  },
};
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
vi.mock('/@/components/framework/record-list/record-preview.vue', () => ({ default: {} }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: {} }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: {} }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: {} }));
vi.mock('/@/components/framework/copy-icon/index.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-basic.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-field.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-insert-and-update.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-delete.vue', () => ({ default: {} }));
vi.mock('../components/form/code-generator-table-config-form-table-field.vue', () => ({ default: {} }));

// 运行原组件的 setup 与挂载/卸载钩子，独立控制接口和子表单校验的完成顺序。
const unmounts: (() => void)[] = [];
function mount<T>(component: Component, listeners: Record<string, unknown> = {}) {
  const app = renderer.createApp({ ...component, render: () => null }, listeners);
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
  const reload = vi.fn();
  const resetChanges = vi.fn();
  const restore = vi.fn();
  const form = mount<Panel & {
    submitOnce: () => Promise<boolean>;
    unknownResult: boolean;
    readbackFailed: boolean;
    submitting: boolean;
    activeKey: string;
    tableConfig: GeneratorConfig;
  }>(Editor, { onReloadList: reload });
  const validateForm = vi.fn().mockResolvedValue(true);
  const step = { validateForm, setData: vi.fn(), getBasicForm: () => ({}) };
  Object.assign(form, {
    panel: { resetChanges, captureScroll: () => restore },
    basicRef: step,
    fieldRef: { ...step, getFieldsForm: () => config.data.fields },
    insertAndUpdateRef: { ...step, getFieldsForm: () => config.data.insertAndUpdate },
    deleteRef: { ...step, getForm: () => config.data.deleteInfo },
    queryRef: { ...step, getFieldsForm: () => config.data.queryFields },
    tableFieldRef: { ...step, getTaleFieldsForm: () => config.data.tableFields },
  });
  return { form, step, reload, restore, resetChanges };
}

beforeEach(() => {
  state.granted = true;
  state.session = 1;
  selected.single = row;
  vi.resetAllMocks();
  api.queryColumns.mockResolvedValue({ data: [{ columnName: 'id' }] });
  api.queryConfig.mockResolvedValue(config);
  api.updateConfig.mockResolvedValue({ code: 0, data: null });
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

  it('首次保存按表名回读、重设干净基线，继续在当前页签修改同一份配置', async () => {
    const { form, step, reload, resetChanges, restore } = editor();
    api.queryConfig.mockResolvedValueOnce({ data: {} });
    let description = '';
    step.setData.mockImplementation((data: GeneratorConfig) => {
      if (data.basic) description = data.basic.description ?? '';
    });
    step.getBasicForm = () => ({ description });
    await form.showModal(row);
    form.activeKey = '5';
    description = '第一次';
    const read = pending<object>();
    api.queryConfig.mockReturnValueOnce(read.promise);
    const saving = form.submitOnce();
    await settle();
    expect(resetChanges).not.toHaveBeenCalled();
    expect(form.submitting).toBe(true);
    expect(await form.submitOnce()).toBe(false);
    read.resolve({ data: { ...config.data, basic: { description: '服务端配置' } } });
    expect(await saving).toBe(true);
    expect(description).toBe('服务端配置');
    expect(form.visibleFlag).toBe(true);
    expect(form.activeKey).toBe('5');
    expect(api.queryConfig).toHaveBeenLastCalledWith(row.tableName);
    expect(resetChanges).toHaveBeenCalledOnce();
    expect(restore).toHaveBeenCalledOnce();
    description = '第二次';
    expect(await form.submitOnce()).toBe(true);
    expect(api.updateConfig).toHaveBeenCalledTimes(2);
    expect(api.updateConfig).toHaveBeenLastCalledWith(expect.objectContaining({ tableName: row.tableName, basic: { description: '第二次' } }));
    expect(api.queryColumns).toHaveBeenCalledTimes(3);
    expect(reload).toHaveBeenCalledTimes(2);
    expect(form.activeKey).toBe('5');
  });

  it.each(['空配置', '缺少必填区', '列不匹配', '读取失败'])('写入已成功但%s时保留面板并阻止重发', async (reason) => {
    const { form, reload, resetChanges } = editor();
    await form.showModal(row);
    if (reason === '空配置') api.queryConfig.mockResolvedValueOnce({ data: {} });
    if (reason === '缺少必填区') api.queryConfig.mockResolvedValueOnce({ data: { ...config.data, deleteInfo: null } });
    if (reason === '列不匹配') api.queryColumns.mockResolvedValueOnce({ data: [{ columnName: 'changed' }] });
    if (reason === '读取失败') api.queryConfig.mockRejectedValueOnce(new Error('offline'));
    expect(await form.submitOnce()).toBe(false);
    expect(form.visibleFlag).toBe(true);
    expect(form.readbackFailed).toBe(true);
    expect(form.unknownResult).toBe(false);
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('已保存'));
    expect(resetChanges).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
    await form.submitOnce();
    expect(api.updateConfig).toHaveBeenCalledOnce();
  });

  it('回读过程中撤权，撤销界面且旧响应不回填', async () => {
    const { form, step, reload, resetChanges } = editor();
    await form.showModal(row);
    step.setData.mockClear();
    const read = pending<object>();
    api.queryConfig.mockReturnValueOnce(read.promise);
    const saving = form.submitOnce();
    await settle();
    state.granted = false;
    read.resolve(config);
    await saving;
    expect(form.tableConfig).toEqual({});
    expect(form.visibleFlag).toBe(false);
    for (const action of [api.success, api.warning, reload, resetChanges, step.setData]) expect(action).not.toHaveBeenCalled();
  });

  it('JSON 子窗连续应用到父草稿，新的属性修改不会改变上次应用的数据', async () => {
    const onSave = vi.fn();
    const modal = mount<{
      showModal: () => void;
      formData: { scalarType: string };
      save: () => Promise<boolean>;
      visibleFlag: boolean;
    }>(JsonEditor, { onSave });
    const resetChanges = vi.fn();
    Object.assign(modal, { panel: { resetChanges } });
    modal.showModal();
    expect(await modal.save()).toBe(true);
    modal.formData.scalarType = 'Long';
    expect(await modal.save()).toBe(true);
    expect(modal.visibleFlag).toBe(true);
    expect(onSave.mock.calls.map(([item]) => item.scalarType)).toEqual(['String', 'Long']);
    expect(resetChanges).toHaveBeenCalledTimes(2);
    expect(api.updateConfig).not.toHaveBeenCalled();
    state.granted = false;
    expect(modal.visibleFlag).toBe(false);
    expect(await modal.save()).toBe(false);
  });

  it('同表查询条件回读不清除筛选和定位，不按位置关联更换的列', async () => {
    const view = mount<{
      setData: (columns: object[], source: object, afterSave?: boolean) => void;
      tableData: { columnNameList: string; label: string }[];
    }>(QueryEditor);
    const field = { columnNameList: ['id'], fieldName: 'id', label: '编号', queryTypeEnum: 'EQUAL' };
    const reset = vi.fn();
    Object.assign(view, { queryTable: { reset, $el: {} } });
    view.setData([], { queryFields: [field] });
    const original = view.tableData[0];
    view.setData([], { queryFields: [{ ...field, label: '已保存编号' }] }, true);
    expect(view.tableData[0]).toBe(original);
    expect(original.columnNameList).toBe('id');
    expect(original.label).toBe('已保存编号');
    expect(reset).toHaveBeenCalledOnce();
    expect(selected.clear).toHaveBeenCalledOnce();
    const rows = [{ columnName: 'id' }];
    const changed = [{ columnName: 'code' }];
    expect(refreshGeneratorRows(rows, changed, 'columnName')).toBe(changed);
    expect(rows[0].columnName).toBe('id');
    await settle();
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
