import { defineComponent, h, ref, type Component } from 'vue';
import { afterEach, beforeEach, vi } from 'vitest';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';

export const access = {
  denied: new Set<string>(), current: true, warning: vi.fn(), info: vi.fn(), error: vi.fn(), confirm: vi.fn(),
};
vi.mock('vue', async (load) => ({ ...(await load<typeof import('vue')>()), vShow: {} }));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { warning: access.warning, success: vi.fn(), info: access.info },
  Modal: { confirm: access.confirm }, QRCode: () => null,
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (action: string) => !access.denied.has(action),
    canViewField: (resource: string, field: string) => !access.denied.has(resource + '.' + field),
    canEditField: (resource: string, field: string) => !access.denied.has(resource + '.edit.' + field),
  }),
}));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({}), isCurrentSession: () => access.current, isStaleSessionError: () => false,
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: access.error } }));
vi.mock('/@/components/framework/record-list/record-header.vue', () => ({ default: container('header') }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { attrs, slots, expose }) {
      expose({ requestClose: async () => true, resetChanges: vi.fn() });
      return () => attrs.open ? h('panel', attrs, [
        ...(slots.default?.() ?? []), ...(slots.footer?.({ close: vi.fn() }) ?? []),
      ]) : null;
    },
  }),
}));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({ default: container('section') }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    load: vi.fn(), validate: () => true, ready: ref(true), dirty: ref(false), problem: ref(''),
    attach: (body: object) => body,
    design: { values: ref({}), schema: ref(), shown: () => true, actionConfig: () => ({}) },
  }),
}));
vi.mock('/@/components/business/design/value-rule', () => ({ mainViolation: () => undefined }));
vi.mock('/@/components/business/design/row-columns', () => ({
  provideRowSheet: vi.fn(), useRowColumns: () => ({ columns: () => [], fields: () => [], missing: vi.fn(), patch: vi.fn(), prepare: vi.fn() }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-cell.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));

const cleanup: (() => void)[] = [];
beforeEach(() => {
  access.denied.clear();
  access.current = true;
});
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

// 保留真实的表头筛选、排序、翻页和勾选状态。仅替代需要浏览器 DOM 的控件外壳。
export function mountGrid(component: Component, options: Record<string, unknown> = {}) {
  const app = renderer.createApp(component, options);
  for (const tag of [
    'modal', 'button', 'form', 'form-item', 'row', 'col', 'select', 'input-search', 'input-number', 'textarea', 'date-picker',
    'alert', 'card', 'space', 'tabs', 'tab-pane', 'tag', 'spin', 'empty', 'list', 'list-item', 'pagination', 'radio', 'radio-group',
    'typography-text', 'divider', 'descriptions', 'descriptions-item',
  ]) app.component('a-' + tag, container(tag));
  app.component('a-input', defineComponent({
    setup(_, { attrs, expose }) {
      expose({ focus: vi.fn() });
      return () => h('input', attrs);
    },
  }));
  app.component('a-table', defineComponent({
    setup(_, { attrs, slots }) {
      return () => {
        const columns = attrs.columns as { dataIndex: string }[];
        const rows = attrs.dataSource as Record<string, unknown>[];
        return h('grid', attrs, [
          ...columns.map((column) => slots.headerCell?.({ column })),
          ...rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ column, record, text: record[column.dataIndex] }))),
        ]);
      };
    },
  }));
  const root = node('root');
  const view = app.mount(root) as unknown as {
    open: (id?: string) => Promise<void>;
    showModal: (id: undefined, op: string, receipt: undefined, line: undefined, byBox: boolean) => Promise<void>;
  };
  cleanup.push(() => app.unmount());
  const find = (type: string) => all(root).filter((el) => el.type === type);
  const button = (name: string) => find('button').find((el) => content(el).trim() === name)?.props;
  const table = (i = 0) => find('grid')[i].props;
  const header = (field: string, i: number) => all(find('grid')[i]).find((el) => el.type === 'header' && el.props.field === field)!.props;
  async function filter(field: string, term: string, i = 0) {
    header(field, i).onFilter(term);
    await settle();
  }
  async function sort(field: string, i = 0) {
    header(field, i).onSort();
    await settle();
  }
  async function check(ids: string[], i = 0) {
    table(i).rowSelection.onChange(ids);
    await settle();
  }
  return { root, view, find, button, table, filter, sort, check };
}
