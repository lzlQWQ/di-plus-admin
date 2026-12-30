import { computed } from 'vue';
import { useReferenceFields, type ReferenceOptions } from '/@/components/business/design/reference-fields';

export type Anchor = { dataIndex?: string; showFlag?: boolean; hidden?: boolean; visible?: boolean };
export type Link<Row> = Pick<ReferenceOptions<Row>, 'source' | 'label' | 'id'> & {
  anchor: string;
  slot?: string;
  authorized?: () => boolean;
};

export function shown(columns: readonly Anchor[], key: string) {
  return columns.some(column => column.dataIndex === key && column.showFlag !== false &&
    !column.hidden && column.visible !== false);
}

/** 只在最终可见列旁展示引用，不写入公司设计、个人设置、业务行或查询参数。 */
export function useLinkedColumns<Row>(
  rows: () => readonly Row[],
  columns: () => readonly Anchor[],
  visible: (anchor: string) => boolean,
  links: readonly Link<Row>[],
  view: 'list' | 'detail' = 'list'
) {
  const entries = links.map(({ anchor, source, label, slot, id, authorized }) => {
    const enabled = () => visible(anchor) && shown(columns(), anchor) && (!authorized || authorized());
    const fields = useReferenceFields<Row>({ slot: slot ?? anchor, source, label, rows, id, enabled, view });
    return { anchor, enabled, fields };
  });
  return computed(() => columns().flatMap(column => [column, ...entries.flatMap(entry =>
    entry.anchor === column.dataIndex && entry.enabled() ? entry.fields.columns.value.map(field => ({ ...field, configurable: false })) : []
  )]));
}
