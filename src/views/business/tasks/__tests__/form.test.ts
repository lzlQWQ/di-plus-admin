import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, content, container } from '/@/test-utils/renderer';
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
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), warning: vi.fn() } }));
vi.mock('/@/api/business/tasks/tasks-api', () => ({ taskApi: { detail: mocks.detail, save: mocks.save, action: mocks.action } }));
vi.mock('/@/api/business/order/order-api', () => ({ orderApi: () => ({ detail: mocks.source }) }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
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
const id = '9007199254740993123';
const sourceId = '9007199254740993124';
const source = { id: sourceId, orderNo: 'MO1', status: 'APPROVED', milestones: [{ id: '88', nodeName: '首件', plannedDate: '2026-12-31' }] };
const pending = { id, title: '首件质检', number: 'RW1', status: 'PENDING', mine: true, manageable: false, version: 1, productionId: sourceId };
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
    const save = all(root).find((el) => el.type === 'button' && content(el) === '保存并指派')!.props.onClick;
    await Promise.all([save(), save()]);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(mocks.save).toHaveBeenCalledWith(
      { productionId: sourceId, milestoneId: '88', title: '首件质检', assigneeId: '12', dueDate: '2026-12-31' },
      undefined
    );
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
