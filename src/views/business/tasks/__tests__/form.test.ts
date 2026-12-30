import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, node, renderer, settle, content, container } from '/@/test-utils/renderer';
import Form from '../form.vue';

const component = Form as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../form.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const rendered = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', rendered.code)(VueRuntime);
}

const mocks = vi.hoisted(() => ({
  load: vi.fn(),
  detail: vi.fn(),
  source: vi.fn(),
  save: vi.fn(),
  action: vi.fn(),
  reload: vi.fn(),
  denied: new Set<string>(),
}));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock('/@/api/business/tasks/tasks-api', () => ({ taskApi: { detail: mocks.detail, save: mocks.save, action: mocks.action } }));
vi.mock('/@/api/business/order/order-api', () => ({ orderApi: () => ({ detail: mocks.source }) }));
vi.mock('/@/lib/session-response', async (importOriginal) => ({
  ...(await importOriginal<typeof import('/@/lib/session-response')>()),
  captureSession: () => ({}),
  isCurrentSession: () => true,
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    id: '12',
    permissionsReady: true,
    hasPermission: (key: string) => !mocks.denied.has(key),
    canViewField: (resource: string, key: string) => !mocks.denied.has(resource + '.' + key),
    canEditField: () => true,
  }),
}));
vi.mock('/@/components/business/design/modules', () => ({ modules: { productionOrder: { path: '/business/order/production-order/list' } } }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: { shown: () => true, schema: ref(), actionConfig: () => undefined, reset: vi.fn(), display: () => '只读动态值' },
    visible: ref([{ field: { code: 'ext_1', name: '扩展名称' } }]),
    ready: ref(true),
    dirty: ref(false),
    problem: ref(''),
    patch: ref({}),
    load: mocks.load,
    validate: () => true,
    attach: (body: object) => body,
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: container('panel') }));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('selector') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('extensions') }));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: container('reference') }));
const id = '9007199254740993123';
const sourceId = '9007199254740993124';
const source = { id: sourceId, orderNo: 'MO1', status: 'APPROVED', milestones: [{ id: '88', nodeName: '首件', plannedDate: '2026-12-31' }] };
const pending = { id, title: '首件质检', number: 'RW1', status: 'PENDING', mine: true, manageable: false, version: 1, productionId: sourceId };
const editable = { ...pending, manageable: true, dueDate: '2026-12-31', assigneeId: '12', milestoneId: '88' };
let cleanup: (() => void) | undefined;
async function mount() {
  const app = renderer.createApp(Form, { onReloadList: mocks.reload });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of [
    'tag',
    'form',
    'form-item',
    'button',
    'space',
    'input',
    'select',
    'date-picker',
    'textarea',
    'descriptions',
    'descriptions-item',
    'modal',
  ])
    app.component('a-' + name, container(name));
  const root = node('root');
  const editor = app.mount(root) as InstanceType<typeof Form>;
  cleanup = () => app.unmount();
  await settle();
  return { root, editor, find: (name: string) => all(root).find((el) => el.type === name)!.props };
}
beforeEach(() => {
  mocks.denied.clear();
  mocks.source.mockResolvedValue({ data: source });
  mocks.detail.mockResolvedValue({ data: pending });
  mocks.save.mockResolvedValue({ data: id });
  mocks.action.mockResolvedValue({ data: id });
});
afterEach(() => {
  cleanup?.();
  vi.clearAllMocks();
});

describe('订单任务表单', () => {
  it.each([true, false])('只读来源按生产单和办理仓库主键显示，仓库查看权限 %s，不向任务提交来源动态值', async (warehouse) => {
    if (!warehouse) mocks.denied.add('orderTask.warehouseId');
    const detail = { ...editable, productionNo: 'MO1', warehouseId: '62', warehouseName: '旧仓名' };
    mocks.detail.mockResolvedValueOnce({ data: detail });
    const { root, editor, find } = await mount();
    await editor.showModal(id);
    await settle();
    const references = all(root).filter((el) => el.type === 'reference').map((el) => el.props);
    expect(references).toEqual([
      expect.objectContaining({ source: 'productionOrder', id: sourceId, enabled: true }),
      ...(warehouse ? [expect.objectContaining({ source: 'basicWarehouse', id: '62', enabled: true })] : []),
    ]);
    expect(find('panel').dirty).toBe(false);
    find('input')['onUpdate:value']('仅更新标题');
    await settle();
    mocks.detail.mockResolvedValueOnce({ data: { ...detail, title: '仅更新标题', version: 2 } });
    await click(root, '保存');
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith({ id, version: 1, title: '仅更新标题' }, undefined);
  });
  it('跨部门责任人不读取工作簿，直接显示授权动态值，双击接收也只提交一次', async () => {
    const { root, editor, find } = await mount();
    await editor.showModal(id, undefined, 'receive');
    await settle();
    expect(mocks.load).not.toHaveBeenCalled();
    expect(content(root)).toContain('只读动态值');
    expect(content(root)).not.toContain('保存');
    expect(find('modal').open).toBe(true);
    const send = find('modal').onOk;
    await Promise.all([send(), send()]);
    expect(mocks.action).toHaveBeenCalledTimes(1);
    expect(mocks.action).toHaveBeenCalledWith('receive', { id, version: 1 });
    expect(mocks.reload).toHaveBeenCalledTimes(1);
    expect(editor.visible).toBe(false);
  });
  it('确认前重取详情，已被改派的任务不得继续接收', async () => {
    mocks.detail.mockResolvedValueOnce({ data: { ...pending, mine: false } });
    const { editor, find } = await mount();
    await editor.showModal(id, undefined, 'receive');
    await settle();
    expect(find('modal').open).toBe(false);
    await find('modal').onOk();
    expect(mocks.action).not.toHaveBeenCalled();
  });
  it('任务改派后保留原单及新责任人回执，重复确认不再次改派', async () => {
    mocks.detail.mockResolvedValueOnce({ data: editable })
      .mockResolvedValueOnce({ data: { ...editable, version: 4, assigneeId: '24', assigneeName: '新负责人' } });
    const { editor, root, find } = await mount();
    await editor.showModal(id, undefined, 'assign');
    await settle();
    const modal = all(root).find((el) => el.type === 'modal')!;
    all(modal).find((el) => el.type === 'selector')!.props['onUpdate:value']('24');
    await settle();
    await modal.props.onOk();
    await settle();
    expect(find('modal').open).toBe(true);
    expect(editor.visible).toBe(true);
    expect(content(modal)).toContain('新负责人');
    expect(find('panel').draft.version).toBe(4);
    await modal.props.onOk();
    expect(mocks.action).toHaveBeenCalledExactlyOnceWith('assign', { id, version: 1, assigneeId: '24' });
    modal.props.onCancel();
    await settle();
    expect(find('modal').open).toBe(false);
    expect(editor.visible).toBe(true);
  });
  it('任务完成按回读结果展示完成说明，当前任务可继续查看', async () => {
    mocks.detail.mockResolvedValueOnce({ data: { ...pending, status: 'ACCEPTED' } })
      .mockResolvedValueOnce({ data: { ...pending, status: 'COMPLETED', version: 2, result: '已验收' } });
    const { editor, root, find } = await mount();
    await editor.showModal(id, undefined, 'complete');
    await settle();
    const modal = all(root).find((el) => el.type === 'modal')!;
    all(modal).find((el) => el.type === 'textarea')!.props['onUpdate:value'](' 已验收 ');
    await settle();
    await modal.props.onOk();
    await settle();
    expect(find('modal').open).toBe(true);
    expect(editor.visible).toBe(true);
    expect(content(modal)).toContain('已验收');
    expect(mocks.action).toHaveBeenCalledExactlyOnceWith('complete', { id, version: 1, result: '已验收' });
  });
  it('新建从生产订单带入可见节点，保存只提交授权原始字段', async () => {
    const { root, editor, find } = await mount();
    await editor.showModal(undefined, sourceId);
    await settle();
    expect(mocks.source).toHaveBeenCalledWith(sourceId);
    expect(find('select').options).toEqual([{ value: '88', label: '首件 · 2026-12-31' }]);
    find('select')['onUpdate:value']('88');
    find('input')['onUpdate:value']('  首件质检  ');
    find('date-picker')['onUpdate:value']('2026-12-31');
    all(root)
      .find((el) => el.type === 'selector' && el.props.type === 'user')!
      .props['onUpdate:value']('12');
    await settle();
    mocks.detail.mockResolvedValueOnce({ data: { ...editable, version: 4 } });
    const save = all(root).find((el) => el.type === 'button' && content(el) === '保存并指派')!.props.onClick;
    await Promise.all([save(), save()]);
    await settle();
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(mocks.save).toHaveBeenCalledWith(
      { productionId: sourceId, milestoneId: '88', title: '首件质检', assigneeId: '12', dueDate: '2026-12-31' },
      undefined
    );
    expect(editor.visible).toBe(true);
    expect(find('panel').dirty).toBe(false);
    expect(mocks.load).toHaveBeenLastCalledWith(id, 4, false, undefined, undefined, true);
    expect(find('panel').draft).toMatchObject({ id, number: 'RW1', version: 4 });
    expect(content(root)).not.toContain('保存并指派');
    find('input')['onUpdate:value']('第二次修改');
    await settle();
    mocks.detail.mockResolvedValueOnce({ data: { ...editable, title: '第二次修改', version: 7 } });
    await click(root, '保存');
    expect(mocks.save).toHaveBeenLastCalledWith({ id, version: 4, title: '第二次修改' }, undefined);
    expect(find('panel').draft).toMatchObject({ id, version: 7, title: '第二次修改' });
    expect(mocks.reload).toHaveBeenLastCalledWith(id);
    expect(editor.visible).toBe(true);
  });
  it('任务更新无实际变化返回空，按原键核对并保留已读版本', async () => {
    mocks.detail.mockResolvedValue({ data: editable });
    mocks.save.mockResolvedValueOnce({ data: null });
    const { root, editor, find } = await mount();
    await editor.showModal(id);
    find('input')['onUpdate:value']('规范化名称');
    await settle();
    await click(root, '保存');
    expect(editor.visible).toBe(true);
    expect(find('panel').draft).toMatchObject({ id, version: 1, title: editable.title });
    expect(find('panel').dirty).toBe(false);
  });
  it('任务参数校验保留草稿，再次保存失去权限时清理草稿并锁定', async () => {
    mocks.detail.mockResolvedValueOnce({ data: editable });
    mocks.save.mockRejectedValueOnce({ response: { data: { code: 10001 } } }).mockRejectedValueOnce({ data: { code: 30005 } });
    const { root, editor, find } = await mount();
    await editor.showModal(id);
    find('input')['onUpdate:value']('待校验任务');
    await settle();
    const save = all(root).find((el) => el.type === 'button' && content(el) === '保存')!.props.onClick;
    await save();
    await settle();
    expect(find('panel').draft.title).toBe('待校验任务');
    expect(find('panel').dirty).toBe(true);
    await save();
    await settle();
    expect(editor.visible).toBe(true);
    expect(content(root)).toContain('任务权限已变化');
    expect(find('panel').draft.title).toBeUndefined();
    await save();
    expect(mocks.save).toHaveBeenCalledTimes(2);
  });
  it('保存成功但回读失败，原窗口提示核对并阻止重复提交', async () => {
    mocks.detail.mockResolvedValueOnce({ data: editable }).mockRejectedValueOnce(new Error('offline'));
    const { root, editor, find } = await mount();
    await editor.showModal(id);
    find('input')['onUpdate:value']('保存后的名称');
    await settle();
    const save = all(root).find((el) => el.type === 'button' && content(el) === '保存')!.props.onClick;
    await save();
    await settle();
    expect(editor.visible).toBe(true);
    expect(content(root)).toContain('任务已保存');
    expect(content(root)).not.toContain('保存后的名称');
    expect(find('panel').dirty).toBe(false);
    await save();
    expect(mocks.save).toHaveBeenCalledTimes(1);
  });
  it('保存后最新记录已完成，保留详情并退出可编辑态', async () => {
    mocks.detail.mockResolvedValueOnce({ data: editable }).mockResolvedValueOnce({ data: { ...pending, version: 5, status: 'COMPLETED' } });
    const { root, editor, find } = await mount();
    await editor.showModal(id);
    find('input')['onUpdate:value']('完工前最后调整');
    await settle();
    await click(root, '保存');
    expect(editor.visible).toBe(true);
    expect(content(root)).not.toContain('保存');
    expect(find('panel').dirty).toBe(false);
    expect(mocks.load).toHaveBeenCalledTimes(1);
  });
  it('节点计划日未授权时不回显；更换来源失败清除旧节点', async () => {
    mocks.denied.add('productionOrderMilestone.plannedDate');
    const { editor, find } = await mount();
    await editor.showModal(undefined, sourceId);
    await settle();
    expect(find('select').options).toEqual([{ value: '88', label: '首件' }]);
    find('select')['onUpdate:value']('88');
    mocks.source.mockResolvedValueOnce({ data: { ...source, id: '3', adjustmentStatus: 'PENDING' } });
    await find('selector').onOptionChange('3');
    await settle();
    expect(find('select').options).toEqual([]);
    expect(find('select').value).toBeUndefined();
    expect(find('selector').value).toBeUndefined();
  });
});
