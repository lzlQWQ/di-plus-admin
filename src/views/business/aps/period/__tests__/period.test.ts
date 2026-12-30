/*
 * 排产档案-生产周期前端主档表单、列表页签、共用流程图 mode="period"、高精度目标产能、
 * 子流程串并行汇总与启禁用交互单元测试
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
import { all, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';
import { advanceSession, unbindTabSession } from '/@/lib/session-response';
import type { ApsPeriodRowVO, ApsPeriodVO } from '/@/api/business/aps/period/period-model';
import WorkflowGraph from '../../components/workflow-graph.vue';
import ApsPeriodForm from '../form.vue';
import ApsPeriodList from '../list.vue';

const {
  periodApiMock,
  workflowApiMock,
  getRequestMock,
  messageWarningMock,
  messageSuccessMock,
  messageErrorMock,
  messageInfoMock,
  modalConfirmMock,
  inlineMock,
  designSchemaRef,
  permState,
  formValidateMock,
  rowColumnsMockState,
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
    periodApiMock: {
      queryPage: vi.fn(),
      queryDetail: vi.fn(),
      queryOptions: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      remove: vi.fn(),
      queryRows: vi.fn(),
      saveRows: vi.fn(),
      changeStatus: vi.fn(),
      exportExcel: vi.fn(),
    },
    workflowApiMock: {
      queryDetail: vi.fn(),
    },
    getRequestMock: vi.fn(),
    messageWarningMock: vi.fn(),
    messageSuccessMock: vi.fn(),
    messageErrorMock: vi.fn(),
    messageInfoMock: vi.fn(),
    modalConfirmMock: vi.fn(),
    inlineMock: {
      ready: true,
      dirty: false,
      writable: true,
      revision: 6,
      load: vi.fn().mockResolvedValue(undefined),
      validate: vi.fn().mockReturnValue(true),
      attach: vi.fn((payload: Record<string, unknown>) => ({ ...payload })),
      saveOnly: vi.fn().mockResolvedValue(undefined),
    },
    designSchemaRef: {
      revision: 6,
      fields: [] as unknown[],
    },
    permState: {
      administratorFlag: false,
      permissionsReady: true,
      permissions: new Set<string>(),
      hiddenFields: new Set<string>(),
      readonlyFields: new Set<string>(),
    },
    formValidateMock: vi.fn().mockResolvedValue(undefined),
    rowColumnsMockState: {
      childColumns: [] as Array<Record<string, unknown>>,
    },
  };
});

vi.mock('vue-router', () => ({
  useRoute: () => ({ meta: { id: '30803' } }),
  useRouter: () => ({ resolve: (to: { path: string }) => ({ href: to.path }) }),
}));

vi.mock('/@/lib/axios', async () => {
  const api = await (await import('/@/test-utils/empty-page-fields')).emptyPageFields();
  return {
    ...api,
    getRequest: getRequestMock,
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
      error: messageErrorMock,
      info: messageInfoMock,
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

vi.mock('/@/api/business/aps/period/period-api', () => ({ apsPeriodApi: periodApiMock }));
vi.mock('/@/api/business/aps/workflow/workflow-api', () => ({ apsWorkflowApi: workflowApiMock }));

vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: { schema: ref(designSchemaRef) },
    ready: ref(inlineMock.ready),
    dirty: ref(inlineMock.dirty),
    writable: ref(inlineMock.writable),
    load: inlineMock.load,
    validate: inlineMock.validate,
    attach: inlineMock.attach,
    saveOnly: inlineMock.saveOnly,
  }),
}));

const provideDesignMock = vi.fn((resource: string, _workspace?: boolean) => ({
  resource,
  schema: ref(designSchemaRef),
  rowFields: ref([]),
  rights: ref({ rows: false, required: false }),
}));

vi.mock('/@/components/business/design/page-design', () => ({
  provideDesign: (resource: string, workspace?: boolean) => provideDesignMock(resource, workspace),
  designKey: Symbol('period-design-test'),
  rowLabel: (_r: string, g: string) => g,
}));

vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(),
  useRowColumns: () => ({
    fields: () => [],
    columns: (group: string) => (group === 'children' ? rowColumnsMockState.childColumns : []),
    patch: (
      _group: string,
      current: { rowExtensions?: Record<string, string[]> },
      before: { rowExtensions?: Record<string, string[]> } | undefined,
      output: { rowExtensions?: Record<string, string[]> }
    ) => {
      const cur = current.rowExtensions ?? {};
      const prev = before?.rowExtensions ?? {};
      const keys = new Set([...Object.keys(cur), ...Object.keys(prev)]);
      const diff: Record<string, string[]> = {};
      for (const key of keys) {
        const curVal = cur[key] ?? [];
        const prevVal = prev[key] ?? [];
        if (JSON.stringify(curVal) !== JSON.stringify(prevVal)) {
          diff[key] = [...curVal];
        }
      }
      delete output.rowExtensions;
      if (!Object.keys(diff).length) return false;
      output.rowExtensions = diff;
      return true;
    },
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
      expose({ arranged: undefined, detail: (_id: unknown, open: () => void) => open() });
      return () => h('company-tools');
    },
  }),
}));
vi.mock('/@/components/business/design/row-settings.vue', () => ({
  default: defineComponent({ setup: () => () => h('row-settings') }),
}));
vi.mock('/@/components/business/design/row-cell.vue', () => ({
  default: defineComponent({
    props: ['rows', 'item', 'group', 'editable'],
    setup(props) {
      return () =>
        h('row-cell', {
          group: props.group,
          code: props.item?.field?.code,
          editable: props.editable,
          onEditExt: (val: string[]) => {
            const target = props.rows?.[0] as { rowExtensions?: Record<string, string[]> } | undefined;
            const code = props.item?.field?.code as string | undefined;
            if (target && code) {
              target.rowExtensions = { ...(target.rowExtensions ?? {}), [code]: val };
            }
          },
        });
    },
  }),
}));
vi.mock('/@/components/business/archive-summary.vue', () => ({
  default: defineComponent({
    props: ['fields'],
    setup: (props) => () => h('archive-summary', { 'data-count': String(props.fields?.length ?? 0) }),
  }),
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({
  default: defineComponent({ setup: () => () => h('table-operator') }),
}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({
  default: defineComponent({
    props: ['value', 'options', 'disabled'],
    emits: ['update:value'],
    setup(props, { emit }) {
      return () =>
        h('enum-select', {
          value: props.value,
          disabled: props.disabled,
          onChange: (val: unknown) => emit('update:value', val),
        });
    },
  }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({
  default: defineComponent({
    props: ['value', 'type', 'params', 'disabled', 'historicalLabels'],
    emits: ['update:value', 'change'],
    setup(props, { emit }) {
      return () =>
        h('common-select', {
          type: props.type,
          params: props.params,
          value: props.value,
          disabled: props.disabled,
          historicalLabels: props.historicalLabels,
          onSelect: (val: unknown) => {
            emit('update:value', val);
            emit('change', val);
          },
        });
    },
  }),
}));
vi.mock('/@/components/business/product/category-tree-select/index.vue', () => ({
  default: defineComponent({
    props: ['multiple', 'values', 'disabled'],
    emits: ['update:values', 'changeMany'],
    setup(props, { emit }) {
      return () =>
        h('category-tree-select', {
          multiple: props.multiple,
          values: props.values,
          disabled: props.disabled,
          onSelectMany: (vals: string[]) => {
            emit('update:values', vals);
            emit('changeMany', vals);
          },
        });
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    props: ['open', 'title', 'dirty', 'busy', 'saveChanges'],
    emits: ['close'],
    setup(props, { slots, expose, emit }) {
      expose({
        resetChanges: vi.fn(),
        requestClose: vi.fn().mockResolvedValue(true),
      });
      return () =>
        props.open
          ? h('record-panel', { title: props.title, dirty: props.dirty }, [
              slots.default?.(),
              slots.footer?.({ close: () => emit('close') }),
            ])
          : null;
    },
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    props: ['columns', 'dataSource', 'rowKey', 'customRow'],
    setup(props, { slots }) {
      return () =>
        h(
          'record-table',
          { 'data-rows': String((props.dataSource as unknown[])?.length ?? 0) },
          ((props.dataSource as Array<Record<string, unknown>>) ?? []).map((record) => {
            const rowHandlers = typeof props.customRow === 'function' ? props.customRow(record) : {};
            return h(
              'tr',
              {
                key: String(record[props.rowKey as string] ?? record.id ?? ''),
                onClick: rowHandlers?.onClick,
                onDblclick: rowHandlers?.onDblclick,
              },
              ((props.columns as Array<Record<string, unknown>>) ?? []).map((column) => {
                const rawText = String(record[column.dataIndex as string] ?? '');
                const custom = slots.bodyCell
                  ? slots.bodyCell({ column, record, text: record[column.dataIndex as string] })
                  : undefined;
                const hasVisibleCustom =
                  Array.isArray(custom) &&
                  custom.some((vnode) => vnode && typeof vnode === 'object' && vnode.type !== VueRuntime.Comment);
                return h('td', { 'data-col': String(column.dataIndex ?? column.key ?? '') }, [hasVisibleCustom ? custom : rawText]);
              })
            );
          })
        );
    },
  }),
}));

const antStubs: Record<string, ReturnType<typeof defineComponent>> = {
  'a-card': defineComponent({ props: ['title'], setup: (p, { slots }) => () => h('section', { 'data-title': p.title }, slots.default?.()) }),
  'a-spin': defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }),
  'a-alert': defineComponent({ props: ['message', 'type'], setup: (p) => () => h('alert', { type: p.type }, p.message) }),
  'a-empty': defineComponent({ props: ['description'], setup: (p) => () => h('empty', p.description) }),
  'a-result': defineComponent({ props: ['status', 'title'], setup: (p) => () => h('result', { status: p.status }, p.title) }),
  'a-form': defineComponent({
    props: ['model'],
    emits: ['finish'],
    setup(_p, { slots, expose, emit }) {
      expose({ validate: formValidateMock, clearValidate: vi.fn() });
      return () => h('form', { onSubmit: () => emit('finish') }, slots.default?.());
    },
  }),
  'a-form-item': defineComponent({ props: ['label', 'name'], setup: (p, { slots }) => () => h('form-item', { label: p.label, name: p.name }, slots.default?.()) }),
  'a-row': defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }),
  'a-col': defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }),
  'a-space': defineComponent({ setup: (_, { slots }) => () => h('div', slots.default?.()) }),
  'a-divider': defineComponent({ setup: (_, { slots }) => () => h('hr', slots.default?.()) }),
  'a-tag': defineComponent({ props: ['color'], setup: (p, { slots }) => () => h('tag', { color: p.color }, slots.default?.()) }),
  'a-button': defineComponent({
    props: ['disabled', 'loading', 'type', 'htmlType'],
    emits: ['click'],
    setup(p, { slots, emit, attrs }) {
      return () =>
        h(
          'button',
          {
            ...attrs,
            disabled: p.disabled,
            onClick: () => !p.disabled && emit('click'),
          },
          slots.default?.()
        );
    },
  }),
  'a-input': defineComponent({
    props: ['value', 'disabled', 'placeholder'],
    emits: ['update:value'],
    setup(p, { emit }) {
      return () =>
        h('input', {
          value: p.value,
          disabled: p.disabled,
          placeholder: p.placeholder,
          onInput: (val: string) => emit('update:value', val),
        });
    },
  }),
  'a-input-number': defineComponent({
    props: ['value', 'disabled', 'stringMode', 'min', 'formatter'],
    emits: ['update:value', 'change'],
    setup(p, { emit }) {
      return () =>
        h('input-number', {
          value: p.value,
          disabled: p.disabled,
          'string-mode': p.stringMode,
          onInput: (val: unknown) => {
            emit('update:value', val);
            emit('change', val);
          },
        });
    },
  }),
  'a-checkbox': defineComponent({
    props: ['checked', 'disabled'],
    emits: ['change'],
    setup(p, { emit }) {
      return () =>
        h('checkbox', {
          checked: p.checked,
          disabled: p.disabled,
          onToggle: (checked: boolean) => emit('change', { target: { checked } }),
        });
    },
  }),
  'a-radio-group': defineComponent({
    props: ['value', 'disabled'],
    emits: ['update:value', 'change'],
    setup(p, { slots, emit }) {
      return () =>
        h(
          'radio-group',
          {
            value: p.value,
            disabled: p.disabled,
            onSelect: (val: number) => {
              emit('update:value', val);
              emit('change', val);
            },
          },
          slots.default?.()
        );
    },
  }),
  'a-radio-button': defineComponent({ props: ['value'], setup: (p, { slots }) => () => h('radio-button', { value: p.value }, slots.default?.()) }),
  'a-select': defineComponent({
    props: ['value', 'disabled'],
    emits: ['update:value', 'change'],
    setup(p, { slots, emit }) {
      return () =>
        h(
          'select-box',
          {
            value: p.value,
            disabled: p.disabled,
            onChange: (val: unknown) => {
              emit('update:value', val);
              emit('change', val);
            },
          },
          slots.default?.()
        );
    },
  }),
  'a-select-option': defineComponent({ props: ['value'], setup: (p, { slots }) => () => h('option', { value: p.value }, slots.default?.()) }),
  'a-tabs': defineComponent({ props: ['activeKey'], setup: (_, { slots }) => () => h('tabs', slots.default?.()) }),
  'a-tab-pane': defineComponent({ props: ['tab'], setup: (p, { slots }) => () => h('tab-pane', { tab: p.tab }, slots.default?.()) }),
  'a-modal': defineComponent({
    props: ['open', 'title'],
    setup: (p, { slots }) => () => (p.open ? h('modal', { title: p.title }, [slots.default?.(), slots.footer?.()]) : null),
  }),
  'a-pagination': defineComponent({
    props: ['total'],
    emits: ['change'],
    setup: (p, { emit }) => () =>
      h('pagination', {
        total: p.total,
        onPageChange: (page: number, pageSize: number) => emit('change', page, pageSize),
      }),
  }),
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
      compilerOptions: {
        mode: 'function',
        bindingMetadata: bindings,
        expressionPlugins: ['typescript'],
        hoistStatic: false,
      },
    });
    const jsCode = ts.transpileModule(compiled.code, {
      compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.None },
    }).outputText;
    component.render = new Function('Vue', jsCode)(VueRuntime);
  }
  return component;
}

ensureClientRender(WorkflowGraph as unknown as Record<string, unknown>, '../../components/workflow-graph.vue');
ensureClientRender(ApsPeriodForm as unknown as Record<string, unknown>, '../form.vue');
ensureClientRender(ApsPeriodList as unknown as Record<string, unknown>, '../list.vue');

function mountComponent(component: unknown, props: Record<string, unknown> = {}) {
  const host = node('root');
  const app = renderer.createApp(component as never, props);
  app.provide(ssrContextKey, { modules: new Set() });
  for (const [name, comp] of Object.entries(antStubs)) {
    app.component(name, comp);
  }
  const vm = app.mount(host);
  return {
    host,
    vm: vm as unknown as Record<string, unknown>,
    unmount: () => app.unmount(),
  };
}

function findOne(root: TestNode, predicate: (n: TestNode) => boolean): TestNode | undefined {
  return all(root).find(predicate);
}

function findAll(root: TestNode, predicate: (n: TestNode) => boolean): TestNode[] {
  return all(root).filter(predicate);
}

function grantFullPerms() {
  permState.administratorFlag = false;
  permState.permissionsReady = true;
  permState.hiddenFields.clear();
  permState.readonlyFields.clear();
  permState.permissions = new Set([
    'aps:period:query',
    'aps:period:add',
    'aps:period:update',
    'aps:period:delete',
    'aps:period:enable',
    'aps:period:disable',
    'aps:period:rowUpdate',
    'aps:period:childUpdate',
    'aps:period:export',
    'aps:period:import',
  ]);
}

function sampleRows(): ApsPeriodRowVO[] {
  return [
    {
      id: '101',
      periodId: '900719925474099801',
      workflowRowId: '601',
      pendingFlag: false,
      nodeId: '301',
      nodeName: '甲',
      nodeType: 1,
      scheduleType: 2,
      sortOrder: 1,
      nextRowId: '602',
      nextNodeName: '乙',
      readyDays: 2,
      productionDays: 5,
      warningDays: 0,
      targetCapacity: '123.4500',
      diffDays: -4,
    },
    {
      id: '102',
      periodId: '900719925474099801',
      workflowRowId: '602',
      pendingFlag: false,
      nodeId: '302',
      nodeName: '乙',
      nodeType: 1,
      scheduleType: 2,
      sortOrder: 2,
      nextRowId: '603',
      nextNodeName: '主',
      readyDays: 1,
      productionDays: 3,
      warningDays: 0,
      targetCapacity: '0.0000',
      diffDays: 0,
    },
    {
      id: '103',
      periodId: '900719925474099801',
      workflowRowId: '603',
      pendingFlag: false,
      nodeId: '303',
      nodeName: '主',
      nodeType: 1,
      scheduleType: 1,
      sortOrder: 3,
      readyDays: 0,
      productionDays: 2,
      warningDays: 0,
      diffDays: 0,
    },
    {
      id: '104',
      periodId: '900719925474099801',
      workflowRowId: '604',
      pendingFlag: false,
      nodeId: '304',
      nodeName: '工艺子流程',
      nodeType: 7,
      scheduleType: 2,
      sortOrder: 4,
      previousRowId: '603',
      previousNodeName: '主',
      readyDays: 0,
      productionDays: 6,
      summaryDays: 6,
      warningDays: 1,
      parallelFlag: 1,
      diffDays: 6,
      children: [
        {
          id: '201',
          periodRowId: '104',
          workflowRowId: '604',
          workflowChildId: '701',
          nodeId: '311',
          nodeName: '子甲',
          selectedFlag: 1,
          readyDays: 1,
          productionDays: 3,
          warningDays: 0,
        },
        {
          id: '202',
          periodRowId: '104',
          workflowRowId: '604',
          workflowChildId: '702',
          nodeId: '312',
          nodeName: '子乙',
          selectedFlag: 1,
          readyDays: 2,
          productionDays: 4,
          warningDays: 5,
        },
      ],
    },
  ];
}

function samplePeriod(disabledFlag = 0): ApsPeriodVO {
  return {
    id: '900719925474099801',
    version: 3,
    workflowVersion: 7,
    name: '大货衬衫周期',
    workflowId: '900719925474099501',
    workflowName: '大货标准流程',
    orderType: 0,
    flexibleDays: 2,
    fabricWarningDays: 5,
    accessoryWarningDays: 3,
    expiryLeadDays: 4,
    categoryIds: ['cat-1', 'cat-2'],
    categoryNames: ['衬衫', '外套'],
    disabledFlag,
    rows: sampleRows(),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  advanceSession();
  grantFullPerms();
  inlineMock.ready = true;
  inlineMock.dirty = false;
  inlineMock.writable = true;
  inlineMock.load.mockResolvedValue(undefined);
  inlineMock.validate.mockReturnValue(true);
  inlineMock.attach.mockImplementation((payload: Record<string, unknown>) => ({ ...payload }));
  inlineMock.saveOnly.mockResolvedValue(undefined);
  formValidateMock.mockResolvedValue(undefined);
  rowColumnsMockState.childColumns = [];
});

afterEach(() => {
  unbindTabSession();
});

describe('生产周期主档表单（ApsPeriodForm）', () => {
  it('缺少必填字段填写权时阻止新建并展示缺权提示', async () => {
    permState.readonlyFields.add('apsPeriod.workflowId');
    const mounted = mountComponent(ApsPeriodForm);
    await (mounted.vm.showModal as () => Promise<void>)();
    await settle();

    const alerts = findAll(mounted.host, (n) => n.type === 'alert').map((n) => content(n));
    expect(alerts.some((txt) => txt.includes('缺少新建必填字段填写权限') && txt.includes('生产流程'))).toBe(true);
    mounted.unmount();
  });

  it('编辑款号分类按增删差异提交（addedCategoryIds / removedCategoryIds），不提交未变更标量与禁用状态', async () => {
    periodApiMock.queryDetail.mockResolvedValueOnce({ data: samplePeriod(0) });
    periodApiMock.update.mockResolvedValueOnce({ data: undefined });

    const mounted = mountComponent(ApsPeriodForm);
    await (mounted.vm.showModal as (id: string) => Promise<void>)('900719925474099801');
    await settle();

    const workflowSelect = findOne(mounted.host, (n) => n.type === 'common-select' && n.props.type === 'apsWorkflow');
    expect(workflowSelect?.props.historicalLabels).toEqual({ '900719925474099501': '大货标准流程' });

    const catSelect = findOne(mounted.host, (n) => n.type === 'category-tree-select');
    expect(catSelect?.props.multiple).toBe(true);
    (catSelect?.props.onSelectMany as (vals: string[]) => void)(['cat-2', 'cat-3']);
    await settle();
    const catSelectAfter = findOne(mounted.host, (n) => n.type === 'category-tree-select');
    expect(catSelectAfter?.props.values).toEqual(['cat-2', 'cat-3']);

    const saveBtn = findOne(mounted.host, (n) => n.type === 'button' && content(n).includes('保存'));
    expect(saveBtn).toBeDefined();
    expect(saveBtn?.props.disabled).toBeFalsy();
    await (saveBtn?.props.onClick as () => Promise<void> | void)();
    await settle();

    expect(messageInfoMock.mock.calls).toEqual([]);
    expect(messageErrorMock.mock.calls).toEqual([]);
    expect(periodApiMock.update).toHaveBeenCalledOnce();
    const sent = periodApiMock.update.mock.calls[0][0];
    expect(sent.id).toBe('900719925474099801');
    expect(sent.version).toBe(3);
    expect(sent.addedCategoryIds).toEqual(['cat-3']);
    expect(sent.removedCategoryIds).toEqual(['cat-1']);
    expect(sent.name).toBeUndefined();
    expect(sent.disabledFlag).toBeUndefined();
    expect(sent.advanceDays).toBeUndefined();
    mounted.unmount();
  });

  it('已禁用生产周期打开详情只读，隐藏保存按钮', async () => {
    periodApiMock.queryDetail.mockResolvedValueOnce({ data: samplePeriod(1) });
    const mounted = mountComponent(ApsPeriodForm);
    await (mounted.vm.showModal as (id: string) => Promise<void>)('900719925474099801');
    await settle();

    const alerts = findAll(mounted.host, (n) => n.type === 'alert').map((n) => content(n));
    expect(alerts.some((txt) => txt.includes('已禁用'))).toBe(true);
    const saveBtn = findOne(mounted.host, (n) => n.type === 'button' && content(n).includes('保存'));
    expect(saveBtn).toBeUndefined();
    mounted.unmount();
  });
});

describe('生产周期主页面（ApsPeriodList）与共用流程图 mode="period"', () => {
  it('按唯一勾选项的状态启用，换选和撤权后旧确认失效，右侧明细只跟随定位', async () => {
    const first = samplePeriod();
    const second = { ...samplePeriod(1), id: '900719925474099802', name: '补单周期', version: 16 };
    const third = { ...samplePeriod(), id: '900719925474099803', name: '首单周期', version: 7 };
    const items = [first, second, third];
    const lookup = async (id: string) => ({ data: items.find((item) => item.id === id) });
    periodApiMock.queryPage.mockResolvedValue({ data: { list: items, total: items.length } });
    periodApiMock.queryRows.mockImplementation(lookup);
    periodApiMock.queryDetail.mockImplementation(lookup);
    periodApiMock.changeStatus.mockResolvedValue({ data: undefined });
    modalConfirmMock.mockReset();
    const { host, unmount } = mountComponent(ApsPeriodList);
    await settle();
    await settle();
    const table = () => findOne(host, (n) => n.type === 'record-table')!;
    const select = async (...ids: string[]) => { table().props.rowSelection.onChange(ids); await settle(); };
    const button = (text: string) => findOne(host, (n) => n.type === 'button' && content(n).trim() === text)!.props;
    const pending = () => modalConfirmMock.mock.calls.at(-1)![0];
    await select(first.id, second.id);
    for (const label of ['详情', '启用', '禁用']) expect(button(label).disabled).toBe(true);
    await select(second.id);
    expect(periodApiMock.queryRows).toHaveBeenLastCalledWith(first.id);
    expect(button('禁用').disabled).toBe(true);
    expect(button('启用').disabled).toBe(false);
    button('启用').onClick();
    expect(pending().title).toContain(second.name);
    permState.permissions.delete('aps:period:enable');
    await pending().onOk();
    permState.permissions.add('aps:period:enable');
    button('启用').onClick();
    await select(third.id);
    await pending().onOk();
    expect(periodApiMock.changeStatus).not.toHaveBeenCalled();
    await select(second.id);
    button('启用').onClick();
    await pending().onOk();
    expect(periodApiMock.changeStatus).toHaveBeenCalledWith({
      id: second.id, version: second.version, currentDisabledFlag: 1, targetDisabledFlag: 0,
    });
    await settle();
    await select(second.id);
    button('详情').onClick();
    await settle();
    expect(periodApiMock.queryDetail).toHaveBeenLastCalledWith(second.id);
    expect(periodApiMock.queryRows).toHaveBeenLastCalledWith(second.id);
    all(table()).filter((n) => n.type === 'tr')[2].props.onDblclick({ detail: 2 });
    await settle();
    expect(periodApiMock.queryDetail).toHaveBeenLastCalledWith(third.id);
    unmount();
  });

  it('展示高精度目标产能（0.0000 -> 0、123.4500 -> 123.45）、相差天数、子流程实时汇总（并行 6 / 串行 10）与禁用操作', async () => {
    const period = samplePeriod(0);
    periodApiMock.queryPage.mockResolvedValue({ data: { list: [period], total: 1 } });
    periodApiMock.queryRows.mockResolvedValue({ data: period });
    periodApiMock.changeStatus.mockResolvedValue({ data: undefined });
    periodApiMock.saveRows.mockResolvedValue({ data: undefined });
    periodApiMock.exportExcel.mockResolvedValue(undefined);
    modalConfirmMock.mockImplementation((opts: { onOk?: () => void }) => opts.onOk?.());

    const mounted = mountComponent(ApsPeriodList);
    await settle();

    const pageText = content(mounted.host);
    expect(pageText).toContain('123.45');
    expect(pageText).toContain('-4');
    expect(pageText).toContain('+6');
    expect(pageText).toContain('汇总周期：6 天');

    const radio = findOne(mounted.host, (n) => n.type === 'radio-group');
    expect(radio).toBeDefined();
    (radio?.props.onSelect as (val: number) => void)(0);
    await settle();
    expect(content(mounted.host)).toContain('汇总周期：10 天');

    const saveSubBtn = findOne(mounted.host, (n) => n.type === 'button' && content(n).includes('保存子流程'));
    expect(saveSubBtn).toBeDefined();
    (saveSubBtn?.props.onClick as () => void)();
    await settle();

    expect(periodApiMock.saveRows).toHaveBeenCalledOnce();
    const subPayload = periodApiMock.saveRows.mock.calls[0][0];
    expect(subPayload.id).toBe('900719925474099801');
    expect(subPayload.version).toBe(3);
    expect(subPayload.workflowVersion).toBe(7);
    expect(subPayload.rows[0].parallelFlag).toBe(0);
    expect(subPayload.rows[0].readyDays).toBeUndefined();
    expect(subPayload.rows[0].productionDays).toBeUndefined();
    expect(subPayload.rows[0].summaryDays).toBeUndefined();
    expect(subPayload.rows[0].diffDays).toBeUndefined();

    const disableBtn = findOne(mounted.host, (n) => n.type === 'button' && n.props['data-design-button'] === '禁用');
    expect(disableBtn).toBeDefined();
    (disableBtn?.props.onClick as () => void)();
    await settle();
    expect(periodApiMock.changeStatus).toHaveBeenCalledWith({
      id: '900719925474099801',
      version: 3,
      currentDisabledFlag: 0,
      targetDisabledFlag: 1,
    });

    const exportBtn = findOne(mounted.host, (n) => n.type === 'button' && content(n).includes('导出'));
    (exportBtn?.props.onClick as () => void)();
    await settle();
    expect(periodApiMock.exportExcel).toHaveBeenCalledWith({
      periodId: '900719925474099801',
      nodeId: undefined,
      nodeName: undefined,
    });

    mounted.unmount();
  });

  it('节点编辑弹窗以 string-mode 提交目标产能与显式 0，绝不提交只读计算列与提前期', async () => {
    const period = samplePeriod(0);
    periodApiMock.queryPage.mockResolvedValue({ data: { list: [period], total: 1 } });
    periodApiMock.queryRows.mockResolvedValue({ data: period });
    periodApiMock.saveRows.mockResolvedValue({ data: undefined });

    const mounted = mountComponent(ApsPeriodList);
    await settle();

    const rows = findAll(mounted.host, (n) => n.type === 'tr');
    const rowB = rows.find((r) =>
      findAll(r, (c) => c.type === 'td' && c.props['data-col'] === 'nodeName').some((c) => content(c).trim() === '乙')
    );
    expect(rowB).toBeDefined();
    (rowB?.props.onDblclick as () => void)();
    await settle();

    const modal = findOne(mounted.host, (n) => n.type === 'modal');
    expect(modal).toBeDefined();
    const numberInputs = findAll(modal as TestNode, (n) => n.type === 'input-number');
    const capacityInput = numberInputs.find((n) => n.props['string-mode'] === true);
    expect(capacityInput).toBeDefined();
    (capacityInput?.props.onInput as (val: string) => void)('0.0000');
    (numberInputs[1]?.props.onInput as (val: number) => void)(0);
    await settle();

    const saveBtn = findOne(modal as TestNode, (n) => n.type === 'button' && content(n).includes('保存'));
    (saveBtn?.props.onClick as () => void)();
    await settle();

    expect(periodApiMock.saveRows).toHaveBeenCalledOnce();
    const savedRow = periodApiMock.saveRows.mock.calls[0][0].rows[0];
    expect(savedRow.workflowRowId).toBe('602');
    expect(savedRow.productionDays).toBe(0);
    expect(savedRow.targetCapacity).toBe('0.0000');
    expect(savedRow.summaryDays).toBeUndefined();
    expect(savedRow.diffDays).toBeUndefined();
    expect(savedRow.advanceDays).toBeUndefined();

    mounted.unmount();
  });

  it('复用 WorkflowGraph mode="period" 渲染待填写、汇总与相差天数，仅开放编辑不开放增删', async () => {
    const mounted = mountComponent(WorkflowGraph, {
      mode: 'period',
      canAdd: false,
      canEdit: true,
      canDelete: false,
      rows: [
        { id: '601', nodeName: '甲', scheduleType: 2, nextRowId: '603', readyDays: 1, productionDays: 3, diffDays: 0 },
        { id: '603', nodeName: '主', scheduleType: 1, readyDays: 0, productionDays: 2, diffDays: 0 },
        { id: '604', nodeName: '子流程', nodeType: 7, scheduleType: 2, previousRowId: '603', summaryDays: 6, diffDays: 6 },
        { id: '605', nodeName: '新增待填', scheduleType: 2, previousRowId: '604', pendingFlag: true },
      ],
    });
    await settle();

    const txt = content(mounted.host);
    expect(txt).toContain('汇总 6 天');
    expect(txt).toContain('差 +6 天');
    expect(txt).toContain('待填写');
    expect(txt).not.toContain('新增节点');
    expect(txt).not.toContain('删除');
    mounted.unmount();
  });

  it('apsPeriodApi.queryRows 同时兼容对象参数 { periodId, forOrder: true } 与双参调用', async () => {
    const { apsPeriodApi } = await vi.importActual<typeof import('/@/api/business/aps/period/period-api')>(
      '/@/api/business/aps/period/period-api'
    );
    getRequestMock.mockResolvedValue({ data: samplePeriod(0) });

    await apsPeriodApi.queryRows({ periodId: '900719925474099801', forOrder: true });
    expect(getRequestMock).toHaveBeenLastCalledWith('/admin/aps/period/900719925474099801/rows', { forOrder: true });

    await apsPeriodApi.queryRows('900719925474099801', { forOrder: true });
    expect(getRequestMock).toHaveBeenLastCalledWith('/admin/aps/period/900719925474099801/rows', { forOrder: true });
  });

  it('子流程页签仅修改/清空动态列时启用保存按钮、左侧查询与分页弹出未保存提醒并提交清空键', async () => {
    rowColumnsMockState.childColumns = [
      {
        key: 'childNote',
        dataIndex: 'childNote',
        title: '子节点备注',
        dynamic: { field: { code: 'childNote', name: '子节点备注' } },
      },
    ];
    const period = samplePeriod(0);
    period.rows![3].children![0].rowExtensions = { childNote: ['加急'] };
    periodApiMock.queryPage.mockResolvedValue({ data: { list: [period], total: 1 } });
    periodApiMock.queryRows.mockResolvedValue({ data: period });
    periodApiMock.saveRows.mockResolvedValue({ data: undefined });
    modalConfirmMock.mockImplementation((opts: { onCancel?: () => void }) => opts.onCancel?.());

    const mounted = mountComponent(ApsPeriodList);
    await settle();
    expect(provideDesignMock).toHaveBeenCalledWith('apsPeriod', true);

    const saveSubBefore = findOne(mounted.host, (n) => n.type === 'button' && content(n).includes('保存子流程'));
    expect(saveSubBefore?.props.disabled).toBe(true);

    const childCell = findOne(mounted.host, (n) => n.type === 'row-cell' && n.props.group === 'children' && n.props.code === 'childNote');
    expect(childCell).toBeDefined();
    (childCell?.props.onEditExt as (val: string[]) => void)([]);
    await settle();

    const saveSubAfter = findOne(mounted.host, (n) => n.type === 'button' && content(n).includes('保存子流程'));
    expect(saveSubAfter?.props.disabled).toBe(false);

    // 左侧查询、重置、分页前均应触发未保存提醒，取消时不触发重新加载
    const initialQueryPageCount = periodApiMock.queryPage.mock.calls.length;
    const queryForm = findOne(mounted.host, (n) => n.type === 'form');
    await (queryForm?.props.onSubmit as () => Promise<void> | void)();
    await settle();
    const resetBtn = findOne(mounted.host, (n) => n.type === 'button' && content(n).includes('重置'));
    await (resetBtn?.props.onClick as () => Promise<void> | void)();
    await settle();
    const pager = findOne(mounted.host, (n) => n.type === 'pagination');
    await (pager?.props.onPageChange as (p: number, s: number) => Promise<void> | void)(2, 10);
    await settle();

    expect(modalConfirmMock).toHaveBeenCalledTimes(3);
    expect(periodApiMock.queryPage).toHaveBeenCalledTimes(initialQueryPageCount);

    // 点击保存子流程，确认 patch 保留清空键 { childNote: [] }
    (saveSubAfter?.props.onClick as () => void)();
    await settle();

    expect(periodApiMock.saveRows).toHaveBeenCalledOnce();
    const payload = periodApiMock.saveRows.mock.calls[0][0];
    expect(payload.rows[0].children[0].rowExtensions).toEqual({ childNote: [] });

    mounted.unmount();
  });
});
