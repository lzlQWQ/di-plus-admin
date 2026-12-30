import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContractResource } from '/@/api/business/basic/contract/contract-model';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import Form from '../form.vue';

const api = vi.hoisted(() => ({
  detail: vi.fn(), add: vi.fn(), update: vi.fn(), share: vi.fn(), generate: vi.fn(), copy: vi.fn(), load: vi.fn(),
  parties: vi.fn(), options: vi.fn(), lines: vi.fn(), denied: new Set<string>(),
}));
vi.mock('/@/api/business/basic/contract/contract-api', () => ({
  contractApi: { basicContractParty: api, basicContractTitle: api, basicAgreement: api, basicCapacity: api,
    parties: api.parties, copy: api.copy, generate: api.generate, share: api.share },
}));
vi.mock('/@/api/business/partner/factory/factory-api', () => ({ factoryApi: { queryLines: api.lines } }));
vi.mock('/@/api/business/basic/company/company-api', () => ({ basicCompanyApi: { queryOptions: api.options } }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({ hasPermission: (key: string) => !api.denied.has(key), canViewField: () => true, canEditField: () => true }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => import('/@/views/system/__tests__/record-panel-stub'));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: container('summary') }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('partner') }));
vi.mock('/@/components/business/partner/reference', () => ({ canReference: () => true }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('company') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('extensions') }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: { shown: () => true, schema: { value: undefined } }, load: api.load, ready: { value: true },
    dirty: { value: false }, patch: { value: {} }, attach: (value: object) => value, validate: () => true,
  }),
}));

const id = '9007199254740993123';
let unmount: (() => void) | undefined;
beforeEach(() => {
  vi.resetAllMocks();
  api.denied.clear();
  api.parties.mockResolvedValue({ data: [{ value: '11', label: '甲方' }] });
  api.lines.mockResolvedValue({ data: [{ id: '13', groupName: '生产一组' }] });
  api.options.mockResolvedValue({ data: [{ value: '1', label: '总公司' }, { value: '3', label: '子公司' }] });
  api.add.mockResolvedValue({ data: id });
});
afterEach(() => unmount?.());

function mount(resource: ContractResource) {
  const root = node('root');
  const reload = vi.fn();
  const app = renderer.createApp(Form, { resource, onReloadList: reload });
  for (const name of ['spin', 'alert', 'form', 'form-item', 'input', 'input-number', 'date-picker', 'select',
    'switch', 'textarea', 'space', 'button']) app.component('a-' + name, container(name));
  const editor = app.mount(root) as InstanceType<typeof Form>;
  unmount = () => app.unmount();
  const props = (type: string) => all(root).find((el) => el.type === type)!.props;
  const model = () => props('form').model;
  const save = async () => {
    await settle();
    await click(root, '保存');
  };
  return { editor, props, model, reload, save, root };
}

describe('合同、共享公司和产能计划原位保存', () => {
  it('复制协议落单后仅更新新协议和新版本，审核后原位只读', async () => {
    const source = { id: '89', version: 6, name: '原协议', supplierId: '7', terms: '原条款' };
    const copy = { ...source, id, version: 2, name: '新协议', partyId: '11', beginDate: '2026-12-01', endDate: '2027-01-31', approved: false };
    api.detail.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: copy })
      .mockResolvedValueOnce({ data: { ...copy, version: 4, terms: '续签条款', approved: true } });
    api.copy.mockResolvedValue({ data: { version: source.version, supplierId: '7', terms: source.terms } });
    const { editor, model, reload, save, root } = mount('basicAgreement');
    await editor.showModal(source, 'copy');
    await settle();
    Object.assign(model(), { name: copy.name, partyId: copy.partyId, beginDate: copy.beginDate, endDate: copy.endDate });
    await save();
    expect(api.add).toHaveBeenCalledTimes(1);
    expect(api.add.mock.calls[0][0]).not.toHaveProperty('id');
    expect(api.detail).toHaveBeenLastCalledWith(id);
    expect(api.load).toHaveBeenLastCalledWith(id, 2, false, copy, true);
    expect(reload).toHaveBeenCalledWith(id);
    expect(editor.open).toBe(true);
    expect(editor.dirty).toBe(false);
    model().terms = '续签条款';
    await save();
    expect(api.update).toHaveBeenCalledWith({ id, version: 2, terms: '续签条款' });
    expect(model()).toMatchObject({ id, version: 4, approved: true });
    expect(content(root)).not.toContain('保存');
  });
  it('共享公司可连续设置和撤回，不借用普通修改权限', async () => {
    const source = { id, version: 0, companyId: '1', sharedIds: [] };
    api.denied.add('basic:contractParty:update');
    api.detail.mockResolvedValueOnce({ data: source }).mockResolvedValueOnce({ data: { ...source, sharedIds: ['3'], version: 3 } })
      .mockResolvedValueOnce({ data: { ...source, version: 4 } });
    const { editor, props, save } = mount('basicContractParty');
    await editor.showModal(source, 'share');
    await settle();
    props('select').onChange(['3']);
    await save();
    expect(props('select').value).toEqual(['3']);
    expect(editor.dirty).toBe(false);
    props('select').onChange([]);
    await save();
    expect(api.share).toHaveBeenLastCalledWith({ id, version: 3, sharedIds: [] });
    expect(api.update).not.toHaveBeenCalled();
    expect(editor.open).toBe(true);
  });
  it('批量生成保留首月计划，二次只修改首月，回读失败阻止重复生成', async () => {
    const values = { factoryId: '12', lineId: '13', periodStart: '2027-01-01', peopleQty: 6, hours: '8', days: '22', attendance: '98',
      efficiency: '96', smv: '5' };
    api.generate.mockResolvedValue({ data: [id, '9007199254740993140'] });
    api.detail.mockResolvedValueOnce({ data: { ...values, id, version: 5, number: 'P-01' } }).mockRejectedValueOnce(new Error('offline'));
    const { editor, model, save, props, root } = mount('basicCapacity');
    await editor.showModal(undefined, 'periods');
    await settle();
    Object.assign(model(), values);
    await save();
    expect(api.generate).toHaveBeenCalledWith(values, 2);
    expect(model()).toMatchObject({ id, version: 5, number: 'P-01' });
    expect(editor.dirty).toBe(false);
    model().peopleQty = 7;
    await save();
    expect(api.generate).toHaveBeenCalledTimes(1);
    expect(api.update).toHaveBeenCalledWith({ id, version: 5, peopleQty: 7 });
    expect(editor.open).toBe(true);
    expect(props('alert').message).toContain('已保存');
    expect(content(root)).not.toContain('保存');
  });
});
