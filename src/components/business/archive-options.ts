import isEqual from 'lodash/isEqual';
import type { Id } from '/@/types/id';
import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
import { salesApi } from '/@/api/business/sales/order/order-api';
import { mpsApi } from '/@/api/business/mps/order/order-api';
import { sampleApi, type Kind as SampleKind } from '/@/api/business/sample/sample-api';
import { taskId } from '/@/api/business/sample/task-source';
import { supplierApi } from '/@/api/business/partner/supplier/supplier-api';
import { factoryApi } from '/@/api/business/partner/factory/factory-api';
import { materialItemApi, materialAccessoryApi } from '/@/api/business/material/item/item-api';
import { allocationOptions, type AllocationRequest } from '/@/components/business/stock/allocation-options';
import { basicOptions, type PartnerRequest } from '/@/components/business/partner-options';
import type { OrderSource } from '/@/components/business/order/reference-columns';
import type { Option } from '/@/api/business/cooperation/cooperation-api';
import { entryNote, entryOptions, entryTable, type CooperationRequest } from '/@/components/business/cooperation/entry-options';

type SampleField = 'styleId' | 'customerId' | 'factoryId' | 'sourceId' | 'color' | 'size' | 'orderLineId';
export type ArchiveRequest =
  | PartnerRequest
  | AllocationRequest
  | CooperationRequest
  | { kind: 'sales'; field: 'customerId' | 'skuId' }
  | { kind: 'mps' }
  | { kind: 'sample'; module: SampleKind; field: SampleField; parent?: string }
  | { kind: 'partner'; field: 'supplier' | 'factory' }
  | { kind: 'material'; fabric: boolean; showCode: boolean; showName: boolean; supplyArchiveId?: Id };

export interface ArchiveOption {
  id: Id;
  label: string;
  code?: string;
  name?: string;
  itemId?: Id;
  version?: number;
  color?: string;
  size?: string;
  deliveryDate?: string;
  cooperation?: Option;
  note?: string;
}
type View = (resource: string, field: string) => boolean;
export interface Candidates {
  rows: ArchiveOption[];
  total: number;
  local: boolean;
}
const ids = TABLE_ID_CONST.EMBEDDED;
const sampleTables = {
  styleId: ids.SAMPLE_ITEM_BROWSER, customerId: ids.SAMPLE_CUSTOMER_BROWSER,
  factoryId: ids.SAMPLE_FACTORY_BROWSER, sourceId: ids.SAMPLE_ORDER_BROWSER,
  color: ids.SAMPLE_COLOR_BROWSER, size: ids.SAMPLE_SIZE_BROWSER,
  orderLineId: ids.SAMPLE_ORDER_LINE_BROWSER,
};
const sampleSources: Partial<Record<SampleField, OrderSource>> = {
  customerId: 'customer', styleId: 'productItem', factoryId: 'partnerFactory',
};

export function sampleRequest(module: SampleKind, field: string, parent?: string): ArchiveRequest | undefined {
  if (field === 'styleId' || field === 'customerId' || field === 'factoryId' || field === 'sourceId')
    return { kind: 'sample', module, field };
  if (field === 'orderLineId' && module === 'schedule' && taskId(parent)) return { kind: 'sample', module, field, parent };
  // 款色和尺码是文字快照，必须跟随真实父款或借用来源，不能按同名关联公共档案。
  if ((field === 'color' || field === 'size') && parent) return { kind: 'sample', module, field, parent };
}

export function describeArchive(request: ArchiveRequest): { tableId: number; source?: OrderSource } {
  switch (request.kind) {
    case 'partnerBasic':
      return request.field === 'covenantId' ? { tableId: ids.PARTNER_COVENANT_BROWSER, source: 'basicCovenant' }
        : { tableId: ids.PARTNER_CURRENCY_BROWSER, source: 'basicCurrency' };
    case 'allocate':
      return request.field === 'customerId' ? { tableId: ids.ALLOCATE_CUSTOMER_BROWSER, source: 'customer' }
        : { tableId: ids.ALLOCATE_WAREHOUSE_BROWSER, source: 'basicWarehouse' };
    case 'cooperation': return { tableId: entryTable(request.field) };
    case 'sales':
      return request.field === 'customerId' ? { tableId: ids.SALES_CUSTOMER_BROWSER, source: 'customer' }
        : { tableId: ids.SALES_SKU_BROWSER, source: 'productBarcode' };
    case 'mps': return { tableId: ids.MPS_ORDER_BROWSER, source: 'productionOrder' };
    case 'sample': return { tableId: sampleTables[request.field], source: sampleSources[request.field] };
    case 'partner':
      return request.field === 'factory' ? { tableId: ids.ORDER_FACTORY_BROWSER, source: 'partnerFactory' }
        : { tableId: ids.ORDER_SUPPLIER_BROWSER, source: 'partnerSupplier' };
    case 'material':
      return request.fabric ? { tableId: ids.ORDER_FABRIC_BROWSER, source: 'materialItem' }
        : { tableId: ids.ORDER_ACCESSORY_BROWSER, source: 'materialAccessory' };
  }
}

export function archiveColumns(request: ArchiveRequest, label: string, view: View) {
  const columns = [];
  const column = (title: string, dataIndex: string, width: number) => ({ title, dataIndex, width, headerQuery: 'resize' as const });
  if (request.kind === 'material') {
    if (request.showCode) columns.push(column(label + '编码', 'code', 170));
    if (request.showName) columns.push(column(label + '名称', 'name', 260));
  } else if (request.kind === 'partner') {
    if (view(request.field === 'factory' ? 'partnerFactory' : 'partnerSupplier', 'code')) columns.push(column('编码', 'code', 160));
    columns.push(column(label + '名称', 'name', 270));
  } else {
    columns.push(column(label, 'label', 300));
    if (request.kind === 'cooperation') {
      const note = entryNote(request);
      if (note) columns.push(column(note, 'note', request.field === 'stockId' ? 140 : 220));
    }
    if (request.kind === 'mps' && view('productionOrder', 'deliveryDate') && view('mpsOrder', 'dueDate'))
      columns.push(column('交期', 'deliveryDate', 135));
    if (request.kind === 'sales' && request.field === 'skuId') {
      columns.push(column('颜色', 'color', 120), column('尺码', 'size', 110));
    }
  }
  return columns;
}

function selectable(row: object) {
  return !('disabledFlag' in row) || row.disabledFlag === false;
}
function validRows(rows: ArchiveOption[]) {
  const counts = new Map<Id, number>();
  for (const row of rows) counts.set(row.id, (counts.get(row.id) ?? 0) + 1);
  return rows.filter(row => typeof row.id === 'string' && row.id.trim() && row.id === row.id.trim() &&
    typeof row.label === 'string' && row.label.trim() && counts.get(row.id) === 1 && selectable(row.cooperation ?? row));
}
function local(rows: ArchiveOption[]): Candidates {
  const visible = validRows(rows);
  return { local: true, rows: visible, total: visible.length };
}

// 业务选项接口有独立的来源、状态与行级可见范围。仅在本次关键词返回的结果内翻页。
export async function archiveOptions(request: ArchiveRequest, word: string, pageNum: number, pageSize: number, view: View, exactId?: Id): Promise<Candidates> {
  const keyword = word.trim() || undefined;
  switch (request.kind) {
    case 'partnerBasic': return local(await basicOptions(request, keyword));
    case 'allocate': return local(await allocationOptions(request, keyword));
    case 'cooperation': return local(await entryOptions(request, keyword));
    case 'sales': {
      const { data } = await salesApi.options(request.field, exactId ? undefined : keyword, exactId);
      return local(data.filter(selectable).map(({ id, label, itemId, color, size }) =>
        request.field === 'skuId' ? { id, label, itemId, color, size } : { id, label }));
    }
    case 'mps': {
      const { data } = await mpsApi.sources(exactId ? undefined : keyword, exactId);
      const delivery = view('productionOrder', 'deliveryDate') && view('mpsOrder', 'dueDate');
      return local(data.filter(selectable).map(({ id, orderNo, version, deliveryDate }) => ({ id, version, label: orderNo, deliveryDate: delivery ? deliveryDate : undefined })));
    }
    case 'sample': {
      if (request.field === 'orderLineId') {
        if (request.module !== 'schedule' || !taskId(request.parent)) return local([]);
        const { data } = await sampleApi(request.module).options(request.field, keyword, request.parent);
        return local(data.filter((row) => taskId(row.id)).map(({ id, label }) => ({ id, label })));
      }
      const variant = request.field === 'color' || request.field === 'size';
      if (variant && !request.parent) return local([]);
      const { data } = await sampleApi(request.module).options(request.field, keyword, variant ? request.parent : undefined);
      return local(data.filter(row => !variant || !keyword || row.label?.toLocaleLowerCase().includes(keyword.toLocaleLowerCase())));
    }
    case 'partner': {
      const factory = request.field === 'factory';
      const resource = factory ? 'partnerFactory' : 'partnerSupplier';
      const keys = ['code', 'name', 'shortName', 'externalCode'];
      if (!factory) keys.push('contactName', 'contactPhone', 'enterpriseTaxNumber');
      const term = keyword && !keys.every(key => view(resource, key)) ? { headerFilters: [{ field: 'name', value: keyword }] } : { keyword };
      const query = { pageNum, pageSize, status: 1, ...term };
      const { data } = factory ? await factoryApi.queryPage(query) : await supplierApi.queryPage(query);
      const rows = (data.list || []).flatMap(row => {
        if (!row.id || !row.name || (factory && !row.code) || (row.status != null && row.status !== 1) || !selectable(row)) return [];
        const code = view(resource, 'code') ? row.code || undefined : undefined;
        return [{ id: row.id, version: row.version, name: row.name, code, label: [code, row.name].filter(Boolean).join(' · ') }];
      });
      return { rows: validRows(rows), local: false, total: Number(data.total) };
    }
    case 'material': {
      const api = request.fabric ? materialItemApi : materialAccessoryApi;
      const { data } = await api.queryPage({ pageNum, pageSize, keyword, disabledFlag: false, supplyArchiveId: request.supplyArchiveId });
      const rows = (data.list || []).flatMap(row => {
        if (!row.id || !row.code || !row.name || (row.disabledFlag != null && row.disabledFlag !== false)) return [];
        const label = [request.showCode && row.code, request.showName && row.name].filter(Boolean).join(' · ');
        return label ? [{ id: row.id, version: row.version, label, code: request.showCode ? row.code : undefined, name: request.showName ? row.name : undefined }] : [];
      });
      return { rows: validRows(rows), local: false, total: Number(data.total) };
    }
  }
}

// 仅通过本次业务入口复核。没有精确主键接口时，仍沿用原关键词、来源约束和当前页。
export async function confirmArchive(request: ArchiveRequest, row: ArchiveOption, word: string, pageNum: number, pageSize: number, view: View) {
  const result = await archiveOptions(request, word, pageNum, pageSize, view, row.id);
  const found = result.rows.filter(candidate => candidate.id === row.id);
  if (found.length === 1 && isEqual(row, found[0])) return found[0];
}
