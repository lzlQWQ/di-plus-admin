import { describe, it, beforeEach, afterEach, expect, vi } from 'vitest';
import { defineComponent, h, ref, ssrContextKey, watch } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import type { ApprovalPlan, ApprovalRaw, Kind } from '/@/api/business/cooperation/cooperation-api';
import {
  allocateMaterial,
  ApprovalStopped,
  buildApproval,
  canGenerate,
  useProcessingApproval,
  type ApprovalJob,
  type PickRow,
} from '/@/components/business/cooperation/components/processing-approval';
import Picker from '/@/components/business/cooperation/components/processing-approval.vue';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(),
  postRequest: vi.fn(),
  denied: new Set<string>(),
  live: true,
  warning: vi.fn(),
  success: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => api.live }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (permission: string) => !api.denied.has(permission),
    canViewField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !api.denied.has(resource + '.' + key),
  }),
}));
vi.mock('ant-design-vue', () => ({
  theme: { useToken: () => ({ token: ref({}) }) },
  message: { warning: api.warning, success: api.success },
  Modal: { confirm: api.confirm },
}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({ default: container('operator') }));
vi.mock('/@/components/business/cooperation/components/entry-field.vue', () => ({ default: container('entry') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/framework/boolean-select/index.vue', () => ({ default: container('boolean') }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    props: ['dataSource', 'columns'],
    emits: ['rowsChange'],
    setup(props, { slots, attrs, emit, expose }) {
      const filtered = ref(false);
      expose({ hasQuery: filtered, reset: () => { filtered.value = false; } });
      watch(
        () => props.dataSource.slice(),
        (rows) => emit('rowsChange', rows),
        { immediate: true }
      );
      return () =>
        h(
          'table',
          { ...attrs, filterOut: () => { filtered.value = true; (attrs.onLocalRows as (rows: PickRow[]) => void)([]); } },
          props.dataSource.flatMap((record: PickRow) => props.columns.flatMap((column: object) => slots.bodyCell?.({ column, record })))
        );
    },
  }),
}));
const component = Picker as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../components/processing-approval.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const rendered = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', rendered.code)(VueRuntime);
}

const source = { id: '999999999999999999', version: 1, status: 'DRAFT', number: 'JG-1', remark: '原单备注' };
const raw: ApprovalRaw = {
  sourceLineId: '999999999999999998',
  kind: 'fabricissue',
  materialId: '22',
  materialLabel: '原料',
  spec: '150cm',
  quantity: '1.00000001',
};
const plan: ApprovalPlan = {
  inKind: 'fabricin',
  raws: [raw],
  rawFromIn: true,
  approveIn: true,
  postIn: false,
  approveOut: true,
  postOut: true,
  planFingerprint: 'a'.repeat(64),
};
const pick: PickRow = {
  key: 'r',
  raw,
  materialId: raw.materialId,
  stockId: '999999999999999997',
  warehouseId: '3',
  available: '1.00000001',
  quantity: '1',
};
const empty = { raws: [], rawFromIn: false, approveIn: false, postIn: false, approveOut: false, postOut: false };
const cleanups: (() => void)[] = [];
function mountFlow(kind: Kind = 'material') {
  let flow!: ReturnType<typeof useProcessingApproval>;
  const app = renderer.createApp(
    defineComponent({
      setup() {
        flow = useProcessingApproval(kind);
        return () => null;
      },
    })
  );
  app.mount(node('root'));
  cleanups.push(() => app.unmount());
  return flow;
}
beforeEach(() => {
  vi.resetAllMocks();
  api.denied.clear();
  api.live = true;
});
afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

describe('加工审核与自动单据', () => {
  it('免入库不提交仓库和入库领料，仍须提交加工领料', () => {
    expect(buildApproval(plan, '4', [pick], true)).toEqual({ noNeedIn: true });
    expect(buildApproval({ ...plan, rawFromIn: false }, '4', [], true)).toContain('至少');
    expect(buildApproval({ ...plan, rawFromIn: false }, '4', [pick], true)).toEqual({
      noNeedIn: true,
      rawPicks: [{ sourceLineId: raw.sourceLineId, stockId: pick.stockId, warehouseId: '3', quantity: '1' }],
    });
  });
  it('免入库需在提交时复核加工单的独立字段修改权限', async () => {
    api.getRequest.mockResolvedValue({ data: plan });
    const flow = mountFlow();
    const pending = expect(flow.transitionWithPlan('approve', source, () => true)).rejects.toBeInstanceOf(ApprovalStopped);
    await settle();
    api.denied.add('cooperationMaterial.noNeedIn');
    await flow.approval.value!.submit({ noNeedIn: true });
    await pending;
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('未启用时走原审核，其他单据和其他操作不预览', async () => {
    api.getRequest.mockResolvedValue({ data: empty });
    const flow = mountFlow();
    await flow.transitionWithPlan('approve', source, () => true);
    await flow.transitionWithPlan('void', source, () => true);
    await mountFlow('process').transitionWithPlan('approve', source, () => true);
    expect(api.getRequest).toHaveBeenCalledTimes(1);
    expect(api.getRequest).toHaveBeenCalledWith('/admin/cooperation/material/' + source.id + '/approval-plan');
    expect(api.postRequest.mock.calls[0]).toEqual(['/admin/cooperation/material/transitions/approve', { id: source.id, version: 1 }]);
  });
  it('预览后启用过账时拒绝旧计划，重开后只使用最新服务端指纹', async () => {
    const changed = { ...plan, postIn: true, planFingerprint: 'b'.repeat(64) };
    api.getRequest.mockResolvedValueOnce({ data: plan }).mockResolvedValueOnce({ data: changed });
    api.postRequest.mockRejectedValueOnce({ data: { code: 30038 } }).mockResolvedValueOnce({ data: '1' });
    const flow = mountFlow();
    const blocked = expect(flow.transitionWithPlan('approve', source, () => true)).rejects.toEqual({ data: { code: 30038 } });
    await settle();
    await flow.approval.value!.submit({ inWarehouseId: '4' });
    await blocked;
    expect(api.postRequest.mock.calls[0][1].planFingerprint).toBe(plan.planFingerprint);
    expect(flow.approval.value).toBeUndefined();
    const next = flow.transitionWithPlan('approve', source, () => true);
    await settle();
    await flow.approval.value!.submit({ inWarehouseId: '4', planFingerprint: plan.planFingerprint });
    await next;
    expect(api.postRequest.mock.calls[1][1].planFingerprint).toBe(changed.planFingerprint);
  });
  it('按仓库和批次分拆，只传提交字段，原料空行跳过', () => {
    expect(
      buildApproval(plan, '4', [pick, { key: 'empty', raw, materialId: '22' }, { ...pick, warehouseId: '5', stockId: '8', quantity: '0.00000001' }])
    ).toEqual({
      inWarehouseId: '4',
      rawPicks: [
        { sourceLineId: raw.sourceLineId, warehouseId: '3', stockId: pick.stockId, quantity: '1' },
        { sourceLineId: raw.sourceLineId, warehouseId: '5', stockId: '8', quantity: '0.00000001' },
      ],
    });
    expect(buildApproval({ ...plan, raws: [] }, '5', [])).toEqual({ inWarehouseId: '5' });
  });
  it('跨仓同源不超量，跨来源同批次不超库存，检查八位小数及缺失授权', () => {
    expect(buildApproval(plan, '4', [pick, { ...pick, stockId: '8', quantity: '0.00000002' }])).toContain('剩余数量');
    expect(buildApproval(plan, '4', [pick, { ...pick, raw: { ...raw, sourceLineId: '23' }, quantity: '0.00000002' }])).toContain('可用数量');
    expect(buildApproval(plan, '4', [{ ...pick, available: undefined }])).toContain('可用量不足');
    expect(buildApproval(plan, '4', [{ ...pick, quantity: '0.000000001' }])).toContain('8 位');
    expect(buildApproval(plan, undefined, [pick])).toContain('入库仓库');
    expect(buildApproval(plan, '4', [])).toContain('至少');
    expect(
      buildApproval(
        plan,
        '4',
        Array.from({ length: 501 }, () => ({ ...pick, quantity: '0.0001' }))
      )
    ).toContain('500');
  });
  it.each([
    'cooperation:material:generate',
    'cooperation:fabricin:generate',
    'cooperation:fabricin:approve',
    'cooperation:fabricissue:post',
    'cooperation:fabricissue:transfer',
    'cooperationFabricissueCreate.stockId',
    'cooperationFabricinCreate.warehouseId',
    'supplyInbound.available',
    'cooperationMaterial.spec',
  ])('缺少 %s 时不显示选料，不退回普通审核', async (permission) => {
    api.getRequest.mockResolvedValue({ data: plan });
    expect(canGenerate('material', plan)).toBe(true);
    api.denied.add(permission);
    const flow = mountFlow();
    await expect(flow.transitionWithPlan('approve', source, () => true)).rejects.toBeInstanceOf(ApprovalStopped);
    expect(flow.approval.value).toBeUndefined();
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('取消、撤权、会话过期均不可继续提交', async () => {
    api.getRequest.mockResolvedValue({ data: { ...plan, inKind: undefined } });
    const flow = mountFlow('accessoryin');
    for (const action of ['cancel', 'revoke', 'expire']) {
      const pending = expect(flow.transitionWithPlan('approve', source, () => true)).rejects.toBeInstanceOf(ApprovalStopped);
      await settle();
      const job = flow.approval.value!;
      if (action === 'cancel') job.cancel();
      if (action === 'revoke') api.denied.add('cooperation:accessoryin:generate');
      if (action === 'expire') api.live = false;
      await job.submit({});
      await pending;
      api.denied.clear();
    }
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('业务错误保留原选择，结果未知不重试', async () => {
    api.getRequest.mockResolvedValue({ data: plan });
    api.postRequest.mockRejectedValueOnce({ data: { code: 30001 } }).mockRejectedValueOnce({ data: { code: 30004 } });
    const flow = mountFlow();
    const pending = expect(flow.transitionWithPlan('approve', source, () => true)).rejects.toEqual({ data: { code: 30004 } });
    await settle();
    const job = flow.approval.value!;
    await job.submit({ inWarehouseId: '2' });
    expect(flow.approval.value).toBe(job);
    await job.submit({ inWarehouseId: '3' });
    await pending;
    expect(flow.approval.value).toBeUndefined();
    expect(api.postRequest).toHaveBeenCalledTimes(2);
  });
  it('跨仓按原始顺序分配，只扣同批占用，保留后填的手工数量和独立来源', () => {
    const first = { ...pick, quantity: undefined, available: '2' };
    const second = { ...pick, key: 'b', quantity: undefined, stockId: '11', warehouseId: '4', available: '1' };
    const manual = { ...pick, key: 'c', stockId: '12', quantity: '0.25' };
    const another = { ...pick, key: 'd', raw: { ...raw, sourceLineId: '999999999999999999' }, available: '0.8', quantity: '0.5' };
    const picks = [first, second, manual, another];
    const proposal = allocateMaterial({ ...plan, raws: [raw, another.raw] }, picks, raw.sourceLineId);
    expect(proposal).toEqual({
      changes: [{ row: first, quantity: '0.3' }, { row: second, quantity: '0.45000001' }],
      remaining: '0',
      unused: 0,
    });
    expect(picks.map((row) => row.quantity)).toEqual([undefined, undefined, '0.25', '0.5']);
  });

  it('相同批次不会重复占用，欠量不强塞给最后一行，八位小数无损', () => {
    const first = { ...pick, quantity: undefined, available: '1' };
    const repeated = { ...first, key: 'again', available: '1.5' };
    expect(allocateMaterial(plan, [first, repeated], raw.sourceLineId)).toEqual({
      changes: [{ row: first, quantity: '1' }], remaining: '0.00000001', unused: 1,
    });
    const last = { ...first, key: 'last', stockId: '12', available: '1E-8' };
    expect(allocateMaterial(plan, [first, last], raw.sourceLineId)).toEqual({
      changes: [{ row: first, quantity: '1' }, { row: last, quantity: '0.00000001' }], remaining: '0', unused: 0,
    });
  });

  it('超出安全整数的数量按原文计算，空库存、错误仓和已超额的手填量整组拒绝', () => {
    const large = { ...raw, quantity: '999999999999999999.00000001' };
    const first = { ...pick, raw: large, quantity: '999999999999999999', available: large.quantity };
    const last = { ...first, key: 'b', quantity: undefined };
    expect(allocateMaterial({ ...plan, raws: [large] }, [first, last], raw.sourceLineId)).toEqual({
      changes: [{ row: last, quantity: '0.00000001' }], remaining: '0', unused: 0,
    });
    const blank = { ...pick, quantity: undefined };
    expect(allocateMaterial(plan, [{ ...blank, available: undefined }], raw.sourceLineId)).toContain('可用量不足');
    expect(allocateMaterial(plan, [blank, { ...pick, warehouseId: '4' }], raw.sourceLineId)).toContain('仓库不一致');
    expect(allocateMaterial(plan, [blank, { ...pick, quantity: '2' }], raw.sourceLineId)).toContain('超过');
    expect(allocateMaterial(plan, [blank, { ...pick, quantity: '0.000000001' }], raw.sourceLineId)).toContain('8 位');
    expect(allocateMaterial(plan, [blank], '无关原料')).toContain('刷新');
    expect(blank.quantity).toBeUndefined();
  });

  it('超过 500 批不生成局部结果，已经足量时不会覆盖已有选择', () => {
    const used = Array.from({ length: 500 }, (_, index) => ({ ...pick, key: 'p' + index, quantity: '0.001' }));
    expect(allocateMaterial(plan, [...used, { ...pick, quantity: undefined }], raw.sourceLineId)).toContain('500');
    expect(allocateMaterial(plan, [{ ...pick, quantity: raw.quantity }], raw.sourceLineId)).toContain('已足量');
  });

  it('自动分配只填本次草稿，筛选后先核对全部行，重复点击不重复提交', async () => {
    const job: ApprovalJob = { kind: 'material', plan, row: source, submit: vi.fn(), cancel: vi.fn(), reload: vi.fn() };
    const app = renderer.createApp(Picker, { job });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const name of ['modal', 'space', 'button', 'empty', 'typography-text', 'pagination']) app.component('a-' + name, container(name));
    const root = node('root');
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const field = (name: string, index = 0) => all(root).filter((n) => n.type === 'entry' && n.props.field === name)[index].props;
    const table = () => all(root).find((n) => n.type === 'table')!.props;
    field('warehouseId').onChange('4', { label: '入库仓' });
    field('warehouseId', 1).onChange('3', { label: '原料仓' });
    field('stockId').onChange('9', { label: '原批', available: '0.5' });
    table().rowSelection.onChange([field('stockId').row.key]);
    await settle();
    await click(root, '拆分批次');
    field('warehouseId', 2).onChange('5', { label: '另一仓' });
    field('stockId', 1).onChange('10', { label: '另一批', available: '2' });
    table().rowSelection.onChange([field('stockId').row.key]);
    await settle();
    table().filterOut();
    await settle();
    await click(root, '自动分配');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('核对全部领料行'));
    expect(field('stockId').row.quantity).toBeUndefined();
    await click(root, '自动分配');
    expect(field('stockId').row.quantity).toBe('0.5');
    expect(field('stockId', 1).row.quantity).toBe('0.50000001');
    await click(root, '自动分配');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('已足量'));
    expect(job.submit).not.toHaveBeenCalled();
    await click(root, '确认审核并生成');
    expect(job.submit).toHaveBeenCalledExactlyOnceWith({
      inWarehouseId: '4',
      rawPicks: [
        { sourceLineId: raw.sourceLineId, warehouseId: '3', stockId: '9', quantity: '0.5' },
        { sourceLineId: raw.sourceLineId, warehouseId: '5', stockId: '10', quantity: '0.50000001' },
      ],
    });
  });

  it('弹窗按原料选仓和批次，换仓需确认，拆批后提交实际数量', async () => {
    const job: ApprovalJob = { kind: 'material', plan, row: source, submit: vi.fn(), cancel: vi.fn(), reload: vi.fn() };
    const app = renderer.createApp(Picker, { job });
    app.provide(ssrContextKey, { modules: new Set() });
    for (const name of ['modal', 'space', 'button', 'empty', 'typography-text', 'pagination']) app.component('a-' + name, container(name));
    const root = node('root');
    app.mount(root);
    cleanups.push(() => app.unmount());
    await settle();
    const field = (name: string, index = 0) => all(root).filter((n) => n.type === 'entry' && n.props.field === name)[index].props;
    expect(all(root).find((n) => n.type === 'operator')!.props['table-id']).toBe(31290);
    const columns = all(root).find((n) => n.type === 'operator')!.props['model-value'];
    for (const column of columns.filter((item: { dataIndex: string }) => ['remaining', 'available', 'quantity'].includes(item.dataIndex))) {
      expect(column.headerCompare('2.11', '2.2')).toBe(-1);
    }
    field('warehouseId').onChange('4', { label: '入库仓' });
    field('warehouseId', 1).onChange('3', { label: '原料仓' });
    await settle();
    expect(field('stockId').warehouse).toBe('3');
    expect(field('stockId').row.materialId).toBe('22');
    expect(field('stockId').row.sourceLineId).toBe(raw.sourceLineId);
    field('stockId').onChange('9', { label: 'B', available: '2' });
    field('warehouseId', 1).onChange('5', { label: '另仓' });
    expect(field('stockId').row.stockId).toBe('9');
    api.confirm.mock.calls[0][0].onOk();
    api.confirm.mock.calls[0][0].afterClose();
    await settle();
    expect(field('stockId').row.stockId).toBeUndefined();
    all(root)
      .find((n) => n.type === 'table')!
      .props.rowSelection.onChange([field('stockId').row.key]);
    await settle();
    await click(root, '拆分批次');
    field('warehouseId', 2).onChange('3', { label: '原料仓' });
    field('stockId').onChange('10', { label: 'C', available: '2' });
    field('stockId', 1).onChange('9', { label: 'B', available: '2' });
    all(root)
      .filter((n) => n.type === 'decimal')
      .forEach((n) => n.props['onUpdate:value']('0.5'));
    all(root).find((n) => n.type === 'table')!.props.filterOut();
    await settle();
    await click(root, '确认审核并生成');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('核对全部领料行'));
    expect(job.submit).not.toHaveBeenCalled();
    await click(root, '确认审核并生成');
    expect(job.submit).toHaveBeenCalledWith({
      inWarehouseId: '4',
      rawPicks: [
        { sourceLineId: raw.sourceLineId, warehouseId: '5', stockId: '10', quantity: '0.5' },
        { sourceLineId: raw.sourceLineId, warehouseId: '3', stockId: '9', quantity: '0.5' },
      ],
    });
  });
});
