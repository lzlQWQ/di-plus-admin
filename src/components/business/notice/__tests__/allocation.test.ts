import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import type { Kind, Notice, NoticeOption } from '/@/api/business/notice/notice-model';
import Allocation from '../allocation.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), warning: vi.fn(), denied: new Set<string>(), reset: vi.fn() }));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, info: vi.fn() } }));
vi.mock('@ant-design/icons-vue', () => ({ SearchOutlined: () => null }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has('write:' + resource + '.' + key),
  }),
}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots, expose }) {
      expose({ reset: api.reset, hasQuery: false });
      return () => {
        const rows = attrs['data-source'] as Record<string, unknown>[];
        const columns = attrs.columns as { dataIndex: string }[];
        const custom = attrs['custom-row'] as ((row: object, index: number) => object) | undefined;
        return h('table', attrs, [
          slots.action?.(),
          ...rows.map((record, index) =>
            h(
              'row',
              custom?.(record, index),
              columns.map((column) => slots.bodyCell?.({ record, column, text: record[column.dataIndex] }))
            )
          ),
        ]);
      };
    },
  }),
}));

const component = Allocation as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../allocation.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const template = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', template.code)(Vue);
}

const first = '9007199254740993124';
const second = '9007199254740993125';
const lot = { value: '9007199254740993142', label: 'LOT-01', remaining: '10.00000001' };
const record: Notice = {
  id: '9007199254740993123',
  version: 0,
  status: 'APPROVED',
  sourceType: 'plan',
  sourceId: '12',
  warehouseId: '45',
  lines: [
    {
      id: first,
      demand: 'A',
      demandLabel: '来源甲',
      materialIdLabel: '物料甲',
      spec: '规格甲',
      color: '紫色',
      unit: '米',
      quantity: '5.00000001',
      remaining: '50',
    },
    { id: second, demand: 'B', demandLabel: '来源乙', materialIdLabel: '物料乙', unit: '米', quantity: '2.25', remaining: '20' },
  ],
};
const allocated: Notice = {
  ...record,
  status: 'ALLOCATED',
  allocations: [
    { lineId: first, lotId: '101', lotIdLabel: '批次甲', allocatedQuantity: '5' },
    { lineId: first, lotId: '102', lotIdLabel: '批次乙', allocatedQuantity: '1E-8' },
    { lineId: second, lotId: '101', lotIdLabel: '批次甲', allocatedQuantity: '2.25' },
  ],
};

const cleanups: (() => void)[] = [];
beforeEach(() => {
  api.denied.clear();
  api.getRequest.mockReset().mockResolvedValue({ data: [lot] });
});
afterEach(() => cleanups.splice(0).forEach((fn) => fn()));

function mount(notice = record, kind: Kind = 'fabric') {
  const app = renderer.createApp(Allocation, { kind, notice, busy: false });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of [
    'a-button',
    'a-form',
    'a-radio-group',
    'a-radio-button',
    'a-tag',
    'a-checkbox',
    'a-input',
    'a-textarea',
    'a-alert',
    'router-link',
  ]) {
    app.component(tag, container(tag));
  }
  const root = node('root');
  const editor = app.mount(root) as InstanceType<typeof Allocation>;
  cleanups.push(() => app.unmount());
  const find = (tag: string) => all(root).find((item) => item.type === tag)!.props;
  const tables = () => all(root).filter((item) => item.type === 'table');
  const overview = () => tables()[0].props;
  const detail = () => tables()[1].props;
  const row = (index: number) => all(tables()[0]).filter((item) => item.type === 'row')[index].props;
  const select = async (index: number) => {
    row(index).onClick({ detail: 1, target: { closest: () => null } });
    await settle();
  };
  const manual = async (value = true) => {
    find('a-radio-group')['onUpdate:value'](value);
    await settle();
  };
  return { editor, root, find, overview, detail, row, select, manual };
}

describe('领料通知整表选批', () => {
  it('整表按原始行键联动，保留切行输入与共享库存，补齐后整单提交', async () => {
    const { editor, root, find, overview, detail, row, select, manual } = mount();
    await manual();
    expect(overview()['table-id']).toBe(TABLE_ID_CONST.BUSINESS.NOTICE_ALLOCATION_OVERVIEW);
    expect(overview()['data-source']).toMatchObject([
      { id: first, quantity: '5.00000001', allocatedQuantity: '0', difference: '5.00000001', state: '待配' },
      { id: second, difference: '2.25' },
    ]);
    expect(row(0)['aria-current']).toBe(true);
    expect(editor.dirty).toBe(false);
    await select(1);
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/notice/fabric/options', expect.objectContaining({ demand: 'B' }));
    expect(editor.dirty).toBe(false);
    await click(root, '补齐本行');
    expect(editor.dirty).toBe(true);
    expect(overview()['data-source'][1]).toMatchObject({ allocatedQuantity: '2.25', difference: '0', state: '已配齐' });
    await select(0);
    expect(detail()['data-source'][0].others).toBe('2.25');
    find('decimal')['onUpdate:value']('5.00000002');
    await settle();
    expect(overview()['data-source'][0]).toMatchObject({ allocatedQuantity: '5.00000002', difference: '-0.00000001', state: '超配' });
    await select(1);
    expect(editor.submit()).toBe(false);
    await settle();
    expect(api.reset).toHaveBeenCalledOnce();
    expect(row(0)['aria-current']).toBe(true);
    expect(find('decimal').value).toBe('5.00000002');
    find('decimal')['onUpdate:value']('5.00000001');
    await settle();
    await manual(false);
    expect(editor.submit()).toBeUndefined();
    await manual();
    expect(content(root)).toContain('已配齐 2 / 2 行');
    expect(editor.submit()).toEqual([
      { lineId: second, lotId: lot.value, quantity: '2.25' },
      { lineId: first, lotId: lot.value, quantity: '5.00000001' },
    ]);
  });

  it('扫码未处理禁止切行，完成后键盘可选另一行，未清空的分配保留在原行', async () => {
    const { editor, root, find, row, overview, manual } = mount(record, 'accessory');
    await manual();
    find('a-checkbox')['onUpdate:checked'](true);
    await settle();
    find('a-textarea')['onUpdate:value'](lot.label);
    await settle();
    expect(row(1)['aria-disabled']).toBe(true);
    expect(row(1).onClick).toBeFalsy();
    expect(row(1).onKeydown).toBeFalsy();
    expect(editor.dirty).toBe(true);
    expect(editor.submit()).toBe(false);
    await click(root, '按扫码顺序配库');
    row(1).onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/notice/accessory/options', expect.objectContaining({ demand: 'B' }));
    expect(overview()['data-source'][0].state).toBe('已配齐');
    await click(root, '补齐本行');
    expect(editor.submit()).toContainEqual({ lineId: first, lotId: lot.value, quantity: '5.00000001', scanCode: lot.label });
  });

  it('请求未完成仍可切行，旧批次迟到不覆盖当前行', async () => {
    let finish!: (value: { data: NoticeOption[] }) => void;
    api.getRequest.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const { manual, select, detail, row, editor } = mount();
    await manual();
    expect(row(0)['aria-busy']).toBe(true);
    await select(1);
    finish({ data: [{ ...lot, label: '已切走的批次' }] });
    await settle();
    expect(detail()['data-source'][0].label).toBe(lot.label);
    expect(row(1)['aria-busy']).toBe(false);
    expect(editor.dirty).toBe(false);
  });

  it('清空只作用于当前行，最后一行清空后恢复未修改状态', async () => {
    const { root, editor, manual, select, overview } = mount();
    await manual();
    await click(root, '补齐本行');
    await select(1);
    await click(root, '补齐本行');
    await click(root, '清空本行');
    expect(overview()['data-source']).toMatchObject([{ state: '已配齐' }, { state: '待配', allocatedQuantity: '0' }]);
    expect(editor.dirty).toBe(true);
    await select(0);
    await click(root, '清空本行');
    expect(editor.dirty).toBe(false);
    expect(editor.submit()).toBe(false);
  });

  it('独立领用只跳到对应的其他出库，不把追溯主键送到加工领料', () => {
    const targetId = '9007199254740993198';
    const { detail } = mount({
      ...allocated, sourceType: 'stock', sourceId: allocated.warehouseId, status: 'TRANSFERRED',
      allocations: [{ ...allocated.allocations![0], targetKind: 'otherout', targetId, targetIdLabel: '其他出库甲' }],
    });
    expect(detail()['data-source'][0].targetLink).toEqual({ path: '/business/stock/otherout/list', query: { usageId: targetId } });
  });

  it('历史跨批次合计，按明细查看后可返回全部，不查询可用库存', async () => {
    const { root, overview, detail, select, editor } = mount(allocated);
    expect(overview()['data-source'][0]).toMatchObject({ allocatedQuantity: '5.00000001', difference: '0', state: '已配齐' });
    expect(detail()['data-source']).toHaveLength(3);
    await select(0);
    expect(detail()['data-source'].map((entry: { lineId: string }) => entry.lineId)).toEqual([first, first]);
    await select(1);
    expect(detail()['data-source']).toMatchObject([{ lineId: second, allocatedQuantity: '2.25' }]);
    await click(root, '查看全部记录');
    expect(detail()['data-source']).toHaveLength(3);
    expect(api.getRequest).not.toHaveBeenCalled();
    expect(editor.dirty).toBe(false);
    expect(editor.submit()).toBe(false);
  });

  it('只有配库数量查看权时仍按行精确汇总，缺失记录数值时不按零展示', async () => {
    api.denied.add('noticeFabric.lotId');
    const { root, overview, detail, select } = mount({
      ...allocated,
      lines: [{ ...record.lines![0], quantity: '9999999999999999.99999999' }, record.lines![1]],
      allocations: [
        { lineId: first, allocatedQuantity: '9999999999999999.99999998' },
        { lineId: first, allocatedQuantity: '1E-8' },
        { lineId: second },
      ],
    });
    expect(overview()['data-source']).toMatchObject([
      { allocatedQuantity: '9999999999999999.99999999', difference: '0', state: '已配齐' },
      { allocatedQuantity: undefined, difference: undefined, state: '待核对' },
    ]);
    await select(0);
    expect(content(root)).toContain('9999999999999999.99999999');
    expect(detail()['data-source']).toHaveLength(2);
    expect(detail().columns).not.toContainEqual(expect.objectContaining({ dataIndex: 'lotIdLabel' }));
  });

  it('无权字段及派生量不进入清单、当前行说明和历史，缺少配库查看权时整组隐藏', async () => {
    for (const key of ['noticeFabric.quantity', 'noticeFabric.spec', 'noticeFabric.lotId', 'order:materialplan:query']) api.denied.add(key);
    const { root, overview, detail, select } = mount(allocated);
    await select(0);
    expect(content(root)).not.toMatch(/5\.00000001|待配|已配齐|规格甲|批次甲|来源甲/);
    expect(overview().columns.map((column: { dataIndex: string }) => column.dataIndex)).toEqual([
      'idx',
      'materialIdLabel',
      'color',
      'unit',
      'lineRemark',
    ]);
    expect(detail()['data-source'][0].allocatedQuantity).toBeUndefined();
    api.denied.add('noticeFabric.allocations');
    expect(content(mount(allocated).root)).toBe('');
  });
});
