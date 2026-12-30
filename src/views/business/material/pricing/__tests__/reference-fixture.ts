import { computed } from 'vue';

// 用可辨认的测试字符串校验真实组件提供的来源、可见性和 ID 选择器，不模拟服务端授权。
export function useReferenceFields<Row>(options: {
  source: string | (() => string | undefined);
  slot: string;
  enabled: () => boolean;
  rows: () => readonly Row[];
  id: (row: Row) => string | null | undefined;
}) {
  const columns = computed(() => {
    const source = typeof options.source === 'function' ? options.source() : options.source;
    if (!options.enabled() || !source) return [];
    const ids = new Set(options.rows().map(options.id).filter(Boolean));
    const display = (row: Row) => {
      const id = options.id(row);
      return id && ids.has(id) ? source + '/' + id : '—';
    };
    const key = 'reference-' + options.slot;
    return [{ dataIndex: key, key, reference: true, title: source, width: 120, headerValue: display, companyDisplay: display }];
  });
  return { columns };
}
