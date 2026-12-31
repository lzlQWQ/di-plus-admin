import { computed, watch, type Ref } from 'vue';
import { useUserStore } from '/@/store/modules/system/user';
import { modules, type Module } from '/@/components/business/design/modules';
import { useReferenceFields, type ReferenceColumn } from '/@/components/business/design/reference-fields';
import type { SavedColumn, TableColumn } from '/@/components/support/table-operator/table-column-merge';
import type { Id } from '/@/types/id';
import { usePartyTable } from './party-fields';

type Archive = 'partnerFactory' | 'partnerSupplier' | 'customer';
interface Link {
  field: string;
  anchor: string;
  source: Module;
  label: string;
  permissions: string[];
  target?: string;
  either?: boolean;
}
const country: Link = { field: 'countryId', anchor: 'countryName', source: 'basicCountry', label: '国家地区', permissions: ['name'] };
const currency: Link = { field: 'currencyId', anchor: 'currencyName', source: 'basicCurrency', label: '币种', permissions: ['name', 'code'] };
const subject: Link = {
  field: 'voucherSubjectId', anchor: 'voucherSubjectName', source: 'supplySubject', label: '凭证科目', permissions: ['name', 'number', 'status'],
};
const partners: Link[] = [
  currency,
  { field: 'covenantId', anchor: 'covenantName', source: 'basicCovenant', label: '合同条款', permissions: ['name', 'covenantType'] },
  { field: 'orderCompanyIds', anchor: 'orderCompanyNames', source: 'basicCompany', label: '接单公司', permissions: ['name', 'code'] },
];
const links: Record<Archive, Link[]> = {
  customer: [
    country, subject,
    { ...currency, field: 'defaultCurrencyId', anchor: 'defaultCurrencyName', label: '默认币种' },
    { field: 'parentCompanyId', anchor: 'parentCompanyName', source: 'customer', label: '总公司', permissions: ['name'] },
    { field: 'warehouseId', anchor: 'warehouseName', source: 'basicWarehouse', label: '默认仓库', permissions: ['name'] },
    { field: 'brandIds', anchor: 'brandNames', source: 'productBrand', label: '品牌', permissions: ['name'] },
    { field: 'factoryId', anchor: 'factoryName', source: 'partnerFactory', label: '关联加工厂', permissions: ['name'] },
  ],
  partnerSupplier: [
    ...partners, country, subject,
    { field: 'categoryIds', anchor: 'categoryNames', source: 'partnerSupplierCategory', label: '供应商分类', permissions: ['name', 'code'], either: true },
  ],
  partnerFactory: [
    ...partners,
    { ...country, anchor: 'countryRegion', target: 'countryRegion' },
    { field: 'categoryIds', anchor: 'categoryNames', source: 'partnerFactoryCategory', label: '加工厂分类', permissions: ['name', 'code'], either: true },
    { field: 'payCompanyId', anchor: 'payCompanyName', source: 'basicCompany', label: '付款公司', permissions: ['name', 'code'] },
    { field: 'customerId', anchor: 'customerName', source: 'customer', label: '关联客户', permissions: ['name'] },
    { field: 'processIds', anchor: 'processNames', source: 'processOutsource', label: '外发工序', permissions: ['name'] },
    { field: 'nodeIds', anchor: 'nodeNames', source: 'apsNode', label: '生产节点', permissions: ['name'] },
  ],
};

/** 合并同一行的多选项时保持顺序。无权或历史缺失的值留空位，不拿名称反推关联。 */
export function formatReferences(values: string[]) {
  return values.some(Boolean) ? values.map((value) => value || '—').join('、') : '';
}

// “列表设置”按钮权限只控制齿轮入口，未挂载 TableOperator 时按公司默认列读取引用列，不冻结或沿用旧个人隐藏。
// 撤权时子组件 onBeforeUnmount 的 undefined 晚于 pre-watch 到达，由返回的包装函数统一按当前 canSettings 归一。
export function useArchiveSettingsFallback(canSettings: Readonly<Ref<boolean>>, changed: (settings?: readonly SavedColumn[]) => void) {
  const apply = (settings?: readonly SavedColumn[]) => changed(canSettings.value ? settings : []);
  watch(canSettings, (ok) => {
    if (!ok) apply([]);
  }, { immediate: true });
  return apply;
}

export function useArchiveTable<Row extends object, Column extends TableColumn>(
  owner: Archive,
  rows: () => readonly Row[],
  columns: () => Column[],
  arranged: () => readonly { dataIndex?: string; personalOrder?: boolean }[],
  layoutReady: () => boolean = () => true
) {
  const user = useUserStore();
  const current = computed(rows);
  function references(): Record<string, readonly ReferenceColumn<Row>[]> {
    return Object.fromEntries(groups.map(({ anchor, projected }) => [anchor, projected.value]));
  }
  const table = usePartyTable<Row, Column>(columns, arranged, references, layoutReady);
  const groups = links[owner].map(({ field, anchor, source, label, target, permissions, either }) => {
    const view = (key: string) => user.canViewField(source, key);
    const enabled = () => user.permissionsReady && table.visible(anchor) &&
      user.hasPermission(modules[owner].permission + ':query') && user.canViewField(owner, target ?? field) &&
      user.hasPermission(modules[source].permission + ':query') && (either ? permissions.some(view) : permissions.every(view));
    function keys(row: Row): (Id | undefined)[] {
      const raw: unknown = Reflect.get(row, field);
      const values = field.endsWith('Ids') ? (Array.isArray(raw) ? raw : []) : [raw];
      return values.map((key) => typeof key === 'string' ? key : undefined);
    }
    const reference = useReferenceFields<Id | undefined>({
      source, label, slot: field, enabled,
      rows: () => current.value.flatMap(keys), id: (id) => id, refreshKey: () => current.value,
    });
    const projected = computed<ReferenceColumn<Row>[]>(() => {
      if (!enabled() || reference.failed.value || reference.loading.value) return [];
      return reference.columns.value.map((column) => {
        const value = (row: Row) => enabled() ? formatReferences(keys(row).map((key) => key ? column.headerValue(key) : '')) : '';
        return { ...column, headerValue: value, companyDisplay: (row: Row) => value(row) || '—' };
      });
    });
    return { anchor, projected };
  });
  return table;
}
