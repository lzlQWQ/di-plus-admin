import type { ArchiveColumn, Category } from '/@/api/business/stock/stock-report-api';

/** 只识别三个主档的字段，限定类别后其他来源的列及其查询条件均不保留。 */
export function archiveSource(key: string, category?: Category) {
  const match = /^(productItem|materialItem|materialAccessory)_(ext_\d+)$/.exec(key);
  if (!match) return;
  const [, resource, code] = match;
  const source = resource === 'productItem' ? '成品' : resource === 'materialItem' ? '面料' : '辅料';
  if (!category || category === source) return { resource, code, source } as const;
}

/** 服务端只发本次授权后的标题和展示值，客户端再按当前会话裁剪。 */
export function archiveColumns(
  columns: ArchiveColumn[],
  visible: (resource: string, code: string, category: Category) => boolean,
  category?: Category
) {
  return columns.flatMap(({ key, title, numeric, searchable }) => {
    const source = archiveSource(key, category);
    if (!source || !visible(source.resource, source.code, source.source)) return [];
    return [{
      dataIndex: key,
      title,
      width: 168,
      ellipsis: true,
      align: numeric ? 'right' : 'left',
      headerQuery: searchable ? true as const : 'sort' as const,
    }];
  });
}

/** 不展开未经表头授权的键，防止同名值覆盖批次键、数量或混入另一类商品。 */
export function archiveValues(columns: { dataIndex: string }[], row: { extensions?: Record<string, string>; category?: Category }) {
  const values: Record<string, string> = {};
  for (const { dataIndex } of columns) {
    const text = row.extensions?.[dataIndex];
    if (text != null && archiveSource(dataIndex, row.category)) values[dataIndex] = text;
  }
  return values;
}
