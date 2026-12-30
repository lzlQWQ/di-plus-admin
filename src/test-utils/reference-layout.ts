import { defineComponent, h, onBeforeUnmount, onMounted, onUpdated } from 'vue';

// 在业务场景中明确模拟公司默认布局和空的个人偏好。加载、撤权和覆盖顺序由布局组件单独验证。
export const CompanyTools = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, expose }) {
    expose({
      referencesReady: true,
      get arranged() { return attrs.columns; },
      detail: (_id: string, show: () => unknown) => show(),
    });
    return () => h('company', attrs);
  },
});

export const TableOperator = defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, emit }) {
    emit('columnsState', []);
    return () => h('operator', attrs);
  },
});

// 使用轻量表格替身的业务测试也要模拟首屏、切换列和卸载。仅回传已显示的原列，不向来源授予其他字段。
export function useDefaultColumnVisibility(attrs: Record<string, unknown>, getColumns = () => attrs.columns) {
  let prior: ((keys?: string[]) => void) | undefined;
  function sync() {
    const notify = (attrs.onColumnVisibility ?? attrs['on-column-visibility']) as typeof prior;
    if (prior && prior !== notify) prior();
    prior = notify;
    if (!notify) return;
    const columns = (getColumns() || []) as Record<string, unknown>[];
    notify(columns.filter(c => !c.reference && !c.hidden && c.showFlag !== false && c.visible !== false)
      .map(c => c.dataIndex || c.key).filter((key): key is string => typeof key === 'string' && !!key));
  }
  onMounted(sync);
  onUpdated(sync);
  onBeforeUnmount(() => prior?.());
}

export const recordTable = (name: string) => defineComponent({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    useDefaultColumnVisibility(attrs);
    return () => h(name, attrs, [
      ...(slots.default?.() ?? []), ...(slots.action?.() ?? []),
      ...(slots.extra?.() ?? []), ...(slots.footer?.() ?? []),
    ]);
  },
});

export const RecordTable = recordTable('table');
