import { describe, it, expect, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { categoryTree, formatValue, patch, paymentPages } from '/@/constants/business/basic/pay-method/pay-method-const';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import type { PartnerAccountVO } from '/@/api/business/partner/account/account-model';
import Form from './form.vue';

vi.mock('/@/lib/axios', () => ({ getRequest: vi.fn(), putRequest: vi.fn(), deleteRequest: vi.fn(), postRequest: vi.fn() }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true, isStaleSessionError: () => false }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() } }));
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
const extraDirty = ref(false);
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    load: access.load, ready: { value: true }, dirty: extraDirty, writable: { value: access.accountForm }, patch: { value: {} },
    validate: () => true, attach: (body: object) => body, design: { actionConfig: () => undefined },
  }),
}));
const access = vi.hoisted(() => ({
  update: true, code: true, queryDetail: vi.fn(), accounts: vi.fn(), supplier: vi.fn(), accountForm: false, hideAccount: false, denySupplier: false,
  create: vi.fn(), save: vi.fn(), load: vi.fn(), move: vi.fn(), categories: vi.fn(),
}));
vi.mock('/@/api/business/partner/account/account-api', () => ({ accountApi: { queryList: access.accounts } }));
vi.mock('/@/api/business/partner/account-change/account-change-api', () => ({ partnerAccountChangeApi: { queryDetail: access.queryDetail } }));
vi.mock('/@/api/business/partner/supplier/supplier-api', () => ({ supplierApi: { queryDetail: access.supplier } }));
vi.mock('/@/api/business/basic/purpose/purpose-api', () => ({
  basicPurposeApi: { queryDetail: access.queryDetail, create: access.create, update: access.save },
}));
vi.mock('/@/api/business/basic/pay-method/pay-method-api', () => ({
  basicPayMethodApi: { queryDetail: access.queryDetail, move: access.move, categories: access.categories },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (key: string) => key === 'partner:supplier:accountQuery' ? !access.denySupplier : !key.endsWith(':update') || access.update,
    canViewField: (_resource: string, key: string) => access.accountForm ? !(access.hideAccount && key === 'bankAccount') : key === 'code',
    canEditField: (_resource: string, key: string) => access.accountForm || (key === 'code' && access.code),
  }),
}));

describe('结算与收款账户', () => {
  function mount(resource: 'basicPurpose' | 'basicPayMethod') {
    const root = node('root');
    const app = renderer.createApp(Form, { resource });
    app.component('a-form', defineComponent({
      setup(_, { attrs, expose, slots }) {
        expose({ validateFields: () => Promise.resolve() });
        return () => h('form', attrs, slots.default?.() ?? []);
      },
    }));
    for (const key of ['alert', 'form-item', 'row', 'col', 'space', 'spin', 'button', 'input', 'input-number', 'tree-select',
      'radio-group', 'select', 'switch', 'textarea']) app.component('a-' + key, container(key));
    const form = app.mount(root) as InstanceType<typeof Form>;
    const model = () => all(root).find((item) => item.type === 'form')!.props.model;
    const save = () => all(root).find((item) => item.type === 'button' && item.props.type === 'primary')?.props;
    return { root, app, form, model, save };
  }
  it('付款方式连续移动时保留当前项目，重新加载分组并按最新版本保存', async () => {
    access.accountForm = true;
    const row = { id: '9007199254740993128', version: 1, category: true, name: '银行转账', parentId: '10', sortOrder: 3 };
    const latest = { ...row, version: 4, parentId: '20', sortOrder: 6 };
    access.categories.mockResolvedValue({ data: [] });
    access.queryDetail.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: latest })
      .mockResolvedValueOnce({ data: { ...latest, version: 7, sortOrder: 8 } });
    const { app, form, model, save } = mount('basicPayMethod');
    try {
      await form.showModal(row, true);
      await settle();
      model().parentId = latest.parentId;
      await settle();
      await save()!.onClick();
      await settle();
      expect(form.open).toBe(true);
      expect(model()).toMatchObject(latest);
      expect(save()!.disabled).toBe(true);
      expect(access.move).toHaveBeenCalledWith({ id: row.id, version: row.version, parentId: latest.parentId, sortOrder: row.sortOrder });
      model().sortOrder = 8;
      await settle();
      await save()!.onClick();
      await settle();
      expect(access.move).toHaveBeenLastCalledWith({ id: row.id, version: latest.version, parentId: latest.parentId, sortOrder: 8 });
      expect(access.categories).toHaveBeenCalledTimes(3);
      expect(model()).toMatchObject({ id: row.id, version: 7, sortOrder: 8 });
      expect(form.open).toBe(true);
    } finally {
      access.accountForm = false;
      app.unmount();
    }
  });
  it('结算用途新建后原位回填编码、扩展和版本，二次保存只更新已建记录，回读失败不重提', async () => {
    access.accountForm = true;
    access.update = true;
    const row = { id: '9007199254740993135', version: 3, systemPreset: false, code: 'AUTO-07', purposeType: 2, name: '采购付款' };
    access.create.mockResolvedValueOnce({ data: row.id });
    access.queryDetail.mockResolvedValueOnce({ data: row }).mockRejectedValueOnce(new Error('offline'));
    const { root, app, form, model, save } = mount('basicPurpose');
    try {
      await form.showModal();
      await settle();
      Object.assign(model(), { name: row.name, purposeType: row.purposeType });
      await save()!.onClick();
      await settle();
      expect(form.open).toBe(true);
      expect(model()).toMatchObject(row);
      expect(save()!.disabled).toBe(true);
      expect(access.load).toHaveBeenLastCalledWith(row.id, row.version, false, row, true);
      model().name = '采购与外协付款';
      await settle();
      await save()!.onClick();
      await settle();
      expect(access.save).toHaveBeenCalledWith({ id: row.id, version: row.version, name: '采购与外协付款' }, undefined);
      expect(access.create).toHaveBeenCalledTimes(1);
      expect(form.open).toBe(true);
      expect(save()).toBeUndefined();
      expect(all(root).find((item) => item.type === 'alert')?.props.message).toContain('已保存');
    } finally {
      access.accountForm = false;
      app.unmount();
    }
  });
  it.each([
    { update: false, approved: false, editable: false },
    { update: true, approved: true, editable: false },
    { update: true, approved: false, editable: true },
  ])('收款账户变更按权限、状态和主表或扩展差异开放保存，校验中防重 %o', async ({ update, approved, editable }) => {
    access.accountForm = true;
    access.update = update;
    const row = { id: '074', version: 1, approved, remark: '原原因', bankAccount: '****0004' };
    access.queryDetail.mockResolvedValueOnce({ data: row });
    let rejectValidation!: () => void;
    const validate = vi.fn(() => new Promise<void>((_resolve, reject) => { rejectValidation = reject; }));
    const root = node('root');
    const app = renderer.createApp(Form, { resource: 'partnerAccountChange' });
    app.component('a-form', defineComponent({
      setup(_, { expose, slots }) {
        expose({ validateFields: validate });
        return () => h('form', slots.default?.() ?? []);
      },
    }));
    for (const key of ['alert', 'form-item', 'row', 'col', 'space', 'spin', 'button', 'input', 'input-number', 'radio-group',
      'tree-select', 'select', 'switch', 'textarea']) {
      app.component('a-' + key, container(key));
    }
    const form = app.mount(root) as unknown as { showModal: (target: typeof row) => Promise<void> };
    const saveButton = () => all(root).find((item) => item.type === 'button' && item.props.type === 'primary');
    try {
      await form.showModal(row);
      await settle();
      expect(all(root).some((item) => item.type === 'form')).toBe(true);
      if (!editable) {
        expect(saveButton()).toBeUndefined();
        expect(all(root).find((item) => item.type === 'inline')?.props.disabled).toBe(true);
        return;
      }
      const save = () => saveButton()!.props;
      expect(save().disabled).toBe(true);
      await save().onClick();
      expect(validate).not.toHaveBeenCalled();
      const changeReason = all(root).find((item) => item.type === 'textarea')!.props['onUpdate:value'];
      changeReason('修改原因');
      await settle();
      expect(save().disabled).toBe(false);
      changeReason(' 原原因 ');
      await settle();
      expect(save().disabled).toBe(true);
      extraDirty.value = true;
      await settle();
      expect(save().disabled).toBe(false);
      const pending = save().onClick();
      await settle();
      expect(save()).toMatchObject({ disabled: true, loading: true });
      await save().onClick();
      expect(validate).toHaveBeenCalledOnce();
      rejectValidation();
      await pending;
      await settle();
      expect(save()).toMatchObject({ disabled: false, loading: false });
      extraDirty.value = false;
      await settle();
      expect(save().disabled).toBe(true);
    } finally {
      extraDirty.value = false;
      access.accountForm = false;
      access.update = true;
      app.unmount();
    }
  });
  it.each([true, false])('收款账户变更可选同档同步户并保留脱敏显示，限定原账户为 %s', async (fixed) => {
    access.accountForm = true;
    const source = { id: '074', archiveId: '38', version: 7, externalSync: 1, bankAccount: '****0004', payee: '演示户' };
    const archive = { id: source.archiveId, name: '演示供应商' };
    access.supplier.mockResolvedValue({ data: archive });
    access.accounts.mockResolvedValueOnce({ data: [
      source,
      { ...source, id: '75', archiveId: '39' },
      { ...source, id: '76', bankAccount: undefined },
      { ...source, id: '77', payee: undefined },
      { ...source, id: '78', externalSync: 0, payee: '本地户' },
    ] });
    const root = node('root');
    const app = renderer.createApp(Form, { resource: 'partnerAccountChange' });
    for (const key of ['alert', 'form', 'form-item', 'row', 'col', 'space', 'spin', 'button', 'input',
      'input-number', 'tree-select', 'radio-group', 'select', 'switch', 'textarea']) app.component('a-' + key, container(key));
    const form = app.mount(root) as unknown as {
      showModal: (target?: undefined, move?: boolean, account?: PartnerAccountVO, supplier?: boolean) => Promise<void>;
    };
    try {
      await form.showModal(undefined, false, fixed ? source : undefined, true);
      await settle();
      expect(all(root).find((item) => item.type === 'button' && item.props.type === 'primary')?.props.disabled).toBe(false);
      if (!fixed) {
        await all(root).find((item) => item.type === 'reference')!.props.onPick(archive);
        await settle();
      }
      expect(access.accounts).toHaveBeenCalledWith('supplier', archive.id);
      const picker = all(root).find((item) => item.type === 'select')!;
      expect(picker.props.options).toEqual([
        { value: '074', label: '演示户 · ****0004' },
        { value: '78', label: '本地户 · ****0004' },
      ]);
      expect(picker.props.disabled).toBe(fixed);
      if (!fixed) {
        picker.props.onChange(source.id);
        await settle();
      }
      expect(picker.props.value).toBe(source.id);
      const model = all(root).find((item) => item.type === 'form')!.props.model;
      expect(model.beforeBankAccount).toBe('****0004');
      expect(model.accountVersion).toBe(7);
      expect(patch('partnerAccountChange', {}, { ...model, payee: '演示户乙' }, () => true)).toEqual({
        supplier: true, archiveId: '38', accountId: '074', accountVersion: 7, payee: '演示户乙',
      });
    } finally {
      access.accountForm = false;
      app.unmount();
    }
  });
  it.each(['无原账号查看权', '仅有加工厂账户查询权'])('%s 时，从已选同步供应商账户也不能请求原档案或账户列表', async (reason) => {
    access.accountForm = true;
    access.hideAccount = reason === '无原账号查看权';
    access.denySupplier = reason === '仅有加工厂账户查询权';
    access.accounts.mockClear();
    access.supplier.mockClear();
    const root = node('root');
    const app = renderer.createApp(Form, { resource: 'partnerAccountChange' });
    app.config.warnHandler = () => {};
    const form = app.mount(root) as unknown as {
      showModal: (target: undefined, move: boolean, account: PartnerAccountVO, supplier: boolean) => Promise<void>;
    };
    try {
      await form.showModal(undefined, false, { id: '074', archiveId: '38', version: 7, externalSync: 1 }, true);
      await settle();
      expect(access.supplier).not.toHaveBeenCalled();
      expect(access.accounts).not.toHaveBeenCalled();
    } finally {
      access.accountForm = false;
      access.hideAccount = false;
      access.denySupplier = false;
      app.unmount();
    }
  });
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
