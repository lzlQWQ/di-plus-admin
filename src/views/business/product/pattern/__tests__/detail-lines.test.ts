import { expect, it, vi } from 'vitest';
import { all, click, content, settle } from '/@/test-utils/renderer';
import { controls, mountLines } from '../../../__tests__/detail-lines-fixture';
import Form from '../form.vue';

const api = vi.hoisted(() => ({ detail: vi.fn(), update: vi.fn(), approveNode: vi.fn() }));
vi.mock('/@/api/business/product/pattern/pattern-api', () => ({ patternApi: () => api }));
function open() {
  const action = { node: '裁剪', nodeApproved: false, operation: '前片', motion: '裁', frequency: '1', rate: '0.01' };
  api.detail.mockResolvedValue({
    data: {
      id: '1',
      version: 2,
      approved: false,
      ieApproved: false,
      name: '秋冬版',
      itemId: '20',
      revision: '1',
      actions: [
        { ...action, id: '10', sequence: 'A', seconds: '10', rateUnit: 'HOUR' },
        { ...action, id: '11', sequence: 'B', seconds: '2.00000', rateUnit: 'SECOND' },
      ],
      sizes: [{ id: '41', partName: '胸围', sizeName: 'XS', measurement: '4.1', ratio: '1' }],
    },
  });
  return mountLines(Form, { resource: 'productPattern' }, '1');
}

it('各页签独立筛选，新增部位尺码只重置该表，校验回到被隐藏的必填项，取消不保存', async () => {
  const { root, filter, header, sort, button, rows, cell } = await open();
  expect(header('remove')).toBeUndefined();
  await sort('seconds');
  expect(content(cell('position'))).toBe('2');
  await filter('rateUnit', '小时');
  await filter('partName', '胸围', 1);
  await button('新增行', 1).props.onClick();
  await settle();
  expect(rows(1)).toHaveLength(2);
  expect(rows()).toHaveLength(1);
  expect(controls.focus).toHaveBeenLastCalledWith(expect.anything(), 'draft-1', 'partName', true);
  await filter('sizeName', 'XS', 1);
  await click(root, '保存');
  expect(rows(1)).toHaveLength(2);
  expect(controls.focus).toHaveBeenCalledTimes(2);
  expect(controls.warning).toHaveBeenCalledWith(expect.stringContaining('第 2 行'));
  await click(root, '取消');
  expect(api.update).not.toHaveBeenCalled();
});

it('筛选只剩同一节点的部分动作时，审核与确认都不会暗中处理隐藏行', async () => {
  const { root, filter, rows, button } = await open();
  expect(button('审核节点组').props.disabled).toBe(false);
  await filter('nodeApproved', '待审');
  expect(rows()).toHaveLength(2);
  expect(button('审核节点组').props.disabled).toBe(false);
  await filter('rateUnit', '秒');
  expect(rows()).toHaveLength(1);
  expect(button('审核节点组').props.disabled).toBe(true);
  await all(root)
    .find((n) => n.type === 'popconfirm')!
    .props.onConfirm();
  expect(api.approveNode).not.toHaveBeenCalled();
  await click(root, '重置筛选与排序');
  expect(button('审核节点组').props.disabled).toBe(false);
});

it('工时列无查看权时不出现表头、节点审核和动作新增，尺码仍可按原顺序修改保存', async () => {
  controls.hidden.add('productPattern.seconds');
  const { root, edit, button, header, filter, rows } = await open();
  expect(header('seconds')).toBeUndefined();
  expect(header('standardSeconds')).toBeUndefined();
  expect(header('price')).toBeUndefined();
  expect(button('审核节点组')).toBeUndefined();
  expect(button('新增行', 1)).toBeUndefined();
  await edit('partName', '领围', 0, 1);
  await filter('partName', '胸围', 1);
  const read = (version: number, partName: string) => ({
    data: {
      id: '1', version, name: '秋冬版', itemId: '20', revision: '1', approved: false, ieApproved: false, actions: [],
      sizes: [{ id: '41', partName, sizeName: 'XS', measurement: '4.1', ratio: '1' }],
    },
  });
  api.detail.mockResolvedValueOnce(read(5, '领围')).mockResolvedValueOnce(read(7, '肩宽'));
  const tabs = () => all(root).find((node) => node.type === 'tabs')!.props;
  tabs()['onUpdate:activeKey']('sizes');
  await settle();
  await click(root, '保存');
  expect(api.update.mock.calls[0][0]).toEqual({ id: '1', version: 2, sizes: [{ id: '41', partName: '领围' }] });
  expect(tabs()['active-key']).toBe('sizes');
  expect(rows(1)).toHaveLength(0);
  await filter('partName', '', 1);
  expect(rows(1)).toMatchObject([{ id: '41', partName: '领围' }]);
  await edit('partName', '肩宽', 0, 1);
  await click(root, '保存');
  expect(api.update.mock.calls[1][0]).toEqual({ id: '1', version: 5, sizes: [{ id: '41', partName: '肩宽' }] });
  expect(rows(1)).toMatchObject([{ id: '41', partName: '肩宽' }]);
});
