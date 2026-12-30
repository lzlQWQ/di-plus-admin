import { expect, it, vi } from 'vitest';
import { reactive } from 'vue';
import type { MaterialItemVO } from '/@/api/business/material/item/item-model';
import { useCustomerReferences, useMaterialReferences } from '../components/reference-columns';

const options = vi.hoisted(() => ({ customerRefresh: undefined as (() => unknown) | undefined }));

vi.mock('/@/components/business/design/reference-fields', async () => {
  const { computed } = await import('vue');
  return {
    useReferenceFields: (config: {
      enabled: () => boolean; source: string; slot: string;
      rows: () => object[]; id: (record: object) => string | undefined; refreshKey?: () => unknown;
    }) => {
      if (config.slot === 'materialCustomers') options.customerRefresh = config.refreshKey;
      return {
        columns: computed(() => {
          if (!config.enabled()) return [];
          const values = new Map(config.rows().map((row) => [config.id(row), config.source + '/' + config.id(row)]));
          const read = (row: object) => config.id(row) && values.get(config.id(row)) || '—';
          return [{ title: config.source, dataIndex: config.slot, headerValue: read, companyDisplay: read }];
        }),
      };
    },
  };
});

it('物料投影只使用当前行实际授权的引用键，多客户逐项对应，原值不进入保存数据', () => {
  const entry: MaterialItemVO = {
    id: '9', version: 2, categoryId: '10', srmCategoryId: '11', supplierId: '12', supplierName: '旧厂',
    bindItemId: '13', clothingCategoryId: '14', voucherSubjectId: '15',
    customerIds: ['910000000000000012', '910000000000000013'], customerNames: ['甲', '乙'],
  };
  const manual: MaterialItemVO = { id: '12', version: 1, supplierName: '旧厂', customerNames: ['甲'] };
  const saved = JSON.stringify([entry, manual]);
  const hidden = reactive(new Set<string>());
  const fields = useMaterialReferences(() => [entry, manual], (key) => !hidden.has(key));
  const values = (row: MaterialItemVO) => fields.value.map((column) => column.companyDisplay(row));
  expect(values(entry)).toEqual([
    'materialCategory/10', 'srmDirectory/11', 'partnerSupplier/12',
    '甲 · customer/910000000000000012、乙 · customer/910000000000000013',
    'productItem/13', 'productCategory/14', 'supplySubject/15',
  ]);
  expect(values(manual)).toEqual(Array(7).fill('—'));
  expect(values({ ...entry, customerIds: ['not-loaded', '910000000000000013'] })[3]).toBe('乙 · customer/910000000000000013');
  expect(values({ ...entry, customerIds: ['not-loaded', 'not-visible'] })[3]).toBe('—');
  expect(fields.value[3].headerValue(manual)).toBe('');
  expect(fields.value[3].headerValue({ ...entry, customerIds: ['not-loaded'] })).toBe('');
  expect(fields.value[3].headerValue(entry)).toBe(values(entry)[3]);
  expect(new Set(fields.value.map((column) => column.dataIndex)).size).toBe(7);
  for (const key of ['customerNames', 'supplierArchiveName', 'supplierArchiveCode', 'bindItemName']) hidden.add(key);
  expect(values(entry)).toEqual(['materialCategory/10', 'srmDirectory/11', 'productCategory/14', 'supplySubject/15']);
  expect(JSON.stringify([entry, manual])).toBe(saved);
});

it('适用客户按真实响应刷新，同一客户再次查询会更新，临时详情数组不引起重复加载', () => {
  let rows = [{ customerIds: ['11'], customerNames: ['甲'] }];
  useCustomerReferences(() => rows, () => true);
  const initial = options.customerRefresh?.();
  expect(initial).toBe(rows);
  rows = rows.map(row => ({ ...row }));
  expect(options.customerRefresh?.()).not.toBe(initial);
  expect(options.customerRefresh?.()).toBe(rows);
  useCustomerReferences(() => [rows[0]], () => true, 'detail');
  const detail = options.customerRefresh?.();
  expect(detail).toBe(rows[0]);
  expect(options.customerRefresh?.()).toBe(detail);
  rows[0] = { ...rows[0] };
  expect(options.customerRefresh?.()).not.toBe(detail);
});
