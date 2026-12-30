/*
 * 排产档案-生产节点前端列表、表单、53 种来源规则、来源切换与共享多选选择器单元测试
 *
 * @author lzl
 * @since 2026-12-28
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as VueRuntime from 'vue';
import { defineComponent, h, ref, ssrContextKey } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { all, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { ApsNodeVO } from '/@/api/business/aps/node/node-model';
import {
  APS_NODE_SOURCE_TYPE_OPTIONS,
  getApsNodeSourceRule,
  getSourceSwitchClearableFields,
} from '/@/constants/business/aps/node/node-const';
import { MATERIAL_KIND } from '/@/constants/support/dict-const';
import ApsNodeForm from '../form.vue';
import ApsNodeList from '../list.vue';
import PartnerReferenceSelect from '/@/components/business/partner/reference-select.vue';
import CategoryTreeSelect from '/@/components/business/product/category-tree-select/index.vue';

const {
  nodeApiMock,
  factoryApiMock,
  supplierApiMock,
  materialCategoryApiMock,
  messageWarningMock,
  messageSuccessMock,
  messageInfoMock,
  modalConfirmMock,
  inlineMock,
  permState,
  dictState,
  formValidateMock,
} = vi.hoisted(() => {
  if (typeof globalThis.localStorage === 'undefined') {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, val: string) => store.set(key, String(val)),
        removeItem: (key: string) => store.delete(key),
        clear: () => store.clear(),
      },
    });
  }
  return {
    nodeApiMock: {
      queryPage: vi.fn(),
      queryDetail: vi.fn(),
      queryOptions: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      moveOrder: vi.fn(),
      exportExcel: vi.fn(),
    },
    factoryApiMock: { queryPage: vi.fn() },
    supplierApiMock: { queryPage: vi.fn() },
    materialCategoryApiMock: { queryList: vi.fn() },
    messageWarningMock: vi.fn(),
    messageSuccessMock: vi.fn(),
    messageInfoMock: vi.fn(),
    modalConfirmMock: vi.fn(),
    inlineMock: {
      ready: true,
      dirty: false,
      writable: true,
      revision: 3 as number | undefined,
      patch: {} as Record<string, string[]>,
      load: vi.fn().mockResolvedValue(undefined),
      validate: vi.fn().mockReturnValue(true),
      saveOnly: vi.fn().mockResolvedValue(undefined),
    },
    permState: {
      administratorFlag: false,
      permissionsReady: true,
      permissions: new Set<string>(),
      hiddenFields: new Set<string>(),
      readonlyFields: new Set<string>(),
    },
    dictState: {
      dataByCode: new Map<string, Array<{ id: string; dataValue: string; dataLabel: string }>>(),
    },
    formValidateMock: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: { id: '30801' } }),
  useRouter: () => ({ resolve: (to: { path: string }) => ({ href: to.path }) }),
}));

vi.mock('/@/lib/axios', async () => {
  const api = await (await import('/@/test-utils/empty-page-fields')).emptyPageFields();
  return { ...api };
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
    Modal: { confirm: modalConfirmMock },
  };
});

vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    get permissionsReady() {
      return permState.permissionsReady;
    },
    get administratorFlag() {
      return permState.administratorFlag;
    },
    hasPermission: (code: string) => permState.administratorFlag || permState.permissions.has(code),
    canViewField: (resource: string, field: string) => {
      if (!permState.permissionsReady) return false;
      if (permState.administratorFlag) return true;
      return !permState.hiddenFields.has(`${resource}.${field}`);
    },
    canEditField: (resource: string, field: string) => {
      if (!permState.permissionsReady) return false;
      if (permState.administratorFlag) return true;
      const key = `${resource}.${field}`;
      return !permState.hiddenFields.has(key) && !permState.readonlyFields.has(key);
    },
  }),
}));

vi.mock('/@/store/modules/system/dict', () => ({
  useDictStore: () => ({
    getDictData: (code: string) => dictState.dataByCode.get(code) ?? [],
  }),
}));

vi.mock('/@/api/business/aps/node/node-api', () => ({ apsNodeApi: nodeApiMock }));
vi.mock('/@/api/business/partner/factory/factory-api', () => ({ factoryApi: factoryApiMock }));
vi.mock('/@/api/business/partner/supplier/supplier-api', () => ({ supplierApi: supplierApiMock }));
vi.mock('/@/api/business/material/category/category-api', () => ({ materialCategoryApi: materialCategoryApiMock }));

const inlineReadyRef = ref(true);
const inlineDirtyRef = ref(false);
const inlineWritableRef = ref(true);
const inlineSchemaRef = ref<{ revision?: number } | undefined>({ revision: 3 });

vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: { schema: inlineSchemaRef },
    ready: inlineReadyRef,
    dirty: inlineDirtyRef,
    writable: inlineWritableRef,
    load: inlineMock.load,
    validate: inlineMock.validate,
    attach: <T extends Record<string, unknown>>(payload: T) =>
      inlineDirtyRef.value ? { ...payload, extensions: { ...inlineMock.patch } } : payload,
    saveOnly: inlineMock.saveOnly,
  }),
}));

vi.mock('/@/components/business/design/inline-fields.vue', () => ({
  default: defineComponent({ setup: () => () => h('inline-fields') }),
}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({
  default: defineComponent({ setup: () => () => h('quick-filter') }),
}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({
  __esModule: true,
  default: defineComponent({
    setup(_props, { expose }) {
      expose({ detail: (_id: string, open: () => unknown) => open() });
      return () => h('company-tools');
    },
  }),
}));
vi.mock('/@/components/business/archive-summary.vue', () => ({
  default: defineComponent({ props: ['fields'], setup: () => () => h('archive-summary') }),
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({
  default: defineComponent({ props: ['modelValue', 'tableId', 'refresh'], setup: () => () => h('table-operator') }),
}));
vi.mock('/@/components/support/dict-select/index.vue', () => ({
  default: defineComponent({
    props: ['dictCode', 'value', 'hiddenOption', 'disabled'],
    emits: ['update:value'],
    setup: (props) => () => h('dict-select', props),
  }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({
  default: defineComponent({
    props: ['type', 'params', 'value', 'multiple', 'disabled', 'historicalLabels'],
    emits: ['update:value'],
    setup: (props) => () => h('common-select', props),
  }),
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({
  default: defineComponent({
    props: ['value', 'options', 'disabled'],
    emits: ['update:value', 'change'],
    setup: (props) => () => h('enum-select', props),
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    name: 'RecordPanel',
    props: ['open', 'title', 'saveChanges', 'dirty', 'busy'],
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
          ? h('record-panel', { title: props.title }, [
              slots.default?.(),
              slots.footer?.({ close: () => emit('close') }),
            ])
          : null;
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    name: 'RecordTable',
    props: ['columns', 'dataSource', 'loading', 'query'],
    setup(props, { slots }) {
      return () =>
        h(
          'record-table',
          {},
          (props.dataSource ?? []).map((record: Record<string, unknown>) =>
            h(
              'row',
              { id: String(record.id) },
              (props.columns ?? []).map((column: { dataIndex: string }) =>
                h(
                  'cell',
                  { field: column.dataIndex },
                  slots.bodyCell ? slots.bodyCell({ column, record }) : String(record[column.dataIndex] ?? '')
                )
              )
            )
          )
        );
    },
  }),
}));

const ANT_STUBS: Record<string, ReturnType<typeof defineComponent>> = {
  'a-form': defineComponent({
    props: ['model', 'disabled'],
    emits: ['finish'],
    setup(_props, { slots, expose }) {
      expose({ validate: formValidateMock });
      return () => h('a-form', {}, slots.default?.());
    },
  }),
  'a-form-item': container('a-form-item'),
  'a-row': container('a-row'),
  'a-col': container('a-col'),
  'a-card': container('a-card'),
  'a-space': container('a-space'),
  'a-spin': container('a-spin'),
  'a-alert': defineComponent({ props: ['message', 'type'], setup: (p) => () => h('a-alert', p, p.message) }),
  'a-result': defineComponent({ props: ['status', 'title'], setup: (p) => () => h('a-result', p, p.title) }),
  'a-button': defineComponent({
    props: ['disabled', 'loading', 'type'],
    emits: ['click'],
    setup: (p, { slots, emit }) => () =>
      h('a-button', { disabled: p.disabled, onClick: () => emit('click') }, slots.default?.()),
  }),
  'a-input': defineComponent({ props: ['value', 'disabled'], setup: (p) => () => h('a-input', p) }),
  'a-input-number': defineComponent({ props: ['value', 'disabled', 'stringMode'], setup: (p) => () => h('a-input-number', p) }),
  'a-textarea': defineComponent({ props: ['value', 'disabled'], setup: (p) => () => h('a-textarea', p) }),
  'a-switch': defineComponent({ props: ['checked', 'disabled'], setup: (p) => () => h('a-switch', p) }),
  'a-tag': defineComponent({ props: ['color'], setup: (p, { slots }) => () => h('a-tag', p, slots.default?.()) }),
  'a-pagination': defineComponent({ props: ['total', 'current', 'pageSize'], setup: (p) => () => h('a-pagination', p) }),
  'a-select': defineComponent({
    props: ['value', 'options', 'mode', 'disabled', 'placeholder'],
    emits: ['change', 'dropdownVisibleChange', 'search'],
    setup: (p, { emit }) => () => h('a-select', { ...p, onChange: (v: unknown) => emit('change', v), onOpen: () => emit('dropdownVisibleChange', true) }),
  }),
  'a-tree-select': defineComponent({
    props: ['value', 'treeData', 'multiple', 'disabled', 'placeholder'],
    emits: ['change'],
    setup: (p, { emit }) => () => h('a-tree-select', { ...p, onChange: (v: unknown) => emit('change', v) }),
  }),
  'a-tree': container('a-tree'),
  'a-empty': container('a-empty'),
};

const testDir = dirname(fileURLToPath(import.meta.url));

function ensureClientRender(component: Record<string, unknown>, relativeVuePath: string) {
  if (!component.render && component.ssrRender) {
    const filename = resolve(testDir, relativeVuePath);
    const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
    const { bindings } = compileScript(descriptor, { id: relativeVuePath });
    const compiled = compileTemplate({
      source: descriptor.template!.content,
      filename,
      id: relativeVuePath,
      ssr: false,
      compilerOptions: { mode: 'function', bindingMetadata: bindings, expressionPlugins: ['typescript'] },
    });
    const jsCode = ts.transpileModule(compiled.code, {
      compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.None },
    }).outputText;
    component.render = new Function('Vue', jsCode)(VueRuntime);
  }
  return component;
}

ensureClientRender(ApsNodeList as unknown as Record<string, unknown>, '../list.vue');
ensureClientRender(ApsNodeForm as unknown as Record<string, unknown>, '../form.vue');
ensureClientRender(PartnerReferenceSelect as unknown as Record<string, unknown>, '../../../../../components/business/partner/reference-select.vue');
ensureClientRender(CategoryTreeSelect as unknown as Record<string, unknown>, '../../../../../components/business/product/category-tree-select/index.vue');

const activeUnmounts: Array<() => void> = [];

function mountNode<T = Record<string, unknown>>(
  comp: Parameters<typeof renderer.createApp>[0],
  props: Record<string, unknown> = {}
): { root: TestNode; vm: T } {
  const root = node('root');
  const app = renderer.createApp(comp, props);
  app.provide(ssrContextKey, { modules: new Set() });
  for (const [name, stub] of Object.entries(ANT_STUBS)) {
    app.component(name, stub);
  }
  const vm = app.mount(root) as unknown as T;
  activeUnmounts.push(() => app.unmount());
  return { root, vm };
}

function sampleNode(overrides: Partial<ApsNodeVO> = {}): ApsNodeVO {
  return {
    id: '900719925474099301',
    version: 2,
    name: '车缝上线',
    shortName: '上线',
    externalId: -5,
    nodeType: 1,
    orderType: 0,
    sortOrder: 1,
    sourceType: 3,
    dateType: 2,
    dateSource: 1,
    processGroupType: 2,
    processGroupId: '2933058779095903001',
    processGroupName: '车缝组',
    externalProcessId: '3933058779095901001',
    externalProcessName: '外发绣花',
    processId: '2933058779095904001',
    processCode: 'PO001',
    processName: '平车车缝',
    processMatchType: 0,
    onlineFlag: 0,
    reachRate: '100.00',
    fullCapacityRate: '0.0000',
    previousDayRate: '12.5000',
    finishPercentType: 0,
    manualFinishFlag: 0,
    orderClosedFlag: 0,
    mergeFlag: 0,
    byFinishQtyFlag: 0,
    preciseTimeFlag: 0,
    ...overrides,
  };
}

describe('排产档案-生产节点前端与共享多选选择器单元测试', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    advanceSession();
    permState.administratorFlag = false;
    permState.permissionsReady = true;
    permState.permissions = new Set();
    permState.hiddenFields = new Set();
    permState.readonlyFields = new Set();
    dictState.dataByCode.clear();
    inlineMock.ready = true;
    inlineMock.dirty = false;
    inlineMock.writable = true;
    inlineMock.revision = 3;
    inlineMock.patch = {};
    inlineReadyRef.value = true;
    inlineDirtyRef.value = false;
    inlineWritableRef.value = true;
    inlineSchemaRef.value = { revision: 3 };
    inlineMock.validate.mockReturnValue(true);
    formValidateMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    while (activeUnmounts.length) activeUnmounts.pop()?.();
    unbindTabSession();
  });

  it('53 种数据来源规则元数据与来源切换待清除清单严格对齐后端', () => {
    expect(APS_NODE_SOURCE_TYPE_OPTIONS).toHaveLength(53);

    const r23 = getApsNodeSourceRule(23);
    expect(r23.supportsDetailDateType).toBe(true);
    expect(r23.allowedDateSources).toEqual([1, 2, 3, 4, 5, 6, 11, 12]);
    expect(getApsNodeSourceRule(46).allowedDateSources).toEqual([1, 6, 11]);
    expect(getApsNodeSourceRule(25).allowedDateSources).toEqual([1, 2, 3, 4, 5, 6]);
    expect(getApsNodeSourceRule(20).allowedDateSources).toEqual([7, 8]);
    expect(getApsNodeSourceRule(15).allowedDateSources).toEqual([1, 6, 9]);
    expect(getApsNodeSourceRule(38).allowedDateSources).toEqual([1, 6, 10]);

    expect(getApsNodeSourceRule(3).externalProcessMode).toBe('SINGLE_HANDOVER_2_4');
    expect(getApsNodeSourceRule(4).externalProcessMode).toBe('SINGLE_HANDOVER_2_4');
    expect(getApsNodeSourceRule(6).externalProcessMode).toBe('SINGLE_FABRIC_6');
    expect(getApsNodeSourceRule(18).externalProcessMode).toBe('SINGLE_FABRIC_6');
    expect(getApsNodeSourceRule(40).externalProcessMode).toBe('MULTI_ANY');
    expect(getApsNodeSourceRule(40).supportsQtySource).toBe(true);
    expect(getApsNodeSourceRule(36).materialCategoryMode).toBe('FABRIC');
    expect(getApsNodeSourceRule(14).materialCategoryMode).toBe('ACCESSORY');
    expect(getApsNodeSourceRule(19).reportNodeMode).toBe('ORDER_REPORT');
    expect(getApsNodeSourceRule(20).reportNodeMode).toBe('SAMPLE_REPORT');
    expect(getApsNodeSourceRule(5).supportsActualRateType).toBe(true);

    // 来源 3 -> 4 保留同口径 externalProcessId，清除 3 专属字段
    const clear3to4 = getSourceSwitchClearableFields(3, 4, {
      processGroupType: 2,
      processGroupId: '101',
      processId: '201',
      processMatchType: 0,
      externalProcessId: '301',
      onlineFlag: 1,
    });
    expect(clear3to4.map((item) => item.field)).toEqual([
      'processGroupType',
      'processGroupId',
      'onlineFlag',
      'processId',
      'processMatchType',
    ]);

    expect(getSourceSwitchClearableFields(36, 14, { materialCategoryIds: ['501'] }).map((i) => i.field)).toEqual([
      'materialCategoryIds',
    ]);
    expect(getSourceSwitchClearableFields(19, 20, { reportNodeCode: '001' }).map((i) => i.field)).toEqual([
      'reportNodeCode',
    ]);
  });

  it('节点按勾选项调序和打开，双击按实际行，撤权后旧删除确认失效', async () => {
    permState.permissions = new Set(['aps:node:query', 'aps:node:sort', 'aps:node:delete']);
    const first = sampleNode({ name: '首检' });
    const second = sampleNode({ name: '复检', id: '900719925474099302', version: 8 });
    const third = sampleNode({ name: '终检', id: '900719925474099303', version: 9 });
    const rows = [first, second, third];
    nodeApiMock.queryPage.mockResolvedValue({ data: { list: rows, total: 3 } });
    nodeApiMock.queryDetail.mockImplementation((id: string) => Promise.resolve({ data: rows.find((row) => row.id === id) }));
    const { root } = mountNode(ApsNodeList);
    await settle();
    const table = () => all(root).find((item) => item.type === 'record-table')!.props;
    const button = (label: string) => all(root).find((item) => item.type === 'a-button' && content(item).trim() === label)!.props;
    table().customRow(first).onClick({ detail: 1 });
    await settle();
    table().rowSelection.onChange([second.id, third.id]);
    await settle();
    expect(button('详情').disabled).toBe(true);
    expect(button('上移').disabled).toBe(true);
    table().rowSelection.onChange([second.id]);
    await settle();
    button('删除').onClick();
    permState.permissions.delete('aps:node:delete');
    await modalConfirmMock.mock.calls.at(-1)![0].onOk();
    expect(nodeApiMock.remove).not.toHaveBeenCalled();
    button('上移').onClick();
    await settle();
    expect(nodeApiMock.moveOrder).toHaveBeenCalledWith({
      id: second.id, version: second.version, direction: 'UP', adjacentId: first.id, adjacentVersion: first.version,
    });
    table().customRow(first).onClick({ detail: 1 });
    await settle();
    table().rowSelection.onChange([second.id]);
    await settle();
    button('详情').onClick();
    await settle();
    expect(nodeApiMock.queryDetail).toHaveBeenLastCalledWith(second.id);
    table().customRow(third).onDblclick({ detail: 2 });
    await settle();
    expect(nodeApiMock.queryDetail).toHaveBeenLastCalledWith(third.id);
  });

  it('列表页校验查询权限、高精度字符串展示、筛选禁调序、相邻调序与导出', async () => {
    const denied = mountNode(ApsNodeList);
    await settle();
    expect(content(denied.root)).toContain('没有查询权限');

    permState.administratorFlag = true;
    const row1 = sampleNode({ id: '900719925474099301', version: 2, name: '裁剪', sortOrder: 1, reachRate: '100.00' });
    const row2 = sampleNode({
      id: '900719925474099302',
      version: 5,
      name: '车缝',
      sortOrder: 2,
      reachRate: '0.00',
      previousDayRate: '12.5000',
    });
    nodeApiMock.queryPage.mockResolvedValue({
      data: { list: [row1, row2], total: 2, pageNum: 1, pageSize: 20, pages: 1 },
    });
    nodeApiMock.moveOrder.mockResolvedValue({ data: undefined });
    nodeApiMock.exportExcel.mockResolvedValue(undefined);

    const { root, vm } = mountNode<{
      query: { name?: string };
      canMoveCurrent: (dir: 'UP' | 'DOWN') => boolean;
      handleMoveOrder: (dir: 'UP' | 'DOWN') => Promise<void>;
      handleExportExcel: () => Promise<void>;
      $: { setupState: { list: { locate: (id: string) => void } } };
    }>(ApsNodeList);
    await settle();

    // 验证后端 BigDecimal 字符串经 displayDecimal 正确渲染
    const rateCells = all(root).filter((item) => item.type === 'cell' && item.props.field === 'reachRate');
    expect(rateCells.map((cell) => content(cell))).toEqual(['100', '0']);

    vm.$.setupState.list.locate(row2.id);
    await settle();
    expect(vm.canMoveCurrent('UP')).toBe(true);
    expect(vm.canMoveCurrent('DOWN')).toBe(false);

    // 存在名称筛选时禁止上下移
    vm.query.name = '车缝';
    expect(vm.canMoveCurrent('UP')).toBe(false);
    vm.query.name = undefined;

    await vm.handleMoveOrder('UP');
    expect(nodeApiMock.moveOrder).toHaveBeenCalledWith({
      id: row2.id,
      version: row2.version,
      direction: 'UP',
      adjacentId: row1.id,
      adjacentVersion: row1.version,
    });

    await vm.handleExportExcel();
    expect(nodeApiMock.exportExcel).toHaveBeenCalledTimes(1);
  });

  it('表单页校验新建缺名权拦截、来源切换确认与缺权拒绝、上线互斥及编辑仅提交有权差异', async () => {
    permState.permissions = new Set(['aps:node:add']);
    permState.readonlyFields = new Set(['apsNode.name']);
    const { vm } = mountNode<{
      open: boolean;
      draft: Record<string, unknown>;
      showCreate: () => Promise<void>;
      showDetail: (id: string) => Promise<void>;
      handleSourceTypeChange: (next?: number) => void;
      handleOnlineFlagChange: (checked: boolean) => void;
      handleProcessIdChange: (id: string | null) => void;
      handleSave: () => Promise<boolean>;
    }>(ApsNodeForm);

    // 1. 缺 name 修改权拒绝新建
    await vm.showCreate();
    expect(vm.open).toBe(false);
    expect(messageWarningMock).toHaveBeenCalled();

    // 2. 编辑时缺 processId 修改权：来源 3 -> 4 直接提示拒绝且不弹确认框
    permState.permissions = new Set(['aps:node:query', 'aps:node:update']);
    permState.readonlyFields = new Set(['apsNode.processId']);
    const detail = sampleNode();
    nodeApiMock.queryDetail.mockResolvedValue({ data: detail });
    await vm.showDetail(detail.id);
    await settle();

    vm.handleSourceTypeChange(4);
    expect(modalConfirmMock).not.toHaveBeenCalled();
    expect(vm.draft.sourceType).toBe(3);

    // 3. 拥有全权：来源 3 -> 4 弹出确认框，确认后清除 3 专属项并保留同口径 externalProcessId
    permState.administratorFlag = true;
    permState.readonlyFields = new Set();
    let onConfirm: (() => void) | undefined;
    modalConfirmMock.mockImplementation((cfg: { onOk?: () => void }) => {
      onConfirm = cfg.onOk;
    });
    vm.handleSourceTypeChange(4);
    expect(modalConfirmMock).toHaveBeenCalledTimes(1);
    expect(vm.draft.sourceType).toBe(3);
    onConfirm?.();
    expect(vm.draft.sourceType).toBe(4);
    expect(vm.draft.processId).toBeNull();
    expect(vm.draft.processGroupId).toBeNull();
    expect(vm.draft.externalProcessId).toBe(detail.externalProcessId);

    // 4. 来源 3 下上线工序与指定生产工序互斥
    await vm.showDetail(detail.id);
    await settle();
    vm.handleOnlineFlagChange(true);
    expect(vm.draft.onlineFlag).toBe(1);
    expect(vm.draft.processId).toBeNull();
    vm.handleProcessIdChange('2933058779095904009');
    expect(vm.draft.processId).toBe('2933058779095904009');
    expect(vm.draft.onlineFlag).toBe(0);

    // 5. 编辑仅提交有权差异（含高精度字符串与显式清空 shortName），携带版本与 designRevision
    await vm.showDetail(detail.id);
    await settle();
    vm.draft.reachRate = '85.50';
    vm.draft.shortName = '';
    nodeApiMock.update.mockResolvedValue({ data: undefined });
    const ok = await vm.handleSave();
    expect(ok).toBe(true);
    expect(nodeApiMock.update).toHaveBeenCalledWith({
      id: detail.id,
      version: detail.version,
      reachRate: '85.50',
      shortName: null,
      designRevision: 3,
    });

    // 6. 新建提交携带页面设计版本 designRevision
    nodeApiMock.create.mockResolvedValue({ data: '900719925474099399' });
    await vm.showCreate();
    await settle();
    vm.draft.name = '新建节点';
    const createdOk = await vm.handleSave();
    expect(createdOk).toBe(true);
    expect(nodeApiMock.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '新建节点',
        designRevision: 3,
      })
    );

    // 7. 纯动态字段编辑统一走主档案 apsNodeApi.update（携带 extensions 与 designRevision），严禁调用 extra.saveOnly
    nodeApiMock.update.mockClear();
    inlineMock.saveOnly.mockClear();
    await vm.showDetail(detail.id);
    await settle();
    inlineMock.patch = { ext_note: ['加急'] };
    inlineDirtyRef.value = true;
    await settle();
    const onlyExtOk = await vm.handleSave();
    expect(onlyExtOk).toBe(true);
    expect(inlineMock.saveOnly).not.toHaveBeenCalled();
    expect(nodeApiMock.update).toHaveBeenCalledWith({
      id: detail.id,
      version: detail.version,
      extensions: { ext_note: ['加急'] },
      designRevision: 3,
    });
  });

  it('扩展后的往来单位加工厂选择器与物料分类树选择器支持多选与面辅料隔离', async () => {
    permState.permissions = new Set(['partner:factory:query', 'material:category:query']);

    // 1. PartnerReferenceSelect 多选回显历史加工厂并发出 update:values，同时单选模式保持原有 value/@pick 兼容
    const emittedValues: string[][] = [];
    const { root: partnerRoot } = mountNode(PartnerReferenceSelect, {
      kind: 'factory',
      placeholder: '请选择加工厂',
      multiple: true,
      values: ['4099'],
      historicalLabels: { '4099': '老厂（已停用）' },
      'onUpdate:values': (ids: string[]) => emittedValues.push(ids),
    });
    await settle();
    const selectNode = all(partnerRoot).find((item) => item.type === 'a-select');
    expect(selectNode?.props.mode).toBe('multiple');
    expect(selectNode?.props.value).toEqual(['4099']);
    expect(JSON.stringify(selectNode?.props.options)).toContain('老厂（已停用）');

    selectNode?.props.onChange(['4099', '4001']);
    await settle();
    expect(emittedValues[0]).toEqual(['4099', '4001']);

    const pickedSingle: unknown[] = [];
    const { root: singlePartnerRoot } = mountNode(PartnerReferenceSelect, {
      kind: 'factory',
      placeholder: '请选择单个加工厂',
      value: '4001',
      label: 'PF01 · 顺德加工厂',
      onPick: (row: unknown) => pickedSingle.push(row),
    });
    await settle();
    const singleSelect = all(singlePartnerRoot).find((item) => item.type === 'a-select');
    expect(singleSelect?.props.mode).toBeUndefined();
    expect(singleSelect?.props.value).toBe('4001');
    singleSelect?.props.onChange(undefined);
    await settle();
    expect(pickedSingle).toEqual([undefined]);

    // 2. CategoryTreeSelect 多选保留面料隔离与停用禁选，支持清空为 []，单选保持原事件签名
    dictState.dataByCode.set(MATERIAL_KIND, [
      { id: '6001', dataValue: '面料', dataLabel: '面料' },
      { id: '6002', dataValue: '辅料', dataLabel: '辅料' },
    ]);
    materialCategoryApiMock.queryList.mockResolvedValue({
      data: [
        { id: '5001', name: '针织布', kindId: '6001', disabledFlag: false },
        { id: '5002', name: '旧梭织布', kindId: '6001', disabledFlag: true },
        { id: '5003', name: '拉链', kindId: '6002', disabledFlag: false },
      ],
    });
    const emittedCats: string[][] = [];
    const { root: catRoot } = mountNode(CategoryTreeSelect, {
      material: true,
      multiple: true,
      archive: 'materialItem',
      values: ['5001'],
      'onUpdate:values': (ids: string[]) => emittedCats.push(ids),
    });
    await settle();
    const treeNode = all(catRoot).find((item) => item.type === 'a-tree-select');
    expect(treeNode?.props.multiple).toBe(true);
    const treeData = treeNode?.props.treeData as Array<{ id: string; disabled?: boolean }>;
    expect(treeData.map((n) => n.id)).toEqual(['5001', '5002']);
    expect(treeData.find((n) => n.id === '5002')?.disabled).toBe(true);

    treeNode?.props.onChange(['5001']);
    treeNode?.props.onChange(undefined);
    expect(emittedCats).toEqual([['5001'], []]);

    const emittedSingleCat: Array<string | undefined> = [];
    const { root: singleCatRoot } = mountNode(CategoryTreeSelect, {
      material: true,
      archive: 'materialAccessory',
      value: '5003',
      'onUpdate:value': (id: string | undefined) => emittedSingleCat.push(id),
    });
    await settle();
    const singleTreeNode = all(singleCatRoot).find((item) => item.type === 'a-tree-select');
    expect(singleTreeNode?.props.multiple).toBe(false);
    const accTreeData = singleTreeNode?.props.treeData as Array<{ id: string }>;
    expect(accTreeData.map((n) => n.id)).toEqual(['5003']);
    singleTreeNode?.props.onChange('5003');
    expect(emittedSingleCat).toEqual(['5003']);
  });
});
