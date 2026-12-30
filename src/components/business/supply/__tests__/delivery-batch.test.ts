import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import type { Values, Visible } from '../../design/page-design';
import Batch from '../delivery/batch.vue';

const api = vi.hoisted(() => ({ postRequest: vi.fn(), warning: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ ...api, getRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ permissionsReady: true, hasPermission: () => true, canViewField: () => true, canEditField: () => true }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { warning: api.warning, success: vi.fn() } }));
vi.mock('@ant-design/icons-vue', () => ({ PlusOutlined: () => null }));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({
  default: defineComponent({
    setup: (_, { slots }) => () => h('section', [...(slots.meta?.() ?? []), ...(slots.default?.() ?? [])]),
  }),
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('../../design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('../../design/matrix-field-cell.vue', () => ({ default: container('matrix') }));
vi.mock('../../design/inline', () => ({
  useInlineFields: () => ({
    ready: ref(true), dirty: ref(false), problem: ref(''), writable: ref(true), visible: fields, load: vi.fn(),
    design: { schema: ref(), shown: () => true, values: defaults, actionConfig: () => ({}) },
  }),
}));
const defaults = ref<Values>({});
const fields = ref<Visible[]>([]);
let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.clearAllMocks();
});

async function mount(kind: string) {
  defaults.value = { ext_num: ['0'], ext_private: ['不可提交'] };
  fields.value = ['ext_num', 'ext_private'].map((code) => ({
    create: code === 'ext_num', edit: true, options: [],
    field: { code, name: '实测', kind: 'NUMBER', active: true, searchable: code === 'ext_num', required: true, anchor: 'record', inList: true },
  }));
  api.postRequest.mockResolvedValue({ data: ['1', '2'] });
  const root = node('root');
  const app = renderer.createApp(Batch, { kind });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['a-button', 'a-alert', 'a-pagination', 'a-form', 'a-form-item', 'a-input', 'a-typography-text', 'a-space', 'a-select', 'a-date-picker'])
    app.component(name, container(name));
  app.component('a-table', defineComponent({
    setup: (_, { attrs, slots }) => () => {
      const columns = attrs.columns as object[];
      return h('table', attrs, [
        ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
        ...(attrs.dataSource as object[]).map((record) => h('tr',
          columns.map((column) => h('td', slots.bodyCell?.({ column, record }) ?? [])))),
      ]);
    },
  }));
  const instance = app.mount(root) as unknown as { show: () => Promise<void> };
  unmount = () => app.unmount();
  await instance.show();
  await settle();
  const rows = () => all(root).find((entry) => entry.type === 'table')!.props.dataSource;
  const cell = (i: number) => all(root).filter((entry) => entry.type === 'matrix')[i].props;
  const header = (key: string) => all(root).find((entry) => entry.type === 'header' && entry.props.field === key)!.props;
  Object.assign(rows()[0].values, { purchaseId: '9007199254740993', batch: 'B1', quantity: '1' });
  rows()[0].options = [{ label: '蓝布', value: '9007199254740993' }];
  await settle();
  return { root, rows, cell, header };
}

describe.each(['FabricDelivery', 'AccessoryDelivery'])('%s 批量送货', (kind) => {
  it('逐行覆盖、清空必填、独立复制、恢复共同值和授权裁剪', async () => {
    const { root, rows, cell, header } = await mount(kind);
    expect(header('ext_private').resizeOnly).toBe(true);
    cell(1).onChange(fields.value[1], ['13']);
    cell(0).onChange(fields.value[0], ['0.0000000001']);
    await click(root, '复制');
    rows()[1].values.quantity = '2';
    expect(rows()[1].overrides).toEqual({ ext_num: ['0.0000000001'] });
    cell(0).onChange(fields.value[0], []);
    await click(root, '保存草稿');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('第 1 行'));
    expect(api.postRequest).not.toHaveBeenCalled();
    await click(root, '沿用共同值');
    await click(root, '保存草稿');
    const [path, body] = api.postRequest.mock.lastCall!;
    expect(path).toBe('/admin/supply/' + kind + '/deliveries');
    expect(body.rows.map((r: { extensions: Values }) => r.extensions)).toEqual([{ ext_num: ['0'] }, { ext_num: ['0.0000000001'] }]);
    expect(rows()).toHaveLength(2);
    const panel = all(root).find(item => item.type === 'record-panel')!;
    expect(panel.props.open).toBe(true);
    expect(panel.props.dirty).toBe(false);
    expect(panel.props['save-changes']).toBeUndefined();
    expect(all(root).some(item => item.props['aria-label'] === '选择已保存的单据')).toBe(true);
  });

  it('面辅料偏好独立，隐藏选填列不丢输入、必填列或操作，跨页复制定位新行', async () => {
    const { root, rows, header } = await mount(kind);
    const operator = all(root).find((entry) => entry.type === 'operator')!.props;
    expect(operator['table-id']).toBe(kind === 'FabricDelivery' ? 31403 : 31404);
    const options = operator['model-value'];
    rows()[0].values.remark = '选填备注';
    expect(options.map((col: { key: string }) => col.key)).not.toContain('ext_num');
    operator['onUpdate:modelValue']([]);
    await settle();
    expect(header('ext_num')).toBeDefined();
    expect(rows()[0].values.batch).toBe('B1');
    for (let i = 0; i < 10; i++) await click(root, '复制');
    expect(rows()).toHaveLength(1);
    expect(rows()[0].key).toBe(11);
    rows()[0].values.quantity = '20';
    operator['onUpdate:modelValue'](options);
    await settle();
    header('quantity').onFilter('20');
    await settle();
    expect(rows().map((row: { key: number }) => row.key)).toEqual([11]);
    operator.refresh();
    await settle();
    expect(rows()[0].key).toBe(1);
    expect(rows()[0].values.remark).toBe('选填备注');
  });

  it('共同必填值可逐行补齐，按动态值排序编辑不串行，隐藏行不能直接提交', async () => {
    const { root, rows, cell, header } = await mount(kind);
    defaults.value = {};
    cell(0).onChange(fields.value[0], ['2.2']);
    await click(root, '复制');
    rows()[1].values.quantity = '3';
    cell(2).onChange(fields.value[0], ['2.11']);
    header('ext_num').onSort();
    await settle();
    expect(rows()[0].values.quantity).toBe('3');
    cell(0).onChange(fields.value[0], ['2.12']);
    header('purchaseId').onFilter('蓝布');
    header('quantity').onFilter('3');
    await settle();
    expect(rows()).toHaveLength(1);
    await click(root, '保存草稿');
    expect(api.postRequest).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(2);
    await click(root, '保存草稿');
    expect(api.postRequest.mock.lastCall![1].rows.map((r: { extensions: Values }) => r.extensions.ext_num))
      .toEqual([['2.2'], ['2.12']]);
  });
});
