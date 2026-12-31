import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref, type Component } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import type { DocumentRow, Line } from '/@/api/business/sample/sample-api';
import { quoteFill, scheduleSeed } from '/@/api/business/sample/sample-drafts';
import QuotePricing from '../quote-pricing.vue';
import SourcePicker from '../source-picker.vue';
import ScheduleTasks from '../schedule-tasks.vue';

const api = vi.hoisted(() => ({ getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
const session = vi.hoisted(() => ({ active: true, denied: new Set<string>() }));
const notices = vi.hoisted(() => ({ warning: vi.fn(), success: vi.fn() }));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => session.active }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !session.denied.has(key),
    canViewField: (resource: string, key: string) => !session.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !session.denied.has(resource + '.' + key + '.edit'),
  }),
}));
vi.mock('ant-design-vue', () => ({ theme: { useToken: () => ({ token: ref({}) }) }, message: notices }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));

const quote = { id: '922337203685477581', number: 'BJ-01', styleId: '922337203685477582', status: 'DRAFT', version: 0, crafts: [] };
const order = {
  id: '922337203685477583',
  version: 4,
  styleId: quote.styleId,
  status: 'APPROVED',
  number: 'YP-02',
  crafts: [
    { id: '1', operationName: '裁剪', part: '大身', hours: '0.75', price: '177', employeeName: '员工甲', quantity: '118' },
    { id: '2', operationName: '锁边', part: '袖口', hours: '0.025', price: '277' },
  ],
};
const material = { id: '11', materialId: '922337203685477584', materialName: '棉', spec: '21S', quantity: '3', price: '4.1' };
const second = { id: '12', materialId: '922337203685477585', materialName: '麻', spec: '45S', quantity: '6', price: '4.3' };
const history = {
  id: '77',
  number: 'BJ-02',
  styleId: quote.styleId,
  status: 'APPROVED',
  version: 5,
  laborCost: '70',
  otherCost: '0',
  profitRate: '15',
  lines: [material, second],
};
const task = { employeeId: '123', employeeName: '员工甲', nodeId: '4', nodeName: '锁边', quantity: '3', taskCode: 'PQ-1-23' };
const plan = {
  id: '99',
  number: 'PQ-1',
  sourceId: order.id,
  sourceName: order.number,
  status: 'APPROVED',
  version: 8,
  lines: [{ ...task, employeeId: undefined }, task, { ...task, taskCode: 'PQ-1-24', employeeName: '员工乙', employeeId: '121', quantity: '11' }],
};
const cleanup: (() => void)[] = [];
beforeEach(() => {
  session.active = true;
  session.denied.clear();
  vi.clearAllMocks();
  api.getRequest.mockImplementation(async (url: string) => {
    if (url.endsWith('/page')) return { data: { list: [url.includes('/order/') ? order : history], total: 1 } };
    if (url.endsWith('/' + order.id)) return { data: order };
    if (url.endsWith('/' + history.id)) return { data: history };
    if (url.endsWith('/' + plan.id)) return { data: plan };
    if (url.endsWith('/' + quote.id)) return { data: quote };
    throw new Error('不应请求 ' + url);
  });
});
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

function mount(component: Component, props: Record<string, unknown>) {
  const app = renderer.createApp(component, props);
  for (const name of ['button', 'modal', 'empty', 'input-search', 'space', 'spin', 'checkbox', 'pagination', 'radio-group', 'radio-button']) {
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
  const find = (type: string, index = 0) => all(root).filter((item) => item.type === type)[index]?.props;
  const button = (text: string) => all(root).find((item) => item.type === 'button' && content(item).trim().startsWith(text))!.props;
  const header = (field: string) => all(root).find((item) => item.type === 'header' && item.props.field === field)!.props;
  const table = (index = 0) => find('table', index);
  const choose = async (index = 0) => {
    table()['row-selection'].onSelect(table().dataSource[index]);
    await settle();
  };
  const select = async (keys: (number | string)[], index = 0) => {
    table(index)['row-selection'].onChange(keys);
    await settle();
  };
  return { root, find, button, table, header, choose, select };
}

const view = (key: string) => !session.denied.has('sampleQuote.' + key);
const write = (key: string) => view(key) && !session.denied.has('sampleQuote.' + key + '.edit');
async function openPricing() {
  const app = mount(QuotePricing, { quote, disabled: false, view });
  await click(app.root, '复制工序');
  return app;
}
async function openHistory(draft: DocumentRow = { styleId: quote.styleId, lines: [{}] }) {
  const onApply = vi.fn();
  const app = mount(SourcePicker, { quote: true, draft, disabled: false, write, view, onApply });
  await click(app.root, '带入历史报价');
  await app.choose();
  return { ...app, onApply };
}
async function openTasks(target: 'progress' | 'capacity' = 'progress') {
  const onApply = vi.fn(),
    onCancel = vi.fn();
  const app = mount(ScheduleTasks, { source: plan, target, enabled: true, write, onApply, onCancel });
  await settle();
  return { ...app, onApply, onCancel };
}

describe('样单工序浏览与整组复制', () => {
  it('按同款和已审条件查单，回车不写，勾选后只预览两端都授权的字段，明确提交两张单的原版本', async () => {
    session.denied.add('sampleQuote.price.edit');
    session.denied.add('sampleOrder.part');
    const { root, choose, find, button, table } = await openPricing();
    const input = find('input-search');
    expect(input.disabled).toBe(false);
    expect(button('重置').disabled).toBe(false);
    expect(find('pagination').disabled).toBe(false);
    input['onUpdate:value']('YP-');
    input.onSearch();
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(
      '/admin/sample/order/page',
      expect.objectContaining({
        styleId: quote.styleId,
        keyword: 'YP-',
        status: 'APPROVED',
        pageNum: 1,
      })
    );
    expect(button('确认复制').disabled).toBe(true);
    await choose();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/sample/order/' + order.id, undefined);
    expect(table(1).dataSource).toEqual([
      { seq: 1, id: '1', operationName: '裁剪', hours: '0.75' },
      { seq: 2, id: '2', operationName: '锁边', hours: '0.025' },
    ]);
    expect(api.postRequest).not.toHaveBeenCalled();
    await click(root, '确认复制全部工序（2）');
    expect(api.postRequest).toHaveBeenCalledExactlyOnceWith('/admin/sample/quote/craft-copies', {
      id: quote.id,
      version: 0,
      sourceId: order.id,
      sourceVersion: 4,
    });
  });
  it('筛掉部分工序不能整组提交，切换查询或取消后不沿用旧单', async () => {
    const { root, header, choose, button, find } = await openPricing();
    await choose();
    header('operationName').onFilter('锁边');
    await settle();
    expect(button('确认复制').disabled).toBe(true);
    await button('确认复制').onClick();
    await click(root, '清除筛选和排序');
    expect(button('确认复制').disabled).toBe(false);
    find('input-search')['onUpdate:value']('新查询');
    await settle();
    expect(button('确认复制').disabled).toBe(true);
    await click(root, '取消');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('拒绝覆盖已有目标工序，来源订单版本变化时不接受预览', async () => {
    api.getRequest.mockResolvedValueOnce({ data: { ...quote, crafts: order.crafts } });
    const app = await openPricing();
    expect(content(app.root)).toContain('草稿已有 2 道工序');
    expect(app.button('确认复制').disabled).toBe(true);
    const next = await openPricing();
    api.getRequest.mockResolvedValueOnce({ data: { ...order, version: order.version + 1 } });
    await next.choose();
    expect(next.button('确认复制').disabled).toBe(true);
    expect(notices.warning).toHaveBeenCalledWith('来源单据已变化，请重新查询');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('慢请求晚到无法替换新来源', async () => {
    const next = { ...order, id: '505', number: 'YP-03', crafts: [{ id: '502', operationName: '包装' }] };
    api.getRequest.mockResolvedValueOnce({ data: quote }).mockResolvedValueOnce({ data: { list: [order, next], total: 2 } });
    const app = await openPricing();
    let finish!: (v: object) => void;
    api.getRequest.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve))).mockResolvedValueOnce({ data: next });
    await app.choose();
    await app.choose(1);
    finish({ data: order });
    await settle();
    expect(content(app.root)).toContain('包装');
    expect(content(app.root)).not.toContain('裁剪');
    await click(app.root, '确认复制全部工序（1）');
    expect(api.postRequest).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ sourceId: next.id }));
  });
});

describe('历史报价单头和用料', () => {
  it('默认不带入，仅复制勾选的用料及零费用，不复制来源主键或未选字段', async () => {
    const app = await openHistory({ styleId: quote.styleId, lines: [{}], laborCost: '0' });
    expect(app.button('补齐所选').disabled).toBe(true);
    expect(app.find('checkbox', 0).disabled).toBe(true);
    app.find('checkbox', 1).onChange({ target: { checked: true } });
    await app.select([second.id], 1);
    await click(app.root, '补齐所选（单头 1 项、用料 1 行）');
    expect(app.onApply).toHaveBeenCalledExactlyOnceWith(
      {
        otherCost: '0',
        lines: [
          { materialId: second.materialId, materialName: second.materialName, spec: second.spec, quantity: second.quantity, price: second.price },
        ],
      },
      '带入历史报价'
    );
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('无规格查看权仍能单独带工费，不能查看或勾选用料', async () => {
    session.denied.add('sampleQuote.spec');
    const app = await openHistory();
    expect(content(app.root)).not.toContain('21S');
    expect(app.table(1)).toBeUndefined();
    app.find('checkbox', 0).onChange({ target: { checked: true } });
    await settle();
    await click(app.root, '补齐所选（单头 1 项、用料 0 行）');
    expect(app.onApply).toHaveBeenCalledWith({ laborCost: '70' }, '带入历史报价');
  });
  it('来源里不可带入的重复行也参与判重，草稿重复时同样拒绝，单独勾选不能绕过', () => {
    const draft = { styleId: quote.styleId, lines: [{ materialId: material.materialId, spec: material.spec, price: '0' }] };
    const picks = { headers: [], rows: [1] };
    const duplicate = { ...history, lines: [material, { ...material, id: '13', lossRate: '12' }] };
    expect(
      quoteFill(
        draft,
        duplicate,
        (key) => key !== 'lossRate',
        picks,
        () => true
      )
    ).toEqual({});
    expect(quoteFill({ ...draft, lines: [...draft.lines, ...draft.lines] }, history, write, picks)).toEqual({});
    expect(quoteFill(draft, history, write, { headers: [], rows: [] })).toEqual({});
    expect(quoteFill(draft, history, write, picks)).toEqual({ lines: [{ ...draft.lines[0], quantity: '3' }] });
  });
  it('来源版本冲突或在复核期间取消都不改草稿', async () => {
    const app = await openHistory();
    await app.select([material.id], 1);
    api.getRequest.mockResolvedValueOnce({ data: { ...history, version: 7 } });
    await app.button('补齐所选').onClick();
    expect(app.onApply).not.toHaveBeenCalled();
    expect(notices.warning).toHaveBeenCalledWith('历史报价或权限已变化，请重新选择');
    const next = await openHistory();
    await next.select([material.id], 1);
    let finish!: (v: object) => void;
    api.getRequest.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const pending = next.button('补齐所选').onClick();
    await click(next.root, '取消');
    finish({ data: history });
    await pending;
    expect(next.onApply).not.toHaveBeenCalled();
  });
  it('保留跨页勾选，按原单顺序追加；双击或回车只切换选择，不提交', async () => {
    const lines = Array.from({ length: 12 }, (_, i) => ({ ...material, id: 'r' + i, materialName: '物料' + i, materialId: 'm' + i }));
    const data = { ...history, lines };
    api.getRequest.mockResolvedValueOnce({ data: { list: [history], total: 1 } }).mockResolvedValueOnce({ data });
    const app = await openHistory();
    const row = () => app.table(1)['custom-row'](app.table(1).dataSource[0]);
    row().onDblclick({ target: {} });
    await settle();
    expect(app.table(1)['row-selection'].selectedRowKeys).toEqual(['r0']);
    app.find('pagination', 1).onChange(2, 10);
    await settle();
    row().onKeydown({ key: 'Enter', preventDefault: vi.fn() });
    await settle();
    expect(app.table(1)['row-selection'].selectedRowKeys).toEqual(['r0', 'r10']);
    expect(app.onApply).not.toHaveBeenCalled();
    api.getRequest.mockResolvedValueOnce({ data });
    await click(app.root, '补齐所选（单头 0 项、用料 2 行）');
    expect(app.onApply.mock.calls[0][0].lines.map((line: Line) => line.materialName)).toEqual(['物料0', '物料10']);
  });
  it('共用的计件来源仍取已审进度的可用行，限制同一员工且不复制单价', async () => {
    const work = {
      ...plan,
      lines: [
        { ...task, id: '11', price: '99' },
        { ...task, id: '12', employeeId: '155' },
      ],
    };
    api.getRequest.mockResolvedValueOnce({ data: { list: [work], total: 1 } }).mockResolvedValueOnce({ data: work });
    const onApply = vi.fn();
    const app = mount(SourcePicker, { quote: false, draft: {}, disabled: false, write, view, onApply });
    await click(app.root, '从进度或产能带入');
    await app.choose();
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/sample/progress/' + work.id, { forTransfer: true });
    app.find('checkbox').onChange({ target: { checked: true } });
    await settle();
    expect(app.find('checkbox', 1).disabled).toBe(true);
    await click(app.root, '带入所选（1）');
    expect(onApply.mock.calls[0][0]).toEqual({
      employeeId: task.employeeId,
      employeeName: task.employeeName,
      lines: [
        {
          workLineId: '11',
          workLineName: work.number,
          sourceId: order.id,
          sourceName: order.number,
          workName: task.nodeName,
          quantity: task.quantity,
        },
      ],
    });
  });
});

describe('按已审排期勾选任务', () => {
  const linked = {
    orderLineId: '9007199254740993', orderLineName: '第3行 · 红 · L · 原单3件',
    scheduleLineId: '9007199254740994', scheduleLineName: 'PQ-1 · 第2行',
  };
  it.each(['progress', 'capacity'] as const)('%s 仅按真实任务行和配码行带入，多行同名时不以工作号代替', async (target) => {
    const source = { ...plan, lines: [{ ...task, ...linked }] };
    api.getRequest.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: source });
    const app = await openTasks(target);
    expect(content(app.root)).toContain(linked.orderLineName);
    expect(content(app.root)).toContain(linked.scheduleLineName);
    await app.select([1]);
    await click(app.root, (target === 'capacity' ? '登记产能' : '填报进度') + '（1 项）');
    expect(app.onApply.mock.calls[0][0].lines[0]).toMatchObject({ ...linked, workCode: task.taskCode });
    expect(app.onApply.mock.calls[0][0].lines[0].id).toBeUndefined();
    const repeated = { ...source, lines: [...source.lines, ...source.lines] };
    expect(scheduleSeed(repeated, target, [1, 2])).toBeUndefined();
    expect(scheduleSeed({ ...source, lines: [{ ...task, orderLineId: linked.orderLineId }] }, target, [1])).toBeUndefined();
  });
  it('排期重读时同名任务已换键，或在确认前权限撤回，均不生成草稿', async () => {
    for (const revoked of [false, true]) {
      const source = { ...plan, lines: [{ ...task, ...linked }] };
      api.getRequest.mockResolvedValueOnce({ data: source });
      const app = await openTasks();
      await app.select([1]);
      if (revoked) session.denied.add('sampleSchedule.orderLineId');
      else api.getRequest.mockResolvedValueOnce({ data: { ...source, lines: [{ ...task, ...linked, scheduleLineId: '117' }] } });
      await app.button('填报进度').onClick();
      expect(app.onApply).not.toHaveBeenCalled();
      expect(app.onCancel).toHaveBeenCalledOnce();
    }
  });
  it('失去配码可见性时不展示名称，不把已绑定行降为手工填报', async () => {
    session.denied.add('sampleOrder.color');
    api.getRequest.mockResolvedValueOnce({ data: { ...plan, lines: [{ ...task, ...linked }] } });
    const app = await openTasks();
    expect(content(app.root)).not.toContain(linked.orderLineName);
    expect(content(app.root)).not.toContain(linked.scheduleLineName);
    expect(app.table()['row-selection'].getCheckboxProps(app.table().dataSource[0]).disabled).toBe(true);
  });
  it('跳过人员缺失的任务，按件数排序后按原任务带入，保留工作号且工时、进度独立填报', async () => {
    const app = await openTasks();
    const select = app.table()['row-selection'];
    expect(select.getCheckboxProps(app.table().dataSource[0]).disabled).toBe(true);
    expect(content(app.root)).toContain('员工缺失或不可见');
    expect(app.button('填报进度').disabled).toBe(true);
    app.header('quantity').onSort();
    await settle();
    await app.select([1, 2]);
    expect(content(app.root)).toContain('1 位员工，计划共 3 件');
    await click(app.root, '填报进度（1 项）');
    expect(app.onApply).toHaveBeenCalledExactlyOnceWith({
      sourceId: order.id,
      sourceName: order.number,
      lines: [
        { employeeId: task.employeeId, employeeName: task.employeeName, nodeId: '4', nodeName: '锁边', quantity: '3', workCode: task.taskCode },
      ],
    });
    expect(api.getRequest).toHaveBeenCalledTimes(2);
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('筛选去掉隐藏行，产能不带入无权查看的任务号、节点或进度', async () => {
    session.denied.add('sampleSchedule.taskCode');
    session.denied.add('sampleSchedule.nodeId');
    const app = await openTasks('capacity');
    expect(content(app.root)).not.toContain(task.taskCode);
    expect(content(app.root)).not.toContain('锁边');
    await app.select([2, 3]);
    app.header('employeeName').onFilter('员工乙');
    await settle();
    await click(app.root, '登记产能（1 项）');
    expect(app.onApply).toHaveBeenCalledWith({
      sourceId: order.id,
      sourceName: order.number,
      lines: [{ employeeId: '121', employeeName: '员工乙', quantity: '11' }],
    });
  });
  it('来源版本、顺序、会话变化或取消均不生成草稿', async () => {
    for (const changed of [
      { ...plan, version: 9 },
      { ...plan, lines: [...plan.lines].reverse().slice(1) },
    ]) {
      const app = await openTasks();
      await app.select([2]);
      api.getRequest.mockResolvedValueOnce({ data: changed });
      await app.button('填报进度').onClick();
      expect(app.onApply).not.toHaveBeenCalled();
      expect(app.onCancel).toHaveBeenCalledOnce();
    }
    const app = await openTasks();
    await app.select([3]);
    session.active = false;
    await app.button('填报进度').onClick();
    await click(app.root, '取消');
    expect(app.onApply).not.toHaveBeenCalled();
  });
  it('拒绝空选、重复行、越界行、无效数量及进度缺节点', () => {
    for (const rows of [[], [2, 2], [3, 4], [1, 2]]) expect(scheduleSeed(plan, 'progress', rows)).toBeUndefined();
    const broken = {
      ...plan,
      lines: [
        { ...task, nodeId: undefined },
        { ...task, quantity: '0' },
      ],
    };
    expect(scheduleSeed(broken, 'progress', [1])).toBeUndefined();
    expect(scheduleSeed(broken, 'capacity', [1])?.lines).toHaveLength(1);
    expect(scheduleSeed(broken, 'capacity', [2])).toBeUndefined();
  });
});
