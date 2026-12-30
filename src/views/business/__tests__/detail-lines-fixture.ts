import { afterEach, beforeEach, expect, vi } from 'vitest';
import { defineComponent, h, vShow, type Component } from 'vue';
import { all, container, content, node, renderer, settle, type TestNode } from '/@/test-utils/renderer';

// 用真实 RecordTable、字段设计、权限和提交路径。只替换网络、Ant 外壳及依赖 DOM 的滚动动作。
const controls = vi.hoisted(() => ({
  hidden: new Set<string>(),
  readonly: new Set<string>(),
  denied: new Set<string>(),
  fields: [] as object[],
  focus: vi.fn(() => true),
  warning: vi.fn(),
  confirm: vi.fn(),
  errors: vi.fn(),
}));
export { controls };
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: { value: {} } }) },
  message: { warning: controls.warning, info: vi.fn(), success: vi.fn() },
  Modal: { confirm: controls.confirm },
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !controls.denied.has(key),
    canViewField: (resource: string, field: string) => !controls.hidden.has(resource + '.' + field),
    canEditField: (resource: string, field: string) => !controls.readonly.has(resource + '.' + field),
  }),
}));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: controls.errors } }));
vi.mock('/@/lib/axios', () => ({
  getRequest: async (path: string) => {
    if (!path.endsWith('/extensions')) throw new Error('未登记请求 ' + path);
    return { data: { fields: controls.fields, revision: 1 } };
  },
}));
vi.mock('/@/components/framework/record-list/row-focus', () => ({ focusTableRow: controls.focus }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    inheritAttrs: false,
    emits: ['close'],
    setup(_, { attrs, slots, emit, expose }) {
      expose({
        resetChanges() {},
        requestClose: () => {
          emit('close');
          return true;
        },
      });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.()] : []);
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({ default: container('enum-select') }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: container('upload') }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: container('common-select') }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: container('inline') }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: container('settings') }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: container('dynamic') }));
vi.mock('/@/components/business/sample/field.vue', () => ({ default: container('sample-field') }));
vi.mock('/@/components/business/archive-summary.vue', () => ({ default: container('summary') }));
vi.mock('/@/components/business/order/item-picker.vue', () => ({ default: container('picker') }));
vi.mock('/@/components/business/partner/reference-select.vue', () => ({ default: container('partner') }));

let unmount: (() => void) | undefined;
beforeEach(() => {
  vi.clearAllMocks();
  controls.hidden.clear();
  controls.readonly.clear();
  controls.denied.clear();
  controls.fields = [];
  // 内存渲染器的虚拟元素默认没有 style，补齐 v-show 需要的属性。
  const directive = vShow as Required<Pick<typeof vShow, 'beforeMount'>>;
  const mount = directive.beforeMount;
  vi.spyOn(directive, 'beforeMount').mockImplementation((...args: Parameters<typeof mount>) => {
    Object.assign(args[0], { style: {} });
    mount(...args);
  });
});
afterEach(() => {
  unmount?.();
  unmount = undefined;
  vi.restoreAllMocks();
  expect(controls.errors).not.toHaveBeenCalled();
});

type Column = { dataIndex: string; customCell?: (record: object) => Record<string, unknown> };
export async function mountLines(component: Component, props: Record<string, unknown> = {}, id?: string) {
  const root = node('root');
  const app = renderer.createApp(component, props);
  for (const name of [
    'modal',
    'spin',
    'form',
    'form-item',
    'button',
    'space',
    'tag',
    'alert',
    'card',
    'row',
    'col',
    'select',
    'input',
    'input-number',
    'input-search',
    'switch',
    'textarea',
    'date-picker',
    'descriptions',
    'descriptions-item',
    'collapse',
    'collapse-panel',
    'tabs',
    'tab-pane',
    'popconfirm',
    'list',
    'list-item',
  ])
    app.component('a-' + name, container(name));
  app.component(
    'a-table',
    defineComponent({
      inheritAttrs: false,
      setup:
        (_, { attrs, slots }) =>
        () => {
          const columns = attrs.columns as Column[];
          return h('table', attrs, [
            ...columns.flatMap((column) => slots.headerCell?.({ column }) ?? []),
            ...(attrs.dataSource as object[]).map((record) =>
              h(
                'tr',
                {},
                columns.map((column) =>
                  h(
                    'td',
                    { ...column.customCell?.(record), field: column.dataIndex },
                    slots.bodyCell?.({ column, record, text: Reflect.get(record, column.dataIndex) })
                  )
                )
              )
            ),
          ]);
        },
    })
  );
  const api = app.mount(root) as unknown as { showModal?: (id?: string) => Promise<void> };
  unmount = () => app.unmount();
  await settle();
  await api.showModal?.(id);
  await settle();

  const table = (index = 0) => all(root).filter((n) => n.type === 'table')[index];
  const rows = (index = 0) => table(index).props.dataSource;
  const header = (field: string, index = 0) => all(table(index)).find((item) => item.type === 'header' && item.props.field === field);
  const button = (label: string, index = 0) => all(root).filter((item) => item.type === 'button' && content(item).trim() === label)[index];
  function cell(field: string, row = 0, index = 0) {
    const tr = all(table(index)).filter((item) => item.type === 'tr')[row];
    return all(tr).find((item) => item.type === 'td' && item.props.field === field)!;
  }
  async function filter(field: string, value: string, index = 0) {
    header(field, index)!.props.onFilter(value);
    await settle();
  }
  async function sort(field: string, index = 0) {
    header(field, index)!.props.onSort();
    await settle();
  }
  async function edit(field: string, value: string, row = 0, index = 0) {
    const control = all(cell(field, row, index)).find((n: TestNode) => n.props['onUpdate:value']);
    expect(control?.props.disabled).not.toBe(true);
    control!.props['onUpdate:value'](value);
    await settle();
  }
  return { root, table, rows, header, cell, button, filter, sort, edit, reopen: api.showModal };
}
