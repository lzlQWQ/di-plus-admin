import { TableOperator } from '/@/test-utils/reference-layout';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { MaterialItemVO } from '/@/api/business/material/item/item-model';
import { rememberDefaults } from '/@/components/business/design/company-order';
import StyleMaterialPicker from '../components/style-material-picker.vue';

const mocks = vi.hoisted(() => ({
  fabric: { queryPage: vi.fn(), queryDetail: vi.fn() },
  accessory: { queryPage: vi.fn(), queryDetail: vi.fn() },
  error: vi.fn(),
}));
const access = reactive({ session: true, edit: true, query: true, hidden: new Set<string>() });
vi.mock('/@/components/business/design/reference-fields', () => import('./variant-reference-fixture'));
vi.mock('/@/api/business/material/item/item-api', () => ({ materialItemApi: mocks.fabric, materialAccessoryApi: mocks.accessory }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => access.session }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: mocks.error } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: () => access.query,
    canViewField: (resource: string, key: string) => !access.hidden.has(resource + '.' + key),
    canEditField: () => access.edit,
  }),
}));
vi.mock('/@/store/modules/system/dict', () => ({
  useDictStore: () => ({
    getDictData: (code: string) =>
      ({
        product_unit: [
          { id: '1', dataLabel: '米' },
          { id: '2', dataLabel: '码' },
        ],
        material_year: [{ id: '3', dataLabel: '2026' }],
        product_season: [{ id: '4', dataLabel: '春季' }],
      })[code] ?? [],
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) } }));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: TableOperator }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const detail = (id: string) => ({ data: { id, version: 7, code: 'M' + id, name: '料' + id } });
const page = (...ids: string[]) => ({ data: { list: ids.map((id) => detail(id).data), total: 40 } });
const defer = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
};
let unmount: () => void;
beforeEach(() => {
  vi.resetAllMocks();
  access.session = access.edit = access.query = true;
  access.hidden.clear();
  for (const api of [mocks.fabric, mocks.accessory]) {
    api.queryPage.mockResolvedValue(page('1', '2', '3'));
    api.queryDetail.mockImplementation(async (id: string) => detail(id));
  }
});
afterEach(() => unmount?.());

async function mount(options = {}) {
  const root = node('root');
  const add = vi.fn();
  const cancel = vi.fn();
  const props = reactive({ accessory: false, remaining: 200, readonly: false, ...options });
  const app = renderer.createApp(
    defineComponent({
      setup: () => () => h(StyleMaterialPicker, { ...props, onAdd: add, onCancel: cancel }),
    })
  );
  for (const name of ['modal', 'input-search', 'space', 'button', 'pagination', 'alert']) app.component('a-' + name, container(name));
  app.component(
    'a-popover',
    defineComponent({
      setup:
        (_, { slots }) =>
        () =>
          h('popover', [...(slots.default?.() ?? []), ...(slots.content?.() ?? [])]),
    })
  );
  app.component(
    'a-table',
    defineComponent({
      setup:
        (_, { attrs, slots }) =>
        () =>
          h('table', attrs, [
            ...(attrs.columns as object[]).flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...(attrs.dataSource as MaterialItemVO[]).flatMap((record) => slots.bodyCell?.({ column: { dataIndex: 'take' }, record }) ?? []),
          ]),
    })
  );
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  const find = (type: string) => all(root).find((x) => x.type === type)!.props;
  const selection = () => find('table')['row-selection'];
  async function select(...ids: string[]) {
    selection().onChange(ids);
    await settle();
  }
  const submit = () =>
    all(root)
      .find((x) => x.type === 'button' && x.props.type === 'primary')!
      .props.onClick();
  const direct = () =>
    all(root)
      .find((x) => x.type === 'button' && content(x).trim() === '选用')!
      .props.onClick({ stopPropagation() {} });
  return { root, props, find, selection, select, submit, direct, add, cancel };
}

describe('款号引用面辅料', () => {
  it('按真实档案键批读当前页和跨页已选，撤回款号用料权限即时清空投影', async () => {
    const id = '9223372036854775799';
    mocks.fabric.queryPage.mockResolvedValueOnce(page(id, '2'));
    const { root, find, select, cancel, selection } = await mount();
    const field = () => find('table').columns.find((column: { reference?: boolean }) => column.reference);
    expect(field()).toMatchObject({ source: 'materialItem', dataIndex: 'ref.materialItem.list' });
    expect(field().companyDisplay({ id })).toBe('面料 #' + id);
    expect(field().companyDisplay({ id: '7', code: id })).toBe('—');
    await select(id);
    mocks.fabric.queryPage.mockResolvedValueOnce(page('7'));
    await find('pagination').onChange(2, 10);
    await settle();
    expect(selection().selectedRowKeys).toEqual([id]);
    expect(content(root)).toContain('面料 #' + id);
    expect(field().companyDisplay({ id: '7' })).toBe('面料 #7');
    expect(field().companyDisplay({ id: '2' })).toBe('—');
    const prior = field();
    access.hidden.add('productItem.materials');
    await settle();
    expect(cancel).toHaveBeenCalledOnce();
    expect(prior.companyDisplay({ id })).toBe('—');
    expect(content(root)).not.toContain('面料 #' + id);
  });

  it('个人隐藏来源列不会改变原列、勾选版本或回填快照', async () => {
    const { find, select, submit, add } = await mount();
    await select('2');
    const standard = find('operator')['model-value'];
    const saved = [{ columnKey: 'ref.materialItem.list', showFlag: false, sort: 2 }];
    find('operator')['onUpdate:modelValue'](rememberDefaults([...standard], standard, saved));
    find('operator').onColumnsState(saved);
    await settle();
    expect(find('table').columns.map((column: { dataIndex: string }) => column.dataIndex)).toEqual(['code', 'name', 'specifications', 'take']);
    await submit();
    expect(add).toHaveBeenCalledOnce();
    expect(add.mock.calls[0][0]).toEqual([{ materialId: '2', sourceVersion: 7, snapshot: { accessory: false, name: '料2', code: 'M2' } }]);
  });

  it('翻页沿用上次已查询关键词，更改条数返回首页，重置同步清除表头及关键词', async () => {
    const { root, find } = await mount();
    expect(find('operator')['table-id']).toBe(31407);
    expect(mocks.fabric.queryPage).toHaveBeenCalledWith(expect.objectContaining({ keyword: '', disabledFlag: false }));
    const search = find('input-search');
    search['onUpdate:value'](' 棉 ');
    await search.onSearch();
    search['onUpdate:value']('未查询');
    await find('pagination').onChange(2, 10);
    expect(mocks.fabric.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '棉', pageNum: 2 }));
    await find('pagination').onChange(2, 20);
    expect(mocks.fabric.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '棉', pageNum: 1, pageSize: 20 }));
    find('header').onSort();
    await settle();
    expect(mocks.fabric.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '棉', headerSort: { field: 'code', asc: true } }));
    await click(root, '重置');
    expect(mocks.fabric.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '', headerSort: undefined, headerFilters: [] }));
  });

  it('滚至页底再翻页时回到新页首行，保留横向位置和跨页勾选', async () => {
    const { root, find, select, selection } = await mount();
    const area = all(root).find((item) => item.props.class?.includes('picker-results'))!;
    const body = { scrollTop: 285, scrollLeft: 84 };
    Object.assign(area, { querySelector: (selector: string) => (selector === '.ant-table-body' ? body : null) });
    await select('1');
    expect(body.scrollTop).toBe(285);
    mocks.fabric.queryPage.mockResolvedValueOnce(page('4', '5'));
    await find('pagination').onChange(2, 10);
    await settle();
    expect(body).toEqual({ scrollTop: 0, scrollLeft: 84 });
    expect(selection().selectedRowKeys).toEqual(['1']);
  });

  it('辅料单行直接选用，从详情建立字典与精确数值快照，不泄露受限列', async () => {
    const largeId = '9223372036854775799';
    for (const key of ['code', 'purchasePrice', 'specPrice', 'disabledFlag']) access.hidden.add('materialAccessory.' + key);
    mocks.accessory.queryPage.mockResolvedValue(page(largeId));
    mocks.accessory.queryDetail.mockResolvedValue({
      data: {
        ...detail(largeId).data,
        name: '衣扣',
        composition: '树脂',
        gramWeight: '0.111',
        fabricWidth: '12',
        purchasePrice: '99',
        purchaseUnitId: '1',
        processUnitId: '2',
        units: [{ purchaseQty: '1.000', unitQty: '1.09361329833770780', unitId: '2' }],
        seasons: [{ yearId: '3', seasonId: '4' }],
        colors: [{ code: '01', name: '雪白' }, { code: 'B', name: '' }],
        specs: [{ defaultSpec: true, name: '直径 20', specWeight: '1.00', specPrice: '999', rowExtensions: { hidden: ['隐藏值'] } }],
      },
    });
    const { find, direct, add, cancel } = await mount({ accessory: true });
    expect(mocks.fabric.queryPage).not.toHaveBeenCalled();
    expect(mocks.accessory.queryPage).toHaveBeenCalledWith(expect.objectContaining({ disabledFlag: undefined }));
    expect(find('table').columns.map((item: { dataIndex: string }) => item.dataIndex)).toEqual(['name', 'specifications', 'ref.materialAccessory.list', 'take']);
    expect(find('table').columns[2].source).toBe('materialAccessory');
    expect(find('table').columns[2].companyDisplay({ id: largeId })).toBe('辅料 #' + largeId);
    await direct();
    await settle();
    expect(mocks.accessory.queryDetail).toHaveBeenCalledWith(largeId);
    expect(add).toHaveBeenCalledTimes(1);
    expect(cancel).not.toHaveBeenCalled();
    expect(add.mock.calls[0][0]).toEqual([
      {
        materialId: largeId,
        sourceVersion: 7,
        specName: '直径 20',
        snapshot: {
          accessory: true,
          name: '衣扣',
          specs: [{ defaultSpec: true, name: '直径 20', specWeight: '1.00' }],
          composition: '树脂',
          gramWeight: '0.111',
          fabricWidth: '12',
          purchaseUnit: '米',
          processUnit: '码',
          units: ['1米 = 1.0936132983377078码'],
          seasons: ['2026 春季'],
          colors: ['雪白 (01)', 'B'],
        },
      },
    ]);
  });

  it('跨页跨关键词保留勾选，乱序详情按勾选顺序一次返回，读取期间防连点', async () => {
    const { root, find, select, selection, submit, add } = await mount();
    await select('2');
    await select('1', '2');
    mocks.fabric.queryPage.mockResolvedValueOnce(page('4', '5', '6'));
    await find('pagination').onChange(2, 10);
    await settle();
    await select('1', '2', '6');
    mocks.fabric.queryPage.mockResolvedValueOnce(page('7', '8', '9'));
    find('input-search')['onUpdate:value']('棉');
    await find('input-search').onSearch();
    await settle();
    await select('1', '2', '6', '7', '8', '9');
    expect(selection().selectedRowKeys).toEqual(['2', '1', '6', '7', '8', '9']);
    expect(content(root)).toContain('已选 6 项');
    expect(add).not.toHaveBeenCalled();
    const reads = Array.from({ length: 6 }, () => defer<ReturnType<typeof detail>>());
    reads.forEach((request) => mocks.fabric.queryDetail.mockReturnValueOnce(request.promise));
    const pending = submit();
    await submit();
    expect(mocks.fabric.queryDetail).toHaveBeenCalledTimes(4);
    reads[2].resolve(detail('6'));
    await settle();
    expect(mocks.fabric.queryDetail).toHaveBeenCalledTimes(5);
    reads[4].resolve(detail('8'));
    await settle();
    expect(mocks.fabric.queryDetail).toHaveBeenCalledTimes(6);
    reads[5].resolve(detail('9'));
    reads[3].resolve(detail('7'));
    reads[1].resolve(detail('1'));
    await settle();
    expect(add).not.toHaveBeenCalled();
    reads[0].resolve(detail('2'));
    await pending;
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][0].map((row: { materialId: string }) => row.materialId)).toEqual(['2', '1', '6', '7', '8', '9']);
  });

  it('超限全选有提示且不暗中截取，达到上限可取消，清空与取消不写入草稿', async () => {
    const { root, find, select, selection, add, cancel } = await mount({ remaining: 2 });
    const picker = all(root).find((item) => item.props.class?.includes('material-picker'))!;
    const stopPropagation = vi.fn();
    picker.props.onInput({ stopPropagation });
    picker.props.onChange({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(2);
    await select('1', '2', '3');
    expect(find('alert').message).toContain('超过可用行数');
    expect(selection().selectedRowKeys).toEqual([]);
    await select('2', '3');
    expect(selection().getCheckboxProps({ id: '1' }).disabled).toBe(true);
    expect(selection().getCheckboxProps({ id: '2' }).disabled).toBe(false);
    await select('3');
    expect(selection().getCheckboxProps({ id: '1' }).disabled).toBe(false);
    await click(root, '清空已选');
    expect(selection().selectedRowKeys).toEqual([]);
    await click(root, '取消');
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(add).not.toHaveBeenCalled();
    expect(mocks.fabric.queryDetail).not.toHaveBeenCalled();
  });

  it('取消本页全选保留其他页，选料操作只提交仍勾选的项', async () => {
    const { root, find, select, selection, submit, add } = await mount();
    await select('3', '1');
    mocks.fabric.queryPage.mockResolvedValueOnce(page('4', '5'));
    await find('pagination').onChange(2, 10);
    await settle();
    await select('4', '5');
    expect(selection().selectedRowKeys).toEqual(['3', '1', '4', '5']);
    await select();
    expect(selection().selectedRowKeys).toEqual(['3', '1']);
    const outsidePage = all(root).find((item) => item.type === 'li' && content(item).includes('M3 · 料3'))!;
    await click(outsidePage, '移除');
    expect(selection().selectedRowKeys).toEqual(['1']);
    await submit();
    expect(add.mock.calls[0][0].map((row: { materialId: string }) => row.materialId)).toEqual(['1']);
  });

  it.each(['当前行', '双击', 'Enter', '勾选优先'])('单击只定位，按%s选用', async (action) => {
    const { find, select, submit, add } = await mount();
    const table = find('table');
    const row = table['custom-row'](table.dataSource[1], 1);
    row.onClick({ detail: 1 });
    await settle();
    expect(add).not.toHaveBeenCalled();
    if (action === '当前行') await submit();
    if (action === '双击') row.onDblclick({});
    if (action === 'Enter') row.onKeydown({ key: 'Enter', preventDefault() {} });
    if (action === '勾选优先') {
      await select('3');
      await submit();
    }
    await settle();
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][0]).toEqual([expect.objectContaining({ materialId: action === '勾选优先' ? '3' : '2' })]);
  });

  it('跨页勾选发生同 ID 版本变更时保留整批和原标签，刷新后必须主动重选才接受新版', async () => {
    const { root, find, select, selection, submit, add, cancel } = await mount();
    await select('2');
    mocks.fabric.queryPage.mockResolvedValueOnce(page('4', '5'));
    await find('pagination').onChange(2, 10);
    await settle();
    await select('2', '5');
    const latest = { ...detail('2').data, version: 8, name: '新版面料', specs: [{ name: '加宽', defaultSpec: true }] };
    mocks.fabric.queryDetail.mockImplementation(async (id: string) => (id === '2' ? { data: latest } : detail(id)));
    await submit();
    await settle();
    expect(add).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    expect(selection().selectedRowKeys).toEqual(['2', '5']);
    expect(find('alert').message).toMatch(/第 1 项.*M2 · 料2.*已变更.*未引用.*重新选择/);
    mocks.fabric.queryPage.mockResolvedValueOnce({ data: { list: [latest], total: 1 } });
    await find('input-search').onSearch();
    await settle();
    expect(content(root)).toContain('M2 · 料2');
    await submit();
    await settle();
    expect(add).not.toHaveBeenCalled();
    expect(selection().selectedRowKeys).toEqual(['2', '5']);
    await select('5');
    await select('5', '2');
    expect(content(root)).toContain('M2 · 新版面料');
    await submit();
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][0]).toMatchObject([
      { materialId: '5', sourceVersion: 7 },
      { materialId: '2', sourceVersion: 8, specName: '加宽', snapshot: { name: '新版面料' } },
    ]);
  });

  it.each(['选用', '当前行', '双击', 'Enter'])('辅料%s也核对点击时的版本，变更后不写入', async (action) => {
    const { find, direct, submit, add, cancel } = await mount({ accessory: true });
    const table = find('table');
    const row = table['custom-row'](table.dataSource[0], 0);
    mocks.accessory.queryDetail.mockResolvedValue({ data: { ...detail('1').data, version: 8, name: '新款衣扣' } });
    if (action === '选用') await direct();
    if (action === '当前行') {
      row.onClick({ detail: 1 });
      await settle();
      await submit();
    }
    if (action === '双击') row.onDblclick({});
    if (action === 'Enter') row.onKeydown({ key: 'Enter', preventDefault() {} });
    await settle();
    expect(mocks.accessory.queryDetail).toHaveBeenCalledWith('1');
    expect(add).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
    expect(find('alert').message).toMatch(/^物料（M1 · 料1）.*已变更.*未引用.*重新选择/);
    expect(find('alert').message).not.toContain('取消该项勾选');
  });

  it('版本号为零的初始档案可以引用，不能把有效版本视为空值', async () => {
    const initial = { ...detail('1').data, version: 0 };
    mocks.fabric.queryPage.mockResolvedValueOnce({ data: { list: [initial], total: 1 } });
    mocks.fabric.queryDetail.mockResolvedValueOnce({ data: initial });
    const { direct, add } = await mount();
    await direct();
    await settle();
    expect(add.mock.calls[0][0]).toMatchObject([{ materialId: '1', sourceVersion: 0 }]);
  });

  it('前四项出现失败后不再派发后续详情，避免无效请求', async () => {
    mocks.fabric.queryPage.mockResolvedValueOnce(page('1', '2', '3', '4', '5', '6'));
    const { select, submit, add } = await mount();
    await select('1', '2', '3', '4', '5', '6');
    mocks.fabric.queryDetail.mockRejectedValueOnce(new Error('失败'));
    await submit();
    expect(mocks.fabric.queryDetail).toHaveBeenCalledTimes(4);
    expect(mocks.error).toHaveBeenCalledTimes(1);
    expect(add).not.toHaveBeenCalled();
  });

  it.each(['错号', '停用', '请求失败'])('%s时整批不写入，保留勾选以便重新引用', async (reason) => {
    const { select, selection, submit, add, find } = await mount();
    await select('1', '2');
    if (reason === '请求失败') mocks.fabric.queryDetail.mockRejectedValueOnce(new Error('失败'));
    else mocks.fabric.queryDetail.mockResolvedValueOnce({ data: { ...detail(reason === '错号' ? '3' : '1').data, disabledFlag: reason === '停用' } });
    await submit();
    await settle();
    expect(add).not.toHaveBeenCalled();
    expect(find('alert').message).toContain('未引用');
    expect(find('alert').message).toContain('M1 · 料1');
    if (reason === '停用') expect(find('alert').message).toContain('已停用');
    expect(selection().selectedRowKeys).toEqual(['1', '2']);
    await submit();
    expect(add).toHaveBeenCalledTimes(1);
  });

  it.each(['取消', '撤回修改权', '撤回物料查询权', '撤回名称查看权', '只读', '会话切换', '卸载'])('读取时%s，迟到结果无效', async (action) => {
    const { root, props, select, submit, add, cancel } = await mount();
    const read = defer<ReturnType<typeof detail>>();
    mocks.fabric.queryDetail.mockReturnValueOnce(read.promise);
    await select('1');
    const pending = submit();
    if (action === '取消') await click(root, '取消');
    if (action === '撤回修改权') access.edit = false;
    if (action === '撤回物料查询权') access.query = false;
    if (action === '撤回名称查看权') access.hidden.add('materialItem.name');
    if (action === '只读') props.readonly = true;
    if (action === '会话切换') access.session = false;
    if (action === '卸载') {
      unmount();
      unmount = () => {};
    }
    await settle();
    read.resolve(detail('1'));
    await pending;
    expect(add).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalledTimes(action === '卸载' ? 0 : 1);
  });

  it('读取中行数变化需要重新确认，不截断也不超限', async () => {
    const { props, select, submit, add, find } = await mount({ remaining: 2 });
    const read = defer<ReturnType<typeof detail>>();
    mocks.fabric.queryDetail.mockReturnValueOnce(read.promise);
    await select('1', '2');
    const pending = submit();
    props.remaining = 1;
    await settle();
    read.resolve(detail('1'));
    await pending;
    await settle();
    expect(find('alert').message).toContain('可用行数已变化');
    expect(add).not.toHaveBeenCalled();
    await select('2');
    await submit();
    expect(add.mock.calls[0][0]).toEqual([expect.objectContaining({ materialId: '2' })]);
  });

  it('缺少款号用料修改权限时不发请求', async () => {
    access.edit = false;
    const { cancel } = await mount();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(mocks.fabric.queryPage).not.toHaveBeenCalled();
  });

  it('旧请求返回不覆盖新查询，查询失败显示重试且不伪装空数据', async () => {
    const { root, find } = await mount();
    const read = defer<ReturnType<typeof page>>();
    mocks.fabric.queryPage.mockReturnValueOnce(read.promise).mockResolvedValueOnce(page('4'));
    const search = find('input-search');
    search['onUpdate:value']('旧词');
    const pending = search.onSearch();
    search['onUpdate:value']('新词');
    await search.onSearch();
    read.resolve(page('8'));
    await pending;
    await settle();
    expect(find('table').dataSource[0].id).toBe('4');
    mocks.fabric.queryPage.mockRejectedValueOnce(new Error('失败'));
    await find('pagination').onChange(2, 10);
    await settle();
    expect(find('alert').message).toContain('查询失败');
    await click(root, '重试');
    expect(mocks.fabric.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '新词', pageNum: 2 }));
  });
});
