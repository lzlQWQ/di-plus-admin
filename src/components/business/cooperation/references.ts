import { computed, toRaw } from 'vue';
import { useReferenceFields } from '/@/components/business/design/reference-fields';
import { canView, captions, configs, type Kind, type Line } from '/@/api/business/cooperation/cooperation-api';
import { useUserStore } from '/@/store/modules/system/user';

type Display = 'list' | 'detail';
type Scope<Row> = {
  source: string;
  label: string;
  slot: string;
  rows: () => readonly Row[];
  id: (row: Row) => unknown;
  enabled: () => boolean;
  view?: Display;
};

// 后端长整型主键只使用原始字符串。不要用单号、档案名称、手填色码或精度已丢失的 JS 数字反查。
export function referenceId(id: unknown) {
  return typeof id === 'string' && /^[1-9]\d*$/.test(id) ? id : undefined;
}

// 退料和核销由后端按领料行确定批次。未保存的行只关联本次读到的原批次，不把技术键写进草稿。
export function outsideLots() {
  const selected = new WeakMap<Line, { line: string; lot: string }>();
  function bind(row: Line, source: unknown, value: unknown) {
    const line = referenceId(source), lot = referenceId(value);
    if (line && lot && row.sourceLineId === line) selected.set(toRaw(row), { line, lot });
  }
  function id(row: Line) {
    if (!row.stockName || !row.sourceLineId) return;
    const match = selected.get(toRaw(row));
    return match ? match.line === row.sourceLineId ? match.lot : undefined : referenceId(row.stockId);
  }
  return { bind, id };
}

export function useProjection<Row>(scope: Scope<Row>) {
  const id = (row: Row) => referenceId(scope.id(row));
  const rows = computed(() => scope.enabled() ? scope.rows().filter(row => !!id(row)) : []);
  const enabled = () => !!rows.value.length;
  const projection = useReferenceFields<Row>({
    ...scope, rows: () => rows.value, id, enabled, view: scope.view ?? 'detail',
  });
  // 引用列仅供阅读。不加入原单的表头查询、导出、个性列设置或编辑数据。
  return computed(() => enabled() && !projection.loading.value && !projection.failed.value
    ? projection.columns.value.map(column => ({ ...column, headerQuery: 'resize' as const }))
    : []);
}

const single: Record<string, string> = {
  supplierId: 'partnerSupplier',
  factoryId: 'partnerFactory',
  processId: 'processOutsource',
  productionId: 'productionOrder',
  mpsId: 'mpsOrder',
  warehouseId: 'basicWarehouse',
  binId: 'basicLocation',
  contractId: 'basicCovenant',
  customerId: 'customer',
  styleId: 'productItem',
  skuId: 'productBarcode',
  // stockId 是 SupplyRecord 的主键。仅供库存源按入库记录范围核验，内部批次无对应数据。
  stockId: 'supplyInventory',
};

type Binding = {
  source: string;
  label: string;
  permitted?: () => boolean;
  matches?: (row: object) => boolean;
};

export function bindings(kind: Kind, key: string): Binding[] {
  const config = configs[kind];
  if (!config.headers.includes(key) && !config.columns.includes(key) && !(config.outside && key === 'stockId')) return [];
  if (key === 'sourceId') {
    return config.sources.map(origin => ({
      source: configs[origin].resource,
      label: configs[origin].title,
      permitted: () => canView(origin, 'number') && canView(origin, 'status'),
      matches: row => Reflect.get(row, 'sourceKind') == null || Reflect.get(row, 'sourceKind') === origin,
    }));
  }
  if (key === 'materialId') {
    return [false, true]
      .filter(accessory => !config.materialType || config.materialType === (accessory ? 'accessory' : 'fabric'))
      .map(accessory => {
        const source = accessory ? 'materialAccessory' : 'materialItem';
        return {
          source, label: accessory ? '辅料' : '面料',
          permitted: () => {
            const user = useUserStore();
            return user.hasPermission(accessory ? 'material:accessory:query' : 'material:item:query') &&
              ['code', 'name'].every(field => user.canViewField(source, field));
          },
          matches: row => Reflect.get(row, 'accessoryFlag') == null || Reflect.get(row, 'accessoryFlag') === accessory,
        };
      });
  }
  // productionLineId / sourceLineId / sourceBomId 是明细主键，不能替代单据、计划或档案主键。
  return single[key] ? [{ source: single[key], label: captions[key] }] : [];
}

export function useCooperationFields<Row extends object>(options: {
  kind: Kind;
  fields: readonly string[];
  rows: () => readonly Row[];
  visible: (field: string) => boolean;
  subject?: (row: Row) => object | undefined;
  view?: Display;
  option?: boolean;
}) {
  const groups = options.fields.flatMap(field =>
    bindings(options.kind, field).map(binding => useProjection<Row>({
      source: binding.source,
      label: binding.label,
      slot: field + '_' + binding.source,
      view: options.view,
      rows: options.rows,
      enabled: () => options.visible(field) && canView(options.kind, field) && (binding.permitted?.() ?? true),
      id: row => {
        const subject = options.subject ? options.subject(row) : row;
        if (!subject || binding.matches?.(subject) === false) return;
        return Reflect.get(subject, options.option ? 'value' : field);
      },
    }))
  );
  return computed(() => groups.flatMap(group => group.value));
}

export function referenceText<Row>(columns: readonly { title: string; companyDisplay: (row: Row) => string }[], row: Row) {
  return columns.flatMap(column => {
    const value = column.companyDisplay(row);
    return value && value !== '—' ? [column.title + ' ' + value] : [];
  }).join('　');
}
