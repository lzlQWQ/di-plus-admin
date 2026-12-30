import { computed } from 'vue';

interface ReferenceInputs<Row> {
  source: string | (() => string | undefined);
  slot: string;
  label: string;
  rows: () => readonly Row[];
  id: (row: Row) => string | null | undefined;
  enabled: () => boolean;
  view?: 'list' | 'detail';
  completeRows?: boolean;
}

// 公共 Hook 另测读取、权限与过期响应。这里仅验证各款号组件传入的来源及主键。
export function useReferenceFields<Row>(target: ReferenceInputs<Row>) {
  const dataIndex = 'ref.' + target.slot + '.' + (target.view ?? 'list');
  const source = () => typeof target.source === 'function' ? target.source() : target.source;
  const columns = computed(() => {
    if (!target.enabled() || !source()) return [];
    const ids = new Set(target.rows().map(target.id).filter(Boolean));
    const owner = source() === 'productPrice' || source() === 'productBarcode' ? 'productItem' : source();
    const display = (row: Row) => {
      const id = target.id(row);
      return target.enabled() && id && ids.has(id) ? target.label + ' #' + id : '';
    };
    return [{
      key: dataIndex, dataIndex, source: source(), owner, fieldCode: 'ext_test', fieldLabel: '测试', width: 120, title: target.label + '·测试',
      reference: true, headerQuery: 'resize', localFilter: target.completeRows === true && target.view === 'list',
      companyDisplay: (row: Row) => display(row) || '—', headerValue: display,
    }];
  });
  return { columns, available: computed(() => !!source()), loading: computed(() => false), failed: computed(() => false), reload: async () => {} };
}
