import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref, type Component } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { Line } from '/@/api/business/sample/sample-api';
import GroupDispatch from '../group-dispatch.vue';
import QuoteMaterials from '../quote-materials.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), detail: vi.fn() }));
const allowed = vi.hoisted(() => ({ session: true, denied: new Set<string>() }));
const warning = vi.hoisted(() => vi.fn());
vi.mock('/@/lib/axios', () => ({ getRequest: api.getRequest, postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/api/business/product/item/item-api', () => ({ itemApi: { detail: api.detail } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => allowed.session }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !allowed.denied.has(key),
    canViewField: (resource: string, key: string) => !allowed.denied.has(resource + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: { warning } }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const people = [
  { id: '9223372036854775701', label: '甲' },
  { id: '9223372036854775702', label: '乙' },
];
const one = {
  orderLineId: '9223372036854775101',
  orderLineName: '第1行 · 红 · M · 原单5件',
  id: '9223372036854775710',
  nodeId: '3',
  nodeName: '裁剪',
  startDate: '2026-12-28',
  endDate: '2026-12-29',
  teamName: '原组',
  quantity: '5',
};
const two = { orderLineId: '9223372036854775102', orderLineName: '第2行 · 红 · M · 原单11件', nodeId: '4', nodeName: '车缝', startDate: '2026-12-29', endDate: '2026-12-30', teamName: '二组', quantity: '11' };
const cleanup: (() => void)[] = [];
beforeEach(() => {
  allowed.session = true;
  allowed.denied.clear();
  api.getRequest.mockResolvedValue({ data: people });
});
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

function mount(component: Component, props: Record<string, unknown>) {
  const app = renderer.createApp(component, props);
  for (const name of ['button', 'modal', 'alert', 'empty', 'form', 'form-item', 'input', 'select', 'space', 'tag', 'spin', 'checkbox']) {
    app.component('a-' + name, container(name));
  }
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { slots, attrs }) =>
        () => {
          const rows = attrs.dataSource as Line[];
          const cols = attrs.columns as { dataIndex: string }[];
          return h('table', attrs, [
            ...cols.flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...rows.map((record) =>
              h(
                'tr',
                cols.map((column) => h('td', slots.bodyCell?.({ record, column, text: record[column.dataIndex] }) ?? []))
              )
            ),
          ]);
        },
    })
  );
  const root = node('root');
  app.mount(root);
  cleanup.push(() => app.unmount());
  const find = (type: string, i = 0) => all(root).filter((n) => n.type === type)[i]?.props;
  const header = (field: string) => all(root).find((n) => n.type === 'header' && n.props.field === field)!.props;
  const button = (text: string) => all(root).find((n) => n.type === 'button' && content(n).trim() === text)!.props;
  const table = () => find('table');
  const select = () => table()['row-selection'];
  return { root, find, table, header, select, button };
}
async function start(rows: Line[] = [one, two], repair = true) {
  const onApply = vi.fn();
  const app = mount(GroupDispatch, { rows: reactive(rows), disabled: false, repair, onApply });
  await click(app.root, '按组派工');
  const switchRow = async (index: number) => {
    await app.select().onSelect(app.table().dataSource[index]);
    await settle();
  };
  async function choose() {
    app.find('input')['onUpdate:value']('新组');
    app.find('select')['onUpdate:value']([people[1].id, people[0].id]);
    await settle();
  }
  return { ...app, onApply, switchRow, choose };
}
describe('样板按组派工的原任务定位', () => {
  it('整表展示节点、日期、人员和数量，精确按件数排序后仅替换选中的原行', async () => {
    const { root, onApply, switchRow, choose, table, header } = await start([{ ...two, lineRemark: '原备注' }, one]);
    expect(content(root)).toContain('车缝');
    expect(content(root)).toContain('裁剪');
    header('quantity').onSort();
    await settle();
    expect(table().dataSource.map((r: Line) => r.quantity)).toEqual(['5', '11']);
    await switchRow(0);
    await choose();
    expect(content(root)).toContain('乙 · 3 件');
    await click(root, '分配到排期');
    const changed = onApply.mock.calls[0][0];
    expect(changed).toHaveLength(3);
    expect(changed[0]).toMatchObject({ nodeName: '车缝', quantity: '11', lineRemark: '原备注' });
    expect(changed[1]).toMatchObject({ id: one.id, teamName: '新组', employeeId: people[1].id, quantity: '3' });
    expect(changed[2]).toMatchObject({ employeeId: people[0].id, quantity: '2' });
    expect(changed[2].id).toBeUndefined();
    expect(changed[1].orderLineId).toBe(one.orderLineId);
    expect(changed[2].orderLineId).toBe(one.orderLineId);
    expect(changed[0].orderLineId).toBe(two.orderLineId);
  });
  it('切换已编辑任务先确认，取消保留人员和组名，明确放弃后才加载新组', async () => {
    const { root, find, switchRow, choose, onApply } = await start();
    await choose();
    await switchRow(1);
    await click(root, '继续编辑');
    expect(find('input').value).toBe('新组');
    expect(find('select').value).toEqual([people[1].id, people[0].id]);
    await switchRow(1);
    await click(root, '放弃并切换');
    expect(find('input').value).toBe('二组');
    expect(find('select').value).toEqual([]);
    expect(onApply).not.toHaveBeenCalled();
  });
  it('关闭确认不会落单，再次打开没有旧选择', async () => {
    const { root, find, choose, onApply } = await start();
    await choose();
    await click(root, '取消');
    await click(root, '放弃派工');
    expect(find('table')).toBeUndefined();
    await click(root, '按组派工');
    expect(find('select').value).toEqual([]);
    expect(find('input').value).toBe('原组');
    expect(onApply).not.toHaveBeenCalled();
  });
  it('筛掉当前任务时禁止分配，恢复后仍按原人员顺序分件', async () => {
    const { root, header, choose, onApply, button } = await start();
    await choose();
    header('nodeName').onFilter('车缝');
    await settle();
    expect(content(root)).toContain('所选任务已被筛选隐藏');
    expect(button('分配到排期').disabled).toBe(true);
    button('分配到排期').onClick();
    expect(onApply).not.toHaveBeenCalled();
    await click(root, '清除筛选和排序');
    await click(root, '分配到排期');
    expect(onApply.mock.calls[0][0][0].employeeId).toBe(people[1].id);
  });
  it('自动跳过无权返修、缺节点或件数非法的行，失效会话不提交', async () => {
    const { root, table, select, choose, onApply } = await start([{ ...one, repairLineId: '3' }, {}, { ...two, quantity: '-1' }, two], false);
    expect(table().dataSource.map((r: Line) => select().getCheckboxProps(r).disabled)).toEqual([true, true, true, false]);
    expect(content(root)).toContain('第 4 行 · ' + two.orderLineName + ' · 车缝');
    await choose();
    allowed.session = false;
    await click(root, '分配到排期');
    expect(onApply).not.toHaveBeenCalled();
  });
  it('没有可分配任务不加载员工，不把主键当姓名', async () => {
    const { root, button } = await start([{ employeeId: people[0].id, quantity: '1' }]);
    expect(content(root)).not.toContain(people[0].id);
    expect(api.getRequest).not.toHaveBeenCalled();
    expect(button('分配到排期').disabled).toBe(true);
  });
  it('员工搜索失败保留所选人员，可重新读取，换任务不沿用上一行关键词', async () => {
    const { root, find, switchRow } = await start();
    find('select')['onUpdate:value']([people[0].id]);
    api.getRequest.mockRejectedValueOnce(new Error('离线'));
    await find('select').onSearch('原条件');
    await settle();
    expect(content(root)).toContain('未能读取人员');
    expect(find('select').options).toEqual([{ value: people[0].id, label: '甲' }]);
    await click(root, '重新读取');
    expect(find('select').options).toHaveLength(2);
    await find('select').onSearch('甲');
    await switchRow(1);
    await click(root, '放弃并切换');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/sample/schedule/options/employeeId', { keyword: '', parent: undefined });
  });
  it('员工搜索旧请求迟到不会替换新结果', async () => {
    const { find } = await start();
    let resolve!: (value: object) => void;
    api.getRequest.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const pending = find('select').onSearch('甲');
    api.getRequest.mockResolvedValueOnce({ data: [people[1]] });
    await find('select').onSearch('乙');
    resolve({ data: [people[0]] });
    await pending;
    await settle();
    expect(find('select').options).toEqual([{ value: people[1].id, label: '乙' }]);
  });
  it('总明细不得超过五百行，程序也不能绕过', async () => {
    const { root, choose, onApply } = await start([one, ...Array.from({ length: 499 }, () => ({ ...two }))]);
    await choose();
    await click(root, '分配到排期');
    expect(warning).toHaveBeenCalledWith('排期明细最多 500 行');
    expect(onApply).not.toHaveBeenCalled();
  });
});

const cotton = {
  id: '9223372036854775501',
  materialId: '43',
  quantity: '2.200',
  lossRate: '0.50',
  specName: 'A',
  usageName: '领口',
  snapshot: { name: '棉布', code: 'WL1', purchasePrice: '8.2000', purchaseUnit: '米', processUnit: '米' },
};
const button = {
  id: '9223372036854775502',
  materialId: '44',
  quantity: '2.11',
  lossRate: '0',
  specName: 'B',
  usageName: '袖口',
  snapshot: { accessory: true, name: '纽扣', code: 'WL2', purchasePrice: '50.0', purchaseUnit: '包', processUnit: '粒' },
};
const source = { id: '50', version: 7, materials: [cotton, button] };
async function pickMaterials(lines: Line[] = [], patch: Record<string, unknown> = {}, materials: object = source) {
  api.detail.mockResolvedValue({ data: materials });
  api.getRequest.mockResolvedValue({ data: [{ id: '43' }, { id: '44' }] });
  const onAppend = vi.fn(),
    onRefresh = vi.fn();
  const app = mount(QuoteMaterials, { id: '50', loss: true, spec: true, note: true, disabled: false, lines, onAppend, onRefresh, ...patch });
  await click(app.root, '带入款号用料');
  function choose(...keys: string[]) {
    app.select().onChange(keys);
    return settle();
  }
  return { ...app, onAppend, onRefresh, choose };
}
describe('报价带入款号用料', () => {
  it('多行同屏，按精确用量排序，筛掉的勾选项不能追加', async () => {
    const { root, table, header, choose, onAppend } = await pickMaterials();
    expect(content(root)).toContain('棉布');
    expect(content(root)).toContain('纽扣');
    header('quantity').onSort();
    await settle();
    expect(table().dataSource.map((row: Line) => row.key)).toEqual([button.id, cotton.id]);
    await choose(cotton.id, button.id);
    header('materialName').onFilter('纽扣');
    await settle();
    expect(content(root)).toContain('已选 1 行');
    await click(root, '追加所选（1）');
    expect(onAppend).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ materialId: '44', quantity: '2.11' })]);
    expect(onAppend.mock.calls[0][0][0]).not.toHaveProperty('key');
  });
  it('只分色或只分码带入时，默认使用通用行和本维匹配行，不擅自补另一维', async () => {
    const materials = {
      ...source,
      colors: [{ code: 'R', name: '红' }],
      sizes: [{ code: 'S1', name: 'S' }],
      materials: [
        cotton,
        { ...button, id: '81', styleColor: 'R' },
        { ...button, id: '82', styleSize: 'S1' },
        { ...button, id: '83', styleColor: 'R', styleSize: 'S1' },
      ],
    };
    const byColor = await pickMaterials([], { colorName: '红', styleVersion: 7 }, materials);
    expect(byColor.table().dataSource.map((r: Line) => r.key)).toEqual([cotton.id, '81']);
    const bySize = await pickMaterials([], { sizeName: 'S', styleVersion: 7 }, materials);
    expect(bySize.table().dataSource.map((r: Line) => r.key)).toEqual([cotton.id, '82']);
    const both = await pickMaterials([], { colorName: '红', sizeName: 'S', styleVersion: 7 }, materials);
    expect(both.table().dataSource.map((r: Line) => r.key)).toEqual([cotton.id, '81', '82', '83']);
  });
  it('过期款号版本或有歧义的色码禁止带入', async () => {
    const stale = await pickMaterials([], { styleVersion: 6 });
    expect(stale.find('alert').message).toContain('款号已变化');
    expect(stale.find('table')).toBeUndefined();
    const duplicate = await pickMaterials([], { colorName: '红' }, {
      ...source,
      colors: [{ id: '1', code: 'R', name: '红' }, { id: '2', code: 'R', name: '深红' }],
    });
    expect(warning).toHaveBeenCalledWith('无法唯一匹配该款色或款码，请核对款号档案');
    expect(duplicate.find('table')).toBeUndefined();
  });
  it('同物料不同部位按原行保留，只有同单位的采购价可带入', async () => {
    const other = { ...cotton, id: '55', usageName: '前片' };
    const { root, choose, find, onAppend } = await pickMaterials([], {}, { ...source, materials: [cotton, other, button] });
    find('checkbox')['onUpdate:checked'](true);
    await choose(button.id, other.id, cotton.id);
    expect(content(root)).toContain('8.2');
    expect(content(root)).not.toContain('50.0');
    await click(root, '追加所选（3）');
    expect(onAppend.mock.calls[0][0].map((row: Line) => [row.lineRemark, row.price])).toEqual([
      ['领口 · 米', '8.2'],
      ['前片 · 米', '8.2'],
      ['袖口 · 粒', undefined],
    ]);
  });
  it('过滤带小数尾零的零用量，保留有效的八位小数用量和零单价', async () => {
    const valid = { ...cotton, quantity: '0.00000001', snapshot: { ...cotton.snapshot, purchasePrice: '0.00000000' } };
    const { root, choose, find, onAppend, table } = await pickMaterials(
      [],
      {},
      { ...source, materials: [valid, { ...button, quantity: '0.00000000' }] }
    );
    expect(table().dataSource).toHaveLength(1);
    find('checkbox')['onUpdate:checked'](true);
    await choose(cotton.id);
    await click(root, '追加所选（1）');
    expect(onAppend.mock.calls[0][0][0]).toMatchObject({ quantity: '0.00000001', price: '0' });
  });
  it('行点击和空格勾选，禁用损耗、规格和备注时保持原净量换算和字段授权', async () => {
    const { table, root, onAppend } = await pickMaterials([], { spec: false, loss: false, note: false });
    const row = table()['custom-row'](table().dataSource[0]);
    row.onClick({ detail: 1 });
    await settle();
    expect(content(root)).toContain('已选 1 行');
    const event = { key: ' ', preventDefault: vi.fn() };
    table()['custom-row'](table().dataSource[1]).onKeydown(event);
    await settle();
    expect(event.preventDefault).toHaveBeenCalled();
    await click(root, '追加所选（2）');
    expect(onAppend.mock.calls[0][0][0]).toMatchObject({ lossRate: undefined, lineRemark: undefined, spec: undefined, quantity: '2.211' });
  });
  it('隐藏无权类别和采购价，不把价格放回可搜索列', async () => {
    allowed.denied.add('material:accessory:query');
    allowed.denied.add('materialItem.purchasePrice');
    const { root, choose, onAppend, table } = await pickMaterials();
    expect(content(root)).not.toContain('纽扣');
    expect(content(root)).not.toContain('带入同单位采购价');
    expect(table().columns.some((c: Line) => c.dataIndex === 'price')).toBe(false);
    expect(table().dataSource[0].price).toBeUndefined();
    await choose(button.id, cotton.id);
    await click(root, '追加所选（1）');
    expect(onAppend.mock.calls[0][0][0].price).toBeUndefined();
  });
  it('缺少采购单位或规格查看权的档案不回填采购价和规格', async () => {
    allowed.denied.add('materialItem.purchaseUnitId');
    allowed.denied.add('materialItem.specifications');
    const { root, choose, onAppend, find } = await pickMaterials();
    find('checkbox')['onUpdate:checked'](true);
    await choose(cotton.id);
    await click(root, '追加所选（1）');
    expect(onAppend.mock.calls[0][0][0]).toMatchObject({ price: undefined, spec: undefined });
  });
  it('读取失败可以重试，过期会话不能回填', async () => {
    api.detail.mockRejectedValueOnce(new Error('离线'));
    const { root, find, choose, onAppend } = await pickMaterials();
    expect(find('alert').message).toContain('无法读取款号用料');
    expect(find('table')).toBeUndefined();
    await click(root, '重新读取');
    await choose(cotton.id);
    allowed.session = false;
    await click(root, '追加所选（1）');
    expect(onAppend).not.toHaveBeenCalled();
  });
  it('更新已有行前重新复核版本，保留历史扩展与非空单价', async () => {
    const lines = [{ materialId: '43', spec: 'A', price: '1', quantity: '5', rowExtensions: { ext: ['原值'] } }];
    const { root, choose, find, onAppend, onRefresh } = await pickMaterials(lines);
    find('checkbox')['onUpdate:checked'](true);
    find('checkbox', 1)['onUpdate:checked'](true);
    await choose(cotton.id);
    await click(root, '更新所选用量（1）');
    expect(api.detail).toHaveBeenCalledTimes(2);
    expect(onRefresh).toHaveBeenCalledExactlyOnceWith([{ ...lines[0], quantity: '2.200', lossRate: '0.50' }]);
    expect(onAppend).not.toHaveBeenCalled();
    expect(lines[0].quantity).toBe('5');
  });
  it('来源变更后禁止批量更新，不能复用原选择', async () => {
    const { root, choose, find, onRefresh } = await pickMaterials([{ materialId: '43', spec: 'A' }]);
    find('checkbox', 1)['onUpdate:checked'](true);
    await choose(cotton.id);
    api.detail.mockResolvedValueOnce({ data: { ...source, version: 8 } });
    await click(root, '更新所选用量（1）');
    expect(warning).toHaveBeenCalledWith('款号用料已变化，请重新选择');
    expect(onRefresh).not.toHaveBeenCalled();
    expect(find('table')).toBeUndefined();
  });
  it('相同物料和规格出现两次时，筛选不能绕过全量唯一性核对', async () => {
    const other = { ...cotton, id: '55', usageName: '前片' };
    const { root, choose, find, header, onRefresh } = await pickMaterials(
      [{ materialId: '43', spec: 'A' }],
      {},
      { ...source, materials: [cotton, other] }
    );
    find('checkbox', 1)['onUpdate:checked'](true);
    header('lineRemark').onFilter('领口');
    await choose(cotton.id);
    await click(root, '更新所选用量（1）');
    expect(warning).toHaveBeenCalledWith('所选物料和规格须在用料与报价中各出现一次，请核对后再更新');
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
