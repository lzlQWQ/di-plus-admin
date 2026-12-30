import { expect, it, vi } from 'vitest';
import { all, click, content, settle } from '/@/test-utils/renderer';
import { controls, mountLines } from '../../__tests__/detail-lines-fixture';
import * as network from '/@/lib/axios';
import * as store from '/@/store/modules/system/user';
import Form from '../form.vue';

const api = vi.hoisted(() => ({ detail: vi.fn(), save: vi.fn() }));
vi.mock('/@/api/business/project/project-api', () => ({ projectApi: () => api }));

function open(kind: 'design' | 'bid' = 'design') {
  api.detail.mockResolvedValue({
    id: '9',
    version: 5,
    status: 'DRAFT',
    name: '冬季',
    customerId: '2',
    employeeId: '3',
    dueDate: '2026-12-31',
    lines: [
      {
        id: '9007199254740993',
        itemName: '夹克',
        color: '白',
        size: 'M',
        styleId: '3299',
        styleIdLabel: '短夹克',
        targetId: '9007199254740993601',
        targetIdLabel: '关联单据',
        quantity: 10,
        consumption: '0.8',
        materialId: '991',
        materialIdLabel: '平纹棉',
        price: '8',
        bidPrice: '100',
        amount: '1000.00',
      },
      {
        id: '9007199254740992',
        itemName: '外衣',
        color: '黑',
        size: 'L',
        quantity: 2,
        consumption: '0.5',
        materialId: '992',
        materialIdLabel: '真丝',
        price: '19',
        bidPrice: '20',
        amount: '40.00',
      },
    ],
  });
  return mountLines(Form, { kind }, '9');
}

function referenceRequests() {
  const values: Record<string, Record<string, string>> = {
    productItem: { '3299': '夹克来源', '3300': '换款后来源' },
    materialItem: { '991': '面料来源' },
    materialAccessory: { '992': '辅料来源' },
    sampleOrder: { '9007199254740993601': '样单来源' },
    sampleQuote: { '9007199254740993601': '报价来源' },
    customer: { '2': '客户来源' },
  };
  const requests: { source: string; ids?: string; view: string }[] = [];
  const user = store.useUserStore();
  Object.assign(user, { dynamicResources: new Set([...Object.keys(values), 'productColor', 'productSize', 'personnelEmployee']) });
  vi.spyOn(store, 'useUserStore').mockReturnValue(user);
  const get = network.getRequest;
  vi.spyOn(network, 'getRequest').mockImplementation((path, params, config) => {
    const source = path.match(/^\/admin\/pageFields\/(\w+)\/references$/)?.[1];
    if (!source) return get(path, params, config);
    const { ids, view } = params as { ids?: string; view: string };
    requests.push({ source, ids, view });
    const rows = (ids?.split(',') ?? []).flatMap((id) => {
      const value = values[source]?.[id];
      return value ? [{ id, values: { ext_demo: value } }] : [];
    });
    return Promise.resolve({ data: { columns: [{ code: 'ext_demo', label: '工艺' }], rows } }) as unknown as ReturnType<typeof get>;
  });
  return requests;
}

it('项目明细按真实款号、面辅料和报价主键读取来源，换款更新且不携带来源值提交', async () => {
  const requests = referenceRequests();
  const { root, cell, button, rows } = await open('bid');
  await settle();
  expect(requests).toHaveLength(4);
  expect(requests).toEqual(expect.arrayContaining([
    { source: 'productItem', ids: '3299', view: 'detail' },
    { source: 'materialItem', ids: '991,992', view: 'detail' },
    { source: 'materialAccessory', ids: '991,992', view: 'detail' },
    { source: 'sampleQuote', ids: '9007199254740993601', view: 'detail' },
  ]));
  const styleKey = 'reference.styleId.productItem.ext_demo';
  const fabricKey = 'reference.materialId.materialItem.ext_demo';
  const accessoryKey = 'reference.materialId.materialAccessory.ext_demo';
  expect(content(cell(styleKey))).toBe('夹克来源');
  expect(content(cell(styleKey, 1))).toBe('—');
  expect(content(cell(fabricKey))).toBe('面料来源');
  expect(content(cell(accessoryKey))).toBe('—');
  expect(content(cell(fabricKey, 1))).toBe('—');
  expect(content(cell(accessoryKey, 1))).toBe('辅料来源');
  expect(content(cell('reference.targetId.sampleQuote.ext_demo'))).toBe('报价来源');
  expect(button('保存').props.disabled).toBe(true);
  expect(JSON.stringify(rows())).not.toContain('ext_demo');
  all(cell('styleId')).find((item) => item.type === 'sample-field')!.props.onChange('3300', '新款号');
  await settle();
  await settle();
  expect(content(cell(styleKey))).toBe('换款后来源');
  await click(root, '保存');
  expect(api.save.mock.calls[0][0].lines).toEqual([{ id: '9007199254740993', styleId: '3300' }, { id: '9007199254740992' }]);
});

it('设计任务只读客户、样品订单正确投影，色码名称和系统账号不推断档案', async () => {
  const requests = referenceRequests();
  controls.readonly.add('designTask.customerId');
  const { root, cell } = await open();
  await settle();
  expect(requests.map((request) => request.source).sort()).toEqual(['customer', 'productItem', 'sampleOrder']);
  expect(requests).toContainEqual({ source: 'customer', ids: '2', view: 'detail' });
  expect(content(root)).toContain('客户来源');
  expect(content(cell('reference.targetId.sampleOrder.ext_demo'))).toBe('样单来源');
});

it('目标关联字段、来源名称和来源查询权限分别阻止投影', async () => {
  const requests = referenceRequests();
  controls.hidden.add('bidProject.targetId');
  controls.hidden.add('productItem.code');
  controls.denied.add('material:accessory:query');
  controls.readonly.add('bidProject.customerId');
  controls.hidden.add('customer.name');
  const { root } = await open('bid');
  await settle();
  expect(requests).toEqual([{ source: 'materialItem', ids: '991,992', view: 'detail' }]);
  expect(content(root)).not.toContain('客户来源');
  expect(content(root)).not.toContain('夹克来源');
});

it('项目按显示款号检索、件数排序，新增清除查排并定位本单新行，取消不提交', async () => {
  const { root, header, filter, sort, rows, cell, reopen } = await open();
  expect(header('remove')).toBeUndefined();
  await sort('quantity');
  expect(rows()[0].quantity).toBe(2);
  expect(content(cell('position'))).toBe('2');
  await filter('styleId', '3299');
  expect(rows()).toHaveLength(0);
  await filter('styleId', '短夹克');
  expect(rows()).toHaveLength(1);
  await click(root, '添加明细');
  expect(rows()).toHaveLength(3);
  expect(rows()[0].quantity).toBe(10);
  expect(controls.focus).toHaveBeenCalledWith(expect.anything(), 'draft-1', 'itemName', true);
  expect(cell('itemName', 2).props['data-field']).toBe('itemName');
  await filter('itemName', '外衣');
  await click(root, '保存');
  expect(api.save).not.toHaveBeenCalled();
  expect(rows()).toHaveLength(3);
  expect(controls.warning).toHaveBeenCalledWith('明细第 3 行请填写款名');
  await click(root, '取消');
  await reopen?.('9');
  await settle();
  expect(rows()).toHaveLength(2);
  expect(api.save).not.toHaveBeenCalled();
});

it('投标金额显示待算时，查排只使用当前可见提示，保存按原始行序提交差量', async () => {
  const { root, rows, edit, filter, sort } = await open('bid');
  await sort('amount');
  expect(rows()[0].itemName).toBe('外衣');
  await edit('itemName', '衬衣');
  await filter('amount', '40');
  expect(rows()).toHaveLength(0);
  await filter('amount', '保存后计算');
  expect(rows()).toHaveLength(2);
  await filter('materialId', '平纹棉');
  await click(root, '保存');
  expect(api.save.mock.calls[0][0].lines).toEqual([{ id: '9007199254740993' }, { id: '9007199254740992', itemName: '衬衣' }]);
});

it('缺少新明细必填项的编辑权时不可新增，原有可写列仍可编辑', async () => {
  controls.readonly.add('designTask.quantity');
  const { cell, button } = await open();
  expect(button('添加明细')).toBeUndefined();
  expect(all(cell('quantity')).some((n) => n.props['onUpdate:value'])).toBe(false);
  expect(all(cell('itemName')).some((n) => n.props['onUpdate:value'])).toBe(true);
});

it('动态列校验按原序找到隐藏的新行及对应字段，查排状态自身不产生修改', async () => {
  controls.fields = [
    { field: { anchor: 'rows.lines', code: 'custom_test', name: '面料要求', required: true, active: true }, create: true, edit: true },
  ];
  const { root, filter, rows, cell, button } = await open();
  await filter('itemName', '外衣');
  expect(button('保存').props.disabled).toBe(true);
  await click(root, '添加明细');
  await filter('itemName', '夹克');
  await click(root, '保存');
  expect(rows()).toHaveLength(3);
  expect(cell('custom_test', 2).props['data-field']).toBe('custom_test');
  expect(controls.focus).toHaveBeenLastCalledWith(expect.anything(), 'draft-1', 'custom_test', true);
  expect(api.save).not.toHaveBeenCalled();
});

it('新建设计任务留在当前表单，回填单号、版本、明细主键与扩展值，再保存使用同一单差量', async () => {
  const id = '900719925474099337';
  const lineId = '900719925474099338';
  const onReloadList = vi.fn();
  const onClose = vi.fn();
  const { root, rows, button, edit } = await mountLines(Form, { kind: 'design', onReloadList, onClose });
  const panel = all(root).find((element) => element.type === 'panel')!.props;
  const values = { name: '初稿', customerId: '4', employeeId: '7', dueDate: '2026-12-31' };
  const line = { itemName: '外套', color: '灰', size: 'L', quantity: 2 };
  Object.assign(panel.draft, values);
  Object.assign(rows()[0], line);
  const saved = {
    ...values, id, number: 'SJ2026123001', status: 'DRAFT', version: 0, name: '服务端名称',
    lines: [{ ...line, id: lineId, rowExtensions: { custom_size: ['加长'] } }],
  };
  api.save.mockResolvedValueOnce(id).mockResolvedValueOnce(id);
  api.detail.mockResolvedValueOnce(saved).mockResolvedValueOnce({ ...saved, version: 3, lines: [{ ...saved.lines[0], itemName: '衬衫' }] });
  await settle();
  await click(root, '收起');
  await click(root, '保存');
  expect(api.save.mock.calls[0][0].id).toBeUndefined();
  expect(api.detail).toHaveBeenCalledWith(id);
  expect(panel.open).toBe(true);
  expect(panel.title).toContain(saved.number);
  expect(panel.draft.name).toBe(saved.name);
  expect(panel.dirty).toBe(false);
  expect(button('展开')).toBeDefined();
  expect(button('保存').props.disabled).toBe(true);
  expect(rows()[0]).toMatchObject({ id: lineId, rowExtensions: { custom_size: ['加长'] } });
  await edit('itemName', '衬衫');
  await click(root, '保存');
  expect(api.save.mock.calls[1][0]).toEqual({ id, version: 0, lines: [{ id: lineId, itemName: '衬衫' }] });
  expect(panel.draft.version).toBe(3);
  expect(panel.dirty).toBe(false);
  expect(onReloadList).toHaveBeenCalledTimes(2);
  expect(onReloadList).toHaveBeenLastCalledWith(id);
  expect(onClose).not.toHaveBeenCalled();
});

it('招投标保存后保留明细筛选，服务端状态进入待审即只读', async () => {
  const { root, filter, edit, rows, button } = await open('bid');
  const panel = all(root).find((element) => element.type === 'panel')!.props;
  await filter('itemName', '外衣');
  await edit('itemName', '外衣二款');
  api.save.mockResolvedValueOnce('9');
  api.detail.mockResolvedValueOnce({ ...panel.draft, version: 6, status: 'PENDING' });
  await click(root, '保存');
  expect(panel.open).toBe(true);
  expect(panel.dirty).toBe(false);
  expect(button('保存')).toBeUndefined();
  expect(rows()).toHaveLength(1);
  expect(rows()[0].itemName).toBe('外衣二款');
});

it('写入成功而回读失败时保留面板并明确已保存，旧保存回调不能重复写入', async () => {
  const { root, edit, button } = await open();
  const panel = all(root).find((element) => element.type === 'panel')!.props;
  await edit('itemName', '修改款式');
  const save = button('保存').props.onClick;
  api.save.mockResolvedValueOnce('9');
  api.detail.mockRejectedValueOnce(new Error('读取失败'));
  expect(await save()).toBe(false);
  await settle();
  expect(panel.open).toBe(true);
  expect(button('保存')).toBeUndefined();
  expect(all(root).find((element) => element.type === 'alert')?.props.message).toContain('已保存');
  await save();
  expect(api.save).toHaveBeenCalledTimes(1);
});

it('新建未取得主键时不猜测单据，锁定原表避免第二次新增', async () => {
  const { root, rows, button } = await mountLines(Form, { kind: 'design' });
  const panel = all(root).find((element) => element.type === 'panel')!.props;
  Object.assign(panel.draft, { name: '秋装', customerId: '4', employeeId: '7', dueDate: '2026-12-31' });
  Object.assign(rows()[0], { itemName: '风衣', color: '灰', size: 'M', quantity: 3 });
  api.save.mockResolvedValueOnce('');
  await settle();
  const save = button('保存').props.onClick;
  await save();
  await settle();
  expect(panel.open).toBe(true);
  expect(button('保存')).toBeUndefined();
  expect(all(root).find((element) => element.type === 'alert')?.props.message).toContain('已保存');
  await save();
  expect(api.detail).not.toHaveBeenCalled();
  expect(api.save).toHaveBeenCalledTimes(1);
});
