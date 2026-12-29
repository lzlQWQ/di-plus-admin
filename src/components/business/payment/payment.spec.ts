import { describe, it, expect, vi } from 'vitest';
import { categoryTree, formatValue, patch, paymentPages } from '/@/constants/business/basic/pay-method/pay-method-const';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import Form from './form.vue';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), putRequest: vi.fn(), deleteRequest: vi.fn(), postRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', async () => {
  const { defineComponent, h } = await import('vue');
  return { default: defineComponent({
    setup: (_, { slots }) => () => h('panel', [...(slots.default?.() ?? []), ...(slots.footer?.({ close: vi.fn() }) ?? [])]),
  }) };
});
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('reference') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('inline') }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: container('summary') }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({ load: vi.fn(), dirty: { value: false }, writable: { value: false }, patch: { value: {} } }),
}));
const access = vi.hoisted(() => ({ update: true, code: true, queryDetail: vi.fn() }));
vi.mock('/@/api/business/basic/purpose/purpose-api', () => ({ basicPurposeApi: { queryDetail: access.queryDetail } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (key: string) => !key.endsWith(':update') || access.update,
    canViewField: (_resource: string, key: string) => key === 'code',
    canEditField: (_resource: string, key: string) => key === 'code' && access.code,
  }),
}));

describe('结算与收款账户', () => {
  it.each([
    { editCode: true, update: true, preset: false, writable: true },
    { editCode: true, update: true, preset: true, writable: false },
    { editCode: true, update: false, preset: false, writable: false },
    { editCode: false, update: true, preset: false, writable: false },
  ])('用途详情按修改权、字段权和预置状态开放自动编码 %o', async ({ editCode, update, preset, writable }) => {
    access.update = update;
    access.code = editCode;
    const row = { id: '031', version: 0, code: '007', autoCode: true, systemPreset: preset };
    access.queryDetail.mockResolvedValueOnce({ data: row });
    const root = node('root');
    const app = renderer.createApp(Form, { resource: 'basicPurpose' });
    for (const key of ['alert', 'form', 'form-item', 'row', 'col', 'space', 'spin', 'button', 'input',
      'input-number', 'tree-select', 'radio-group', 'select', 'switch', 'textarea']) app.component('a-' + key, container(key));
    const form = app.mount(root) as unknown as { showModal: (target: typeof row) => Promise<void> };
    try {
      await form.showModal(row);
      await settle();
      const input = all(root).find((item) => item.type === 'input' && item.props.value === '007');
      expect(input).toBeDefined();
      expect(Boolean(input?.props['onUpdate:value'])).toBe(writable);
      expect(all(root).filter((item) => item.type === 'button')).toHaveLength(writable ? 2 : 1);
    } finally {
      app.unmount();
    }
  });
  it('不同付款组独立展示，移动时排除自身与整个下级树', () => {
    const groups = [
      { id: '1', name: '单据', version: 0 },
      { id: '2', name: '外协', version: 0, parentId: '1' },
      { id: '3', name: '费用', version: 0 },
    ];
    expect(categoryTree(groups).map((g) => g.title)).toEqual(['单据', '费用']);
    expect(categoryTree(groups)[0].children[0].title).toBe('外协');
    expect(categoryTree(groups, '1').map((g) => g.value)).toEqual(['3']);
  });
  it('既有记录不允许越权写入及修改审核结果', () => {
    const before = { id: '109999999999999999', version: 2, approved: false, accountId: '13', payee: '旧户名', remark: '申请' };
    expect(
      patch('partnerAccountChange', before, { ...before, approved: true, accountId: '20', payee: '新户名', remark: '' }, (key) => key !== 'payee')
    ).toEqual({ remark: '' });
  });
  it.each(['basicPurpose', 'basicPayMethod'] as const)('%s 自动编码调整只提交授权差异', (resource) => {
    const original = { id: '031', version: 0, code: '002', autoCode: true };
    const draft = { ...original, code: ' 001-p ', autoCode: false };
    expect(patch(resource, original, draft, (key) => key === 'code')).toEqual({ code: '001-p' });
    expect(patch(resource, original, draft, () => false)).toEqual({});
    expect(patch(resource, original, { ...original, code: ' 002 ' }, () => true)).toEqual({});
  });
  it('新建时保留 false、零和字符串主键，原账户版本随选择传入', () => {
    expect(
      patch('partnerAccountChange', {}, { supplier: false, accountId: '09999999999999999', accountVersion: 0, bankAccount: '000123' }, () => true)
    ).toEqual({ supplier: false, accountId: '09999999999999999', accountVersion: 0, bankAccount: '000123' });
    expect(patch('basicPurpose', {}, { enabled: false, code: ' ', name: ' 收款 ', systemPreset: true }, () => true)).toEqual({
      enabled: false,
      name: '收款',
    });
  });
  it('变更前后只提交实际差异，保留零税率与停用状态，不回传遮罩', () => {
    const before = { accountId: '42', accountVersion: 0, beforeBankAccount: '****0001', beforePayee: '甲', beforeStatus: 1,
      beforeActualTaxRate: '5', beforeInvoiceType: 'NORMAL', beforeBankCode: '0009' };
    expect(patch('partnerAccountChange', {}, { ...before, bankAccount: '****0001', payee: '甲',
      status: 0, actualTaxRate: '0', invoiceType: 'NORMAL', bankCode: '' }, () => true))
      .toEqual({ accountId: '42', accountVersion: 0, status: 0, actualTaxRate: '0', bankCode: null });
    expect(formatValue('beforeInvoiceType', before)).toBe('普票');
    expect(formatValue('beforeStatus', before)).toBe('启用');
  });
  it('普通编辑不允许夹带跨组移动或变更节点类型', () => {
    const old = { id: '031', version: 0, category: true };
    expect(patch('basicPayMethod', old, { ...old, category: false, parentId: '2', sortOrder: 0, name: '方式' }, () => true)).toEqual({
      name: '方式',
    });
    expect(patch('basicPayMethod', {}, { category: true, sortOrder: 0, ncCode: '旧值', ncName: '旧值' }, () => true)).toEqual({
      category: true,
      sortOrder: 0,
    });
  });
  it('关联名称无权时不以主键回显，各页表号独立', () => {
    expect(formatValue('archiveId', { archiveId: '1234' })).toBe('—');
    expect(formatValue('parentId', { parentId: '1234' })).toBe('—');
    expect(new Set(Object.values(paymentPages).map((page) => page.table)).size).toBe(3);
  });
});
