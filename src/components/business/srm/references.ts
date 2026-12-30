import { computed } from 'vue';
import { useReferenceFields, type ReferenceOptions as Reference } from '/@/components/business/design/reference-fields';
import { useUserStore } from '/@/store/modules/system/user';
import type { Id } from '/@/types/id';

// 引用值只交给 RecordTable 显示，个人设置仅保存列元数据，后端筛选、草稿、快照和选中事件不含引用值。
export function useSrmReference<Row extends object>(options: Reference<Row>) {
  const projection = useReferenceFields<Row>({
    ...options,
    view: options.view ?? 'list',
    rows: () => (options.enabled() ? options.rows() : []),
  });
  return computed(() =>
    options.enabled() && !projection.failed.value && !projection.loading.value
      ? projection.columns.value.map((column) => ({ ...column, configurable: false }))
      : []
  );
}

export function referenceText<Row>(columns: readonly { title: string; companyDisplay: (row: Row) => string }[], row: Row) {
  return columns.map((column) => column.title + ' ' + column.companyDisplay(row)).join(' · ');
}

// 多选、树和已选明细一次按真实主键批读，保持控件 label 与 value 不变。
export function useIdReferences(options: Omit<Reference<{ id: Id }>, 'rows' | 'id'> & { ids: () => readonly Id[] | undefined }) {
  const rows = computed(() => (options.ids() ?? []).map((id) => ({ id })));
  const columns = useSrmReference({ ...options, rows: () => rows.value, id: (row) => row.id });
  const text = computed(() => {
    const values = new Map<Id, string>();
    if (columns.value.length) for (const row of rows.value) values.set(row.id, referenceText(columns.value, row));
    return values;
  });
  return (id?: unknown) => (typeof id === 'string' && text.value.get(id)) || '';
}

// 与 SrmSelectionDao.eligible 一致，只有分类主类枚举可以确定选商结果的档案类型。
export function archiveTypeOf(mainName?: string) {
  if (mainName === '加工厂') return 2;
  if (mainName === '面料' || mainName === '辅料') return 1;
}

// 仅用于后端已逐项核对过物料身份与主分类的选商行。面料和辅料各自鉴权。
export function useSelectionItems<Row extends { itemId?: Id; mainName?: string }>(
  rows: () => readonly Row[], enabled: () => boolean, current = false, view: 'list' | 'detail' = 'list',
  refreshKey?: () => unknown
) {
  function material(source: string, name: string) {
    const belongs = (row: Row) => row.mainName === name && !!row.itemId;
    return useSrmReference<Row>({
      source, slot: source, label: (current ? '当前' : '') + name, view,
      rows: () => rows().filter(belongs), refreshKey,
      enabled: () => enabled() && rows().some(belongs),
      id: (row) => (belongs(row) ? row.itemId : undefined),
    });
  }
  const fabric = material('materialItem', '面料');
  const accessory = material('materialAccessory', '辅料');
  return computed(() => [...fabric.value, ...accessory.value]);
}

// ProfileService 以 archiveId 作为准入档案主键。未分型的关联由后端按 partner_archive.archive_type
// 和各来源的数据范围独立判定。分型字段隐藏时不退回未分型方式，也不按名称推断。
export function usePartyReferences<Row extends object>(
  options: Pick<Reference<Row>, 'rows' | 'id' | 'enabled' | 'view' | 'refreshKey'> & {
    type?: (row: Row) => 1 | 2 | 'both' | undefined;
    profile?: boolean | (() => boolean);
    current?: boolean;
  }
) {
  const user = useUserStore();
  const label = (name: string) => (options.current ? '当前' : '') + name;
  function partner(type: 1 | 2, source: string, name: string, permission: string) {
    const correct = (row: Row) => {
      const kind = options.type ? options.type(row) : 'both';
      return kind === 'both' || kind === type;
    };
    return useSrmReference<Row>({
      source, slot: source, label: label(name), view: options.view,
      enabled: () => options.enabled() && user.hasPermission(permission) && user.canViewField(source, 'name')
        && options.rows().some(correct),
      rows: () => options.rows().filter(correct), refreshKey: options.refreshKey,
      id: (row) => (correct(row) ? options.id(row) : undefined),
    });
  }
  const supplier = partner(1, 'partnerSupplier', '供应商', 'partner:supplier:query');
  const factory = partner(2, 'partnerFactory', '加工厂', 'partner:factory:query');
  const profile = useSrmReference<Row>({
    source: 'srmProfile', slot: 'srmProfile', label: label('准入档案'), view: options.view,
    enabled: () => (typeof options.profile === 'function' ? options.profile() : options.profile !== false)
      && options.enabled() && user.hasPermission('srm:profile:query'),
    rows: options.rows, id: options.id, refreshKey: options.refreshKey,
  });
  return computed(() => [...supplier.value, ...factory.value, ...profile.value]);
}

export function partyType(type?: 'SUPPLIER' | 'FACTORY') {
  return type === 'SUPPLIER' ? 1 : type === 'FACTORY' ? 2 : 'both';
}

// 多选按原 ID 顺序逐项对应，缺失值保留占位，不能把后一项的值错列到前一项。
export function useCategoryGroup<Row extends object>(
  options: Pick<Reference<Row>, 'rows' | 'enabled' | 'view' | 'refreshKey'> & { ids: (row: Row) => readonly Id[] | undefined }
) {
  const rows = computed(() => options.rows().flatMap((row) => (options.ids(row) ?? []).map((id) => ({ id }))));
  const columns = useSrmReference<{ id: Id }>({
    source: 'srmDirectory', slot: 'categories', label: '当前供货分类', view: options.view,
    rows: () => rows.value, id: (row) => row.id, enabled: options.enabled, refreshKey: options.refreshKey,
  });
  return computed(() => columns.value.map((column) => {
    const display = (row: Row) => options.ids(row)?.map((id) => column.companyDisplay({ id })).join('、') || '—';
    return { ...column, companyDisplay: display, headerValue: display };
  }));
}

type Evaluation = {
  archiveId?: Id;
  categoryId?: Id;
  relationId?: Id;
  applicationId?: Id;
  ruleId?: Id;
};

// srmScore 扩展值归属评分申请，不使用评分结果 ID、评估任务 ID 或组合 ID 代查。
export function useEvaluationReferences<Row extends Evaluation>(
  options: Pick<Reference<Row>, 'rows' | 'enabled' | 'view'> & {
    field: (key: string) => boolean;
    mode: 'review' | 'score' | 'application' | (() => 'application' | 'score');
    type?: () => 'SUPPLIER' | 'FACTORY' | undefined;
  }
) {
  const mode = () => (typeof options.mode === 'function' ? options.mode() : options.mode);
  const visible = (key: string) => options.enabled() && options.field(key);
  const party = usePartyReferences<Row>({
    ...options, current: true, id: (row) => row.archiveId, type: () => partyType(options.type?.()),
    enabled: () => visible('archiveId') && options.field('archiveName'),
  });
  function project(source: string, label: string, key: keyof Evaluation, allowed: () => boolean) {
    return useSrmReference<Row>({
      source, slot: key, label, view: options.view, rows: options.rows, id: (row) => row[key],
      enabled: () => allowed() && visible(key),
    });
  }
  const relation = project('srmRelation', '当前供货组合', 'relationId', () => true);
  const category = project('srmDirectory', '当前供货分类', 'categoryId', () => mode() === 'score' && options.field('categoryName'));
  const rule = project('srmRules', '评分规则', 'ruleId', () => mode() !== 'review');
  const source = project('srmScore', '来源评分申请', 'applicationId', () => mode() !== 'application');
  return computed(() => [...party.value, ...relation.value, ...category.value, ...rule.value, ...source.value]);
}
