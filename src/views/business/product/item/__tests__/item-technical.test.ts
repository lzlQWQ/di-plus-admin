import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { draftOf, type Draft, type FileSelection, type Item } from '/@/api/business/product/item/item-model';
import { designKey, type provideDesign } from '/@/components/business/design/page-design';
import ItemTechnical from '/@/views/business/product/item/components/item-technical.vue';

const mocks = vi.hoisted(() => ({
  page: vi.fn(),
  matrix: vi.fn(),
  tree: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));
const access = reactive({ session: true, source: true, hidden: new Set<string>(), locked: new Set<string>() });
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn() }));
vi.mock('/@/api/business/product/craft/craft-api', () => ({ productCraftApi: { queryPage: mocks.page } }));
vi.mock('/@/api/business/product/size-part/size-part-api', () => ({
  productSizePartCategoryApi: { queryTree: mocks.tree },
  productSizePartApi: { queryMatrix: mocks.matrix },
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => access.session }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: mocks.error } }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  Modal: {},
  message: { info: mocks.warn, warning: mocks.warn },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: () => access.source,
    canViewField: (_resource: string, key: string) => !access.hidden.has(key),
    canEditField: (_resource: string, key: string) => !access.locked.has(key),
  }),
}));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/business/design/field-input.vue', () => ({ default: container('extension') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/archive-text.vue', () => ({ default: container('archive') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
vi.mock('@ant-design/icons-vue', () => ({ DownOutlined: container('down'), UpOutlined: container('up') }));

let unmount: (() => void) | undefined;
beforeEach(() => {
  vi.clearAllMocks();
  access.hidden.clear();
  access.locked.clear();
  access.source = access.session = true;
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
});

const nodes = (parent: TestNode, type: string) => all(parent).filter((item) => item.type === type);
const first = (parent: TestNode, type: string) => nodes(parent, type)[0];
const header = (parent: TestNode, field: string) => nodes(parent, 'header').find((element) => element.props.field === field)!.props;
const table = (parent: TestNode) => first(parent, 'table').props;
const rows = (parent: TestNode) => nodes(parent, 'tr');
const cell = (row: TestNode, key: string) => nodes(row, 'cell').find((element) => element.props.name === key)!;
const keys = (parent: TestNode) => rows(parent).map((row) => row.props.identity);
async function pick(parent: TestNode, ...indices: number[]) {
  const ids = keys(parent);
  table(parent)['row-selection'].onChange(indices.map((index) => ids[index]));
  await settle();
}
function mount(fields = ['measurements'], readonly = false, draft: Draft = draftOf(), original?: Item, selection?: FileSelection) {
  const root = node('root');
  const model = reactive(draft);
  const pending = vi.fn();
  const app = renderer.createApp(ItemTechnical, { modelValue: model, fields, readonly, original, selection, onPending: pending });
  app.provide(designKey, {
    rowFields: ref([
      {
        field: { name: '自定数值', code: 'ext_num', active: true, anchor: 'rows.measurements', kind: 'NUMBER', searchable: true },
        edit: false,
        create: true,
      },
    ]),
  } as unknown as ReturnType<typeof provideDesign>);
  for (const name of ['space', 'card', 'button', 'modal', 'select', 'input-number', 'textarea', 'popconfirm', 'pagination', 'alert', 'spin', 'input-search', 'tag', 'checkbox'])
    app.component('a-' + name, container(name));
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { attrs, slots }) =>
        () => {
          const columns = attrs.columns as { dataIndex: string }[];
          const data = attrs.dataSource as object[];
          const key = attrs['row-key'] as (line: object) => string;
          const tr = attrs['custom-row'] as ((line: object, index: number) => object) | undefined;
          return h('table', attrs, [
            ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...data.map((record, index) =>
              h(
                'tr',
                { key: key(record), identity: key(record), ...tr?.(record, index) },
                columns.map((column) => h('cell', { name: column.dataIndex }, slots.bodyCell?.({ column, record, index }) ?? []))
              )
            ),
            ...(data.length ? [] : slots.emptyText?.() ?? []),
          ]);
        },
    })
  );
  const vm = app.mount(root) as unknown as { revealRow(group: string, index: number, field?: string): Promise<void> };
  unmount = () => app.unmount();
  const sheet = (group: string) => all(root).find((element) => element.props['data-change-field'] === group)!;
  return { root, model, vm, sheet, pending, modal: () => first(root, 'modal') };
}

describe('款号尺寸与工艺整表', () => {
  it('已审核尺寸表禁用标准值、动态字段和批量操作，工艺说明仍可编辑', async () => {
    const { root, sheet } = mount(['measurements', 'crafts'], false, draftOf({
      id: '101', version: 1, measurementsApprovedFlag: true, craftsApprovedFlag: false,
      measurements: [{ position: '肩宽', length: '40' }],
    }));
    const area = sheet('measurements');
    expect(first(area, 'input-number').props.disabled).toBe(true);
    expect(first(area, 'extension').props.disabled).toBe(true);
    expect(table(area)['row-selection']).toBeUndefined();
    expect(content(area)).not.toContain('新增');
    expect(content(area)).not.toContain('带入');
    await click(root, '新增说明');
    expect(first(sheet('crafts'), 'textarea').props.disabled).toBe(false);
  });
  it.each([true, false, undefined])('存量工艺说明状态 %s，撤回查看权立即只读，二次工艺保持独立', async (flag) => {
    const { root, sheet, model } = mount(['crafts', 'operations'], false, draftOf({
      id: '102', version: 1, craftsApprovedFlag: flag, crafts: [{ instruction: '压线' }],
    }));
    expect(first(sheet('crafts'), 'textarea').props.disabled).toBe(flag !== false);
    const oldAdd = nodes(sheet('crafts'), 'button').find((button) => content(button) === '新增说明');
    access.hidden.add('craftsApprovedFlag');
    await settle();
    expect(first(root, 'alert').props.message).toContain('工艺说明审核状态不可见');
    expect(first(sheet('crafts'), 'textarea').props.disabled).toBe(true);
    expect(content(sheet('crafts'))).not.toContain('带入工艺说明');
    oldAdd?.props.onClick();
    expect(model.crafts).toEqual([{ instruction: '压线' }]);
    await click(root, '新增工序');
    expect(model.operations).toEqual([{}]);
  });
  it('主档只读时，已确认未审的尺寸表、工艺说明和二次工艺也不能编辑', () => {
    const { root } = mount(['measurements', 'crafts', 'operations'], true, draftOf({
      id: '103', version: 1, measurementsApprovedFlag: false, craftsApprovedFlag: false,
      measurements: [{ position: '腰围' }], crafts: [{ instruction: '双针' }],
    }));
    expect(first(root, 'input-number').props.disabled).toBe(true);
    expect(first(root, 'extension').props.disabled).toBe(true);
    expect(first(root, 'textarea').props.disabled).toBe(true);
    expect(content(root)).not.toContain('新增');
  });
  it('尺寸行只提示有明确来源的候选，撤权抹掉提示，不把来源写进尺寸行', async () => {
    const { root, model } = mount(['measurements'], false, dimensions());
    const line = { position: '肩宽', sizeCode: '01' };
    model.sizes.push({ code: '02', name: 'S', sortOrder: 2 });
    model.measurements.push(line);
    await settle();
    const select = () => first(cell(rows(root)[0], 'sizeCode'), 'select').props;
    expect(select().options[0].reference).toBe('');
    select().onDropdownVisibleChange(true);
    await settle();
    expect(select().options[0].reference).toContain('9223372036854775701');
    expect(select().options[1].reference).toBe('');
    access.source = false;
    await settle();
    expect(select().options[0].reference).toBe('');
    expect(model.measurements[0]).toEqual({ position: '肩宽', sizeCode: '01' });
  });
  it('同时看到原行号、测量部位、通用款码、尺寸与公差，数值不改写原精度', async () => {
    const { root, model } = mount();
    model.measurements.push({ position: '胸围', length: '12.1000', tolerance: '0.0000' }, { position: '肩宽', length: '2.2000' });
    await settle();
    expect(table(root).columns.map((column: { title: string }) => column.title)).toEqual([
      '行号',
      '测量部位 *',
      '款码',
      '尺寸 *',
      '允许公差 ±',
      '量法说明',
      '自定数值',
    ]);
    header(root, 'length').onSort();
    await settle();
    expect(rows(root).map((row) => content(cell(row, 'seq')))).toEqual(['2', '1']);
    const input = first(cell(rows(root)[0], 'length'), 'input-number').props;
    expect(input['aria-label']).toBe('第 2 行尺寸');
    expect(input.precision).toBe(4);
    input['onUpdate:value']('12.1250');
    await settle();
    expect(model.measurements.map((line) => line.length)).toEqual(['12.1000', '12.1250']);
    expect(model.measurements[0].tolerance).toBe('0.0000');
  });
  it('排序后录入数值期间不跳行，失焦后才按真实数值重排', async () => {
    const { root, model } = mount();
    model.measurements.push({ length: '3.2' }, { length: '8.9' });
    await settle();
    header(root, 'length').onSort();
    await settle();
    const line = rows(root)[0];
    line.props.onFocusin();
    first(cell(line, 'length'), 'input-number').props['onUpdate:value']('12.0001');
    await settle();
    expect(rows(root)[0].props.identity).toBe(line.props.identity);
    line.props.onFocusout({ currentTarget: { contains: () => false }, relatedTarget: null });
    await settle();
    expect(rows(root)[1].props.identity).toBe(line.props.identity);
  });
  it('原编号保持字符串，新增行有独立键，按实际明细身份勾选移除', async () => {
    const { root, model } = mount();
    const id = '9223372036854775701';
    model.measurements.push({ id, position: '胸围' } as Draft['measurements'][number], { position: '腰围' }, { position: '袖长' });
    await settle();
    const before = keys(root);
    expect(before[0]).toBe(id);
    expect(new Set(before).size).toBe(3);
    expect(first(rows(root)[0], 'extension').props.disabled).toBe(true);
    expect(first(rows(root)[1], 'extension').props.disabled).toBe(false);
    header(root, 'position').onFilter('腰');
    await settle();
    await pick(root, 0);
    first(root, 'popconfirm').props.onOpenChange(true);
    await settle();
    first(root, 'popconfirm').props.onConfirm();
    await settle();
    expect(model.measurements.map((line) => line.position)).toEqual(['胸围', '袖长']);
    await click(root, '清除筛选与排序');
    expect(keys(root)).toEqual([before[0], before[2]]);
  });
  it('筛选和切页撤销不再可见的移除确认，原始草稿不变', async () => {
    const { root, model } = mount();
    model.measurements.push(...Array.from({ length: 22 }, (_, index) => ({ position: '部位' + index })));
    await settle();
    await pick(root, 0, 1);
    const confirm = first(root, 'popconfirm').props;
    confirm.onOpenChange(true);
    await settle();
    expect(confirm.open).toBe(true);
    first(root, 'pagination').props.onChange(2, 10);
    await settle();
    confirm.onConfirm();
    expect(model.measurements.length).toBe(22);
    await pick(root, 0);
    confirm.onOpenChange(true);
    header(root, 'position').onFilter('部位20');
    await settle();
    confirm.onConfirm();
    expect(model.measurements.length).toBe(22);
    expect(table(root)['row-selection'].selectedRowKeys).toEqual([]);
  });
  it('表头过滤外新增、跨页校验均回到原始目标行，达到 500 行不可继续新增', async () => {
    const { root, model, vm } = mount();
    model.measurements.push(...Array.from({ length: 33 }, (_, index) => ({ position: '尺寸' + index })));
    await settle();
    header(root, 'position').onFilter('尺寸8');
    await settle();
    await click(root, '新增尺寸');
    expect(first(root, 'pagination').props.current).toBe(4);
    expect(rows(root).at(-1)?.props['data-tech-number']).toBe(34);
    await vm.revealRow('measurements', 13, 'ext_num');
    await settle();
    expect(first(root, 'pagination').props.current).toBe(2);
    model.measurements.push(...Array.from({ length: 466 }, () => ({})));
    await settle();
    const add = nodes(root, 'button').find((button) => content(button) === '新增尺寸')!;
    expect(add.props.disabled).toBe(true);
    add.props.onClick();
    expect(model.measurements.length).toBe(500);
  });
  it('工艺说明与二次工艺分别管理长文、动态列和明细，收起后保留说明原文', async () => {
    const { root, model, sheet } = mount(['crafts', 'operations']);
    await click(root, '新增说明');
    await click(root, '新增工序');
    const instructions = '门襟压明线两道，压脚间距 0.5 厘米。'.repeat(60);
    const crafts = sheet('crafts');
    const area = first(crafts, 'textarea').props;
    area['onUpdate:value'](instructions);
    await settle();
    expect(area['auto-size'].maxRows).toBe(2);
    const toggle = nodes(crafts, 'button').find((button) => button.props.title === '展开说明')!;
    await toggle.props.onClick();
    await settle();
    expect(area['auto-size'].maxRows).toBe(10);
    await toggle.props.onClick();
    await settle();
    expect(area['auto-size'].maxRows).toBe(2);
    expect(model.crafts[0].instruction).toBe(instructions);
    expect(first(sheet('operations'), 'archive').props.kind).toBe('operation');
    expect(nodes(sheet('operations'), 'archive').length).toBe(2);
    expect(model.operations).toEqual([{}]);
  });
  it('没有整组查看权不建立表格，只有查看权与审批锁定禁用整组并阻止旧按钮', async () => {
    access.hidden.add('operations');
    const { root, model, sheet } = mount(['crafts', 'operations']);
    expect(sheet('operations')).toBeUndefined();
    await click(root, '新增说明');
    const add = nodes(root, 'button').find((button) => content(button) === '新增说明')!;
    access.locked.add('crafts');
    await settle();
    expect(first(root, 'textarea').props.disabled).toBe(true);
    expect(content(root)).toContain('无修改权限');
    expect(table(root)['row-selection']).toBeUndefined();
    add.props.onClick();
    expect(model.crafts.length).toBe(1);
    access.hidden.add('crafts');
    await settle();
    expect(nodes(root, 'table').length).toBe(0);
  });
  it('只读时不能新增、勾选、录入或查看无权来源，原有历史值保留', async () => {
    access.hidden.add('sizes');
    const { root, model } = mount(['measurements'], true);
    model.measurements.push({ position: '肩宽', sizeCode: '01', tolerance: '0' });
    await settle();
    expect(first(root, 'select').props.disabled).toBe(true);
    expect(first(root, 'select').props.options).toEqual([]);
    expect(first(root, 'input-number').props.disabled).toBe(true);
    expect(content(root)).not.toContain('新增');
    expect(model.measurements[0].sizeCode).toBe('01');
  });
  it.each([true, false])('非空技术附件同名不合并，撤回查看权后清除入口并忽略旧回调，初始只读 %s', async (readonly) => {
    const fileName = 'DEMO-' + '工序核对'.repeat(30) + '.pdf';
    const files = [{ id: '9223372036854775781', fileName }, { id: '9223372036854775782', fileName }];
    const ids = files.map((file) => file.id);
    const { root, model, pending } = mount(['attachments'], readonly, { ...draftOf(), attachments: [...ids], attachmentFiles: files });
    const upload = first(root, 'upload').props;
    expect(upload['default-file-list']).toEqual(files);
    expect(upload['show-upload-btn']).toBe(!readonly);
    expect(upload.disabled).toBe(readonly);
    if (readonly) upload.onChange([]);
    expect(model.attachments).toEqual(ids);
    access.hidden.add('attachments');
    await settle();
    expect(nodes(root, 'upload')).toHaveLength(0);
    upload.onChange([{ id: '9223372036854775799' }]);
    expect(model.attachments).toEqual(ids);
    expect(model.attachmentFiles).toEqual(files);
    expect(pending).not.toHaveBeenCalled();
  });
  it('同名附件用文件主键匹配状态，无预览的行仍有勾选，增删未审核附件保留其余顺序', async () => {
    const ids = ['9223372036854775751', '9223372036854775752', '9223372036854775753'];
    const saved = { id: '743', version: 5, attachments: ids, attachmentsApprovedFlag: false,
      attachmentFiles: ids.slice(0, 2).map(id => ({ id, fileName: '同名.pdf' })).reverse(),
      attachmentReviews: ids.map((fileId, i) => ({ fileId, version: i, approvedFlag: i !== 0 })).reverse(),
    };
    const toggle = vi.fn();
    const { root, model } = mount(['attachments'], false, draftOf(structuredClone(saved)), saved,
      { checked: new Set([ids[1]]), disabled: false, toggle });
    const checks = nodes(root, 'checkbox');
    expect(checks.map(el => content(el).trim())).toEqual(['未审核', '已审核', '已审核']);
    expect(checks.map(el => el.props.checked)).toEqual([false, true, false]);
    checks[2].props['onUpdate:checked'](true);
    expect(toggle).toHaveBeenCalledWith(ids[2], true);
    expect(nodes(root, 'button').map(el => el.props['aria-label'])).toEqual(['移除技术附件 1']);
    expect(content(root)).toContain('技术附件 3');
    const upload = nodes(root, 'upload').at(-1)!.props;
    expect(upload['max-upload-size']).toBe(17);
    upload.onChange([{ id: ids[2] }]);
    expect(model.attachments).toEqual(ids);
    upload.onChange([{ id: '444' }]);
    await settle();
    expect(model.attachments).toEqual([...ids, '444']);
    await click(root, '移除');
    expect(model.attachments).toEqual([ids[1], ids[2], '444']);
    expect(model.attachmentFiles?.map(file => file.id)).toEqual([ids[1], '444']);
    expect(nodes(root, 'button')).toHaveLength(0);
    expect(saved.attachments).toEqual(ids);
  });
  it('没有行状态查看权时保留原附件编辑权限，整组审核独立限制编辑', async () => {
    access.hidden.add('approvedFlag');
    const saved = { id: '743', version: 5, attachments: ['21'], attachmentFiles: [{ id: '21' }] };
    const { root, model } = mount(['attachments'], false, draftOf(saved));
    expect(nodes(root, 'tag')).toHaveLength(0);
    expect(nodes(root, 'button')).toHaveLength(1);
    const remove = first(root, 'button').props.onClick;
    model.attachmentsApprovedFlag = true;
    await settle();
    expect(nodes(root, 'button')).toHaveLength(0);
    remove();
    expect(model.attachments).toEqual(['21']);
  });
  it('技术附件仍按原上传授权回传文件 ID，权限撤销不覆盖先前关联', async () => {
    const { root, model, pending } = mount(['attachments']);
    const upload = first(root, 'upload').props;
    upload.onPending(true);
    expect(pending).toHaveBeenCalledWith(true);
    upload.onChange([{ id: '9223372036854775798' }]);
    expect(model.attachments).toEqual(['9223372036854775798']);
    access.locked.add('attachments');
    await settle();
    upload.onChange([]);
    expect(model.attachments).toEqual(['9223372036854775798']);
  });
});

const craftPage = (index: number) => ({
  data: {
    list: [
      { name: '工艺' + index, description: '针距' + index },
      { name: '通用', description: '打枣' },
    ],
    total: 27,
  },
});
function dimensions() {
  const draft = draftOf();
  const sizeId = '9223372036854775701';
  draft.sizeGroupId = '200';
  draft.sizes.push({ code: '01', name: 'S', sizeId, sortOrder: 1 });
  mocks.tree.mockResolvedValue({
    data: [
      { id: '201', name: '袖长', sizeGroupId: '200' },
      { id: '202', name: '上衣', sizeGroupId: '200' },
      { id: '203', name: '其他尺码组', sizeGroupId: '305' },
    ],
  });
  mocks.matrix.mockImplementation(({ categoryId }) =>
    Promise.resolve({
      data: {
        category: { id: categoryId, sizeGroupId: '200' },
        sizes: [{ sizeId }],
        rows: [
          {
            name: '袖长',
            unit: 'cm',
            status: 1,
            measureMethod: '袖山至袖口',
            sizeValues: [{ sizeId, sizeValue: categoryId === '201' ? '62.0000' : '62.5000' }],
          },
          ...(categoryId === '202' ? [{ name: '胸围', unit: '厘米', status: 1, sizeValues: [{ sizeId, sizeValue: '112' }] }] : []),
        ],
      },
    })
  );
  return draft;
}

describe('款号工艺说明与尺寸引用', () => {
  it('跨页勾选后按勾选顺序追加，重复行只入一次，已选清单能撤回其他页的行', async () => {
    mocks.page.mockImplementation(({ pageNum }) => Promise.resolve(craftPage(pageNum)));
    const { root, model, modal } = mount(['crafts']);
    await click(root, '带入工艺说明');
    await pick(modal(), 0, 1);
    first(modal(), 'pagination').props.onChange(2, 10);
    await settle();
    expect(table(modal())['row-selection'].selectedRowKeys).toEqual([keys(modal())[1]]);
    await pick(modal(), 0, 1);
    await click(modal(), '查看已选（3）');
    expect(rows(modal()).map((row) => content(cell(row, 'name')))).toEqual(['工艺1', '通用', '工艺2']);
    await pick(modal(), 1, 2);
    await click(modal(), '返回候选');
    expect(first(modal(), 'pagination').props.current).toBe(2);
    modal().props.onOk();
    await settle();
    expect(model.crafts).toEqual([
      { position: '通用', instruction: '打枣' },
      { position: '工艺2', instruction: '针距2' },
    ]);
    expect(modal()).toBeUndefined();
  });
  it('服务端翻页保留已提交的名称与表头条件，重置和更改条数回第一页', async () => {
    mocks.page.mockResolvedValue(craftPage(1));
    const { root, modal } = mount(['crafts']);
    await click(root, '带入工艺说明');
    const search = first(modal(), 'input-search').props;
    search['onUpdate:value']('   门襟 ');
    search.onSearch();
    await settle();
    header(modal(), 'description').onFilter('合缝');
    await settle();
    search['onUpdate:value']('未提交');
    const pager = first(modal(), 'pagination').props;
    pager.onChange(2, 10);
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: '门襟',
        pageNum: 2,
        pageSize: 10,
        headerFilters: [{ field: 'description', value: '合缝' }],
      })
    );
    pager.onChange(2, 20);
    await settle();
    expect(mocks.page).toHaveBeenLastCalledWith(expect.objectContaining({ name: '门襟', pageNum: 1, pageSize: 20 }));
    await click(modal(), '重置');
    expect(mocks.page).toHaveBeenLastCalledWith(expect.objectContaining({ name: undefined, pageNum: 1, pageSize: 20, headerFilters: [] }));
  });
  it('同一部位和款码只带一次，切换分类时保留勾选并区分不一致的数值', async () => {
    const { root, modal, model } = mount(['measurements'], false, dimensions());
    await click(root, '带入尺寸矩阵');
    expect(content(modal())).toContain('袖山至袖口');
    const size = table(modal()).columns.find((entry: { dataIndex: string }) => entry.dataIndex === 'ref.size.list');
    expect(size.companyDisplay(table(modal()).dataSource[0])).toBe('尺码 #9223372036854775701');
    expect(rows(modal()).length).toBe(1);
    await pick(modal(), 0);
    const category = first(modal(), 'select').props;
    expect(category.options).toHaveLength(2);
    expect(category.options[0].reference).toContain('尺寸分类 #201');
    category['onUpdate:value']('202');
    category.onChange('202');
    await settle();
    expect(table(modal())['row-selection'].getCheckboxProps(table(modal()).dataSource[0]).disabled).toBe(true);
    await pick(modal(), 1);
    modal().props.onOk();
    await settle();
    expect(model.measurements).toEqual([
      { position: '袖长', sizeCode: '01', length: '62', remark: '袖山至袖口' },
      { position: '胸围', sizeCode: '01', length: '112', remark: undefined },
    ]);
  });
  it('无量法说明查看权时不呈现、不复制，撤去款码查看权立即关闭并丢弃旧选择', async () => {
    access.hidden.add('measureMethod');
    const { root, modal, model } = mount(['measurements'], false, dimensions());
    await click(root, '带入尺寸矩阵');
    expect(content(modal())).not.toContain('袖山至袖口');
    expect(table(modal()).dataSource[0].remark).toBeUndefined();
    await pick(modal(), 0);
    const ok = modal().props.onOk;
    access.hidden.add('sizes');
    await settle();
    expect(modal()).toBeUndefined();
    expect(content(root)).not.toContain('带入尺寸矩阵');
    ok();
    expect(model.measurements.length).toBe(0);
  });
  it('单次与跨页超限均不截断或误追加，清空勾选后可撤销且不影响已保存草稿', async () => {
    mocks.page.mockImplementation(({ pageNum }) => Promise.resolve(craftPage(pageNum)));
    const draft = draftOf();
    draft.crafts.push(...Array.from({ length: 499 }, (_, index) => ({ position: '工艺' + index, instruction: '手工' })));
    const { root, modal, model } = mount(['crafts'], false, draft);
    await click(root, '带入工艺说明');
    await pick(modal(), 0, 1);
    expect(mocks.warn).toHaveBeenCalled();
    expect(modal().props['ok-text']).toBe('追加所选（0）');
    await pick(modal(), 0);
    first(modal(), 'pagination').props.onChange(2, 10);
    await settle();
    await pick(modal(), 0);
    expect(modal().props['ok-text']).toBe('追加所选（1）');
    await click(modal(), '清空已选（1）');
    expect(modal().props['ok-text']).toBe('追加所选（0）');
    expect(model.crafts).toHaveLength(499);
    await click(modal(), '撤销清空（1）');
    await click(modal(), '查看已选（1）');
    expect(rows(modal()).map((row) => content(cell(row, 'name')))).toEqual(['工艺1']);
    expect(model.crafts).toHaveLength(499);
  });
  it('撤销来源查询权、会话失效或取消后不再接收在途结果', async () => {
    let finish!: (payload: unknown) => void;
    mocks.page.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const { root, modal, model } = mount(['crafts']);
    await click(root, '带入工艺说明');
    const initial = finish;
    modal().props.onCancel();
    await settle();
    await click(root, '带入工艺说明');
    finish(craftPage(2));
    await settle();
    initial(craftPage(1));
    await settle();
    expect(content(modal())).toContain('工艺2');
    expect(content(modal())).not.toContain('工艺1');
    await pick(modal(), 0);
    const ok = modal().props.onOk;
    access.source = false;
    await settle();
    expect(modal()).toBeUndefined();
    ok();
    access.source = true;
    await settle();
    await click(root, '带入工艺说明');
    access.session = false;
    finish(craftPage(3));
    await settle();
    expect(modal()).toBeUndefined();
    expect(model.crafts).toEqual([]);
  });
  it('尺寸分类切换时舍弃旧响应，当前分类或尺码组不符时不能带入', async () => {
    const draft = dimensions();
    let finish!: (payload: unknown) => void;
    mocks.matrix.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    mocks.matrix.mockResolvedValueOnce({ data: { category: { id: '202', sizeGroupId: '300' }, sizes: [], rows: [] } });
    const { root, modal, model } = mount(['measurements'], false, draft);
    await click(root, '带入尺寸矩阵');
    const category = first(modal(), 'select').props;
    category['onUpdate:value']('202');
    category.onChange('202');
    await settle();
    finish({ data: { category: { id: '201', sizeGroupId: '200' }, sizes: [], rows: [] } });
    await settle();
    expect(first(modal(), 'alert').props.message).toContain('尺码组已变化');
    expect(modal().props['ok-button-props'].disabled).toBe(true);
    await click(modal(), '重试');
    await pick(modal(), 0);
    model.sizes[0].code = '02';
    await settle();
    expect(modal()).toBeUndefined();
    expect(model.measurements).toEqual([]);
  });
  it('查询失败显示可重试提示，重试后只追加当前有效结果', async () => {
    mocks.page.mockRejectedValueOnce(new Error('测试异常')).mockResolvedValueOnce(craftPage(1));
    const { root, modal, model } = mount(['crafts']);
    await click(root, '带入工艺说明');
    expect(first(modal(), 'alert').props.message).toContain('加载失败');
    expect(mocks.error).toHaveBeenCalled();
    expect(model.crafts).toEqual([]);
    await click(modal(), '重试');
    await pick(modal(), 0);
    modal().props.onOk();
    await settle();
    expect(model.crafts).toEqual([{ position: '工艺1', instruction: '针距1' }]);
  });
});
