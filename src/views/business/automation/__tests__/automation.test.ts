import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AutomationItem } from '/@/api/business/automation/automation-model';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import List from '../list.vue';
import Form from '../form.vue';

const mock = vi.hoisted(() => ({
  query: vi.fn(),
  update: vi.fn(),
  success: vi.fn(),
  warning: vi.fn(),
  reset: vi.fn(),
  push: vi.fn(),
  denied: new Set<string>(),
  generation: 0,
}));
vi.mock('/@/api/business/automation/automation-api', () => ({ automationApi: mock }));
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mock.push }) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !mock.denied.has(key),
    canViewField: (resource: string, key: string) => !mock.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !mock.denied.has(resource + '.' + key + '.edit'),
  }),
}));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({ generation: mock.generation }),
  isCurrentSession: (session: { generation: number }) => session.generation === mock.generation,
  readSaveFailure: (error: Error) => error,
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: Vue.ref({}) }) },
  message: { success: mock.success, warning: mock.warning },
}));
vi.mock('@ant-design/icons-vue', () => ({ SearchOutlined: () => null, ReloadOutlined: () => null }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: Vue.defineComponent({
    setup(_props, { attrs, expose }) {
      expose({ reset: mock.reset });
      return () => Vue.h('table', attrs);
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: Vue.defineComponent({
    setup(_props, { attrs, slots }) {
      return () =>
        attrs.open ? Vue.h('panel', attrs, [...(slots.sections?.() || []), ...(slots.default?.() || []), ...(slots.footer?.({ close: vi.fn() }) || [])]) : null;
    },
  }),
}));
vi.mock('/@/components/business/archive-tab-bar.vue', () => ({ default: container('sections') }));
vi.mock('/@/components/framework/enable-switch/index.vue', () => ({ default: container('switch') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));

// 项目 Vitest 以 SSR 方式加载 SFC，补齐自定义渲染器使用的客户端模板。
for (const [view, path] of [
  [List, '../list.vue'],
  [Form, '../form.vue'],
] as const) {
  const component = view as unknown as Record<string, unknown>;
  if (!component.render && component.ssrRender) {
    const filename = fileURLToPath(new URL(path, import.meta.url));
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: filename });
    const rendered = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: filename,
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', rendered.code)(Vue);
  }
}

const warehouse = '9007199254740993123';
const bin = '9007199254740993124';
function item(code: string, title: string, extra: Partial<AutomationItem> = {}): AutomationItem {
  return {
    code,
    title,
    group: '生产',
    type: 'BOOLEAN',
    description: '审核时生效',
    value: 'false',
    defaultValue: 'false',
    requires: [],
    options: [],
    editable: true,
    ...extra,
  };
}
const items = [
  item('generate', '生成制单'),
  item('approve', '自动审核', { requires: ['generate'] }),
  item('mode', '子款后缀', {
    type: 'CHOICE',
    value: '4',
    defaultValue: '4',
    options: [
      { value: '4', label: '按编码' },
      { value: '5', label: '按序号' },
    ],
  }),
  item('loss', '损耗', { group: '采购', type: 'DECIMAL', value: '0', defaultValue: '0', min: '0', max: '10', scale: 2 }),
  item('payType', '付款方式', { group: '采购', type: 'PAY_TYPE', value: '', defaultValue: '' }),
  item('installment', '启用分期', { group: '采购', requires: ['payType', 'warehouse'] }),
  item('warehouse', '收货仓库', { group: '采购', type: 'REFERENCE', value: '', defaultValue: '', options: [{ value: warehouse, label: '甲仓' }] }),
  item('bin', '库位', {
    group: '采购',
    type: 'REFERENCE',
    value: '9',
    defaultValue: '',
    parentCode: 'warehouse',
    options: [
      { value: '9', label: '乙库位', parentValue: '8' },
      { value: bin, label: '甲库位', parentValue: warehouse },
    ],
  }),
];
let cleanup: () => void;
async function mount() {
  const app = renderer.createApp(List);
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const name of [
    'form',
    'form-item',
    'alert',
    'empty',
    'tag',
    'input',
    'checkbox',
    'select',
    'row',
    'space',
    'button',
    'card',
    'pagination',
  ])
    app.component('a-' + name, container(name));
  const root = node('root');
  app.mount(root);
  cleanup = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find((el) => el.type === type)!.props;
  const control = (label: string) => all(root).find((el) => el.props['aria-label'] === label)!.props;
  const rows = (): AutomationItem[] => find('table')['data-source'];
  const edit = () => click(root, '配置');
  const save = () => click(root, '保存并生效');
  const change = (label: string, value: string) => control(label)['onUpdate:value'](value);
  const toggle = (label: string, value: number) => control(label)['confirm-change'](value);
  const group = async (name: string) => {
    expect(find('sections').tabs).toContain(name);
    find('sections')['onUpdate:modelValue'](name);
    await settle();
  };
  return { root, find, rows, edit, save, control, change, toggle, group };
}
beforeEach(() => {
  mock.denied.clear();
  mock.query.mockResolvedValue({ data: { version: 7, items } });
  mock.update.mockResolvedValue({ data: { version: 8, items } });
});
afterEach(() => {
  cleanup?.();
  vi.clearAllMocks();
});

it('没有查询权时不请求配置', async () => {
  mock.denied.add('automation:query');
  const { root } = await mount();
  expect(mock.query).not.toHaveBeenCalled();
  expect(all(root).some((el) => el.type === 'table')).toBe(false);
});
it('变更记录只定位本公司配置，不传具体配置值', async () => {
  const { root } = await mount();
  await click(root, '变更记录');
  expect(mock.push).toHaveBeenCalledWith({ path: '/support/data-change-log/list', query: { businessType: '731', targetDataId: '1' } });
});
it('无日志权限时隐藏变更入口', async () => {
  mock.denied.add('support:dataChangeLog:query');
  const { root } = await mount();
  expect(content(root)).not.toContain('变更记录');
});
it('仓库查看权收回时隐藏从属库位及其选项', async () => {
  mock.denied.add('automation.ext_warehouse');
  const { rows } = await mount();
  expect(rows().some((item) => item.code === 'bin' || item.code === 'warehouse')).toBe(false);
  expect(rows().find((item) => item.code === 'installment')?.requires).toEqual(['payType']);
});
it('列表、分组和前置条件不泄露不可见字段，重置保留页大小并清空列条件', async () => {
  for (const key of ['generate', 'mode', 'loss', 'payType', 'installment', 'warehouse', 'bin']) mock.denied.add('automation.ext_' + key);
  mock.denied.add('automation:toggle');
  const { root, rows, find } = await mount();
  expect(rows()).toMatchObject([{ code: 'approve', editable: false, depends: '—', requires: [] }]);
  expect(find('select').options).toEqual([{ value: '生产', label: '生产' }]);
  expect(content(root)).not.toContain('配置');
  find('form').model.keyword = '其他';
  find('form').onFinish();
  await settle();
  expect(rows()).toHaveLength(0);
  const size = find('table')['local-page'].pageSize;
  await click(root, '重置');
  expect(mock.reset).toHaveBeenCalledOnce();
  expect(find('table')['local-page'].pageSize).toBe(size);
  expect(rows()).toHaveLength(1);
});
it('仅非默认值与保存按数值比较，小数尾零不改变筛选和审计', async () => {
  const saved = items.map((item) => (item.code === 'loss' ? { ...item, value: '0.00' } : item));
  mock.query.mockResolvedValueOnce({ data: { version: 7, items: saved } });
  const { find, rows, edit, group, change, save, root } = await mount();
  find('form').model.changed = true;
  find('form').onFinish();
  await settle();
  expect(rows().some((item) => item.code === 'loss')).toBe(false);
  await click(root, '重置');
  expect(rows().some((item) => item.code === 'loss')).toBe(true);
  await edit();
  await group('采购');
  change('损耗', '0.0');
  await settle();
  const loss = all(root).find((element) => element.props['data-change-field'] === 'loss')!;
  expect(content(loss)).not.toContain('恢复默认');
  change('付款方式', '月结');
  await settle();
  await save();
  expect(mock.update).toHaveBeenCalledWith({ version: 7, changes: [{ code: 'payType', value: '月结' }] });
});
it('跨组依赖和整数超量参数须同时通过校验，启用、数值和枚举同版本保存', async () => {
  const scope = item('scope', '适用类型', {
    group: '计划',
    type: 'CHOICE',
    value: '2',
    defaultValue: '2',
    options: [
      { value: '2', label: '订单与板单' },
      { value: '0', label: '订单' },
    ],
  });
  const settings = [
    item('review', '审核计划', { group: '计划' }),
    item('confirm', '确认备料', { group: '计划', requires: ['review'] }),
    scope,
    item('line', '自动确认', { group: '用料', requires: ['confirm'] }),
    item('over', '超量比例', { group: '加工', type: 'DECIMAL', value: '0', defaultValue: '0', scale: 0 }),
  ];
  mock.query.mockResolvedValueOnce({ data: { version: 8, items: settings } });
  const { edit, group, toggle, change, save } = await mount();
  await edit();
  await group('用料');
  toggle('自动确认', 1);
  await settle();
  await save();
  expect(mock.warning).toHaveBeenCalledWith(expect.stringContaining('确认备料'));
  await group('计划');
  toggle('审核计划', 1);
  toggle('确认备料', 1);
  change('适用类型', '0');
  await group('加工');
  change('超量比例', '0.1');
  await settle();
  await save();
  expect(mock.warning).toHaveBeenCalledWith(expect.stringContaining('小数位数'));
  expect(mock.update).not.toHaveBeenCalled();
  change('超量比例', '4');
  await settle();
  await save();
  expect(mock.update).toHaveBeenCalledWith({
    version: 8,
    changes: [
      { code: 'review', value: 'true' },
      { code: 'confirm', value: 'true' },
      { code: 'scope', value: '0' },
      { code: 'line', value: 'true' },
      { code: 'over', value: '4' },
    ],
  });
});
it('启停、修改和逐字段修改分别受控，开关单独授权不允许改参数', async () => {
  mock.denied.add('automation:update');
  mock.denied.add('automation.ext_approve.edit');
  mock.denied.add('automation.ext_installment.edit');
  const { rows, edit, root } = await mount();
  expect(
    rows()
      .filter((row) => row.editable)
      .map((row) => row.code)
  ).toEqual(['generate']);
  await edit();
  expect(content(root)).toContain('按编码 · 只读');
  expect(all(root).filter((el) => el.type === 'switch')).toHaveLength(1);
});
it('跨组保留草稿，阻止缺少前置开关，混合保存仅传变更及原版本，防连点', async () => {
  const { root, edit, toggle, change, group, save } = await mount();
  await edit();
  toggle('自动审核', 1);
  await settle();
  await save();
  expect(mock.update).not.toHaveBeenCalled();
  expect(mock.warning).toHaveBeenCalledWith(expect.stringContaining('生成制单'));
  toggle('生成制单', 1);
  change('子款后缀', '5');
  await group('采购');
  change('损耗', '2.10');
  change('付款方式', '月结30天');
  await settle();
  const submit = all(root).find((el) => el.type === 'button' && content(el) === '保存并生效')!.props.onClick;
  await Promise.all([submit(), submit()]);
  expect(mock.update).toHaveBeenCalledOnce();
  expect(mock.update).toHaveBeenCalledWith({
    version: 7,
    changes: [
      { code: 'generate', value: 'true' },
      { code: 'approve', value: 'true' },
      { code: 'mode', value: '5' },
      { code: 'loss', value: '2.10' },
      { code: 'payType', value: '月结30天' },
    ],
  });
  expect(mock.success).toHaveBeenCalledOnce();
});
it('按仓库筛选库位，阻止跨仓与越界小数，保留长主键', async () => {
  const { edit, change, control, group, save } = await mount();
  await edit();
  await group('采购');
  change('收货仓库', warehouse);
  await settle();
  expect(control('库位').options).toEqual([{ value: bin, label: '甲库位', parentValue: warehouse }]);
  await save();
  expect(mock.update).not.toHaveBeenCalled();
  change('库位', bin);
  change('损耗', '2.101');
  await save();
  expect(mock.update).not.toHaveBeenCalled();
  change('损耗', '0');
  await save();
  expect(mock.update).toHaveBeenCalledWith({
    version: 7,
    changes: [
      { code: 'warehouse', value: warehouse },
      { code: 'bin', value: bin },
    ],
  });
});
it.each([30004, 30038])('结果未知或并发冲突 %s 后重新查询，不重放', async (code) => {
  mock.update.mockRejectedValueOnce({ code });
  const { edit, toggle, save, root } = await mount();
  await edit();
  toggle('生成制单', 1);
  await settle();
  await save();
  expect(mock.query).toHaveBeenCalledTimes(2);
  expect(mock.update).toHaveBeenCalledOnce();
  expect(content(root)).not.toContain('保存并生效');
});
it('提交前权限被撤回或登录态变化立即阻止请求', async () => {
  const { edit, toggle, save } = await mount();
  await edit();
  toggle('生成制单', 1);
  await settle();
  mock.denied.add('automation:toggle');
  await save();
  mock.denied.clear();
  mock.generation++;
  await save();
  expect(mock.update).not.toHaveBeenCalled();
});
it('依赖付款方式及仓库的开关须校验非空，允许明确清空库位', async () => {
  const { edit, toggle, change, save, group } = await mount();
  await edit();
  await group('采购');
  toggle('启用分期', 1);
  await settle();
  await save();
  expect(mock.update).not.toHaveBeenCalled();
  expect(mock.warning).toHaveBeenCalledWith(expect.stringContaining('设置「付款方式」'));
  change('付款方式', '月结');
  change('收货仓库', warehouse);
  change('库位', '');
  await save();
  expect(mock.update).toHaveBeenCalledWith({
    version: 7,
    changes: [
      { code: 'payType', value: '月结' },
      { code: 'installment', value: 'true' },
      { code: 'warehouse', value: warehouse },
      { code: 'bin', value: '' },
    ],
  });
});

it('保存并生效留在当前分组，以服务端回填值和新版本继续修改', async () => {
  const revised = items.map((entry) => entry.code === 'payType' ? { ...entry, value: '月结' } : entry);
  mock.update.mockResolvedValueOnce({ data: { version: 13, items: revised } })
    .mockResolvedValueOnce({ data: { version: 17, items: revised.map((entry) => entry.code === 'loss' ? { ...entry, value: '2.5' } : entry) } });
  const { edit, change, control, group, save, find, rows, root } = await mount();
  await edit();
  await group('采购');
  change('付款方式', '原付款');
  await settle();
  expect(find('panel')['save-changes']).toBeUndefined();
  const submit = all(root).find((el) => el.type === 'button' && content(el) === '保存并生效')!.props.onClick;
  await save();
  expect(find('panel').dirty).toBe(false);
  expect(control('付款方式').value).toBe('月结');
  expect(rows().find((entry) => entry.code === 'payType')?.value).toBe('月结');
  await submit();
  expect(mock.update).toHaveBeenCalledOnce();
  change('损耗', '2.5');
  await settle();
  await save();
  expect(mock.update).toHaveBeenLastCalledWith({ version: 13, changes: [{ code: 'loss', value: '2.5' }] });
});

it('已生效但未取得最新配置时保留提示，不再提交原版本', async () => {
  mock.update.mockResolvedValueOnce({ data: null });
  const { edit, toggle, save, find, root } = await mount();
  await edit();
  toggle('生成制单', 1);
  await settle();
  const saveAgain = all(root).find((el) => el.type === 'button' && content(el) === '保存并生效')!.props.onClick;
  await save();
  expect(find('panel').open).toBe(true);
  expect(content(root)).not.toContain('保存并生效');
  expect(mock.warning).toHaveBeenCalledWith(expect.stringContaining('配置已保存'));
  await saveAgain();
  expect(mock.update).toHaveBeenCalledOnce();
});
