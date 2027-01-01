import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canTrackProgress, trackProgress } from '/@/api/business/sample/repair';
import { getRequest } from '/@/lib/axios';

import { h, ref, ssrContextKey } from 'vue';
import { node, all, container, renderer, settle } from '/@/test-utils/renderer';
import { archiveOptions, confirmArchive, describeArchive, sampleRequest } from '/@/components/business/archive-options';
import ProgressTrack from '../progress-track.vue';
import SampleField from '../field.vue';

const access = vi.hoisted(() => ({ denied: new Set<string>(), get: vi.fn() }));
const revision = ref(0);
vi.mock('/@/lib/axios', () => ({ getRequest: access.get, postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    get permissionVersion() { return revision.value; },
    hasPermission: (key: string) => !access.denied.has(key),
    canViewField: (resource: string, key: string) => !access.denied.has(resource + '.' + key),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'common-select' }));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: 'reference-values' }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: 'table' }));
vi.mock('/@/components/business/order/components/order-archive-browser.vue', () => ({ default: 'archive-browser' }));
vi.mock('/@/components/business/workforce/references', () => ({ useOptionNotes: () => undefined }));

beforeEach(() => {
  access.denied.clear();
  access.get.mockReset();
});

describe('样板节点跟踪', () => {
  it('排期、进度、样单和员工来源均有权才显示跟踪操作', () => {
    const rights = (missing = '') => ({
      hasPermission: (key: string) => key !== missing,
      canViewField: (resource: string, key: string) => resource + '.' + key !== missing,
    });
    expect(canTrackProgress(rights())).toBe(true);
    expect(canTrackProgress(rights('sampleProgress.number'))).toBe(true);
    expect(canTrackProgress(rights('sampleProgress.number'), true)).toBe(false);
    expect(canTrackProgress(rights(), true)).toBe(true);
    for (const missing of [
      'sample:progress:track', 'sample:schedule:query', 'sample:progress:query', 'sample:order:query', 'system:user:query', 'support:dict:query',
      'sampleOrder.number', 'sampleProgress.date', 'sampleProgress.lines', 'sampleSchedule.endDate', 'sampleSchedule.quantity', 'systemUser.realName',
    ]) {
      expect(canTrackProgress(rights(missing))).toBe(false);
      expect(canTrackProgress(rights(missing), true)).toBe(false);
    }
  });

  it('使用样品订单字符串主键查询，不传人员、部门或客户端汇总数量', async () => {
    await trackProgress('990000000000000012');
    expect(getRequest).toHaveBeenCalledWith('/admin/sample/schedule/orders/990000000000000012/progress');
    await trackProgress('990000000000000012', true);
    expect(getRequest).toHaveBeenLastCalledWith('/admin/sample/schedule/orders/990000000000000012/progress', { details: true });
  });
});

describe('按业务日查看逐次报工', () => {
  const id = '9007199254740994';
  const row = {
    id, nodeName: '裁剪', employeeName: '甲', orderLineName: '样单行', scheduleLineName: '计划行',
    plannedQuantity: '10', reportedQuantity: '9007199254740999', overdue: false,
    reports: [
      { id: '9007199254740995', date: '2026-12-31', number: 'DEMO-01', seq: 2, quantity: '2' },
      { id: '9007199254740996', date: '2027-01-01', number: 'DEMO-02', seq: 1, quantity: '3' },
      { id: '9007199254740997', date: '2026-12-31', number: 'DEMO-01', seq: 1, quantity: '9007199254740993' },
      { id: '9007199254740998', date: null, number: null, seq: null, quantity: '1' },
    ],
  };
  type Daily = { id: string; date?: string | null; orderLineName?: string; scheduleLineName?: string; reportedQuantity: string };
  function mount() {
    const app = renderer.createApp({ ...ProgressTrack, render: () => null }, {
      kind: 'order', selected: { id, number: 'DEMO-SAMPLE', status: 'APPROVED' }, disabled: false,
    });
    app.provide(ssrContextKey, { modules: new Set() });
    const state = Reflect.get(app.mount(node('root')).$, 'setupState') as {
      show: (details?: boolean) => Promise<void>; open: boolean; daily: boolean; canDetail: boolean;
      dailyRows: Daily[]; dates?: [string, string] | null; sumReports: (rows: Daily[]) => void; reportTotal: string;
      visibleRows: Daily[]; completeReports: (data: unknown[]) => boolean; columns: { dataIndex: string }[];
    };
    return { state, app };
  }

  it('跨年按业务日降序，同一天同一单的两行不合并，区间含首尾且无日期行仅在全量中显示', async () => {
    const { app, state } = mount();
    try {
      access.get.mockResolvedValueOnce({ data: [row] });
      await state.show(true);
      expect(state.daily).toBe(true);
      expect(state.columns.map((c) => c.dataIndex)).toContain('number');
      expect(state.dailyRows.map((r) => r.id)).toEqual([row.reports[1].id, row.reports[2].id, row.reports[0].id, row.reports[3].id]);
      expect(state.dailyRows[0].orderLineName).toBe('样单行');
      expect(state.visibleRows[0]).not.toHaveProperty('reports');
      state.sumReports(state.dailyRows);
      expect(state.reportTotal).toBe(row.reportedQuantity);
      state.dates = ['2026-12-31', '2027-01-01'];
      expect(state.dailyRows).toHaveLength(3);
      state.dates = ['2026-12-31', '2026-12-31'];
      expect(state.dailyRows).toHaveLength(2);
      state.sumReports(state.dailyRows);
      expect(state.reportTotal).toBe('9007199254740995');
      state.sumReports([state.dailyRows[0]]);
      expect(state.reportTotal).toBe('9007199254740993');
      access.get.mockResolvedValueOnce({ data: [{ ...row, reports: undefined }] });
      await state.show();
      expect(state.dailyRows).toEqual([]);
      expect(state.reportTotal).toBe('0');
      expect(state.dates).toBeUndefined();
      expect(state.columns.map((c) => c.dataIndex)).not.toContain('number');
    } finally {
      app.unmount();
    }
  });

  it('进度单号撤权后只可查汇总，跨版本或重行响应不能当作完整明细', async () => {
    access.denied.add('sampleProgress.number');
    const { app, state } = mount();
    try {
      expect(state.canDetail).toBe(false);
      await state.show(true);
      expect(access.get).not.toHaveBeenCalled();
      access.get.mockResolvedValueOnce({ data: [{ ...row, reports: undefined }] });
      await state.show();
      expect(state.open).toBe(true);
      expect(state.visibleRows).toHaveLength(1);
      expect(state.completeReports([{ ...row, reports: undefined }])).toBe(false);
      expect(state.completeReports([{ ...row, reports: [] }])).toBe(false);
      expect(state.completeReports([{ ...row, reports: [row.reports[0], row.reports[0]], reportedQuantity: '4' }])).toBe(false);
      expect(state.completeReports([{ ...row, reports: [], reportedQuantity: '0' }])).toBe(true);
    } finally {
      app.unmount();
    }
  });

  it('受限人员保留有权的报工件数，任务或配码只有一方可读时不展示来源名称', async () => {
    access.denied.add('sampleSchedule.orderLineId');
    const { app, state } = mount();
    try {
      access.get.mockResolvedValueOnce({ data: [row] });
      await state.show(true);
      expect(state.dailyRows[0].scheduleLineName).toBeUndefined();
      expect(state.dailyRows[0].orderLineName).toBeUndefined();
      expect(state.dailyRows[0].reportedQuantity).toBe('3');
    } finally {
      app.unmount();
    }
  });

  it('刷新时清除上批明细，已撤权的迟到响应不再开窗或重现件数', async () => {
    const { app, state } = mount();
    try {
      access.get.mockResolvedValueOnce({ data: [row] });
      await state.show(true);
      expect(state.dailyRows).toHaveLength(4);
      let finish!: (value: { data: typeof row[] }) => void;
      access.get.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
      const pending = state.show(true);
      expect(state.dailyRows).toEqual([]);
      access.denied.add('sampleProgress.number');
      revision.value++;
      expect(state.open).toBe(false);
      finish({ data: [row] });
      await pending;
      expect(state.open).toBe(false);
      expect(state.dailyRows).toEqual([]);
      expect(state.reportTotal).toBe('0');
    } finally {
      app.unmount();
    }
  });
});

describe('排期样单配码浏览与节点跟踪', () => {
  const id = '9007199254740994';
  const source = { id: '9007199254740999', label: '第2行 · 蓝 · L · 原单3件' };
  it('配码仅限排期与当前父单，相同标签按真键选择，二次读取后变更则拒绝', async () => {
    for (const kind of ['order', 'capacity', 'progress'] as const) expect(sampleRequest(kind, 'orderLineId', id)).toBeUndefined();
    expect(sampleRequest('schedule', 'orderLineId')).toBeUndefined();
    expect(sampleRequest('schedule', 'orderLineId', '0')).toBeUndefined();
    const request = sampleRequest('schedule', 'orderLineId', id)!;
    expect(describeArchive(request).tableId).toBe(32086);
    access.get.mockResolvedValueOnce({ data: [{ ...source, id: '999' }, source, { ...source, id: 'invalid' }] });
    const result = await archiveOptions(request, '蓝', 1, 10, () => true);
    expect(result.rows.map((row) => row.id)).toEqual(['999', source.id]);
    expect(getRequest).toHaveBeenCalledWith('/admin/sample/schedule/options/orderLineId', { keyword: '蓝', parent: id });
    access.get.mockResolvedValueOnce({ data: [{ ...source, label: '数量已变' }] });
    expect(await confirmArchive(request, source, '蓝', 1, 10, () => true)).toBeUndefined();
  });
  it('下拉携带准确父单，拒绝重复键、过期键和超长键，保留同名不同键', async () => {
    const onChange = vi.fn();
    const app = renderer.createApp({ ...SampleField, render: () => null }, {
      field: 'orderLineId', kind: 'schedule', label: '样单配码行', row: {}, parent: id, browse: true, onChange,
    });
    app.provide(ssrContextKey, { modules: new Set() });
    try {
      const state = Reflect.get(app.mount(node('root')).$, 'setupState') as {
        load: (word: string) => Promise<void>; choices: { value: string }[]; pick: (value: string) => void;
      };
      access.get.mockResolvedValueOnce({ data: [source, { ...source, id: '88' }, { ...source, id: '10' },
        { ...source, id: '10' }, { ...source, id: '9223372036854775808' }] });
      await state.load('蓝');
      expect(getRequest).toHaveBeenCalledWith('/admin/sample/schedule/options/orderLineId', { keyword: '蓝', parent: id });
      expect(state.choices.map((choice) => choice.value)).toEqual([source.id, '88']);
      state.pick('10');
      state.pick('99');
      expect(onChange).not.toHaveBeenCalled();
      state.pick(source.id);
      expect(onChange).toHaveBeenCalledExactlyOnceWith(source.id, source.label);
    } finally {
      app.unmount();
    }
  });
  it('双击与 F4 复用同一浏览窗，取消、换父单及重复回调不回填旧来源', async () => {
    const root = node('root');
    const parent = ref(id);
    const owner = {};
    const onChange = vi.fn();
    const app = renderer.createApp({ render: () => h(SampleField, {
      field: 'orderLineId', kind: 'schedule', label: '样单配码行', row: owner, parent: parent.value, browse: true, onChange,
    }) });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const name of ['select', 'date-picker', 'input', 'button']) app.component('a-' + name, container(name));
    const control = () => all(root).find((item) => item.props.class === 'browse-control')!.props;
    const browser = () => all(root).find((item) => item.type === 'archive-browser')?.props;
    const event = { target: {}, preventDefault: vi.fn(), stopPropagation: vi.fn(), key: 'F4' };
    try {
      app.mount(root);
      control().onDblclickCapture(event);
      await settle();
      expect(browser()?.request.parent).toBe(id);
      browser()?.onClose();
      await settle();
      expect(browser()).toBeUndefined();
      for (const key of [control().onKeydown].flat()) key(event);
      await settle();
      const stale = browser()!;
      parent.value = '701';
      await settle();
      stale.onChoose(source);
      expect(onChange).not.toHaveBeenCalled();
      control().onDblclickCapture(event);
      await settle();
      const current = browser()!;
      expect(current.request.parent).toBe('701');
      current.onChoose(source);
      current.onChoose(source);
      expect(onChange).toHaveBeenCalledExactlyOnceWith(source.id, source.label);
    } finally {
      app.unmount();
    }
  });
  it.each(['', 'sampleSchedule.orderLineId', 'sampleProgress.scheduleLineId', 'sampleOrder.color', 'productItem.sizes'])(
    '按真实任务展示跟踪，收回 %s 后仅保留允许的汇总', async (denied) => {
      if (denied) access.denied.add(denied);
      const row = { id, orderLineName: source.label, scheduleLineName: 'PQ-01 第1行', plannedQuantity: '3', reportedQuantity: '1', attainment: '33.33' };
      access.get.mockResolvedValueOnce({ data: [row] });
      const app = renderer.createApp({ ...ProgressTrack, render: () => null }, {
        kind: 'order', selected: { id, number: 'DEMO-01', status: 'APPROVED' }, disabled: false,
      });
      app.provide(ssrContextKey, { modules: new Set() });
      try {
        const state = Reflect.get(app.mount(node('root')).$, 'setupState') as {
          show: () => Promise<void>; visibleRows: typeof row[]; columns: { dataIndex: string }[];
        };
        await state.show();
        expect(state.visibleRows[0].reportedQuantity).toBe('1');
        expect(state.visibleRows[0].scheduleLineName).toBe(denied ? undefined : row.scheduleLineName);
        expect(state.visibleRows[0].orderLineName).toBe(denied ? undefined : row.orderLineName);
        expect(state.columns.some((c) => c.dataIndex === 'orderLineName')).toBe(!denied);
      } finally {
        app.unmount();
      }
    });
});
