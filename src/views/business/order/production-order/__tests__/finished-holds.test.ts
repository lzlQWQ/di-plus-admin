import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { advanceSession, bindTabSession, unbindTabSession } from '/@/lib/session-response';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import FinishedHolds from '../components/finished-holds.vue';

const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  detail: vi.fn(),
  reload: vi.fn(),
  report: vi.fn(),
  success: vi.fn(),
}));

// 只替换传输层，保留预留的权限判断、有效件数校验和两种实际请求体。
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post, putRequest: api.put }));
vi.mock('/@/utils/local-util', () => ({ localRead: () => 'demo' }));
vi.mock('/@/api/business/order/order-api', () => ({ orderApi: () => ({ detail: api.detail }) }));
vi.mock('/@/api/business/stock/stock-report-api', () => ({
  stockReportApi: () => ({ warehouses: async () => ({ data: [{ label: '成品仓', value: '31' }] }) }),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: () => true, canViewField: () => true, canEditField: () => true }),
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: api.report } }));
vi.mock('ant-design-vue', () => ({ message: { success: api.success } }));
vi.mock('/@/components/business/design/reference-table', () => ({
  useReferenceAnchors: () => ({ changed: vi.fn(), visible: () => true }),
}));
vi.mock('/@/components/business/order/reference-columns', () => ({ useLineItems: () => [], sourceVisible: () => true }));
vi.mock('/@/components/business/order/components/archive-select.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('archive'),
}));
vi.mock('/@/components/business/design/reference-values.vue', async () => ({
  default: (await import('/@/test-utils/renderer')).container('reference'),
}));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      inheritAttrs: false,
      setup: (_props, { attrs, slots }) => () =>
        h('panel', { ...attrs }, [...slots.default!(), ...slots.footer!({ close: attrs.onClose })]),
    }),
  };
});
vi.mock('/@/components/framework/record-list/record-table.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return {
    default: defineComponent({
      inheritAttrs: false,
      props: { columns: { type: Array, required: true }, dataSource: { type: Array, required: true } },
      setup: (props, { slots }) => () => {
        const column = props.columns.find((item) => (item as { key?: string }).key === 'actions');
        return h('table', column ? props.dataSource.flatMap((record) => slots.bodyCell!({ column, record })) : []);
      },
    }),
  };
});

let unmount: (() => void) | undefined;
beforeEach(() => {
  bindTabSession('demo', 'demo');
  api.detail.mockReset().mockResolvedValue({
    data: {
      id: '11', version: 3, status: 'APPROVED', orderNo: 'DEMO',
      lines: [{ id: '21', itemId: '51', color: '蓝', sizeName: 'M', quantity: '20' }],
    },
  });
  api.get.mockReset().mockImplementation(async (path: string) => {
    if (path.endsWith('/11/finished-holds')) return { data: [{ id: '61', lineId: '21', lotId: '41', quantity: '2' }] };
    if (path.endsWith('/11/finished-lots')) return { data: [{ lotId: '41', batch: 'B', available: '12' }] };
    throw new Error('未声明的订单查询');
  });
  api.post.mockReset().mockResolvedValue(undefined);
  api.put.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  unbindTabSession();
});

async function open(kind: '预留' | '释放') {
  const root = node('root');
  const app = renderer.createApp(FinishedHolds, { target: { id: '11', version: 3 }, blocked: false, onReload: api.reload });
  for (const tag of ['a-button', 'a-space', 'a-alert', 'a-spin', 'a-form', 'a-form-item', 'a-select', 'a-input-number', 'a-popconfirm']) {
    app.component(tag, container(tag));
  }
  app.mount(root);
  unmount = () => app.unmount();
  await click(root, '成品预留');
  expect(api.detail).toHaveBeenCalledWith('11');
  const find = (type: string) => all(root).find((el) => el.type === type);
  const writeQuantity = (value: string) => find('a-input-number')!.props['onUpdate:value'](value);
  if (kind === '预留') {
    const select = (source: string, value: string) => {
      const field = all(root).find((el) => el.type === 'archive' && el.props.source === source)!;
      expect(field.props.options).toEqual([expect.objectContaining({ value })]);
      field.props['onUpdate:value'](value);
    };
    select('productItem', '21');
    select('basicWarehouse', '31');
    await settle();
    expect(api.get).toHaveBeenLastCalledWith('/admin/order/production-order/11/finished-lots', { lineId: '21', warehouseId: '31' });
    find('a-select')!.props['onUpdate:value']('41');
    writeQuantity('4');
    await settle();
  }
  const label = kind === '预留' ? '确认预留' : '释放';
  const button = all(root).find((el) => el.type === 'a-button' && content(el).trim() === label)!;
  expect(button.props.disabled).toBe(false);
  const submit: () => Promise<void> = kind === '预留' ? button.props.onClick : find('a-popconfirm')!.props.onConfirm;
  return { find, submit, writeQuantity, request: kind === '预留' ? api.post : api.put };
}

const endpoint = '/admin/order/production-order/finished-holds';

describe.each(['预留', '释放'] as const)('生产订单成品%s', (kind) => {
  it.each(['timeout', 30002, 30004, 30005, 30038])('结果或版本待核对（%s）时关闭原窗，只通知订单重读一次', async (reason) => {
    const { submit, find, request } = await open(kind);
    request.mockRejectedValueOnce(reason === 'timeout' ? new Error('timeout') : { data: { code: reason } });
    await Promise.all([submit(), submit()]);
    await settle();
    expect(find('panel')).toBeUndefined();
    await submit();
    expect(request).toHaveBeenCalledOnce();
    if (kind === '预留') {
      expect(api.post).toHaveBeenCalledWith(endpoint, { id: '11', version: 3, lineId: '21', lotId: '41', quantity: '4' });
      expect(api.put).not.toHaveBeenCalled();
    } else {
      expect(api.put).toHaveBeenCalledWith(endpoint + '/releases', { id: '11', version: 3, holdId: '61' });
      expect(api.post).not.toHaveBeenCalled();
    }
    expect(api.report).toHaveBeenCalledOnce();
    expect(api.success).not.toHaveBeenCalled();
    expect(api.reload).toHaveBeenCalledOnce();
  });

  it('明确拒绝后保留当前选择，允许重新确认', async () => {
    const { submit, find, request, writeQuantity } = await open(kind);
    request.mockRejectedValueOnce({ data: { code: 30001 } });
    await submit();
    await settle();
    expect(find('panel')!.props.busy).toBe(false);
    expect(api.report).toHaveBeenCalledOnce();
    expect(api.reload).not.toHaveBeenCalled();
    if (kind === '预留') {
      expect(find('a-select')!.props.value).toBe('41');
      expect(find('a-input-number')!.props.value).toBe('4');
      writeQuantity('13');
      await submit();
      expect(request).toHaveBeenCalledOnce();
      writeQuantity('3');
    }
    await submit();
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    if (kind === '预留') expect(api.post).toHaveBeenLastCalledWith(endpoint, expect.objectContaining({ quantity: '3' }));
    expect(api.success).toHaveBeenCalledOnce();
    expect(api.reload).toHaveBeenCalledOnce();
    expect(find('panel')).toBeUndefined();
  });

  it.each(['成功', '超时'])('会话切换后旧请求迟到的%s不能触发新账号提示或重载', async (result) => {
    const { request, submit } = await open(kind);
    let finish!: () => void;
    request.mockImplementationOnce(() => new Promise<void>((resolve, reject) => {
      finish = () => result === '成功' ? resolve() : reject(new Error('timeout'));
    }));
    const pending = submit();
    expect(request).toHaveBeenCalledOnce();
    advanceSession();
    finish();
    await pending;
    await settle();
    expect(api.success).not.toHaveBeenCalled();
    expect(api.report).not.toHaveBeenCalled();
    expect(api.reload).not.toHaveBeenCalled();
  });
});
