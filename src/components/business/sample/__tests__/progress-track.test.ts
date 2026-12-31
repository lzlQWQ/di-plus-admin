import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canTrackProgress, trackProgress } from '/@/api/business/sample/repair';
import { getRequest } from '/@/lib/axios';

import { h, ref, ssrContextKey } from 'vue';
import { node, all, container, renderer, settle } from '/@/test-utils/renderer';
import { archiveOptions, confirmArchive, describeArchive, sampleRequest } from '/@/components/business/archive-options';
import ProgressTrack from '../progress-track.vue';
import SampleField from '../field.vue';

const access = vi.hoisted(() => ({ denied: new Set<string>(), get: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: access.get, postRequest: vi.fn(), putRequest: vi.fn(), getDownload: vi.fn() }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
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
    for (const missing of [
      'sample:progress:track', 'sample:schedule:query', 'sample:progress:query', 'sample:order:query', 'system:user:query', 'support:dict:query',
      'sampleOrder.number', 'sampleProgress.date', 'sampleProgress.lines', 'sampleSchedule.endDate', 'sampleSchedule.quantity', 'systemUser.realName',
    ]) {
      expect(canTrackProgress(rights(missing))).toBe(false);
    }
  });

  it('使用样品订单字符串主键查询，不传人员、部门或客户端汇总数量', async () => {
    await trackProgress('990000000000000012');
    expect(getRequest).toHaveBeenCalledWith('/admin/sample/schedule/orders/990000000000000012/progress');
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
