/*
 * 往来单位收款账户与银行目录前端组件及契约单元测试
 *
 * @author lzl
 * @since 2026-12-23
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { Id } from '/@/types/id';
import type { ResponseModel } from '/@/api/base-model/response-model';
import type { PageResultModel } from '/@/api/base-model/page-result-model';
import type { PartnerAccountVO } from '/@/api/business/partner/account/account-model';
import type { PartnerBankVO } from '/@/api/business/partner/bank/bank-model';
import type { PartnerArchiveType } from '/@/api/business/partner/archive/archive-model';
import AccountList from '../list.vue';
import AccountForm from '../form.vue';
import BankList from '../../bank/list.vue';
import BankForm from '../../bank/form.vue';
import { PARTNER_ACCOUNT_STATUS_ENUM, PARTNER_ACCOUNT_TYPE_ENUM } from '/@/constants/business/partner/account/account-const';

vi.mock('../../../../../store/modules/system/app-config', () => ({
  useAppConfigStore: () => ({ startFullScreen: vi.fn(), exitFullScreen: vi.fn() }),
}));
vi.mock('/@/components/business/payment/list.vue', () => ({ __esModule: true, default: container('payment-list') }));

vi.mock('../../../../../components/support/table-operator/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'TableOperator',
      props: ['modelValue', 'tableId', 'refresh'],
      emits: ['update:modelValue'],
      setup(props, { emit }) {
        return () =>
          createH('table-operator', {
            tableId: props.tableId,
            columns: props.modelValue,
            onEmitColumns: (cols: unknown[]) => emit('update:modelValue', cols),
          });
      },
    }),
  };
});

vi.mock('../../../../../components/framework/enum-select/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'EnumSelect',
      props: ['value', 'enumName', 'options', 'disabled', 'disabledOption', 'placeholder'],
      emits: ['update:value', 'change'],
      setup(props, { emit }) {
        return () =>
          createH('enum-select', {
            value: props.value,
            enumName: props.enumName,
            options: props.options,
            disabled: props.disabled,
            disabledOption: props.disabledOption,
            onChange: (val: unknown) => {
              emit('update:value', val);
              emit('change', val);
            },
          });
      },
    }),
  };
});

vi.mock('../../../../../components/framework/record-panel/index.vue', async () => {
  const { defineComponent: dc, h: createH } = await import('vue');
  return {
    default: dc({
      name: 'RecordPanel',
      props: { open: Boolean, title: String, dirty: Boolean, busy: Boolean, draft: Object, saveChanges: Function },
      emits: ['close'],
      setup(props, { slots, emit, expose }) {
        expose({
          requestClose: async () => {
            emit('close');
            return true;
          },
          resetChanges: () => {},
        });
        return () =>
          props.open
            ? createH('record-panel', { title: props.title, dirty: props.dirty, busy: props.busy }, [
                slots.default?.(),
                slots.footer?.({ close: () => emit('close') }),
              ])
            : null;
      },
    }),
  };
});

const {
  accountQueryListMock,
  accountCreateMock,
  accountUpdateMock,
  accountDeleteMock,
  accountChangeStatusMock,
  bankQueryPageMock,
  bankCreateMock,
  bankDeleteMock,
  messageWarningMock,
  messageSuccessMock,
  messageInfoMock,
  modalConfirmMock,
  permState,
} = vi.hoisted(() => ({
  accountQueryListMock: vi.fn(),
  accountCreateMock: vi.fn(),
  accountUpdateMock: vi.fn(),
  accountDeleteMock: vi.fn(),
  accountChangeStatusMock: vi.fn(),
  bankQueryPageMock: vi.fn(),
  bankCreateMock: vi.fn(),
  bankDeleteMock: vi.fn(),
  messageWarningMock: vi.fn(),
  messageSuccessMock: vi.fn(),
  messageInfoMock: vi.fn(),
  modalConfirmMock: vi.fn((opts: { onOk?: () => void }) => opts.onOk?.()),
  permState: {
    version: 0,
    grantedPermissions: new Set<string>(),
    viewFields: new Set<string>(),
    editFields: new Set<string>(),
    bump: () => {},
  },
}));

vi.mock('/@/api/business/partner/account/account-api', () => ({
  accountApi: {
    queryList: accountQueryListMock,
    create: accountCreateMock,
    update: accountUpdateMock,
    delete: accountDeleteMock,
    changeStatus: accountChangeStatusMock,
  },
  partnerAccountApi: {
    queryList: accountQueryListMock,
    create: accountCreateMock,
    update: accountUpdateMock,
    delete: accountDeleteMock,
    changeStatus: accountChangeStatusMock,
  },
}));

vi.mock('/@/api/business/partner/bank/bank-api', () => ({
  bankApi: {
    queryPage: bankQueryPageMock,
    create: bankCreateMock,
    delete: bankDeleteMock,
  },
  partnerBankApi: {
    queryPage: bankQueryPageMock,
    create: bankCreateMock,
    delete: bankDeleteMock,
  },
}));

vi.mock('/@/api/support/table-column-api', () => ({
  tableColumnApi: {
    queryColumns: vi.fn().mockResolvedValue({ code: 0, ok: true, data: '' }),
  },
}));

vi.mock('/@/store/modules/system/user', async () => {
  const { reactive: makeReactive } = await import('vue');
  const reactivePerm = makeReactive(permState);
  permState.bump = () => {
    reactivePerm.version += 1;
  };
  return {
    useUserStore: () => ({
      permissionsReady: true,
      hasPermission: (code: string) => {
        void reactivePerm.version;
        return reactivePerm.grantedPermissions.has(code);
      },
      canViewField: (resource: string, field: string) => {
        void reactivePerm.version;
        return reactivePerm.viewFields.has(`${resource}.${field}`);
      },
      canEditField: (resource: string, field: string) => {
        void reactivePerm.version;
        return reactivePerm.editFields.has(`${resource}.${field}`);
      },
    }),
  };
});

vi.mock('/@/lib/error-reporter', () => ({
  errorReporter: { captureError: vi.fn() },
}));

vi.mock('ant-design-vue', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('ant-design-vue');
  return {
    ...actual,
    message: {
      warning: messageWarningMock,
      success: messageSuccessMock,
      info: messageInfoMock,
      error: vi.fn(),
    },
    Modal: {
      confirm: modalConfirmMock,
    },
    theme: {
      useToken: () => ({
        token: {
          value: {
            colorBgContainer: '#fff',
            colorTextBase: '#000',
            colorPrimary: '#1677ff',
            colorBorderSecondary: '#f0f0f0',
            colorText: '#000',
            colorTextQuaternary: '#ccc',
            colorError: '#ff4d4f',
          },
        },
      }),
    },
  };
});

const testDir = dirname(fileURLToPath(import.meta.url));

function ensureClientRender(component: Record<string, any>, relativeVuePath: string) {
  if (!component.render && component.ssrRender) {
    const filename = resolve(testDir, relativeVuePath);
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: relativeVuePath });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: relativeVuePath,
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings },
    });
    component.render = new Function('Vue', compiled.code)(VueRuntime);
  }
  return component;
}

ensureClientRender(AccountList as Record<string, any>, '../list.vue');
ensureClientRender(AccountForm as Record<string, any>, '../form.vue');
ensureClientRender(BankList as Record<string, any>, '../../bank/list.vue');
ensureClientRender(BankForm as Record<string, any>, '../../bank/form.vue');

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function okResponse<T>(data: T): ResponseModel<T> {
  return { code: 0, ok: true, dataType: 1, data };
}

function wrapReactiveSet(target: Set<string>) {
  return {
    add(value: string) {
      target.add(value);
      permState.bump();
    },
    delete(value: string) {
      target.delete(value);
      permState.bump();
    },
    clear() {
      target.clear();
      permState.bump();
    },
    has(value: string) {
      return target.has(value);
    },
  };
}

const grantedPermissions = wrapReactiveSet(permState.grantedPermissions);
const viewFields = wrapReactiveSet(permState.viewFields);
const editFields = wrapReactiveSet(permState.editFields);

function grantAllAccountFields(editable = true) {
  const fields = [
    'payee',
    'bankName',
    'bankCode',
    'bankNumber',
    'bankAccount',
    'accountType',
    'status',
    'taxpayerNumber',
    'address',
    'phone',
    'swiftCode',
    'remark',
  ];
  for (const f of fields) {
    viewFields.add(`partnerAccount.${f}`);
    if (editable) editFields.add(`partnerAccount.${f}`);
  }
  for (const ro of ['externalSync', 'erpId', 'sourceTenantId', 'sourceId', 'createBy', 'createTime', 'updateBy', 'updateTime']) {
    viewFields.add(`partnerAccount.${ro}`);
  }
}

function grantAllBankFields(editable = true) {
  for (const f of ['bankName', 'bankCode', 'bankNumber']) {
    viewFields.add(`partnerBank.${f}`);
    if (editable) editFields.add(`partnerBank.${f}`);
  }
}

function registerStubs(app: ReturnType<typeof renderer.createApp>) {
  app.config.warnHandler = () => {};
  app.config.globalProperties.$privilege = (code: string) => grantedPermissions.has(code);
  app.config.globalProperties.$enumPlugin = {
    getValueDescList: () => [],
    getDescByValue: () => '',
    getValueDesc: () => ({}),
  };
  app.provide(ssrContextKey, { modules: new Set() });

  app.component(
    'a-form',
    defineComponent({
      name: 'AForm',
      props: ['model', 'disabled'],
      emits: ['finish'],
      setup(_props, { slots, expose }) {
        expose({
          validateFields: async () => true,
        });
        return () => h('a-form', {}, slots.default?.());
      },
    })
  );

  app.component(
    'a-modal',
    defineComponent({
      name: 'AModal',
      props: ['open', 'title'],
      emits: ['cancel'],
      setup(props, { slots }) {
        return () => (props.open ? h('a-modal', { title: props.title }, [slots.default?.(), slots.footer?.()]) : null);
      },
    })
  );

  app.component(
    'a-table',
    defineComponent({
      name: 'ATable',
      props: ['columns', 'dataSource', 'customRow', 'rowSelection'],
      setup(props) {
        return () =>
          h(
            'a-table',
            {
              columns: props.columns,
              dataSource: props.dataSource,
                rowSelection: props.rowSelection,
            },
            (props.dataSource || []).map((row: Record<string, unknown>, index: number) => {
              const rowProps = typeof props.customRow === 'function' ? props.customRow(row, index) : {};
              return h('tr', { key: String(row.id ?? index), ...rowProps }, String(row.bankName ?? row.payee ?? row.id ?? ''));
            })
          );
      },
    })
  );

  for (const name of [
    'a-row',
    'a-col',
    'a-form-item',
    'a-input',
    'a-input-group',
    'a-textarea',
    'a-select',
    'a-select-option',
    'a-button',
    'a-space',
    'a-card',
    'a-alert',
    'a-empty',
    'a-result',
    'a-tag',
    'a-tooltip',
    'a-pagination',
    'a-descriptions',
    'a-descriptions-item',
  ]) {
    app.component(name, container(name));
  }
}

let unmount: () => void = () => {};

beforeEach(() => {
  grantedPermissions.clear();
  viewFields.clear();
  editFields.clear();
  accountQueryListMock.mockReset();
  accountCreateMock.mockReset();
  accountUpdateMock.mockReset();
  accountDeleteMock.mockReset();
  accountChangeStatusMock.mockReset();
  bankQueryPageMock.mockReset();
  bankCreateMock.mockReset();
  bankDeleteMock.mockReset();
  messageWarningMock.mockReset();
  messageSuccessMock.mockReset();
  messageInfoMock.mockReset();
  modalConfirmMock.mockClear();
});

afterEach(() => {
  unmount();
  unmount = () => {};
  unbindTabSession();
});

describe('往来单位收款账户与银行目录前端组件', () => {
  it('新建银行时暂时关闭选择层，取消后恢复同一页且不发起保存', async () => {
    grantedPermissions.add('partner:bank:query');
    grantedPermissions.add('partner:bank:create');
    grantAllBankFields();
    bankQueryPageMock.mockResolvedValue(okResponse({
      list: [{ id: '2002', version: 1, bankName: '测试分行' }], total: 1, pageNum: 1, pageSize: 20,
    }));
    const app = renderer.createApp(BankList, { mode: 'select' });
    registerStubs(app);
    const root = node('root');
    const picker = app.mount(root) as unknown as { showModal: () => Promise<void> };
    unmount = () => app.unmount();
    await picker.showModal();
    await settle();
    const has = (name: string) => all(root).some((el) => el.type === name);
    const click = (label: string) => all(root).find((el) => el.type === 'a-button' && content(el).includes(label))!.props.onClick();
    expect(has('a-modal')).toBe(true);
    await click('新建');
    await settle();
    expect(has('record-panel')).toBe(true);
    expect(has('a-modal')).toBe(false);
    await click('取消');
    await settle();
    expect(has('record-panel')).toBe(false);
    expect(has('a-modal')).toBe(true);
    expect(all(root).filter((el) => el.type === 'tr')).toHaveLength(1);
    expect(bankQueryPageMock).toHaveBeenCalledTimes(1);
    expect(bankCreateMock).not.toHaveBeenCalled();
  });

  it('银行新增留在已保存窗口，按主键回读同名分行，只允许关闭后再选用', async () => {
    grantedPermissions.add('partner:bank:query');
    grantedPermissions.add('partner:bank:create');
    grantAllBankFields();
    const rows = [{ id: '1001', version: 3, bankName: '测试分行', bankCode: '001' }];
    bankQueryPageMock.mockImplementation(async () => okResponse({ list: [...rows], total: rows.length, pageNum: 1, pageSize: 20 }));
    const app = renderer.createApp(BankList, { mode: 'select' });
    registerStubs(app);
    const root = node('root');
    const picker = app.mount(root) as unknown as { showModal: () => Promise<void> };
    unmount = () => app.unmount();
    await picker.showModal();
    await settle();
    const button = (label: string) => all(root).find((el) => el.type === 'a-button' && content(el).includes(label));
    await button('新建')!.props.onClick();
    await settle();
    const input = all(root).find((el) => el.type === 'a-input' && el.props.placeholder === '请输入开户银行名称')!;
    input.props['onUpdate:value']('测试分行');
    rows.push({ id: '1002', version: 1, bankName: '测试分行', bankCode: '002' });
    bankCreateMock.mockResolvedValueOnce(okResponse('1002'));
    await settle();
    const save = button('保存')!.props.onClick;
    await save();
    await settle();
    expect(all(root).find((el) => el.type === 'record-panel')?.props.dirty).toBe(false);
    expect(all(root).find((el) => el.type === 'a-input' && el.props.value === '002')?.props.disabled).toBe(true);
    expect(button('保存')).toBeUndefined();
    await save();
    expect(bankCreateMock).toHaveBeenCalledTimes(1);
    await button('关闭')!.props.onClick();
    await settle();
    expect(all(root).filter((el) => el.type === 'tr')).toHaveLength(2);
  });

  it('按固定身份隔离权限，仅授工厂账户查询权打开供应商页签拒绝请求', async () => {
    grantedPermissions.add('partner:factory:accountQuery');
    grantAllAccountFields(true);

    const app = renderer.createApp(AccountList, {
      archiveType: 'supplier',
      archiveId: '1933058779095904257',
      archiveVersion: 1,
    });
    registerStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    expect(accountQueryListMock).not.toHaveBeenCalled();
    expect(all(root).some((el) => el.type === 'a-result' && el.props.status === '403')).toBe(true);
  });

  it('切换档案与会话变更时丢弃迟到响应，并按字段查看权裁剪列且不被个人列设置恢复', async () => {
    grantedPermissions.add('partner:factory:accountQuery');
    viewFields.add('partnerAccount.payee');
    viewFields.add('partnerAccount.bankName');
    // 明确不授予 bankAccount 查看权

    const req1 = createDeferred<ResponseModel<PartnerAccountVO[]>>();
    const req2 = createDeferred<ResponseModel<PartnerAccountVO[]>>();
    accountQueryListMock.mockImplementationOnce(() => req1.promise).mockImplementationOnce(() => req2.promise);

    const archiveId = ref<Id>('1933058779095904256');
    const archiveType = ref<PartnerArchiveType>('factory');
    const Host = defineComponent({
      setup() {
        return () =>
          h(AccountList, {
            archiveType: archiveType.value,
            archiveId: archiveId.value,
            archiveVersion: 2,
          });
      },
    });

    const app = renderer.createApp(Host);
    registerStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    // 切换至另一个加工厂档案
    archiveId.value = '1933058779095904299';
    await settle();

    req2.resolve(
      okResponse([
        {
          id: '3002',
          archiveId: '1933058779095904299',
          version: 1,
          payee: '工厂B户名',
          bankName: '中国银行B',
        },
      ])
    );
    await settle();

    // 第一个档案迟到响应必须丢弃
    req1.resolve(
      okResponse([
        {
          id: '3001',
          archiveId: '1933058779095904256',
          version: 1,
          payee: '工厂A迟到户名',
          bankName: '迟到银行A',
        },
      ])
    );
    await settle();

    const tableNode = all(root).find((el) => el.type === 'a-table');
    expect(tableNode).toBeDefined();
    const visibleCols = (tableNode!.props.columns as { dataIndex: string }[]).map((c) => c.dataIndex);
    expect(visibleCols).toContain('payee');
    expect(visibleCols).toContain('bankName');
    expect(visibleCols).not.toContain('bankAccount');
    const renderedRows = tableNode!.props.dataSource as PartnerAccountVO[];
    expect(renderedRows).toHaveLength(1);
    expect(renderedRows[0].id).toBe('3002');

    // 勾选单行即应能查看该行，无须再次点击表体定位。
    const details = () => all(root).find((el) => el.type === 'a-button' && content(el).trim() === '详情');
    expect(details()?.props.disabled).toBe(true);
    tableNode!.props.rowSelection.onChange([renderedRows[0].id], renderedRows);
    await settle();
    expect(details()?.props.disabled).toBe(false);

    // 会话切换后迟到响应也不得回填
    const req3 = createDeferred<ResponseModel<PartnerAccountVO[]>>();
    accountQueryListMock.mockImplementationOnce(() => req3.promise);
    archiveId.value = '1933058779095904300';
    await settle();
    advanceSession();
    req3.resolve(
      okResponse([
        {
          id: '3003',
          archiveId: '1933058779095904300',
          version: 1,
          payee: '旧会话迟到户名',
          bankName: '旧会话银行',
        },
      ])
    );
    await settle();
    const afterSessionTable = all(root).find((el) => el.type === 'a-table');
    expect((afterSessionTable!.props.dataSource as PartnerAccountVO[])).toHaveLength(0);
  });

  it('供应商基本资料单选本档收款账户：严格校验前置门禁，双击与点击确定均仅带回 bankName 且不带账号不自动保存', async () => {
    const supplierId: Id = '1933058779095904257';
    const pickedNames: string[] = [];
    const pickedResults: { bankName: string }[] = [];
    const pickerRef = ref<any>(null);
    const archiveEditable = ref(true);
    const currentArchiveId = ref<Id | null>(supplierId);

    const Host = defineComponent({
      setup() {
        return () =>
          h(AccountList, {
            ref: pickerRef,
            mode: 'select',
            archiveType: 'supplier',
            archiveId: currentArchiveId.value,
            archiveEditable: archiveEditable.value,
            onSelectBankName: (name: string) => pickedNames.push(name),
            onSelect: (res: { bankName: string }) => pickedResults.push(res),
          });
      },
    });

    const app = renderer.createApp(Host);
    registerStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    // 1. 缺少供应商账户查询权 -> 拒绝打开、不发请求
    viewFields.add('partnerAccount.bankName');
    editFields.add('partnerSupplier.bankName1');
    expect(await pickerRef.value.showSelectModal()).toBe(false);
    expect(accountQueryListMock).not.toHaveBeenCalled();

    // 2. 缺少 partnerSupplier.bankName1 修改权 -> 拒绝打开
    grantedPermissions.add('partner:supplier:accountQuery');
    editFields.delete('partnerSupplier.bankName1');
    expect(await pickerRef.value.showSelectModal()).toBe(false);
    expect(accountQueryListMock).not.toHaveBeenCalled();

    // 3. 供应商未保存或基本资料不可编辑 -> 拒绝打开
    editFields.add('partnerSupplier.bankName1');
    archiveEditable.value = false;
    await settle();
    expect(await pickerRef.value.showSelectModal()).toBe(false);
    archiveEditable.value = true;
    currentArchiveId.value = null;
    await settle();
    expect(await pickerRef.value.showSelectModal()).toBe(false);
    expect(accountQueryListMock).not.toHaveBeenCalled();

    // 4. 全部条件齐备 -> 打开并按供应商固定路由拉取本档全部账户（含停用），点确定与双击各验证一次
    currentArchiveId.value = supplierId;
    await settle();
    accountQueryListMock.mockResolvedValue(
      okResponse<PartnerAccountVO[]>([
        {
          id: '4001',
          archiveId: supplierId,
          version: 1,
          payee: '示例供应商',
          bankName: '中国建设银行广州支行',
          bankAccount: '6227001122334455',
          accountType: PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value,
          status: PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value,
        },
      ])
    );

    expect(await pickerRef.value.showSelectModal()).toBe(true);
    await settle();
    expect(accountQueryListMock).toHaveBeenCalledWith('supplier', supplierId);

    // 方式一：双击账户行
    const rowEl = all(root).find((el) => el.type === 'tr');
    expect(rowEl).toBeDefined();
    rowEl!.props.onDblclick?.({ target: { closest: () => null }, detail: 2 });
    await settle();

    expect(pickedNames).toEqual(['中国建设银行广州支行']);
    expect(pickedResults).toEqual([{ bankName: '中国建设银行广州支行' }]);
    // 确认仅带回开户行名称对象，绝不含 bankAccount，且未触发任何保存接口
    expect(Object.keys(pickedResults[0])).toEqual(['bankName']);
    expect(accountUpdateMock).not.toHaveBeenCalled();
    expect(accountCreateMock).not.toHaveBeenCalled();

    // 方式二：再次打开（模拟点“更多”），单击选中后点击确定按钮
    expect(await pickerRef.value.showSelectModal()).toBe(true);
    await settle();
    const rowEl2 = all(root).find((el) => el.type === 'tr');
    rowEl2!.props.onClick?.({ target: { closest: () => null }, detail: 1 });
    await settle();
    const confirmBtn = all(root).find((el) => el.type === 'a-button' && el.props.type === 'primary');
    expect(confirmBtn).toBeDefined();
    confirmBtn!.props.onClick?.();
    await settle();

    expect(pickedNames).toEqual(['中国建设银行广州支行', '中国建设银行广州支行']);
    expect(accountUpdateMock).not.toHaveBeenCalled();
  });

  it('账户表单：新建缺必填权一次提示、新建默认停用与账号归一化、银行目录仅带回获准字段、只读项显示【无修改权限】', async () => {
    const factoryId: Id = '1933058779095904256';
    const formRef = ref<any>(null);
    const reloaded = vi.fn();

    const Host = defineComponent({
      setup() {
        return () =>
          h(AccountForm, {
            ref: formRef,
            archiveType: 'factory',
            archiveId: factoryId,
            archiveVersion: 5,
            extensionVersion: 3,
            onReloadList: reloaded,
          });
      },
    });

    const app = renderer.createApp(Host);
    registerStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    // 1. 缺必填修改权时阻止新建打开并一次性提示缺失字段
    grantedPermissions.add('partner:factory:accountCreate');
    viewFields.add('partnerAccount.payee');
    editFields.add('partnerAccount.payee');
    formRef.value.showModal(undefined);
    await settle();
    expect(formRef.value.open).toBe(false);
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('开户银行'));
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('银行账号'));
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('账户性质'));

    // 2. 授予必填与基础修改权（不含 accountEnable、不含 remark 修改权，但有 remark 查看权）
    grantAllAccountFields(true);
    editFields.delete('partnerAccount.remark');
    grantedPermissions.add('partner:factory:accountUpdate');
    grantedPermissions.add('partner:bank:query');
    grantAllBankFields(true);
    viewFields.delete('partnerBank.bankNumber');

    // 打开既有账户，验证敏感信息不能直接编辑
    const existingRow: PartnerAccountVO = {
      id: '5001',
      archiveId: factoryId,
      version: 2,
      payee: '原户名',
      bankId: '2001',
      bankName: '原开户行',
      bankCode: '00101',
      bankNumber: '000101',
      bankAccount: '62220001',
      accountType: PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value,
      status: PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value,
      taxpayerNumber: '91440300MA5',
      remark: '只读备注',
      externalSync: 0,
    };

    formRef.value.showModal(existingRow);
    await settle();
    expect(formRef.value.open).toBe(true);
    // 可查看不可修改字段 remark 下方显示红字【无修改权限】
    expect(all(root).some((el) => el.type === 'p' && el.props.class === 'field-readonly-tip')).toBe(true);

    // 已有账户封闭直接修改银行资料。银行目录选择仅用于新建。
    expect(all(root).find((el) => el.type === 'a-button' && content(el).includes('选择银行'))).toBeUndefined();
    formRef.value.showModal(undefined);
    await settle();
    const freshInputs = all(root).filter((el) => el.type === 'a-input');
    freshInputs.find((el) => el.props.placeholder === '请输入收款方名称（户名）')!.props['onUpdate:value']('新户名');
    freshInputs.find((el) => String(el.props.placeholder).includes('银行账号'))!.props['onUpdate:value']('000223');
    all(root).find((el) => el.type === 'enum-select')!.props.onChange?.(PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value);
    await settle();
    // 验证银行选择弹窗仅返回获准可见字段（保留前导零且省略无查看权的 bankNumber）
    bankQueryPageMock.mockResolvedValue(
      okResponse<PageResultModel<PartnerBankVO>>({
        list: [
          {
            id: '2002',
            version: 1,
            bankName: '招商银行深圳分行',
            bankCode: '00308',
            bankNumber: '000308001',
          },
        ],
        total: 1,
        pageNum: 1,
        pageSize: 10,
      })
    );

    const bankPickerEl = all(root).find((el) => el.type === 'a-button' && content(el).includes('选择银行'));
    expect(bankPickerEl).toBeDefined();
    bankPickerEl!.props.onClick?.();
    await settle();

    // 验证银行列表的表格列已按 partnerBank 字段查看权隐藏 bankNumber
    const bankTable = all(root).find((el) => el.type === 'a-table');
    expect(bankTable).toBeDefined();
    const bankCols = (bankTable!.props.columns as { dataIndex: string }[]).map((c) => c.dataIndex);
    expect(bankCols).toContain('bankName');
    expect(bankCols).toContain('bankCode');
    expect(bankCols).not.toContain('bankNumber');

    // 双击银行目录行带回获准值（bankId=2002, bankName, bankCode='00308'）
    const bankRow = all(root).find((el) => el.type === 'tr');
    bankRow!.props.onDblclick?.({ target: { closest: () => null }, detail: 2 });
    await settle();

    // 提交新建并验证目录与权限裁剪（包含 bankId/bankName/bankCode）
    accountCreateMock.mockResolvedValue(okResponse(undefined));
    const saveBtn = all(root).find((el) => el.type === 'a-button' && el.props.type === 'primary');
    expect(saveBtn).toBeDefined();
    saveBtn!.props.onClick?.();
    await settle();

    expect(accountUpdateMock).not.toHaveBeenCalled();
    expect(accountCreateMock).toHaveBeenCalledTimes(1);
    const [calledType, calledPayload] = accountCreateMock.mock.calls[0];
    expect(calledType).toBe('factory');
    expect(calledPayload.archiveId).toBe(factoryId);
    expect(calledPayload.version).toBe(5);
    expect(calledPayload.extensionVersion).toBe(3);
    expect(calledPayload.rows).toHaveLength(1);
    expect(calledPayload.rows[0]).toMatchObject({
      payee: '新户名',
      bankAccount: '000223',
      bankId: '2002',
      bankName: '招商银行深圳分行',
      bankCode: '00308',
    });
    expect(calledPayload.rows[0]).not.toHaveProperty('bankNumber');
    expect(calledPayload.rows[0]).not.toHaveProperty('remark');
    expect(reloaded).toHaveBeenCalledWith(undefined);
    expect(formRef.value.open).toBe(true);
    expect(all(root).some((el) => String(el.props.message ?? '').includes('账户已保存'))).toBe(true);
    expect(all(root).some((el) => String(el.props.value ?? '').includes('000223'))).toBe(false);
    expect(all(root).some((el) => el.type === 'a-button' && content(el) === '保存')).toBe(false);
  });

  it('无查看权列无法恢复，外部同步和本地账户都按删除权及停用状态办理，启停须复核', async () => {
    const factoryId: Id = '1933058779095904256';
    grantedPermissions.add('partner:factory:accountQuery');
    grantedPermissions.add('partner:factory:accountCreate');
    grantedPermissions.add('partner:factory:accountDelete');
    grantedPermissions.add('partner:factory:accountEnable');
    grantedPermissions.add('partner:factory:accountDisable');
    grantAllAccountFields(true);
    // 撤销 bankAccount 查看权以测试 TableOperator 恢复拦截
    viewFields.delete('partnerAccount.bankAccount');

    accountQueryListMock.mockResolvedValue(
      okResponse<PartnerAccountVO[]>([
        {
          id: '6001',
          archiveId: factoryId,
          version: 1,
          payee: '本地停用账户',
          bankName: '中国银行',
          accountType: PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value,
          status: PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value,
          externalSync: 0,
        },
        {
          id: '6002',
          archiveId: factoryId,
          version: 2,
          payee: '外部同步账户',
          bankName: '农业银行',
          accountType: PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value,
          status: PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value,
          externalSync: 1,
        },
        {
          id: '6003', archiveId: factoryId, version: 1, payee: '启用的同步户',
          externalSync: 1, status: PARTNER_ACCOUNT_STATUS_ENUM.ENABLED.value,
        },
      ])
    );

    const app = renderer.createApp(AccountList, {
      archiveType: 'factory',
      archiveId: factoryId,
      archiveVersion: 7,
      extensionVersion: 2,
    });
    registerStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    // 模拟个人列设置 TableOperator 回传包含无查看权 bankAccount 的列配置
    const operatorNode = all(root).find((el) => el.type === 'table-operator');
    expect(operatorNode).toBeDefined();
    expect(operatorNode!.props.tableId).toBe(30016);
    operatorNode!.props.onEmitColumns([
      { title: '收款方名称', dataIndex: 'payee', width: 170 },
      { title: '银行账号', dataIndex: 'bankAccount', width: 190 },
    ]);
    await settle();

    const tableNode = all(root).find((el) => el.type === 'a-table');
    const colKeys = (tableNode!.props.columns as { dataIndex: string }[]).map((c) => c.dataIndex);
    expect(colKeys).toEqual(['payee']);

    // 选中已停用的外部同步账户。不允许直接启用，删除需要原操作权和版本。
    const rowsEl = all(root).filter((el) => el.type === 'tr');
    expect(rowsEl).toHaveLength(3);
    rowsEl[1].props.onClick?.({ target: { closest: () => null }, detail: 1 });
    await settle();

    const enableBtnExternal = all(root).find((el) => el.type === 'a-button' && content(el).includes('启用'));
    const deleteBtnExternal = all(root).find((el) => el.type === 'a-button' && content(el).includes('删除'));
    expect(enableBtnExternal).toBeUndefined();
    expect(deleteBtnExternal!.props.disabled).toBe(false);
    await deleteBtnExternal!.props.onClick();
    await settle();
    expect(accountDeleteMock).toHaveBeenCalledWith('factory', {
      archiveId: factoryId, version: 7, extensionVersion: 2, rows: [{ id: '6002', version: 2 }],
    });

    // 启用和停用混选不能删除。确认期间撤权必须阻止实际请求。
    tableNode!.props.rowSelection.onChange(['6002', '6003']);
    await settle();
    expect(deleteBtnExternal!.props.disabled).toBe(true);
    tableNode!.props.rowSelection.onChange(['6001', '6002']);
    await settle();
    expect(deleteBtnExternal!.props.disabled).toBe(false);
    modalConfirmMock.mockImplementationOnce(({ onOk }) => {
      grantedPermissions.delete('partner:factory:accountDelete');
      onOk?.();
    });
    await deleteBtnExternal!.props.onClick();
    await settle();
    expect(accountDeleteMock).toHaveBeenCalledTimes(1);
    expect(all(root).some((el) => el.type === 'a-button' && content(el).includes('删除'))).toBe(false);

    // 本地账户也不允许直接启用，必须经财务复核。
    rowsEl[0].props.onClick?.({ target: { closest: () => null }, detail: 1 });
    await settle();
    expect(all(root).some((el) => el.type === 'a-button' && content(el).includes('启用'))).toBe(false);
    expect(accountChangeStatusMock).not.toHaveBeenCalled();
  });

  it.each([0, 1, undefined])('双击来源标志为 %s 的账户时仅直接保存获授权的备注差异', async (externalSync) => {
    const archiveId = '0612';
    grantedPermissions.add('partner:supplier:accountQuery');
    grantedPermissions.add('partner:supplier:accountUpdate');
    grantAllAccountFields();
    if (externalSync === undefined) viewFields.delete('partnerAccount.externalSync');
    const source = {
      id: '0723', archiveId, version: 3, payee: '演示户', bankAccount: '****1234', status: 0, externalSync,
      sourceTenantId: 'T1', sourceId: 'X2', remark: '原备注',
    };
    accountQueryListMock.mockResolvedValue(okResponse([source]));
    const root = node('root');
    const app = renderer.createApp(AccountList, { archiveType: 'supplier', archiveId, archiveVersion: 4, extensionVersion: 2 });
    registerStubs(app);
    app.mount(root);
    unmount = () => app.unmount();
    await settle();
    all(root).find((el) => el.type === 'tr')!.props.onDblclick({ target: { closest: () => null }, detail: 2 });
    await settle();

    const remark = all(root).find((el) => el.type === 'a-textarea')!;
    const account = all(root).find((el) => el.type === 'a-input' && el.props.value === '****1234')!;
    expect(remark.props.disabled).toBe(false);
    expect(account.props.disabled).toBe(true);
    expect(content(root)).not.toMatch(/无修改权限|查看账号原文|变更与历史/);
    const save = () => all(root).find((el) => el.type === 'a-button' && content(el) === '保存');
    await save()!.props.onClick();
    expect(accountUpdateMock).not.toHaveBeenCalled();
    remark.props['onUpdate:value'](' 新备注 ');
    await settle();
    editFields.delete('partnerAccount.remark');
    await settle();
    expect(remark.props.disabled).toBe(true);
    expect(save()).toBeUndefined();
    expect(content(root)).toContain('【无修改权限】');
    editFields.add('partnerAccount.remark');
    grantedPermissions.delete('partner:supplier:accountUpdate');
    await settle();
    expect(save()).toBeUndefined();
    grantedPermissions.add('partner:supplier:accountUpdate');
    await settle();
    await save()!.props.onClick();
    expect(accountUpdateMock).toHaveBeenCalledWith('supplier', {
      archiveId, version: 4, extensionVersion: 2, rows: [{ id: source.id, version: 3, remark: '新备注' }],
    });
    expect(accountUpdateMock).toHaveBeenCalledTimes(1);
  });

  it('从外部账户详情进入变更与历史，按详情定位，不使用其他勾选行，也不直接更新账户', async () => {
    const archiveId = '033';
    grantedPermissions.add('partner:factory:accountQuery');
    grantedPermissions.add('partner:accountChange:query');
    viewFields.add('partnerAccountChange.accountId');
    grantAllAccountFields(false);
    const external = { id: '042', archiveId, version: 2, externalSync: 1, payee: '同步户' };
    accountQueryListMock.mockResolvedValue(okResponse([{ id: '51', archiveId, version: 0, payee: '其他户' }, external]));
    const root = node('root');
    const app = renderer.createApp(AccountList, { archiveType: 'factory', archiveId, archiveVersion: 1, extensionVersion: 2 });
    registerStubs(app);
    app.mount(root);
    unmount = () => app.unmount();
    await settle();
    all(root).find((el) => el.type === 'a-table')!.props.rowSelection.onChange(['51']);
    all(root).filter((el) => el.type === 'tr')[1].props.onDblclick({ target: { closest: () => null }, detail: 2 });
    await settle();
    const detail = all(root).find((el) => el.type === 'record-panel' && el.props.title === '收款账户详情')!;
    const review = all(detail).find((el) => el.type === 'a-button' && content(el) === '变更与历史')!;
    expect(content(detail)).not.toContain('保存');
    review.props.onClick();
    await settle();
    await vi.dynamicImportSettled();
    const target = all(root).find((el) => el.type === 'payment-list')!;
    expect(target.props['source-account']).toEqual(external);
    expect(target.props.resource).toBe('partnerAccountChange');
    expect(target.props.supplier).toBe(false);
    expect(accountUpdateMock).not.toHaveBeenCalled();
  });

  it('新建收款账户默认停用（无启用权仍可提交）且自动去除账号中的空白与连字符', async () => {
    const supplierId: Id = '1933058779095904257';
    grantedPermissions.add('partner:supplier:accountCreate');
    grantedPermissions.add('partner:supplier:accountQuery');
    grantedPermissions.add('partner:supplier:accountUpdate');
    // 不授 accountEnable 权，验证新户默认停用不要求启用权
    grantAllAccountFields(true);
    editFields.delete('partnerAccount.status');

    const formRef = ref<any>(null);
    const reloaded = vi.fn();
    const Host = defineComponent({
      setup() {
        return () =>
          h(AccountForm, {
            ref: formRef,
            archiveType: 'supplier',
            archiveId: supplierId,
            archiveVersion: 4,
            extensionVersion: 6,
            onReloadList: reloaded,
          });
      },
    });

    const app = renderer.createApp(Host);
    registerStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    formRef.value.showModal(undefined);
    await settle();
    expect(formRef.value.open).toBe(true);

    // 通过表单输入框 v-model 事件填入必填字段及带空格与连字符的账号
    const inputs = all(root).filter((el) => el.type === 'a-input');
    const payeeInput = inputs.find((el) => el.props.placeholder === '请输入收款方名称（户名）');
    const bankInput = inputs.find((el) => el.props.placeholder === '请输入开户银行或从银行目录选择');
    const accInput = inputs.find((el) => String(el.props.placeholder).includes('银行账号'));
    expect(payeeInput).toBeDefined();
    expect(bankInput).toBeDefined();
    expect(accInput).toBeDefined();

    payeeInput!.props['onUpdate:value']('  新供应商户名  ');
    bankInput!.props['onUpdate:value']('  中国工商银行  ');
    accInput!.props['onUpdate:value'](' 6222 - 0210  0001-9988 ');

    // 账户性质 EnumSelect 选中私账（1）
    const selects = all(root).filter((el) => el.type === 'enum-select');
    expect(selects.length).toBeGreaterThan(0);
    selects[0].props.onChange?.(PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.value);
    await settle();

    const saved = { id: '9007199254740993', archiveId: supplierId, version: 11, status: 0, bankAccount: '****9988', payee: '新供应商户名' };
    accountCreateMock.mockResolvedValue(okResponse([saved.id]));
    accountQueryListMock.mockResolvedValueOnce(okResponse([{ ...saved, id: '111', payee: '其他账户' }, saved]));
    const saveBtn = all(root).find((el) => el.type === 'a-button' && el.props.type === 'primary');
    saveBtn!.props.onClick?.();
    await settle();

    expect(accountCreateMock).toHaveBeenCalledWith('supplier', {
      archiveId: supplierId,
      version: 4,
      extensionVersion: 6,
      rows: [
        {
          payee: '新供应商户名',
          bankName: '中国工商银行',
          bankAccount: '6222021000019988',
          accountType: PARTNER_ACCOUNT_TYPE_ENUM.PRIVATE.value,
        },
      ],
    });
    expect(reloaded).toHaveBeenCalledWith(saved.id, expect.any(Array));
    expect(formRef.value.open).toBe(true);
    expect(formRef.value.dirty).toBe(false);
    expect(all(root).find((el) => el.type === 'a-input' && el.props.value === '****9988')?.props.disabled).toBe(true);
    expect(all(root).some((el) => String(el.props.value ?? '').includes('622202'))).toBe(false);
    const remark = all(root).find((el) => el.type === 'a-textarea')!;
    remark.props['onUpdate:value']('二次保存');
    await settle();
    accountUpdateMock.mockResolvedValueOnce(okResponse(undefined));
    accountQueryListMock.mockResolvedValueOnce(okResponse([{ ...saved, version: 16, remark: '二次保存' }]));
    await all(root).find((el) => el.type === 'a-button' && content(el) === '保存')!.props.onClick();
    await settle();
    expect(accountCreateMock).toHaveBeenCalledTimes(1);
    expect(accountUpdateMock).toHaveBeenCalledWith('supplier', {
      archiveId: supplierId, version: 4, extensionVersion: 6, rows: [{ id: saved.id, version: 11, remark: '二次保存' }],
    });
    expect(formRef.value.open).toBe(true);
    expect(formRef.value.dirty).toBe(false);
  });

  it('extensionVersion 缺失时阻止增、改、删、启停提交并提示刷新核对', async () => {
    const factoryId: Id = '1933058779095904256';
    grantedPermissions.add('partner:factory:accountQuery');
    grantedPermissions.add('partner:factory:accountCreate');
    grantedPermissions.add('partner:factory:accountUpdate');
    grantedPermissions.add('partner:factory:accountDelete');
    grantedPermissions.add('partner:factory:accountEnable');
    grantAllAccountFields(true);

    accountQueryListMock.mockResolvedValue(
      okResponse<PartnerAccountVO[]>([
        {
          id: '7001',
          archiveId: factoryId,
          version: 1,
          payee: '本地账户',
          bankName: '中国银行',
          bankAccount: '62220001',
          accountType: PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value,
          status: PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value,
          externalSync: 0,
        },
      ])
    );

    // 1. 列表删除与启停缺少 extensionVersion 时拦截提交并提示刷新
    const listApp = renderer.createApp(AccountList, {
      archiveType: 'factory',
      archiveId: factoryId,
      archiveVersion: 3,
      extensionVersion: undefined,
    });
    registerStubs(listApp);
    const listRoot = node('root');
    listApp.mount(listRoot);
    await settle();

    const rowEl = all(listRoot).find((el) => el.type === 'tr');
    rowEl!.props.onClick?.({ target: { closest: () => null }, detail: 1 });
    await settle();

    const enableBtn = all(listRoot).find((el) => el.type === 'a-button' && content(el).includes('启用'));
    const deleteBtn = all(listRoot).find((el) => el.type === 'a-button' && content(el).includes('删除'));
    expect(enableBtn).toBeUndefined();
    deleteBtn!.props.onClick?.();
    await settle();

    expect(accountChangeStatusMock).not.toHaveBeenCalled();
    expect(accountDeleteMock).not.toHaveBeenCalled();
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('刷新'));
    listApp.unmount();

    // 2. 表单新建与编辑缺少 extensionVersion 时拦截提交并提示刷新
    messageWarningMock.mockClear();
    const formRef = ref<any>(null);
    const FormHost = defineComponent({
      setup() {
        return () =>
          h(AccountForm, {
            ref: formRef,
            archiveType: 'factory',
            archiveId: factoryId,
            archiveVersion: 3,
            extensionVersion: undefined,
          });
      },
    });
    const formApp = renderer.createApp(FormHost);
    registerStubs(formApp);
    const formRoot = node('root');
    formApp.mount(formRoot);
    unmount = () => formApp.unmount();
    await settle();

    formRef.value.showModal(undefined);
    await settle();
    const saveBtn = all(formRoot).find((el) => el.type === 'a-button' && el.props.type === 'primary');
    saveBtn!.props.onClick?.();
    await settle();

    expect(accountCreateMock).not.toHaveBeenCalled();
    expect(accountUpdateMock).not.toHaveBeenCalled();
    expect(messageWarningMock).toHaveBeenCalledWith(expect.stringContaining('刷新'));
  });

  it('账户表单新建账号必填，既有账户敏感资料只读 且拦截空值/空白账号，只读与外部户不误标红星', async () => {
    const factoryId: Id = '1933058779095904256';
    grantedPermissions.add('partner:factory:accountCreate');
    grantedPermissions.add('partner:factory:accountUpdate');
    grantedPermissions.add('partner:factory:accountEnable');
    grantAllAccountFields(true);

    const formRef = ref<any>(null);
    const readonlyProp = ref(false);
    const Host = defineComponent({
      setup() {
        return () =>
          h(AccountForm, {
            ref: formRef,
            archiveType: 'factory',
            archiveId: factoryId,
            archiveVersion: 5,
            extensionVersion: 3,
            readonly: readonlyProp.value,
          });
      },
    });

    const app = renderer.createApp(Host);
    registerStubs(app);
    const root = node('root');
    app.mount(root);
    unmount = () => app.unmount();
    await settle();

    const getRules = (fieldName: string) => {
      const item = all(root).find((el) => el.type === 'a-form-item' && el.props.name === fieldName);
      return (item?.props.rules ?? []) as Array<{ required?: boolean; message?: string; validator?: (_rule: unknown, value: string) => Promise<void> }>;
    };

    // 1. 新建可写态：银行账号与其他 3 项必填均含 required: true；状态允许默认停用不含 required
    formRef.value.showModal(undefined);
    await settle();

    for (const fieldName of ['payee', 'accountType', 'bankName', 'bankAccount']) {
      expect(getRules(fieldName).some((r) => r.required === true)).toBe(true);
    }
    expect(getRules('status')).toEqual([]);

    // 校验 bankAccount 自定义 validator 拦截空值、纯空白、纯连字符与超长，放行合法带格式账号
    const bankAccountRule = getRules('bankAccount')[0];
    expect(typeof bankAccountRule?.validator).toBe('function');
    await expect(bankAccountRule.validator!({}, '')).rejects.toThrow('请输入有效的银行账号');
    await expect(bankAccountRule.validator!({}, '   ---  ')).rejects.toThrow('请输入有效的银行账号');
    await expect(bankAccountRule.validator!({}, '6'.repeat(101))).rejects.toThrow('100');
    await expect(bankAccountRule.validator!({}, ' 6222 - 0001 ')).resolves.toBeUndefined();

    // 2. 既有账户仅走变更申请，账号和状态不参与直接保存。
    const localRow: PartnerAccountVO = {
      id: '8001',
      archiveId: factoryId,
      version: 1,
      payee: '顺德制衣厂',
      bankName: '中国银行',
      bankAccount: '62220001',
      accountType: PARTNER_ACCOUNT_TYPE_ENUM.PUBLIC.value,
      status: PARTNER_ACCOUNT_STATUS_ENUM.DISABLED.value,
      externalSync: 0,
    };
    formRef.value.showModal(localRow);
    await settle();

    expect(getRules('bankAccount')).toEqual([]);
    expect(getRules('status')).toEqual([]);

    // 3. 外部同步账户同样走复核，敏感字段不参与直接保存。
    formRef.value.showModal({ ...localRow, id: '8002', externalSync: 1 });
    await settle();
    expect(getRules('bankAccount')).toEqual([]);
    expect(getRules('status')).toEqual([]);

    // 4. readonly 模式：本地户同样不标红星
    readonlyProp.value = true;
    formRef.value.showModal(localRow);
    await settle();
    expect(getRules('bankAccount')).toEqual([]);
    expect(getRules('status')).toEqual([]);
  });
});
