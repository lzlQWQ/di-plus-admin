import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Picker from '../../requisition-picker.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), saved: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({}) }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: () => true, canEditField: () => true, canViewField: () => true }),
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { success: vi.fn(), warning: vi.fn() },
}));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('supplier') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('quantity') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup:
      (_, { attrs, slots }) =>
      () =>
        h(
          'table',
          attrs,
          (attrs['data-source'] as object[]).map((record) =>
            h(
              'tr',
              (attrs.columns as object[]).map((column) => h('td', slots.bodyCell?.({ column, record })))
            )
          )
        ),
  }),
}));

let unmount: () => void;
afterEach(() => {
  unmount?.();
  vi.clearAllMocks();
});

async function openSplit() {
  const root = node('root');
  const lines = ['1', '2', '3'].map((id) => ({ id, quantity: '8', itemId: '10', itemCode: 'MAT', purchasedQuantity: id === '3' ? '8' : '1.5' }));
  api.get.mockResolvedValue({ data: { id: '70', orderNo: 'RQ', version: 4, status: 'APPROVED', lines } });
  const app = renderer.createApp(Picker, { kind: 'fabricPurchase', draft: {}, creating: true, onSaved: api.saved });
  for (const name of ['a-modal', 'a-select', 'a-alert', 'a-space', 'a-radio-group', 'a-radio-button', 'a-button'])
    app.component(name, container(name));
  const instance = app.mount(root) as unknown as { open: (id: string) => void };
  unmount = () => app.unmount();
  const find = (type: string, index = 0) => all(root).filter((n) => n.type === type)[index].props;
  instance.open('70');
  await settle();
  find('a-radio-group')['onUpdate:value'](true);
  await settle();
  expect(all(root).filter((n) => n.type === 'quantity')).toHaveLength(2);
  expect(find('quantity').value).toBe('6.5');
  expect(content(root)).toContain('还有 2 条');
  find('supplier').onPick({ id: '41', name: '甲' });
  await settle();
  await click(root, '应用到勾选行');
  return { root, find };
}

describe('按供应商拆单窗口', () => {
  it('扣除已转并过滤用完行，支持统一指定后改动单行供应商和本次数量', async () => {
    const { root, find } = await openSplit();
    expect(find('supplier', 1).value).toBe('41');
    expect(find('supplier', 2).value).toBe('41');
    find('supplier', 2).onPick({ id: '54', name: '乙' });
    find('quantity')['onUpdate:value']('2.00000001');
    await settle();
    api.post.mockResolvedValue({ data: ['1001', '1002'] });
    await click(root, '保存 2 张采购草稿（2 行）');
    expect(api.post).toHaveBeenCalledWith('/admin/order/fabric-requisition/purchases', {
      id: '70',
      version: 4,
      lines: [
        { id: '1', partyId: '41', quantity: '2.00000001', purchasedQuantity: '1.5' },
        { id: '2', partyId: '54', quantity: '6.5', purchasedQuantity: '1.5' },
      ],
    });
    expect(api.saved).toHaveBeenCalledOnce();
    expect(find('a-modal').open).toBe(false);
  });

  it('双击和网络未知结果不能重复提交', async () => {
    const { root, find } = await openSplit();
    api.post.mockRejectedValue(new Error('timeout'));
    const save = all(root).find((item) => item.type === 'a-button' && content(item).includes('保存'))!.props;
    await Promise.all([save.onClick(), save.onClick()]);
    await settle();
    expect(find('a-alert').message).toContain('未能确认保存结果');
    expect(save.disabled).toBe(true);
    await save.onClick();
    expect(api.post).toHaveBeenCalledOnce();
    expect(api.saved).not.toHaveBeenCalled();
  });
});
