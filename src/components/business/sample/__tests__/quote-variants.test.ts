import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { PAGE_SIZE } from '/@/constants/common-const';
import QuoteVariants from '../quote-variants.vue';
import { uniqueChoices, variantKey } from '../quote-variants';

vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: () => false }) }));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const colors = [
  { name: '红', code: 'R' },
  { name: '蓝', code: 'B' },
];
const sizes = [
  { name: 'S', code: '01' },
  { name: 'M', code: '02' },
];
const options = { color: colors, size: sizes, excluded: false };
const cleanup: (() => void)[] = [];
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

function mount(patch: Record<string, unknown> = {}) {
  const onApply = vi.fn();
  const app = renderer.createApp(QuoteVariants, {
    options,
    required: [],
    existing: new Set<string>(),
    remaining: 18,
    empty: false,
    onApply,
    ...patch,
  });
  for (const name of ['button', 'modal', 'alert', 'empty', 'segmented', 'pagination', 'space', 'tag', 'spin', 'checkbox']) {
    app.component('a-' + name, container(name));
  }
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { slots, attrs }) =>
        () =>
          h('table', attrs, [
            ...(attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...(attrs.dataSource as object[]).flatMap((record) => slots.bodyCell?.({ column: { dataIndex: 'state' }, record }) ?? []),
          ]),
    })
  );
  const root = node('root');
  app.mount(root);
  cleanup.push(() => app.unmount());
  const find = (type: string) => all(root).find((n) => n.type === type)?.props;
  const table = () => find('table')!;
  const select = () => table()['row-selection'];
  const page = () => find('pagination')!;
  const header = (field: string) => all(root).find((n) => n.type === 'header' && n.props.field === field)!.props;
  return { root, find, table, select, header, page, onApply };
}

describe('同款批量报价色码浏览框', () => {
  it('排除同名、同码、停用及授权范围外的候选，名称或编码不做模糊推断', () => {
    const rows = [
      { ...colors[0], id: '9213372036854775001' },
      { ...colors[0], code: 'R2', id: '9213372036854775002' },
      { ...colors[1], id: '9213372036854775003' },
      { name: '绿', code: 'B', id: '9213372036854775004' },
      { name: '紫', code: 'P', disabledFlag: true },
      { name: '黑', code: 'BK' },
      { name: '白', code: 'W' },
    ];
    expect(
      uniqueChoices(
        rows,
        ['红', '蓝', '绿', '紫', '白'].map((id) => ({ id, label: id }))
      )
    ).toEqual([{ name: '白', code: 'W' }]);
    expect(variantKey({ color: '蓝/深', size: 'S' })).not.toEqual(variantKey({ color: '蓝', size: '深/S' }));
  });
  it('颜色和尺码用真实档案键预览，子行主键不作关联，报价提交仍只含原始名称', async () => {
    const colorRows = [{ name: '红', code: 'R', id: '81', colorId: '91' }];
    const sizeRows = [{ name: 'S', code: '01', id: '82', sizeId: '92' }];
    const color = uniqueChoices(colorRows);
    const size = uniqueChoices(sizeRows);
    expect(color).toEqual([{ name: '红', code: 'R', colorId: '91' }]);
    expect(size).toEqual([{ name: 'S', code: '01', sizeId: '92' }]);
    const { root, table, select, onApply } = mount({ options: { color, size, excluded: false } });
    const row = table().dataSource[0];
    expect(row).toMatchObject({ colorId: '91', sizeId: '92' });
    select().onChange([row.key]);
    await settle();
    await click(root, '确认所选（1）');
    expect(onApply).toHaveBeenCalledExactlyOnceWith([{ color: '红', size: 'S' }], false);
  });

  it('不默认选择，现有组合、越过剩余草稿数、伪造勾选都不生效', async () => {
    const key = variantKey({ color: '红', size: 'S' });
    const { root, table, select, onApply } = mount({ remaining: 1, existing: new Set([key]) });
    expect(select().selectedRowKeys).toEqual([]);
    expect(select().hideSelectAll).toBe(true);
    const rows = table().dataSource;
    expect(select().getCheckboxProps(rows[0]).disabled).toBe(true);
    select().onChange([key, '非本页', rows[1].key, rows[2].key]);
    await settle();
    expect(select().selectedRowKeys).toEqual([]);
    select().onChange([key, '非本页', rows[2].key]);
    await settle();
    expect(select().getCheckboxProps(rows[1]).disabled).toBe(true);
    expect(content(root)).toContain('本批已有');
    expect(content(root)).toContain('已勾选');
    expect(content(root)).toContain('已达上限');
    await click(root, '确认所选（1）');
    expect(onApply).toHaveBeenCalledExactlyOnceWith([{ color: '蓝', size: 'S' }], false);
  });
  it('大组合只构造当前页，跨页勾选后按名称、编码筛选，剔除被筛掉的已选项', async () => {
    const color = Array.from({ length: 500 }, (_, i) => ({ name: '款色' + i, code: 'C' + i }));
    const size = Array.from({ length: 500 }, (_, i) => ({ name: '尺码' + i, code: 'D' + i }));
    const { root, page, table, select, header, onApply } = mount({ options: { color, size, excluded: false } });
    expect(page().total).toBe(250000);
    expect(table().dataSource).toHaveLength(PAGE_SIZE);
    const first = table().dataSource[0];
    select().onChange([first.key]);
    await settle();
    page().onChange(Math.ceil(250000 / PAGE_SIZE), PAGE_SIZE);
    await settle();
    const last = table().dataSource.at(-1);
    expect(last).toMatchObject({ color: '款色499', size: '尺码499' });
    select().onChange([first.key, last.key]);
    await settle();
    expect(select().selectedRowKeys).toEqual([first.key, last.key]);
    header('size').onFilter('D499');
    await settle();
    expect(page().current).toBe(1);
    expect(page().total).toBe(500);
    expect(select().selectedRowKeys).toEqual([last.key]);
    header('color').onFilter('款色499');
    await settle();
    expect(page().total).toBe(1);
    await click(root, '清除筛选和排序');
    expect(page().total).toBe(250000);
    await click(root, '确认所选（1）');
    expect(onApply).toHaveBeenCalledExactlyOnceWith([{ color: '款色499', size: '尺码499' }], false);
  });
  it('按尺码排序并用行点击、键盘勾选，切换单维时不沿用另一种范围的选择', async () => {
    const { root, find, table, select, header, onApply } = mount({ empty: true, remaining: 1 });
    header('size').onSort();
    await settle();
    const rows = table().dataSource;
    expect(rows.map((r: { size: string }) => r.size)).toEqual(['M', 'M', 'S', 'S']);
    table()['custom-row'](rows[0]).onClick({ detail: 1 });
    await settle();
    table()['custom-row'](rows[1]).onKeydown({ key: ' ', preventDefault: vi.fn() });
    await settle();
    expect(select().selectedRowKeys).toHaveLength(2);
    expect(find('checkbox')!.disabled).toBe(true);
    find('segmented')!.onChange('color');
    await settle();
    expect(select().selectedRowKeys).toEqual([]);
    expect(table().dataSource).toHaveLength(2);
    select().onChange([table().dataSource[0].key]);
    await settle();
    await click(root, '确认所选（1）');
    expect(onApply).toHaveBeenCalledExactlyOnceWith([{ color: '红', size: undefined }], true);
  });
  it('仅开放尺码时不展示颜色列，必填配置限制可选范围', () => {
    const { root, table, find } = mount({ options: { ...options, color: [] } });
    expect(content(root)).toContain('只分尺码');
    expect(find('segmented')).toBeUndefined();
    expect(table().columns.some((c: { dataIndex: string }) => c.dataIndex === 'color')).toBe(false);
    const required = mount({ required: ['color', 'size'] });
    expect(content(required.root)).toContain('色码组合');
    expect(required.find('segmented')).toBeUndefined();
  });
});
