import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, reactive, ref } from 'vue';
import { all, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { archiveColumnVisible, expandedArchiveRows, treeOptionIds, useArchiveColumns, useArchiveOptions, useArchiveTable } from '../archive-reference';
import { deliveryArchives, type DeliveryField } from '../../delivery/fields';
import { canReadDeliverySource, deliveryId, deliverySource } from '../../delivery/reference';
import FreightQuote from '/@/views/business/basic/freight/components/freight-quote.vue';

type Request = {
  source: string;
  slot: string;
  label: string;
  enabled: () => boolean;
  rows: () => { id: string }[];
  refreshKey?: () => unknown;
  id: (row: { id: string }) => string;
};
const denied = reactive(new Set<string>());
const user = reactive({
  permissionsReady: true,
  permissionVersion: 1,
  hasPermission: (key: string) => !denied.has(key),
  canViewField: (kind: string, key: string) => !denied.has(kind + '.' + key),
});
const requests: Request[] = [];
const loading = ref(false);
const failed = ref(false);
const history = vi.fn();

vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields(request: Request) {
    requests.push(request);
    const display = (row: { id: string }) => request.id(row) === '998' ? '—' : request.source + '#' + request.id(row);
    return {
      columns: computed(() => [{
        key: request.slot, dataIndex: request.slot, title: request.label + '·备注',
        companyDisplay: display, headerValue: display, width: 150,
      }]),
      loading, failed, reload: vi.fn(),
    };
  },
}));
vi.mock('/@/components/business/design/reference-values.vue', () => ({ default: { render: () => null } }));
vi.mock('/@/components/business/product/catalog', () => ({
  useCatalogAccess: (kind: string) => ({
    can: (action: string) => user.hasPermission('basic:freight:' + action),
    view: (field: string) => user.canViewField(kind, field),
  }),
}));
vi.mock('/@/api/business/basic/freight/freight-api', () => ({
  basicFreightApi: { history: (id: string) => history(id) },
}));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));

const ids = (slot: string) => requests.filter((item) => item.slot === slot && item.enabled())
  .flatMap((item) => item.rows().map(item.id));

beforeEach(() => {
  denied.clear();
  user.permissionsReady = true;
  loading.value = failed.value = false;
  requests.length = 0;
  history.mockReset();
});

describe('基础档案与工序只读关联资料', () => {
  it('按真实主键批读，顺序、空值和停用位置不串行，不将展示字段写入业务数据', () => {
    const rows = [
      { id: '501', partIds: ['900719925474099312', '998', '9'], name: '历史名称' },
      { id: '502', partIds: ['9', '9', '0', ' ', ' 3'] },
      { id: '9', name: '900719925474099312' },
    ];
    const before = JSON.stringify(rows);
    const active = ref(true);
    const columns = useArchiveColumns(() => rows, [{
      source: 'processPart', slot: 'parts', label: '部位', ids: (row) => row.partIds, enabled: () => active.value,
    }]);
    expect(ids('parts')).toEqual(['900719925474099312', '998', '9']);
    const [column] = columns.value;
    expect(column.companyDisplay(rows[0])).toBe('processPart#900719925474099312、—、processPart#9');
    expect(column.companyDisplay(rows[1])).toBe('processPart#9');
    expect(column.headerValue(rows[2])).toBe('');
    expect(column.companyDisplay({ partIds: ['other'] })).toBe('—');
    expect(column.headerQuery).toBe('resize');
    expect(JSON.stringify(rows)).toBe(before);
    active.value = false;
    expect(ids('parts')).toEqual([]);
    expect(columns.value).toEqual([]);
    expect(column.companyDisplay(rows[0])).toBe('');
  });

  it('原生候选仅展开时进入请求，关闭保留当前已选，切换、撤权、加载和失败均不可沿用旧值', () => {
    const selected = ref('3');
    const options = ref(['1', '2', '0', '2']);
    const hint = useArchiveOptions({
      source: 'basicWarehouse', label: '仓库', slot: 'destination',
      enabled: () => true, selected: () => selected.value, options: () => options.value,
    });
    expect(ids('destination')).toEqual(['3']);
    expect(hint.text('1')).toBe('');
    hint.dropdown(true);
    expect(ids('destination')).toEqual(['3', '1', '2']);
    expect(hint.text('2')).toContain('basicWarehouse#2');
    selected.value = '2';
    hint.dropdown(false);
    expect(ids('destination')).toEqual(['2']);
    expect(hint.selection()).toBe('仓库·备注 basicWarehouse#2');
    expect(hint.text('3')).toBe('');
    for (const blocked of [loading, failed]) {
      blocked.value = true;
      expect(hint.selection()).toBe('');
      blocked.value = false;
    }
    denied.add('basic:warehouse:query');
    expect(ids('destination')).toEqual([]);
    expect(hint.selection()).toBe('');
    denied.clear();
    user.permissionsReady = false;
    expect(hint.selection()).toBe('');
  });

  it('收起树枝、隐藏原字段后不投影对应数据，排除顶级哨兵', () => {
    const tree = [{ value: '0' }, { value: 'a', children: [{ value: 'b' }] }];
    expect(treeOptionIds(tree)).toEqual(['a', 'b']);
    expect(treeOptionIds(tree, new Set())).toEqual(['a']);
    expect(expandedArchiveRows([{ id: 'a', children: [{ id: 'b' }] }], []).map((row) => row.id)).toEqual(['a']);
    expect(archiveColumnVisible([{ dataIndex: 'currencyName', hidden: true }], 'currencyName')).toBe(false);
    expect(archiveColumnVisible([{ dataIndex: 'currencyName' }], 'currencyName')).toBe(true);
  });

  it('在盘箱按装箱单主键关联，保留操作列末位，不拿箱码、在盘行主键或旧回调读取', () => {
    const base = [{ dataIndex: 'boxCode' }, { dataIndex: 'actions' }];
    const rows = ref([{ id: '201', boxCode: '301', packingId: '401' }, { id: '202', boxCode: '302' }]);
    const table = useArchiveTable(() => base, () => rows.value, [{
      source: 'stockPacking', label: '装箱单', slot: 'packing', view: 'detail',
      ids: (row) => row.packingId, enabled: () => user.canViewField('basicPalletLine', 'boxCode'),
    }]);
    expect(ids('packing')).toEqual(['401']);
    const first = table.value;
    expect(first).toHaveLength(3);
    expect(first[2]).toBe(base[1]);
    expect(first[1]).toMatchObject({ dataIndex: 'packing' });
    const response = requests[0].refreshKey?.();
    expect(response).toBe(rows.value);
    rows.value[0].boxCode = '222';
    expect(table.value).toBe(first);
    expect(requests[0].refreshKey?.()).toBe(response);
    rows.value = rows.value.map(row => ({ ...row }));
    expect(requests[0].refreshKey?.()).toBe(rows.value);
    expect(requests[0].refreshKey?.()).not.toBe(response);
    expect(ids('packing')).toEqual(['401']);
    const old = first[1] as { companyDisplay: (row: object) => string };
    expect(old.companyDisplay(rows.value[1])).toBe('—');
    denied.add('basicPalletLine.boxCode');
    expect(table.value).toBe(base);
    expect(ids('packing')).toEqual([]);
    expect(old.companyDisplay(rows.value[0])).toBe('');
  });

  it('送货与结算使用实际来源，科目解除关联后保留的文字和历史合同名称不构成主键', () => {
    const fields: DeliveryField[] = deliveryArchives.partnerSupplierAddress.fields;
    const subject = fields.find((field) => field.linkedId === 'voucherSubjectId')!;
    const covenant = fields.find((field) => field.linkedId === 'covenantId')!;
    expect(deliverySource(subject)).toBe('supplySubject');
    expect(deliverySource(covenant)).toBe('basicCovenant');
    expect(deliveryId(subject, { voucherSubjectName: '123' })).toBeUndefined();
    expect(deliveryId(covenant, { covenantName: '987' })).toBeUndefined();
    expect(deliveryId(subject, { voucherSubjectId: '123' })).toBe('123');
    expect(canReadDeliverySource(user, subject)).toBe(true);
    denied.add('supplySubject.status');
    expect(canReadDeliverySource(user, subject)).toBe(false);
    expect(canReadDeliverySource(user, covenant)).toBe(true);
    for (const entry of Object.values(deliveryArchives)) {
      const refs: DeliveryField[] = entry.fields;
      for (const field of refs) {
        if (field.source || field.linkedId) expect(deliverySource(field)).toBeTruthy();
      }
    }
  });

  it('运费历史预览每个版本独立读取当时关联，缺失时不沿用当前行，关闭后释放', async () => {
    const snapshots = [
      { id: '701', version: 1, supplierId: '101', supplierName: '当时供应商甲', currencyId: '401', currencyName: 'USD', price: '4' },
      { id: '701', version: 2, supplierId: '102', supplierName: '当时供应商乙', price: '5' },
    ];
    history.mockResolvedValue({ data: snapshots });
    const app = renderer.createApp(FreightQuote);
    for (const key of ['modal', 'spin', 'empty', 'descriptions', 'descriptions-item', 'space', 'date-picker', 'input-number', 'button']) {
      app.component('a-' + key, container(key));
    }
    const root = node('div');
    const form = app.mount(root) as unknown as { showModal: (row: object, history: boolean) => void };
    try {
      form.showModal({ id: '701', supplierId: '999', currencyId: '402', currencyName: 'CNY' }, true);
      await settle();
      expect(ids('supplier')).toEqual(['101', '102']);
      expect(ids('currency')).toEqual(['401']);
      expect(content(root)).toContain('当时供应商甲');
      expect(content(root)).toContain('partnerSupplier#102');
      expect(content(root)).not.toContain('basicCurrency#402');
      denied.add('basicFreight.supplierId');
      await settle();
      expect(ids('supplier')).toEqual([]);
      expect(content(root)).not.toContain('partnerSupplier#102');
      all(root).find((item) => item.type === 'modal')!.props.onCancel();
      await settle();
      expect(ids('currency')).toEqual([]);
    } finally {
      app.unmount();
    }
  });
});
