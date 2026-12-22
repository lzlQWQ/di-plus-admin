import { defineComponent, h } from 'vue';

// 仅替代 Ant Table 布局。列定义、表头查询、分页结果和权限控件沿用真实实现。
export default defineComponent({
  inheritAttrs: false,
  props: ['dataSource', 'columns'],
  setup(props, { slots, attrs }) {
    return () => h('a-table', { ...attrs, rows: props.dataSource, columns: props.columns },
      props.dataSource.flatMap((record: object) =>
        props.columns.map((column: { dataIndex: string }) =>
          h('cell', { field: column.dataIndex }, slots.bodyCell?.({ record, column }))
        )
      )
    );
  },
});
