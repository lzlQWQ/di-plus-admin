import { expect, it, vi } from 'vitest';
import { all, click, content, settle } from '/@/test-utils/renderer';
import { controls, mountLines } from '../../../__tests__/detail-lines-fixture';
import Parts from '../parts.vue';
vi.mock('/@/components/business/design/reference-fields', () => import('./reference-fixture'));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: { render: () => null } }));

const api = vi.hoisted(() => ({
  parts: vi.fn(), updateParts: vi.fn(), queryOptions: vi.fn(), queryDetail: vi.fn(), restore: vi.fn(async () => {}),
}));
vi.mock('/@/components/framework/record-panel/scroll', () => ({ captureScroll: () => api.restore }));
const confirmChanges = vi.hoisted(() => vi.fn());
vi.mock('/@/components/framework/record-panel/changes', () => ({ confirmChanges }));
vi.mock('/@/api/business/material/pricing/pricing-api', () => ({ materialPricingApi: api }));
vi.mock('/@/api/business/process/outsource/outsource-api', () => ({ processOutsourceApi: api }));

function open(onClose = vi.fn()) {
  api.queryDetail.mockResolvedValue({ data: { id: '8', version: 7, status: 'DRAFT', price: '8' } });
  api.parts.mockResolvedValue({
    data: [
      { id: '9007199254740995', kind: 'FACE', quantity: '5', name: '精梳棉', price: '2.00000' },
      { id: '9007199254740994', kind: 'WORK', processId: '922', processName: '历史工序', factoryId: '449', factoryName: '南厂', price: '2.00001' },
    ],
  });
  api.queryOptions.mockResolvedValue({ data: [{ value: '888', label: 'WK008 · 水洗' }] });
  return mountLines(Parts, { rule: { id: '8', version: 1, status: 'DRAFT', materialName: '短绒', supplierName: '北纺', price: '8' }, onClose });
}

it('加工分项以工序和加工厂 ID 展示当前档案，其他行不代入，修改后不写入分项', async () => {
  const { root, rows, cell, edit } = await open();
  expect(content(cell('reference-process', 0))).toBe('—');
  expect(content(cell('reference-process', 1))).toBe('processOutsource/922');
  expect(content(cell('reference-factory', 1))).toBe('partnerFactory/449');
  await edit('processId', '888', 1);
  expect(content(cell('reference-process', 1))).toBe('processOutsource/888');
  expect(rows()[1]).not.toHaveProperty('reference-process');
  await click(root, '保存分项');
  expect(api.updateParts.mock.calls[0][0].rows[1]).toEqual({ id: '9007199254740994', processId: '888' });
});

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
  confirmChanges.mockResolvedValueOnce('stay').mockResolvedValueOnce('discard');
  await click(root, '关闭');
  expect(confirmChanges).toHaveBeenCalledWith(['采购报价分项'], true);
  expect(onClose).not.toHaveBeenCalled();
  expect(rows()).toHaveLength(3);
  await click(root, '关闭');
  expect(onClose).toHaveBeenCalledOnce();
  expect(api.updateParts).not.toHaveBeenCalled();
});

it('保存并关闭时校验回到被筛掉的新行，修正后筛选外的原行仍按原序提交', async () => {
  const onClose = vi.fn();
  const { root, filter, rows, edit } = await open(onClose);
  confirmChanges.mockResolvedValue('save');
  await click(root, '新增加工');
  await filter('factoryId', '南厂');
  await click(root, '关闭');
  expect(onClose).not.toHaveBeenCalled();
  expect(api.updateParts).not.toHaveBeenCalled();
  expect(controls.focus).toHaveBeenLastCalledWith(expect.anything(), 'new-1', 'processId', true);
  await edit('processId', '888', 2);
  await edit('price', '0', 2);
  await filter('processId', '水洗');
  expect(rows()).toHaveLength(1);
  await click(root, '关闭');
  await settle();
  expect(onClose).toHaveBeenCalledOnce();
  expect(api.updateParts.mock.calls[0][0]).toEqual({
    id: '8',
    version: 1,
    rows: [{ id: '9007199254740995' }, { id: '9007199254740994' }, { kind: 'WORK', processId: '888', price: '0' }],
  });
});

it('分项保存后不关闭，按回读的主表版本和分项主键继续编辑', async () => {
  const onClose = vi.fn();
  const { root, button, rows, edit } = await open(onClose);
  await click(root, '新增加工');
  await edit('processId', '888', 2);
  await edit('price', '0', 2);
  const after = [
    { id: '9007199254740995', kind: 'FACE', quantity: '5', name: '精梳棉', price: '2.00000' },
    { id: '9007199254740994', kind: 'WORK', processId: '922', price: '2.00001' },
    { id: '9007199254740997', kind: 'WORK', processId: '888', price: '0' },
  ];
  api.parts.mockResolvedValue({ data: after });
  await click(root, '保存分项');
  await settle();
  expect(api.queryDetail).toHaveBeenCalledWith('8');
  expect(onClose).not.toHaveBeenCalled();
  expect(api.restore).toHaveBeenCalledOnce();
  expect(rows()[2].id).toBe('9007199254740997');
  expect(button('保存分项').props.disabled).toBe(true);
  await edit('price', '4', 2);
  await click(root, '保存分项');
  expect(api.updateParts.mock.calls[1][0]).toMatchObject({
    id: '8', version: 7, rows: [{ id: '9007199254740995' }, { id: '9007199254740994' }, { id: '9007199254740997', price: '4' }],
  });
});

it('分项已保存但回读失权，清除原表且不能重复保存', async () => {
  const onClose = vi.fn();
  const { root, edit } = await open(onClose);
  await edit('price', '3', 0);
  api.queryDetail.mockResolvedValueOnce({ data: undefined });
  await click(root, '保存分项');
  await settle();
  expect(onClose).not.toHaveBeenCalled();
  expect(api.updateParts).toHaveBeenCalledOnce();
  expect(api.parts).toHaveBeenCalledOnce();
  expect(content(root)).not.toContain('保存分项');
  expect(all(root).find((el) => el.type === 'alert')!.props.message).toContain('报价分项已保存');
  expect(all(root).some((el) => el.type === 'table')).toBe(false);
});

it('受限用户不能按无权工序筛选或新增加工，隐藏供应商时不显示名称', async () => {
  controls.hidden.add('materialPricing.supplierId');
  controls.denied.add('process:outsource:query');
  const { root, header, button } = await open();
  expect(content(root)).not.toContain('北纺');
  expect(header('processId')).toBeUndefined();
  expect(header('reference-process')).toBeUndefined();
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
