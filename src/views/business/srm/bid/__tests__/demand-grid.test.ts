import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, shallowRef } from 'vue';
import { all, click, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { PAGE_SIZE } from '/@/constants/common-const';
import type { BidLine, BidVO } from '/@/api/business/srm/bid/bid-model';
import type { provideDesign } from '/@/components/business/design/page-design';
import BidForm from '/@/views/business/srm/bid/form.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), warning: vi.fn(), captureError: vi.fn() }));
const denied = reactive(new Set<string>());
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  }),
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.captureError } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({}) }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, success: vi.fn() }, theme: { useToken: () => ({ token: { value: {} } }) } }));
// 内存渲染器不提供浏览器 style 对象。表头、分页、选行和表单都使用业务组件真实的事件链。
vi.mock('vue', async (actual) => ({ ...(await actual<typeof import('vue')>()), vShow: {} }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => ({ default: (await import('/@/test-utils/renderer')).container('panel') }));
vi.mock('/@/components/framework/record-list/record-header.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('heading'),
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: 'kind-picker' }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: 'boolean-picker' }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: 'upload' }));
vi.mock('/@/components/support/file-preview/index.vue', () => ({ default: 'preview' }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'person-picker' }));
vi.mock('/@/views/business/srm/directory/components/category-select.vue', () => ({ default: 'category-picker' }));
vi.mock('/@/views/business/srm/bid/components/document-picker.vue', () => ({ default: 'document-picker' }));
vi.mock('/@/views/business/srm/bid/components/bid-workflow.vue', () => ({ default: 'workflow' }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/hook-rows.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/field-input.vue', () => ({ default: 'dynamic-input' }));
vi.mock('/@/components/business/design/inline', async () => {
  const { designKey } = await import('/@/components/business/design/page-design');
  const { provide } = await import('vue');
  return {
    useInlineFields() {
      const field = { anchor: 'rows.lines', code: 'demandNote', name: '补充说明', kind: 'TEXT', active: true, searchable: true };
      const design = { resource: 'srmBid', rowFields: { value: [{ field, create: true, edit: false }] }, actionConfig: () => ({}) };
      provide(designKey, design as unknown as ReturnType<typeof provideDesign>);
      return {
        design,
        ready: { value: true },
        patch: { value: {} },
        problem: { value: '' },
        load: vi.fn(),
        validate: () => true,
        attach: (row: object) => row,
      };
    },
  };
});

const id = '90071992547409943';
const metal = {
  id: '90071992547409944',
  kind: 'METAL',
  lineStatus: 'OPEN',
  quantity: '10',
  unitName: '套',
  spec: '12mm',
  material: '铜',
  mold: '双模',
} as const;
const trim = {
  id: '90071992547409945',
  kind: 'TRIM',
  lineStatus: 'PENDING',
  pendingId: '9',
  quantity: '1.2E-7',
  width: '1.20',
  technique: '包边',
  unitName: '米',
} as const;
const doc: BidVO = { id, version: 5, status: 'OPEN', lines: [metal, trim], events: [{ id: '9', lineId: trim.id, canApprove: true }] };
const table = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => {
      const columns = attrs.columns as { dataIndex: string; title: string }[];
      const rows = attrs.dataSource as (BidLine & { key: string })[];
      const customRow = attrs['custom-row'] as (row: object, index: number) => object;
      return h('table', attrs, [
        ...columns.map((column) => h('head', slots.headerCell?.({ column }) ?? column.title)),
        ...rows.map((record, index) =>
          h(
            'row',
            { ...customRow(record, index), key: record.key, record },
            columns.map((column) => h('cell', { name: column.dataIndex }, slots.bodyCell?.({ record, index, column })))
          )
        ),
        ...(rows.length ? [] : slots.emptyText?.() ?? []),
      ]);
    };
  },
});
let unmount: (() => void) | undefined;
const find = (host: TestNode, type: string) => all(host).find((item) => item.type === type)!;
async function mount(record?: BidVO, referenceOnly = false) {
  api.get.mockResolvedValue({ data: record });
  const root = node('root');
  const form = shallowRef<InstanceType<typeof BidForm>>();
  const app = renderer.createApp({ render: () => h(BidForm, { ref: form, referenceOnly }) });
  app.config.errorHandler = (error) => api.captureError(error);
  app.component('a-table', table);
  for (const tag of [
    'button',
    'space',
    'spin',
    'tag',
    'alert',
    'form',
    'form-item',
    'form-item-rest',
    'input',
    'textarea',
    'input-number',
    'date-picker',
    'pagination',
  ])
    app.component('a-' + tag, container(tag));
  app.mount(root);
  unmount = () => app.unmount();
  await form.value!.showModal(record?.id);
  await settle();
  const rows = () => all(root).filter((item) => item.type === 'row');
  const heading = (key: string) => all(root).find((item) => item.type === 'heading' && item.props.field === key)!;
  const select = async (index: number) => {
    rows()[index].props.onClick({ detail: 1, target: { closest: () => null } });
    await settle();
  };
  const setKind = async (index: number, value: string) => {
    find(rows()[index], 'kind-picker').props['onUpdate:value'](value);
    await settle();
  };
  const panel = () => find(root, 'panel').props;
  return { root, rows, heading, select, setKind, panel };
}
beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
  api.post.mockResolvedValue({ data: id });
});
afterEach(() => {
  unmount?.();
  expect(api.captureError).not.toHaveBeenCalled();
});
describe('内部询价多行明细', () => {
  it('同屏展示不同工艺和有效精度，鼠标与键盘切换办理对象，按数值排序后仍用原行号和主键', async () => {
    const { root, rows, heading, select } = await mount(doc);
    expect(rows()).toHaveLength(2);
    expect(content(rows()[0])).toContain('规格 12mm · 材质 铜 · 模具 双模');
    expect(content(rows()[1])).toContain('宽度 1.2 · 工艺 包边');
    expect(content(rows()[1])).toContain('0.00000012');
    expect(find(root, 'workflow').props.line.id).toBe(trim.id);
    expect(find(root, 'kind-picker')).toBeUndefined();
    await select(0);
    expect(find(root, 'workflow').props.line.id).toBe(metal.id);
    const row = rows()[1];
    row.props.onKeydown({ key: 'Enter', currentTarget: row, target: row, preventDefault: vi.fn() });
    await settle();
    heading('quantity').props.onSort();
    await settle();
    expect(rows()[0].props.record.id).toBe(trim.id);
    expect(content(find(rows()[0], 'cell'))).toBe('2');
    expect(find(root, 'workflow').props.line.id).toBe(trim.id);
    expect(find(root, 'workflow').props.doc.version).toBe(5);
    heading('process').props.onFilter('双模');
    await settle();
    expect(find(root, 'workflow').props.line.id).toBe(metal.id);
    heading('process').props.onFilter('没有命中');
    await settle();
    expect(find(root, 'workflow')).toBeUndefined();
    await click(root, '重置筛选和排序');
    expect(rows()).toHaveLength(2);
  });
  it('定位非首页的待审行，办理刷新后保留所选行并使用最新版本', async () => {
    const long = { ...doc, lines: [...Array.from({ length: PAGE_SIZE }, (_, index) => ({ ...metal, id: 'line-' + index })), trim] };
    const { root } = await mount(long);
    expect(find(root, 'pagination').props.current).toBe(2);
    expect(find(root, 'workflow').props.line.id).toBe(trim.id);
    api.get.mockResolvedValueOnce({ data: { ...long, version: 6, events: [] } });
    find(root, 'workflow').props.onReload();
    await settle();
    expect(find(root, 'workflow').props.line.id).toBe(trim.id);
    expect(find(root, 'workflow').props.doc.version).toBe(6);
  });
  it('物料供货历史保持只读，切换查看仍按原单和原图稿预览', async () => {
    const artwork = { id: '90071992547409946', fileName: '样单绣花.png' };
    const record: BidVO = { ...doc, lines: [metal, { id: '3', kind: 'EMBROIDERY', artwork, part: '衣领', stitches: 280 }] };
    const { root, rows, select } = await mount(record, true);
    expect(content(root)).not.toMatch(/新增需求行|删除当前行|保存/);
    expect(find(root, 'category-picker')).toBeUndefined();
    expect(find(root, 'kind-picker')).toBeUndefined();
    expect(find(root, 'dynamic-input').props.disabled).toBe(true);
    await select(1);
    expect(find(root, 'workflow').props['reference-only']).toBe(true);
    expect(find(root, 'workflow').props.line.id).toBe('3');
    expect(content(rows()[1])).toContain('绣花部位 衣领 · 针数 280');
    const preview = find(rows()[1], 'preview');
    expect(preview.props['file-list']).toEqual([artwork]);
    await preview.props['content-reader'](artwork);
    expect(api.get).toHaveBeenLastCalledWith('/admin/srm/bid/' + id + '/files/' + artwork.id, undefined, { responseType: 'blob' });
    expect(api.post).not.toHaveBeenCalled();
  });
  it('新增时只开放有完整权限的工艺，筛选中追加第 200 行后跳到末页并限制继续新增', async () => {
    denied.add('support:file:upload');
    const { root, panel, rows, heading } = await mount();
    expect(find(rows()[0], 'kind-picker').props['hidden-option']).toEqual(['EMBROIDERY']);
    panel().draft.lines.push(...Array.from({ length: 198 }, (_, i) => ({ key: 'rest-' + i, kind: 'TRIM', quantity: '2' })));
    await settle();
    heading('kind').props.onFilter('压条');
    await settle();
    await click(root, '新增需求行');
    expect(find(root, 'pagination').props.current).toBe(Math.ceil(200 / PAGE_SIZE));
    expect(content(find(rows().at(-1)!, 'cell'))).toBe('200');
    expect(rows().at(-1)!.props['aria-current']).toBe(true);
    const append = all(root).find((item) => item.props.onClick && content(item).trim() === '新增需求行')!;
    expect(append.props.disabled).toBe(true);
    append.props.onClick();
    expect(panel().draft.lines).toHaveLength(200);
  });
  it('分类、工艺明细、动态列和未提交图稿各自随行保存，上传中锁定选择，按筛选结果移除正确行', async () => {
    const { root, rows, heading, select, setKind, panel } = await mount();
    await setKind(0, 'EMBROIDERY');
    find(root, 'category-picker').props.onChange('11', [{ id: '11', mainName: '加工厂', firstName: '绣花', name: '机绣' }]);
    find(rows()[0], 'input-number').props['onUpdate:value']('0.00000001');
    find(rows()[0], 'dynamic-input').props['onUpdate:value'](['第一行说明']);
    await click(root, '新增需求行');
    await setKind(1, 'METAL');
    await click(root, '新增需求行');
    await setKind(2, 'TRIM');
    await select(0);
    expect(all(root).filter((item) => item.type === 'category-picker')).toHaveLength(1);
    expect(find(root, 'category-picker').props.value).toBe('11');
    expect(content(rows()[0])).toContain('加工厂 / 绣花 / 机绣');
    find(root, 'upload').props.onPending(true);
    await settle();
    await select(1);
    expect(rows()[0].props['aria-current']).toBe(true);
    find(root, 'upload').props.onChange([{ id: '12', fileName: '图稿一.png' }]);
    find(root, 'upload').props.onPending(false);
    await settle();
    await select(1);
    await select(0);
    expect(content(rows()[0])).toContain('图稿一.png');
    expect(find(rows()[0], 'dynamic-input').props.value).toEqual(['第一行说明']);
    expect(panel().draft.lines[0].quantity).toBe('0.00000001');
    heading('kind').props.onFilter('金属件');
    await settle();
    expect(content(find(rows()[0], 'cell'))).toBe('2');
    await click(root, '删除当前行');
    expect(panel().draft.lines).toHaveLength(2);
    expect(rows()).toHaveLength(0);
    expect(find(root, 'category-picker')).toBeUndefined();
    expect(api.captureError).not.toHaveBeenCalled();
    expect(panel().draft.lines[0].artworkId).toBe('12');
    expect(panel().draft.lines[1].kind).toBe('TRIM');
    await click(root, '重置筛选和排序');
    expect(rows()).toHaveLength(2);
    expect(find(root, 'category-picker').props.value).toBe('11');
    await setKind(0, 'TRIM');
    expect(panel().draft.lines[0]).not.toHaveProperty('artworkId');
    expect(panel().draft.lines[0]).not.toHaveProperty('categoryId');
    expect(panel().draft.lines[0].rowExtensions.demandNote).toEqual(['第一行说明']);
  });
  it('整单校验定位被过滤的错误行，筛选后仍按原始顺序完整提交且不含前端行键', async () => {
    const { root, panel, setKind, rows, heading } = await mount();
    Object.assign(panel().draft.lines[0], { ...metal, categoryId: '31' });
    delete panel().draft.lines[0].id;
    await click(root, '新增需求行');
    await setKind(1, 'TRIM');
    Object.assign(panel().draft.lines[1], { categoryId: '32', quantity: '0.00000001', unitName: '米', technique: '包边' });
    const header = all(root).find((item) => item.type === 'form')!.props.model;
    Object.assign(header, { sampleId: id, designerId: '7', teamName: '打样', processNo: '01', needSample: false, deadline: '2099-12-31 12:00:00' });
    heading('kind').props.onFilter('金属件');
    await settle();
    await click(root, '保存');
    expect(api.warning).toHaveBeenCalledWith('第 2 行，请填写宽度');
    expect(api.post).not.toHaveBeenCalled();
    expect(rows()).toHaveLength(2);
    expect(rows()[1].props['aria-current']).toBe(true);
    panel().draft.lines[1].width = '1.2';
    heading('kind').props.onFilter('压条');
    await settle();
    api.get.mockResolvedValueOnce({ data: {
      ...doc, bidNo: 'XJ-12', events: [],
      lines: [
        { ...trim, quantity: '0.000000010', categoryId: '32', lineStatus: 'OPEN' },
        { ...metal, categoryId: '31' },
      ],
    } });
    const save = all(root).find((el) => el.type === 'button' && content(el) === '保存')!.props.onClick;
    await click(root, '保存');
    expect(api.get).toHaveBeenLastCalledWith('/admin/srm/bid/' + id);
    expect(panel().open).toBe(true);
    expect(panel().title).toContain('XJ-12');
    expect(panel().dirty).toBe(false);
    expect(rows()).toHaveLength(1);
    expect(find(root, 'workflow').props.line.id).toBe(trim.id);
    await save();
    expect(api.post).toHaveBeenCalledOnce();
    expect(api.post.mock.calls[0][1].lines).toEqual([
      { kind: 'METAL', quantity: '10', unitName: '套', categoryId: '31', spec: '12mm', material: '铜', mold: '双模' },
      { kind: 'TRIM', quantity: '0.00000001', unitName: '米', categoryId: '32', width: '1.2', technique: '包边' },
    ]);
  });
  it('询价已写入但回读错单时留窗提示，原保存按钮不能重复发单', async () => {
    const { root, panel } = await mount();
    Object.assign(panel().draft.lines[0], { ...metal, categoryId: '31' });
    const header = all(root).find((item) => item.type === 'form')!.props.model;
    Object.assign(header, { sampleId: id, designerId: '7', teamName: '打样', processNo: '01', needSample: false, deadline: '2099-12-31 12:00:00' });
    api.get.mockResolvedValueOnce({ data: { ...doc, id: '9', bidNo: '他单' } });
    const save = all(root).find((el) => el.type === 'button' && content(el) === '保存')!.props.onClick;
    await save();
    await settle();
    expect(panel().open).toBe(true);
    expect(find(root, 'alert').props.message).toContain('已保存');
    expect(panel().title).not.toContain('他单');
    expect(find(root, 'workflow')).toBeUndefined();
    await save();
    expect(api.post).toHaveBeenCalledTimes(1);
  });
  it('已排序或筛选的列录入时保持当前行，离开输入行再重新匹配', async () => {
    const { root, rows, heading, panel } = await mount();
    panel().draft.lines[0].quantity = '1';
    await click(root, '新增需求行');
    panel().draft.lines[1].quantity = '2';
    heading('quantity').props.onSort();
    await settle();
    const first = rows()[0];
    first.props.onFocusin();
    find(first, 'input-number').props['onUpdate:value']('12');
    await settle();
    expect(rows()[0].props.record.quantity).toBe('12');
    first.props.onFocusout({ currentTarget: { contains: () => false } });
    await settle();
    expect(rows()[1].props.record.quantity).toBe('12');
    heading('quantity').props.onFilter('12');
    await settle();
    const filtered = rows()[0];
    filtered.props.onFocusin();
    find(filtered, 'input-number').props['onUpdate:value']('300');
    await settle();
    expect(rows()[0].props.record.quantity).toBe('300');
    filtered.props.onFocusout({ currentTarget: { contains: () => false } });
    await settle();
    expect(rows()).toHaveLength(0);
    expect(panel().draft.lines[0].quantity).toBe('300');
  });
  it('撤销字段或分类来源查看权后，不显示原值、表头和图稿，无法用列筛选反推', async () => {
    denied.add('srmBid.material');
    denied.add('srmBid.quantity');
    denied.add('srmBid.artworkId');
    denied.add('srm:directory:query');
    const { root, heading } = await mount({
      ...doc,
      lines: [
        { ...metal, categoryName: '隐藏分类' },
        { id: '2', kind: 'EMBROIDERY', artwork: { fileName: '隐藏.png' } },
      ],
    });
    expect(content(root)).not.toMatch(/铜|隐藏|数量|供货分类/);
    expect(find(root, 'preview')).toBeUndefined();
    expect(heading('quantity')).toBeUndefined();
    heading('process').props.onFilter('铜');
    await settle();
    expect(content(root)).toContain('没有符合筛选条件');
  });
});
