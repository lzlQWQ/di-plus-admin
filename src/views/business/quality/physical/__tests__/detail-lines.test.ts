import { expect, it, vi } from 'vitest';
import { all, click, content, settle } from '/@/test-utils/renderer';
import { controls, mountLines } from '../../../__tests__/detail-lines-fixture';
import Form from '../form.vue';

const api = vi.hoisted(() => ({ detail: vi.fn(), update: vi.fn(), sources: vi.fn(), create: vi.fn() }));
vi.mock('/@/api/business/quality/physical/physical-api', () => ({ physicalApi: api }));

function open(status = 'DRAFT') {
  api.detail.mockResolvedValue({
    data: {
      id: '8',
      version: 1,
      status,
      sourceType: 'Inbound',
      sourceNumber: 'RK001',
      tests: [
        {
          rowKey: '1',
          testName: '透气性',
          lowerLimit: '10.000000',
          measured: '9.000000',
          passed: false,
          reportImages: [{ id: '666', fileName: '检验单.jpg' }],
        },
        { rowKey: '2', testName: '耐磨', lowerLimit: '2.000000', measured: '2.000010', passed: true },
      ],
    },
  });
  return mountLines(Form, {}, '8');
}

it('检测界限按数值排序，判定与附件按显示文本查找，新增后直接填写新项目，取消不提交', async () => {
  const { root, rows, filter, header, sort, cell } = await open();
  expect(header('remove')).toBeUndefined();
  await sort('measured');
  expect(content(cell('position'))).toBe('2');
  await filter('passed', '不合格');
  expect(rows()[0].rowKey).toBe('1');
  await filter('reportImages', '666');
  expect(rows()).toHaveLength(0);
  await filter('reportImages', '检验单');
  expect(rows()).toHaveLength(1);
  await click(root, '新增项目');
  expect(rows()).toHaveLength(3);
  expect(rows()[0].rowKey).toBe('1');
  expect(content(cell('passed'))).toBe('—');
  expect(controls.focus).toHaveBeenCalledWith(expect.anything(), 'draft-1', 'testName', true);
  await click(root, '取消');
  expect(api.update).not.toHaveBeenCalled();
});

it('只允许录上限时，未填界限定位到可用列；保存筛选外的新增行时保留原报告顺序', async () => {
  controls.readonly.add('qualityPhysicalCreate.lowerLimit');
  const { root, filter, edit, rows } = await open();
  await click(root, '新增项目');
  await edit('testName', '色差', 2);
  await filter('testName', '耐磨');
  await click(root, '保存草稿');
  expect(api.update).not.toHaveBeenCalled();
  expect(rows()).toHaveLength(3);
  expect(controls.focus).toHaveBeenLastCalledWith(expect.anything(), 'draft-1', 'upperLimit', true);
  await edit('upperLimit', '0', 2);
  await filter('testName', '耐磨');
  await click(root, '保存草稿');
  await settle();
  expect(api.update.mock.calls[0][0].tests).toEqual([{ rowKey: '1' }, { rowKey: '2' }, { testName: '色差', upperLimit: '0' }]);
});

it('已审报告不可增删或提交，隐藏的实测值不产生筛选入口', async () => {
  controls.hidden.add('qualityPhysical.measured');
  const { button, header } = await open('APPROVED');
  expect(button('新增项目')).toBeUndefined();
  expect(button('删除')).toBeUndefined();
  expect(button('保存草稿')).toBeUndefined();
  expect(header('measured')).toBeUndefined();
});

it('没有来源新增权时不打开新增面板，仍可查看既有报告', async () => {
  controls.readonly.add('qualityPhysicalCreate.sourceId');
  const { button, reopen } = await mountLines(Form);
  expect(button('确认送检')).toBeUndefined();
  expect(controls.warning).toHaveBeenCalledOnce();
  expect(api.sources).not.toHaveBeenCalled();
  api.detail.mockResolvedValueOnce({ data: { id: '8', version: 1, status: 'VOID', sourceType: 'Inbound', tests: [] } });
  await reopen?.('8');
  await settle();
  expect(button('关闭')).toBeDefined();
  expect(api.create).not.toHaveBeenCalled();
});

it('来源查询中撤销新增填写权，迟到的候选不可选，重查不发请求', async () => {
  let finish!: (response: unknown) => void;
  api.sources.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const { root, rows } = await mountLines(Form);
  const input = all(root).find((n) => n.type === 'enum-select')!.props;
  input['onUpdate:value']('Inbound');
  input.onChange('Inbound');
  await settle();
  expect(api.sources).toHaveBeenCalledOnce();
  controls.readonly.add('qualityPhysicalCreate.sourceId');
  finish({ data: [{ sourceId: '31', sourceVersion: 4, sourceNumber: '应丢弃' }] });
  await settle();
  expect(rows()).toHaveLength(0);
  input.onChange('Inbound');
  await settle();
  expect(api.sources).toHaveBeenCalledOnce();
  expect(api.create).not.toHaveBeenCalled();
});

it('切换来源类型重置旧筛选，晚到的来源查询不能替换新类型或参与送检', async () => {
  let finish!: (data: unknown) => void;
  api.sources.mockReturnValueOnce(new Promise((resolve) => (finish = resolve))).mockResolvedValueOnce({
    data: [{ sourceId: '12', sourceVersion: 3, sourceNumber: '新送货单' }],
  });
  const { root, filter, rows, header } = await mountLines(Form);
  expect(header('choose')).toBeUndefined();
  const chooseType = async (type: string) => {
    const input = all(root).find((n) => n.type === 'enum-select')!.props;
    input['onUpdate:value'](type);
    input.onChange(type);
    await settle();
  };
  await filter('sourceNumber', '旧单据');
  await chooseType('Inbound');
  await chooseType('FabricDelivery');
  finish({ data: [{ sourceId: '11', sourceVersion: 2, sourceNumber: '旧单据' }] });
  await settle();
  expect(rows().map((r: { sourceId: string }) => r.sourceId)).toEqual(['12']);
  await click(root, '选择');
  await click(root, '确认送检');
  expect(api.create.mock.calls[0][0]).toEqual({ sourceId: '12', sourceVersion: 3, sourceType: 'FabricDelivery' });
});
