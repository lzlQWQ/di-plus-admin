import { computed } from 'vue';
import { useReferenceFields, type ReferenceOptions } from '/@/components/business/design/reference-fields';

/** 仅投影到展示列，原有草稿、搜索字段、导出和保存的值均不变。 */
export function useFinanceColumns<Row>(options: ReferenceOptions<Row>) {
  const enabled = computed(options.enabled);
  const fields = useReferenceFields<Row>({
    source: options.source,
    slot: options.slot,
    get label() { return options.label; },
    get view() { return options.view; },
    enabled: () => enabled.value,
    rows: () => enabled.value ? options.rows() : [],
    id: (row) => enabled.value ? options.id(row) : undefined,
  });
  return computed(() => enabled.value && !fields.failed.value && !fields.loading.value ? fields.columns.value : []);
}
