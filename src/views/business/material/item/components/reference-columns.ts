import { computed } from 'vue';
import type { Id } from '/@/types/id';
import type { MaterialItemVO } from '/@/api/business/material/item/item-model';
import { materialLinks } from '/@/constants/business/material/item/item-const';
import { useReferenceFields } from '/@/components/business/design/reference-fields';

// 原生下拉只装饰候选行，不把当前扩展混入 label、搜索词或选中后的保存值。
type Choice = { value: Id };
export function useChoiceReferences(
  source: 'srmDirectory' | 'materialCategory' | 'basicWarehouse' | 'basicLocation',
  label: string, slot: string, rows: () => readonly Choice[], enabled: () => boolean
) {
  const reference = useReferenceFields<Choice>({ source, label, slot, rows, enabled, id: (row) => row.value, view: 'list' });
  return (value: Id) => reference.columns.value.flatMap((column) => {
    const text = column.companyDisplay({ value });
    return text && text !== '—' ? [column.title + ' · ' + text] : [];
  }).join('　');
}

// 客户清单有多条真实外键。逐一读取后按原顺序展示，不能用客户名称或第一个 ID 代表整组。
type CustomerSet = Pick<MaterialItemVO, 'customerIds' | 'customerNames'>;
export function useCustomerReferences(
  rows: () => readonly CustomerSet[], enabled: () => boolean, view: 'list' | 'detail' = 'list'
) {
  const source = useReferenceFields<{ id: Id }>({
    source: 'customer', label: '适用客户', slot: 'materialCustomers', view, enabled,
    rows: () => rows().flatMap((row) => (row.customerIds ?? []).map((id) => ({ id }))),
    // 列表使用实际响应数组，详情传入的是临时单行数组，取其中稳定的草稿对象。
    refreshKey: view === 'list' ? rows : () => rows()[0],
    id: (row) => row.id,
  });
  return computed(() => source.columns.value.map((column) => {
    const value = (row: CustomerSet) => {
      const ids = row.customerIds;
      if (!enabled() || !ids?.length) return '';
      return ids.flatMap((id, index) => {
        const text = column.companyDisplay({ id });
        if (!text || text === '—') return [];
        const name = row.customerNames?.length === ids.length ? row.customerNames[index] : undefined;
        return [ids.length > 1 ? (name || '客户 ' + (index + 1)) + ' · ' + text : text];
      }).join('、');
    };
    return { ...column, companyDisplay: (row: CustomerSet) => value(row) || '—', headerValue: value };
  }));
}

export function useMaterialReferences(
  rows: () => readonly MaterialItemVO[], visible: (field: keyof MaterialItemVO) => boolean
) {
  const category = useReferenceFields<MaterialItemVO>({
    source: 'materialCategory', label: '物料分类', slot: 'materialCategory', rows, view: 'list',
    id: (row) => row.categoryId, enabled: () => visible('categoryId'),
  });
  const directory = useReferenceFields<MaterialItemVO>({
    source: 'srmDirectory', label: '供货分类', slot: 'materialDirectory', rows, view: 'list',
    id: (row) => row.srmCategoryId, enabled: () => visible('srmCategoryName'),
  });
  const supplier = useReferenceFields<MaterialItemVO>({
    source: 'partnerSupplier', label: '当前供应商档案', slot: 'materialSupplier', rows, view: 'list',
    id: (row) => row.supplierId, enabled: () => visible('supplierArchiveName') || visible('supplierArchiveCode'),
  });
  const customers = useCustomerReferences(rows, () => visible('customerNames'));
  const links = materialLinks.flatMap((link) => {
    const field = link.key;
    if (field === 'customerIds') return [];
    return [useReferenceFields<MaterialItemVO>({
      source: link.source, label: link.title, slot: field, rows, view: 'list',
      id: (row) => row[field], enabled: () => visible(link.label),
    })];
  });
  return computed(() => [
    ...category.columns.value, ...directory.columns.value, ...supplier.columns.value, ...customers.value,
    ...links.flatMap((link) => link.columns.value),
  ]);
}
