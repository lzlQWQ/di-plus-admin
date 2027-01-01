import { canQueryItem } from '/@/api/business/product/item/item-stage';
import { computed, getCurrentInstance, isReactive, onActivated, onDeactivated, onScopeDispose, ref, shallowRef, toRaw, watch } from 'vue';
import { getRequest } from '/@/lib/axios';
import { captureSession, isCurrentSession, type SessionSnapshot } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import { inspectionIncludesMps, modules, mpsSourceVisible, workspaceRights, type Module } from './modules';
import type { Visible } from './page-design';
import { published } from './published';

type View = 'list' | 'detail';
type Definition = { code: string; label: string; searchable?: boolean };
type Projection = { columns: Definition[]; rows: { id: string; values: Record<string, string> }[] };
type FieldMap = ReturnType<typeof useUserStore>['fieldPermissionMap'];

export type ReferenceColumn<Row> = {
  key: string;
  dataIndex: string;
  title: string;
  width: number;
  reference: true;
  localFilter?: boolean;
  owner?: string;
  fieldCode?: string;
  fieldLabel?: string;
  headerQuery: 'resize';
  headerValue(row: Row): string;
  companyDisplay(row: Row): string;
};
export type ReferenceOptions<Row> = {
  source: string | (() => string | undefined);
  label: string;
  slot: string;
  enabled: () => boolean;
  rows: () => readonly Row[];
  id: (row: Row) => string | null | undefined;
  view?: View;
  /** 仅调用方已提供完整本地集合时启用。可见页、候选和服务端分页不能开启。 */
  completeRows?: boolean;
  refreshKey?: () => unknown;
};

const notes = new Set<Module>([
  'cooperationOutsideNote', 'mpsCostNote', 'orderTrackNote', 'purchaseProgressNote', 'financeLedgerNote', 'financeMonthCost',
  'stockFinishedNote', 'stockMaterialMonthNote', 'stockMonthNote', 'stockReportNote', 'stockSummaryNote', 'stockWarningNote',
]);
// 与 PageModule.stock() 一致。装箱、运输、来料等独立业务各自核验仓库，不按模块名前缀一概判断。
const stockDocuments = new Set<Module>([
  'stockTransfer', 'stockCount', 'stockAdjust', 'stockOtherin', 'stockOtherout', 'stockSale', 'stockRoll', 'stockSafety',
  'stockSelfin', 'stockFactoryreject', 'stockAllocate', 'stockSalereturn', 'stockConsumecount', 'stockConsumein',
  'stockConsumeout', 'stockConsumetransfer', 'stockFrame', 'stockToolcount', 'stockToolin', 'stockToolout', 'stockTooltransfer',
]);
function supported(input: string | undefined): input is Module {
  // 报表备注以业务组合键读取，不能把批次或明细的主键当成备注主键。
  return !!input && Object.hasOwn(modules, input) && !notes.has(input as Module);
}

type ReferenceAccess = Pick<ReturnType<typeof useUserStore>, 'permissionsReady' | 'dynamicResources' | 'hasPermission' | 'canViewField'>;

export function canReferenceSource(input: string | undefined, user: ReferenceAccess): input is Module {
  if (!user.permissionsReady || !supported(input) || !user.dynamicResources?.has(modules[input].source)) return false;
  if (!workspaceRights(input, user).query) return false;
  if (['productItem', 'productBarcode', 'productPrice'].includes(input) && !canQueryItem(user)) return false;
  // 仅预判空列请求也要满足的条件。记录归属、可见仓库和逐行关联由原业务服务核验。
  const can = (permission: string) => user.hasPermission(permission);
  const view = (resource: string, ...keys: string[]) => keys.every(key => user.canViewField(resource, key));
  const warehouse = () => can('basic:warehouse:query') && view('basicWarehouse', 'code', 'name');
  if (stockDocuments.has(input)) return warehouse();
  switch (input) {
    case 'workstationPlan':
      return can('mps:order:query') && view('mpsOrder', 'number', 'status') && view(input, 'mode', 'mpsId') &&
        ((can('personnel:team:query') && view(input, 'teamId') && view('personnelTeam', 'name')) ||
          (can('workstation:equipment:query') && view(input, 'groupId') && view('workstationEquipment', 'name', 'status', 'parentId')));
    case 'mpsSample':
      // 样衣借还的原业务服务在空键读取列定义时也核验库存和制单入口。
      return can('stock:otherout:query') && can('stock:finished:query') && can('basic:warehouse:query') && can('mps:order:query');
    case 'productLabel':
      return canQueryItem(user) && can('product:barcode:query');
    case 'annualAllocation':
      return can('annual:plan:query') && view('annualPlan', 'number') && view('annualAllocation', 'planId');
    case 'productPattern':
      return canQueryItem(user) && view('productItem', 'code') && view(input, 'itemId');
    case 'productPriceRatio':
      return can('basic:warehouse:query') && can('product:category:query') &&
        view('basicWarehouse', 'name') && view('productCategory', 'name');
    case 'productItemRoute':
    case 'supplyBom':
    case 'supplySubstitute':
      return canQueryItem(user) && view('productItem', 'code', 'name');
    case 'attendanceRecord':
    case 'workpaySheet':
      return can('personnel:employee:query') && view('personnelEmployee', 'name') &&
        (input !== 'workpaySheet' || view(input, 'employeeId'));
    case 'personnelCapacity':
      return can('personnel:team:query') && view('personnelTeam', 'name') && view(input, 'teamId');
    case 'qualityPhysical':
      return view(input, 'sourceId', 'sourceType');
    case 'stockIncoming':
      return can('basic:warehouse:query') && view('basicWarehouse', 'name') && can('customer:archive:query') && view('customer', 'name');
    case 'pieceStock':
      return warehouse() && view('basicWarehouse', 'type') && can('cutting:plan:query');
    case 'dispatchJob':
      return can('cutting:plan:query') && can('personnel:employee:query') && can('process:operation:query') &&
        view('personnelEmployee', 'name') && view('cuttingPlan', 'ticketNo') && view('processOperation', 'name');
    case 'cuttingPlan':
      return can('mps:order:query') && can('order:productionorder:query') && canQueryItem(user) &&
        view(input, 'mpsLineId') && view('mpsOrder', 'number', 'status', 'productionId', 'lines', 'productionLineId', 'quantity') &&
        view('productionOrder', 'orderNo', 'status', 'adjustmentStatus', 'lines') &&
        view('productionOrderLine', 'itemId', 'quantity') && view('productItem', 'code');
    case 'srmProfile':
    case 'srmProfileChange':
      return view('srmProfile', 'archiveType') && (input !== 'srmProfile' || view('srmProfile', 'admitted')) &&
        (can('partner:supplier:query') && can('partner:supplier:detail') || can('partner:factory:query') && can('partner:factory:detail'));
    case 'partnerAccountChange':
    case 'srmRelation':
    case 'srmRelationChange':
    case 'srmScore':
      return (can('partner:supplier:query') && view('partnerSupplier', 'name') &&
        (input !== 'partnerAccountChange' || can('partner:supplier:accountQuery'))) ||
        (can('partner:factory:query') && view('partnerFactory', 'name', 'code') &&
        (input !== 'partnerAccountChange' || can('partner:factory:accountQuery')));
    default:
      return true;
  }
}

/** 已获来源列权后，按原业务取值条件决定能否传主键。仅有列权时保留表头，单元格留空。 */
function canReferenceRows(source: Module, user: ReferenceAccess) {
  if (source === 'mpsOrder') return user.canViewField(source, 'lines') && mpsSourceVisible(user);
  if (source === 'mpsSample') {
    // 复核成品批次与制单历史行。只提交授权原借出单主键，仓库、款号及记录归属仍由服务端求交。
    const view = (resource: string, ...keys: string[]) => keys.every(key => user.canViewField(resource, key));
    return mpsSourceVisible(user) && canQueryItem(user) && user.hasPermission('product:barcode:query') &&
      view('stockOtherout', 'lines', 'warehouseId', 'lotId', 'mpsLineId', 'skuId', 'styleId', 'color', 'size') &&
      view('stockFinished', 'warehouseName', 'itemCode', 'itemName', 'batch', 'mpsNo', 'skuId', 'color', 'size') &&
      view('basicWarehouse', 'code', 'name') && view('productItem', 'name', 'colors', 'sizes', 'skus') &&
      view('productBarcode', 'itemId', 'itemColorId', 'itemSizeId') && view('productionOrderLine', 'color', 'sizeName') &&
      view('mpsOrder', 'lines', 'number', 'status', 'productionLineId', 'itemId', 'color', 'sizeName');
  }
  // 检验服务会对已启用的制单分支求可见范围。只有样单权限时不需要生产订单权。
  if (source === 'finishedInspection') return !inspectionIncludesMps(user) || mpsSourceVisible(user);
  if (source === 'materialPricing') {
    return user.canViewField(source, 'materialId') && (['materialItem', 'materialAccessory'] as const).some(material =>
      user.hasPermission(modules[material].permission + ':query') &&
      user.canViewField(material, 'code') && user.canViewField(material, 'name'));
  }
  return true;
}

function validId(id: string | null | undefined): id is string {
  return typeof id === 'string' && /^[1-9]\d{0,18}$/.test(id) && (id.length < 19 || id <= '9223372036854775807');
}

type Context = {
  source: Module;
  view: View;
  session: SessionSnapshot;
  permission: string;
  fields: FieldMap;
  revision?: number;
};
function same(a: Context, b: Context) {
  return a.source === b.source && a.view === b.view && a.permission === b.permission && a.fields === b.fields &&
    a.revision === b.revision && a.session.generation === b.session.generation &&
    a.session.loginStamp === b.session.loginStamp && a.session.token === b.session.token;
}
type Request = {
  ids: string[];
  completeRows: boolean;
  active: () => boolean;
  done: (value: Projection) => void;
  fail: () => void;
};
type Batch = { context: Context; requests: Request[] };

// 只合并同一轮视图更新产生的请求。结果不进入全局缓存、表单对象或个人列配置。
const pending: Batch[] = [];
const waiting: (() => void)[] = [];
let running = 0;
async function limited<T>(active: () => boolean, load: () => Promise<T>): Promise<T | undefined> {
  if (running >= 4) await new Promise<void>(resume => waiting.push(resume));
  else running++;
  try {
    if (!active()) return;
    return await load();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}
function loadPage(context: Context, ids: string[], active: () => boolean) {
  return limited(active, async (): Promise<Projection> => {
    const { data } = await getRequest('/admin/pageFields/' + context.source + '/references', {
      view: context.view,
      ...(ids.length ? { ids: ids.join(',') } : {}),
    }) as unknown as { data: Projection };
    if (!Array.isArray(data?.columns) || !Array.isArray(data?.rows)) throw new Error('引用字段响应不完整');
    const keys = new Set(ids);
    return {
      columns: data.columns.filter(c => typeof c?.code === 'string' && /^ext_[a-zA-Z0-9_]+$/.test(c.code) && typeof c.label === 'string' && c.label)
        .map(({ code, label }) => ({ code, label })),
      rows: data.rows.filter(row => keys.has(row?.id) && row.values && typeof row.values === 'object'),
    };
  });
}

// 批读响应仅含显示键及标题。只有完整本地明细可按原档允许筛选的列过滤，不把条件送入单据查询。
async function localColumns(context: Context, columns: Definition[], active: () => boolean) {
  try {
    const allowed = await limited(active, async () => {
      const { data } = await getRequest('/admin/pageFields/' + context.source + '/extensions') as unknown as {
        data: { fields: Visible[]; revision: number; appearance?: { hidden?: string[] } };
      };
      if (!Number.isSafeInteger(data.revision) || data.revision < (context.revision ?? 0)) return;
      return new Set(data.fields.filter(({ field }) => field.active === true && field.searchable === true && field.inList === true &&
        !field.anchor.startsWith('rows.') && !data.appearance?.hidden?.includes(field.code)).map(({ field }) => field.code));
    });
    if (allowed) return columns.map(column => ({ ...column, searchable: allowed.has(column.code) }));
  } catch {
    // 请求层已提示失败。仍可浏览已授权文本，但不启用未经核实的筛选。
  }
  return columns;
}

async function flush(batch: Batch) {
  pending.splice(pending.indexOf(batch), 1);
  const requests = batch.requests.filter(item => {
    if (item.active()) return true;
    item.fail();
    return false;
  });
  if (!requests.length) return;
  const ids = [...new Set(requests.flatMap(item => item.ids))];
  const active = () => requests.some(request => request.active());
  let output: Projection | undefined;
  try {
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    if (!chunks.length) chunks.push([]);
    const pages = await Promise.all(chunks.map(keys => loadPage(batch.context, keys, active)));
    if (!active()) return;
    const first = pages[0];
    // 分页间发生发布或收权时，不能复用上一批显示名或混合两版字段。
    if (!first || pages.some(p => JSON.stringify(p?.columns) !== JSON.stringify(first.columns))) {
      throw new Error('引用字段已更新');
    }
    const wantsFilter = () => requests.some(request => request.completeRows && request.active());
    const columns = first.columns.length && batch.context.view === 'list' && wantsFilter()
      ? await localColumns(batch.context, first.columns, wantsFilter) : first.columns;
    output = { columns, rows: pages.flatMap(p => p?.rows ?? []) };
  } catch {
    // 网络错误已有统一提示，控件也保留可重试状态。
  } finally {
    const byId = new Map(output?.rows.map(row => [row.id, row]));
    for (const request of requests) {
      if (!output || !request.active()) request.fail();
      else request.done({ columns: output.columns, rows: request.ids.flatMap(id => byId.get(id) ?? []) });
    }
  }
}
function read(context: Context, ids: string[], active: () => boolean, completeRows: boolean): Promise<Projection | undefined> {
  return new Promise(resolve => {
    let batch = pending.find(b => same(b.context, context));
    if (!batch) {
      const next: Batch = { context, requests: [] };
      pending.push(next);
      queueMicrotask(() => void flush(next));
      batch = next;
    }
    // 失效请求也要结束等待，防止已离开页面的 reload 一直悬挂。
    batch.requests.push({ ids, active, completeRows, done: resolve, fail: () => resolve(undefined) });
  });
}

/** 读取当前可见档案的授权显示文本。手填行保留列头，绝不按名称、编码或行号猜测主键。 */
export function useReferenceFields<Row>(options: ReferenceOptions<Row>) {
  const user = useUserStore();
  const enabled = ref(true);
  const busy = ref(false);
  const error = ref(false);
  const result = shallowRef<{ context: Context; columns: Definition[]; values: Map<string, Record<string, string>> }>();
  const allowed = computed(() => {
    const input = typeof options.source === 'function' ? options.source() : options.source;
    return canReferenceSource(input, user) ? input : undefined;
  });
  const available = computed(() => !!allowed.value);
  const source = computed(() => enabled.value && user.permissionsReady && options.enabled() ? allowed.value : undefined);
  const context = computed<Context | undefined>(() => {
    const resource = source.value;
    if (!resource) return;
    return {
      source: resource,
      view: options.view ?? 'list',
      session: captureSession(),
      permission: user.permissionVersion,
      fields: user.fieldPermissionMap,
      revision: published.value[modules[resource].source],
    };
  });
  // 原单回读可能保留同一组来源主键。观察真实响应行身份，纯展示时临时拼装的行不触发重载。
  const identities = new WeakMap<object, number>();
  let identity = 0;
  const noRows: readonly Row[] = [];
  const rows = computed(() => source.value && canReferenceRows(source.value, user) ? options.rows() : noRows);
  const keys = computed(() => [...new Set(rows.value.map(options.id).filter(validId))].sort().join(','));
  const generation = computed(() => options.refreshKey ? undefined : rows.value.flatMap(row => {
    if (!isReactive(row)) return [];
    const raw = toRaw(row) as object;
    if (!identities.has(raw)) identities.set(raw, ++identity);
    return [identities.get(raw)!];
  }).sort((a, b) => a - b).join(','));
  const selected = computed(() => new Set(keys.value.split(',')));
  let sequence = 0;
  const current = (binding: Context) => context.value === binding && isCurrentSession(binding.session);
  async function reload() {
    const turn = ++sequence;
    const binding = context.value;
    const key = keys.value;
    error.value = false;
    busy.value = false;
    if (!binding || !current(binding)) {
      result.value = undefined;
      return;
    }
    const previous = result.value;
    result.value = previous?.context === binding
      ? { context: binding, columns: previous.columns, values: new Map() }
      : undefined;
    busy.value = true;
    const active = () => turn === sequence && current(binding) && keys.value === key;
    const data = await read(binding, key ? key.split(',') : [], active, options.completeRows === true);
    if (turn !== sequence) return;
    busy.value = false;
    if (!active() || !data) {
      result.value = undefined;
      error.value = active();
      return;
    }
    result.value = {
      context: binding,
      columns: data.columns,
      values: new Map(data.rows.map(row => [row.id, row.values])),
    };
  }
  watch([context, keys, generation, () => source.value && options.refreshKey?.()], () => void reload(), { immediate: true });
  if (getCurrentInstance()) {
    onActivated(() => { enabled.value = true; });
    onDeactivated(() => { enabled.value = false; });
  }
  onScopeDispose(() => {
    sequence++;
    enabled.value = false;
    result.value = undefined;
    busy.value = false;
  });

  const columns = computed<ReferenceColumn<Row>[]>(() => {
    const page = result.value;
    if (!page || !current(page.context)) return [];
    const resource = page.context.source;
    const owner = modules[resource].source;
    return page.columns.filter(field => user.canViewField(owner, field.code)).map(field => {
      const key = ['reference', options.slot, resource, field.code].join('.');
      const title = options.label ? options.label + '·' + field.label : field.label;
      const value = (row: Row) => {
        // 列设置、弹层可能持有旧回调。离开当前范围或切换会话后也必须立即失效。
        if (result.value !== page || !current(page.context) || !user.canViewField(owner, field.code)) return '';
        const id = options.id(row);
        if (!validId(id) || !selected.value.has(id)) return '';
        const item = page.values.get(id)?.[field.code];
        return typeof item === 'string' ? item : '';
      };
      return {
        key, dataIndex: key, title, width: Math.min(272, Math.max(156, title.length * 15 + 52)),
        headerQuery: 'resize', reference: true,
        localFilter: options.completeRows === true && page.context.view === 'list' && field.searchable === true,
        owner, fieldCode: field.code, fieldLabel: field.label,
        headerValue: value,
        companyDisplay: row => value(row) || '—',
      };
    });
  });
  return { columns, available, loading: computed(() => busy.value), failed: computed(() => error.value), reload };
}
