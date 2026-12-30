import { expect, it, vi } from 'vitest';
import { all, click, content, settle } from '/@/test-utils/renderer';
import { controls, mountLines } from '../../../__tests__/detail-lines-fixture';
import Parts from '../parts.vue';

const api = vi.hoisted(() => ({ parts: vi.fn(), updateParts: vi.fn(), queryOptions: vi.fn() }));
vi.mock('/@/api/business/material/pricing/pricing-api', () => ({ materialPricingApi: api }));
vi.mock('/@/api/business/process/outsource/outsource-api', () => ({ processOutsourceApi: api }));

function open(onClose = vi.fn()) {
  api.parts.mockResolvedValue({
    data: [
      { id: '9007199254740995', kind: 'FACE', quantity: '5', name: '精梳棉', price: '2.00000' },
      { id: '9007199254740994', kind: 'WORK', processId: '922', processName: '历史工序', factoryId: '449', factoryName: '南厂', price: '2.00001' },
    ],
  });
  api.queryOptions.mockResolvedValue({ data: [{ value: '888', label: 'WK008 · 水洗' }] });
  return mountLines(Parts, { rule: { id: '8', version: 1, status: 'DRAFT', materialName: '短绒', supplierName: '北纺', price: '8' }, onClose });
}

it('按类别、工序与分项金额查排，新增加工定位到工序。取消放弃确认后仍保留草稿，确认关闭不保存', async () => {
  const onClose = vi.fn();
  const { root, header, rows, cell, filter, sort } = await open(onClose);
  expect(header('remove')).toBeUndefined();
  await sort('amount');
  expect(content(cell('position'))).toBe('2');
  await filter('kind', '加工');
  await filter('processId', '922');
  expect(rows()).toHaveLength(0);
  await filter('processId', '历史工序');
  expect(rows()).toHaveLength(1);
  expect(all(cell('processId')).find((n) => n.type === 'select')!.props.options[0]).toMatchObject({ label: '历史工序', disabled: true });
  await click(root, '新增加工');
  expect(rows()).toHaveLength(3);
  expect(rows()[0].name).toBe('精梳棉');
  expect(controls.focus).toHaveBeenCalledWith(expect.anything(), 'new-1', 'processId', true);
  await click(root, '关闭');
  expect(controls.confirm).toHaveBeenCalledOnce();
  expect(onClose).not.toHaveBeenCalled();
  expect(rows()).toHaveLength(3);
  controls.confirm.mock.calls[0][0].onOk();
  expect(onClose).toHaveBeenCalledOnce();
  expect(api.updateParts).not.toHaveBeenCalled();
});

it('校验回到被筛掉的新行，改选工序后按新标签搜索，筛选外的原行仍按原序提交', async () => {
  const { root, filter, rows, edit } = await open();
  await click(root, '新增加工');
  await filter('factoryId', '南厂');
  await click(root, '保存分项');
  expect(api.updateParts).not.toHaveBeenCalled();
  expect(controls.focus).toHaveBeenLastCalledWith(expect.anything(), 'new-1', 'processId', true);
  await edit('processId', '888', 2);
  await edit('price', '0', 2);
  await filter('processId', '水洗');
  expect(rows()).toHaveLength(1);
  await click(root, '保存分项');
  await settle();
  expect(api.updateParts.mock.calls[0][0]).toEqual({
    id: '8',
    version: 1,
    rows: [{ id: '9007199254740995' }, { id: '9007199254740994' }, { kind: 'WORK', processId: '888', price: '0' }],
  });
});

it('受限用户不能按无权工序筛选或新增加工，隐藏供应商时不显示名称', async () => {
  controls.hidden.add('materialPricing.supplierId');
  controls.denied.add('process:outsource:query');
  const { root, header, button } = await open();
  expect(content(root)).not.toContain('北纺');
  expect(header('processId')).toBeUndefined();
  expect(button('新增加工').props.disabled).toBe(true);
  expect(button('新增面纱').props.disabled).toBe(false);
  expect(api.queryOptions).not.toHaveBeenCalled();
});

it('改选加工厂后按当前编码和名称检索，不会匹配旧名称或传递只读展示文字', async () => {
  const { root, cell, filter, rows } = await open();
  const picker = all(cell('factoryId', 1)).find((n) => n.type === 'partner')!;
  picker.props.onPick({ id: '999', code: 'CF01', name: '新厂' });
  await settle();
  await filter('factoryId', '南厂');
  expect(rows()).toHaveLength(0);
  await filter('factoryId', 'CF01');
  expect(rows()).toHaveLength(1);
  await click(root, '保存分项');
  expect(api.updateParts.mock.calls[0][0].rows[1]).toEqual({ id: '9007199254740994', factoryId: '999' });
});
