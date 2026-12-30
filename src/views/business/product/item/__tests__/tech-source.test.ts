import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref, type App } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { PAGE_SIZE } from '/@/constants/common-const';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import type { Item } from '/@/api/business/product/item/item-model';
import type { Line } from '/@/api/business/product/item/item-measure-model';
import TechSourceBrowser, { type SourceChoice } from '../components/tech-source-browser.vue';
import ItemMeasure from '../components/item-measure.vue';

const api = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), current: vi.fn(), warning: vi.fn(), user: vi.fn() }));
vi.mock('/@/api/business/product/item/item-measure-api', () => ({ measureApi: api, measureExcel: vi.fn() }));
vi.mock('/@/components/support/excel-import/ExcelImport.vue', () => ({ default: 'excel-import' }));
vi.mock('/@/components/business/archive-text.vue', () => ({ default: 'archive-text' }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: 'row-cell' }));
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: 'row-settings' }));
vi.mock('/@/components/business/product/product-photo.vue', () => ({ default: 'product-photo' }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: 'header' }));
vi.mock('/@/components/business/design/page-design', async (load) => {
  const base = await load<typeof import('/@/components/business/design/page-design')>();
  return { ...base, useDesign: () => ({ busy: ref(false), designing: ref(false), callable: () => false }) };
});
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: api.user }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}),
  isCurrentSession: api.current,
  isStaleSessionError: () => false,
  readSaveFailure: vi.fn(),
}));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({
  Modal: { confirm: vi.fn() },
  message: { warning: api.warning, info: vi.fn(), success: vi.fn() },
  theme: { useToken: () => ({ token: ref({}) }) },
}));

let running: App<TestNode> | undefined;
const staff = reactive({
  sessionGeneration: 1,
  permissionVersion: 1,
  permissionsReady: true,
  blocked: '',
  noEdit: '',
  hasPermission: (permission: string) => !permission.includes('import') && !permission.includes('export'),
  canViewField(resource: string, field: string) {
    return this.blocked !== resource + '.' + field;
  },
  canEditField(resource: string, field: string) {
    return this.noEdit !== resource + '.' + field;
  },
});
beforeEach(() => {
  vi.clearAllMocks();
  staff.blocked = '';
  staff.noEdit = '';
  api.user.mockReturnValue(staff);
  api.current.mockReturnValue(true);
});
afterEach(() => {
  running?.unmount();
  running = undefined;
});
async function mount(app: App<TestNode>) {
  running = app;
  const root = node('root');
  for (const tag of [
    'modal',
    'radio-group',
    'button',
    'alert',
    'empty',
    'tabs',
    'tab-pane',
    'input',
    'tag',
    'select',
    'space',
    'pagination',
    'spin',
  ]) {
    app.component('a-' + tag, container(tag));
  }
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { attrs, slots }) =>
        () => {
          const columns = attrs.columns as object[];
          return h('table', attrs, [
            ...columns.flatMap((column) => slots.headerCell?.({ column }) || []),
            ...(attrs.dataSource as object[]).map((record) =>
              h(
                'tr',
                columns.flatMap((column) => slots.bodyCell?.({ column, record }) || [])
              )
            ),
          ]);
        },
    })
  );
  app.mount(root);
  await settle();
  return root;
}
const find = (scope: TestNode, type: string) => all(scope).find((el) => el.type === type)!;
const dialog = (root: TestNode) => find(root, 'modal');
const table = (scope: TestNode) => find(scope, 'table').props;
const button = (root: TestNode, label: string) => all(root).find((el) => el.type === 'button' && content(el).trim() === label)!.props;
const selection = (scope: TestNode) => table(scope)['row-selection'] || table(scope).rowSelection;
const sourceColumn = (scope: TestNode, field: string) => all(scope).find((el) => el.type === 'header' && el.props.field === field)!.props;
async function select(scope: TestNode, keys: string[]) {
  selection(scope).onChange(keys);
  await settle();
}
async function browser(rows: SourceChoice[], remaining = 200, fillFirst = false) {
  const applied = vi.fn(),
    cancelled = vi.fn(),
    sourceId = ref('A');
  const app = renderer.createApp({
    render: () =>
      h(TechSourceBrowser, {
        title: '选择来源',
        action: '带入所选',
        empty: '暂无明细',
        tableId: TABLE_ID_CONST.ITEM_TECH.copyFee,
        rows,
        remaining,
        fillFirst,
        sourceId: sourceId.value,
        fields: [
          { key: 'name', title: '部位' },
          { key: 'price', title: '金额', numeric: true },
          { key: 'row_note', title: '仅展示', searchable: false },
        ],
        onApply: applied,
        onCancel: cancelled,
      }),
  });
  return { root: await mount(app), applied, cancelled, sourceId };
}
const first = '9223372036854775806';
const second = '9223372036854775807';
const options: SourceChoice[] = [
  { key: first, values: { name: '胸围', price: '2.11' } },
  { key: second, values: { name: '肩宽', price: '2.2' } },
  { key: '7', values: { name: '下摆' }, blocked: '本款已有相同组合' },
];
describe('技术资料选择框', () => {
  it('默认空选，点击当前行不自动带入，批量全选排除不可用行，取消无写入', async () => {
    const { root, applied, cancelled } = await browser(options);
    expect(button(root, '带入所选（0）').disabled).toBe(true);
    expect(selection(root).getCheckboxProps(options[2]).disabled).toBe(true);
    const customRow = table(root)['custom-row'] || table(root).customRow;
    customRow(options[1]).onClick({ detail: 1 });
    await settle();
    expect(selection(root).selectedRowKeys).toEqual([]);
    await click(root, '全选匹配项（2）');
    expect(selection(root).selectedRowKeys).toEqual([first, second]);
    await click(root, '取消');
    expect(cancelled).toHaveBeenCalledOnce();
    expect(applied).not.toHaveBeenCalled();
  });
  it('表头排序不改带入顺序，按实际金额比较，保留字符串主键', async () => {
    const { root, applied } = await browser(options.slice(0, 2));
    await select(root, [second, first]);
    sourceColumn(root, 'price').onSort();
    await settle();
    expect(table(root).dataSource[0].key).toBe(first);
    sourceColumn(root, 'price').onSort();
    await settle();
    expect(table(root).dataSource[0].key).toBe(second);
    await click(root, '带入所选（2）');
    expect(applied).toHaveBeenCalledWith([first, second]);
  });
  it('表头筛选和搜索只留下匹配项，重置不恢复以前隐藏的选择', async () => {
    const { root, applied } = await browser(options);
    await select(root, [first, second]);
    sourceColumn(root, 'name').onFilter('肩');
    await settle();
    expect(selection(root).selectedRowKeys).toEqual([second]);
    await select(root, [first, second, '7']);
    await click(root, '带入所选（1）');
    expect(applied).toHaveBeenLastCalledWith([second]);
    await click(root, '重置');
    expect(selection(root).selectedRowKeys).toEqual([second]);
    find(root, 'input').props['onUpdate:value']('胸围');
    await settle();
    expect(selection(root).selectedRowKeys).toEqual([]);
    expect(table(root).dataSource.map((r: SourceChoice) => r.key)).toEqual([first]);
  });
  it('关闭搜索的扩展字段只展示，关键词和表头都不能据此筛选', async () => {
    const { root } = await browser([{ key: first, values: { name: '袖口', row_note: '秋季样衣' } }]);
    expect(content(root)).toContain('秋季样衣');
    expect(sourceColumn(root, 'row_note').resizeOnly).toBe(true);
    find(root, 'input').props['onUpdate:value']('秋季');
    await settle();
    expect(table(root).dataSource).toHaveLength(0);
  });
  it('满 200 行时仍允许勾一项补原行空位，不能再额外新增', async () => {
    const { root, applied } = await browser(options, 0, true);
    await select(root, [first, second]);
    expect(button(root, '带入所选（2）').disabled).toBe(true);
    await select(root, [second]);
    await click(root, '带入所选（1）');
    expect(applied).toHaveBeenCalledWith([second]);
  });
  it('切页可继续勾选，切来源清空原选择、搜索和分页', async () => {
    const rows = Array.from({ length: PAGE_SIZE + 2 }, (_, index) => ({ key: 'n' + index, values: { name: '行' + index } }));
    const { root, sourceId, applied } = await browser(rows);
    await select(root, ['n0']);
    find(root, 'pagination').props.onChange(2, PAGE_SIZE);
    await settle();
    expect(table(root).dataSource).toHaveLength(2);
    expect(selection(root).selectedRowKeys).toEqual(['n0']);
    await select(root, ['n0', 'n' + PAGE_SIZE]);
    await click(root, '带入所选（2）');
    expect(applied).toHaveBeenCalledWith(['n0', 'n' + PAGE_SIZE]);
    sourceId.value = 'B';
    await settle();
    expect(selection(root).selectedRowKeys).toEqual([]);
    expect(find(root, 'pagination').props.current).toBe(1);
  });
  it('余量只计新增，过量确认和手动伪造确认都无法触发带入', async () => {
    const { root, applied } = await browser([...options, { key: 'edit', update: true, values: { name: '腰围' } }], 1);
    await select(root, [first, second, 'edit']);
    const action = button(root, '带入所选（3）');
    expect(action.disabled).toBe(true);
    action.onClick();
    expect(applied).not.toHaveBeenCalled();
    await select(root, [first, 'edit']);
    await click(root, '带入所选（2）');
    expect(applied).toHaveBeenCalledWith([first, 'edit']);
  });
  it('同一业务键因目标款色未匹配会合并时要求只选一项', async () => {
    const { root } = await browser(options.slice(0, 2).map((r) => ({ ...r, unique: '相同分类' })));
    await select(root, [first, second]);
    expect(button(root, '带入所选（2）').disabled).toBe(true);
    await select(root, [first]);
    expect(button(root, '带入所选（1）').disabled).toBe(false);
  });
});

const sample: Item = {
  id: '77',
  version: 2,
  sizes: ['S', 'M', 'L'].map((code, i) => ({ id: String(61 + i), code, name: code, sortOrder: i + 1, sizeId: i ? String(181 + i) : undefined })),
  measurements: [
    { position: '胸围', sizeCode: 'S', length: '52.2000', tolerance: '0.5' },
    { position: '胸围', sizeCode: 'M', length: '56.22' },
    { position: '肩宽', sizeCode: 'L', length: '44' },
    { position: '腰围', sizeCode: 'XS', length: '32' },
    { position: '裤脚', sizeCode: 'S', length: '24' },
    { position: ' 裤脚 ', sizeCode: ' S ', length: '25' },
    { position: '下摆', sizeCode: 'M', length: '0' },
  ],
};
const base: Line = { id: '51', name: '胸围', styleSize: 'M', measureUnit: 'cm', measureValue: '52', stepBefore: '1', stepAfter: '2' };
const previous: Line = { id: '52', name: '胸围', styleSize: 'L', measureUnit: 'cm', measureValue: '60', remark: '原备注' };
async function setupMeasure(rows: Line[] = [base]) {
  api.read.mockResolvedValue({ data: { version: 3, approvedFlag: false, rows } });
  let serial = 700;
  api.save.mockImplementation(async (_id: string, _group: string, input: { version: number; rows: Line[] }) => ({
    data: {
      version: input.version + 1,
      approvedFlag: false,
      rows: input.rows.map((row) => ({
        ...rows.find((before) => before.id === row.id),
        ...row,
        id: row.id ?? String(++serial),
      })),
    },
  }));
  return mount(renderer.createApp(ItemMeasure, { item: sample, blocked: false }));
}
async function enterSize(root: TestNode, value: string) {
  const input = all(root).find((el) => el.type === 'input' && el.props['aria-label'] === '尺寸 *')!;
  expect(input.props.disabled).toBe(false);
  input.props['onUpdate:value'](value);
  await settle();
}
const picked = (name: string, size: string) => JSON.stringify([name, size]);
async function gradeBrowser(root: TestNode) {
  await select(root, [base.id!]);
  await click(root, '按基码推算');
  return dialog(root);
}
describe('尺寸推码的选择与落单', () => {
  it.each([
    { state: '普通', blocked: false, disabledFlag: false, hint: '' },
    { state: '主档暂锁', blocked: true, disabledFlag: false, hint: '请先保存款号资料或放弃主表修改，再维护本页。' },
    { state: '停用', blocked: false, disabledFlag: true, hint: '已停用款号仅可查看。' },
  ])('$state 款号首读失败应提示，重复点击当前组不重试，手动刷新可恢复合法空表', async ({ blocked, disabledFlag, hint }) => {
    api.read.mockRejectedValueOnce(new Error('读取中断')).mockResolvedValueOnce({ data: { version: 0, approvedFlag: false, rows: [] } });
    const root = await mount(renderer.createApp(ItemMeasure, { item: { ...sample, disabledFlag }, blocked }));
    expect(api.read).toHaveBeenCalledOnce();
    expect(api.read).toHaveBeenLastCalledWith(sample.id, 'grade', {});
    expect(find(root, 'alert').props).toMatchObject({ type: 'warning', message: '读取失败，请刷新本页重试。' });
    expect(find(root, 'table')).toBeUndefined();

    await find(root, 'tabs').props.onChange('grade');
    await settle();
    expect(api.read).toHaveBeenCalledOnce();
    expect(find(root, 'table')).toBeUndefined();

    await click(root, '刷新');
    expect(api.read).toHaveBeenCalledTimes(2);
    expect(api.read).toHaveBeenLastCalledWith(sample.id, 'grade', {});
    expect(table(root).dataSource).toEqual([]);
    if (hint) expect(find(root, 'alert').props).toMatchObject({ type: 'info', message: hint });
    else expect(find(root, 'alert')).toBeUndefined();
    expect(api.save).not.toHaveBeenCalled();
  });
  it('款码候选按来源尺码展示，手录同码、已存快照和写入内容均不附加档案字段', async () => {
    const root = await setupMeasure();
    const field = all(root).find((el) => el.type === 'select' && el.props.placeholder === '选择款码')!;
    field.props.onDropdownVisibleChange(true);
    await settle();
    expect(field.props.options).toEqual([
      { label: 'S', value: 'S' },
      { label: 'M', value: 'M', referenceText: '尺码·测试 尺码 #182' },
      { label: 'L', value: 'L', referenceText: '尺码·测试 尺码 #183' },
    ]);
    expect(button(root, '保存尺寸推码').disabled).toBe(true);
    field.props['onUpdate:value']('L');
    field.props.onDropdownVisibleChange(false);
    await settle();
    expect(field.props.options[2]).toEqual({ label: 'L', value: 'L' });
    await click(root, '保存尺寸推码');
    expect(api.save).toHaveBeenCalledWith('77', 'grade', { version: 3, rows: [{ id: '51', styleSize: 'L' }] }, {});
  });
  it('保存保持表头查排及勾选，只提交变更列并保留筛选隐藏的明细', async () => {
    const hidden = { ...base, name: '肩宽', id: '53', measureValue: '36' };
    const root = await setupMeasure([base, hidden, previous]);
    sourceColumn(root, 'name').onFilter('胸围');
    sourceColumn(root, 'measureValue').onSort();
    await settle();
    sourceColumn(root, 'measureValue').onSort();
    await settle();
    expect(table(root).dataSource.map((row: Line) => row.id)).toEqual(['52', '51']);
    await select(root, ['52']);
    await enterSize(root, '63');
    await click(root, '保存尺寸推码');
    expect(api.save).toHaveBeenLastCalledWith('77', 'grade', {version: 3, rows: [{id: '51'}, {id:'53'}, {id:'52', measureValue:'63'}]}, {});
    expect(table(root).dataSource.map((row: Line) => row.id)).toEqual(['52', '51']);
    expect(selection(root).selectedRowKeys).toEqual(['52']);
    expect(button(root, '保存尺寸推码').disabled).toBe(true);
    await enterSize(root, '64');
    await click(root, '保存尺寸推码');
    expect(api.save).toHaveBeenLastCalledWith('77', 'grade', {version: 4, rows: [{id: '51'}, {id:'53'}, {id:'52', measureValue:'64'}]}, {});
  });
  it('权限版本切换时重新读取并丢弃晚到的保存响应，不保留旧记录选择', async () => {
    const root = await setupMeasure();
    await select(root, ['51']);
    await enterSize(root, '63');
    let finish!: (reply: unknown) => void;
    api.save.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    const pending = click(root, '保存尺寸推码');
    await settle();
    api.read.mockResolvedValueOnce({data: { version: 8, approvedFlag: false, rows: [{...base,id:'91',measureValue:'57'}]}});
    staff.permissionVersion++;
    await settle();
    finish({data: {version: 4, approvedFlag: false, rows: [{...base, measureValue:'63'}]}});
    await pending;
    expect(table(root).dataSource).toMatchObject([{id:'91',measureValue:'57'}]);
    expect(selection(root).selectedRowKeys).toEqual([]);
    expect(button(root,'保存尺寸推码').disabled).toBe(true);
  });
  it('服务端返回回退版本时标记已保存待核对，不允许重复提交', async () => {
    const root = await setupMeasure();
    await enterSize(root, '61');
    api.save.mockResolvedValueOnce({data: { version: 2, approvedFlag: false, rows: [base]}});
    await click(root, '保存尺寸推码');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('尺寸推码已保存'));
    expect(button(root, '保存尺寸推码').disabled).toBe(true);
    await button(root, '保存尺寸推码').onClick();
    expect(api.save).toHaveBeenCalledOnce();
  });
  it('先浏览逐行状态，选单位和勾选后只提交选中的尺寸，不猜公差', async () => {
    const root = await setupMeasure();
    await click(root, '带入尺寸表');
    const chooser = dialog(root);
    const choices: SourceChoice[] = table(chooser).dataSource;
    expect(choices.map((item) => item.blocked)).toEqual([
      undefined,
      '已有相同部位和款码',
      undefined,
      '无可用款码',
      '来源部位和款码重复',
      '来源部位和款码重复',
      '尺寸无效',
    ]);
    expect(new Set(choices.map((item) => item.key)).size).toBe(choices.length);
    expect(selection(chooser).selectedRowKeys).toEqual([]);
    await select(chooser, [picked('胸围', 'S')]);
    expect(button(chooser, '带入所选（1）').disabled).toBe(true);
    find(chooser, 'radio-group').props['onUpdate:value']('in');
    await settle();
    await click(chooser, '带入所选（1）');
    expect(table(root).dataSource).toHaveLength(2);
    await click(root, '保存尺寸推码');
    expect(api.save).toHaveBeenCalledWith(
      '77',
      'grade',
      { version: 3, rows: [{ id: '51' }, { name: '胸围', styleSize: 'S', measureUnit: 'in', measureValue: '52.2' }] },
      {}
    );
  });
  it('取消或会话过期都不改草稿，重新打开后不沿用单位或勾选', async () => {
    const root = await setupMeasure();
    await click(root, '带入尺寸表');
    find(dialog(root), 'radio-group').props['onUpdate:value']('cm');
    await click(root, '全选匹配项（2）');
    await click(root, '取消');
    expect(table(root).dataSource).toHaveLength(1);
    await click(root, '带入尺寸表');
    expect(find(dialog(root), 'radio-group').props.value).toBeUndefined();
    expect(selection(dialog(root)).selectedRowKeys).toEqual([]);
    find(dialog(root), 'radio-group').props['onUpdate:value']('cm');
    await click(root, '全选匹配项（2）');
    api.current.mockReturnValue(false);
    await click(root, '带入所选（2）');
    await click(root, '取消');
    expect(table(root).dataSource).toHaveLength(1);
    expect(button(root, '保存尺寸推码').disabled).toBe(true);
    expect(api.save).not.toHaveBeenCalled();
  });
  it('失去尺寸表查看权时立即关闭选择框，已选内容不写入', async () => {
    const root = await setupMeasure();
    await click(root, '带入尺寸表');
    await click(root, '全选匹配项（2）');
    staff.blocked = 'productItem.measurements';
    staff.permissionVersion++;
    await settle();
    expect(dialog(root)).toBeUndefined();
    expect(content(root)).not.toContain('带入尺寸表');
    expect(table(root).dataSource).toHaveLength(1);
    expect(button(root, '保存尺寸推码').disabled).toBe(true);
  });
  it('推算预览展示新旧值，只确认一行更新不会创建其他款码', async () => {
    const root = await setupMeasure([base, previous]);
    const chooser = await gradeBrowser(root);
    const plan: SourceChoice[] = table(chooser).dataSource;
    expect(plan).toMatchObject([
      { update: false, values: { measureValue: '51' } },
      { update: true, values: { before: '60', measureValue: '54' } },
    ]);
    expect(selection(chooser).selectedRowKeys).toEqual([]);
    await select(chooser, [picked('胸围', 'L')]);
    await click(chooser, '应用所选（1）');
    expect(table(root).dataSource).toMatchObject([base, { ...previous, measureValue: '54' }]);
    await click(root, '保存尺寸推码');
    expect(api.save).toHaveBeenCalledWith('77', 'grade', { version: 3, rows: [{ id: '51' }, { id: '52', measureValue: '54' }] }, {});
  });
  it('仅有新增权限时不允许勾选要覆盖的旧值，仍可补缺码', async () => {
    staff.noEdit = 'productItemTechGrade.measureValue';
    const root = await setupMeasure([base, previous]);
    const chooser = await gradeBrowser(root);
    expect(table(chooser).dataSource[1].blocked).toBe('无修改权限');
    await click(chooser, '全选匹配项（1）');
    await click(chooser, '应用所选（1）');
    expect(table(root).dataSource).toMatchObject([base, previous, { name: '胸围', styleSize: 'S', measureUnit: 'cm', measureValue: '51' }]);
  });
});
