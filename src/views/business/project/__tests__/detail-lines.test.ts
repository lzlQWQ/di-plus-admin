import { expect, it, vi } from 'vitest';
import { all, click, content, settle } from '/@/test-utils/renderer';
import { controls, mountLines } from '../../__tests__/detail-lines-fixture';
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
