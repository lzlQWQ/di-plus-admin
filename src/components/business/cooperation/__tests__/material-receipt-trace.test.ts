import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { defineComponent, h, reactive, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, container, content } from '/@/test-utils/renderer';
import Trace from '../components/MaterialReceiptTrace.vue';
import {
  initialOutput, materialTraceEntry, type MaterialTraceKind, type MaterialReceipts,
} from '/@/api/business/cooperation/material-receipt-trace-api';

const io = vi.hoisted(() => ({ get: vi.fn(), denied: new Set<string>(), current: true }));
const revision = ref(1);
vi.mock('/@/lib/axios', () => ({ getRequest: io.get }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => io.current }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    get permissionVersion() { return revision.value; },
    hasPermission: (p: string) => !io.denied.has(p),
    canViewField: (resource: string, field: string) => !io.denied.has(resource + '.' + field),
  }),
}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({
  default: defineComponent({
    setup: (_, { attrs, slots }) => () => {
      const columns = attrs.columns as object[];
      const rows = (attrs.dataSource ?? attrs['data-source']) as object[];
      return h('table', attrs, rows.flatMap((record) => columns.map((column) => slots.bodyCell?.({ record, column }))));
    },
  }),
}));

// 测试工程默认以 SSR 载入组件。恢复客户端模板给同一内存渲染器核原始条目和失权处理。
const component = Trace as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../components/MaterialReceiptTrace.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const compiled = compileTemplate({
    source: descriptor.template!.content, filename, id: filename, ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', compiled.code)(VueRuntime);
}

const id = '9007199254740993';
const anchors = {
  material: { id, version: 0, number: 'MT-01', status: 'APPROVED' },
  fabricin: { id, version: 1, number: 'FI-02', status: 'POSTED' },
  accessoryin: { id, version: 2, number: 'AI-03', status: 'DRAFT' },
};
function sample(kind: MaterialTraceKind): MaterialReceipts {
  return {
    number: 'MT-01',
    lines: [
      { seq: 4, material: '样料', spec: 'X', accessoryFlag: false, quantity: '8', receivedQty: '0', pendingQty: '0', remainingQty: '8', receipts: [] },
      { seq: 5, material: '样料', spec: 'X', accessoryFlag: false, quantity: '10', receivedQty: '5.00000001', pendingQty: '2',
        remainingQty: '2.99999999', receipts: [
          { number: 'FI-02', seq: 7, date: '2026-12-31', status: 'POSTED', quantity: '5.00000001', warehouse: '甲仓', current: kind === 'fabricin' },
          { number: 'FI-04', seq: 1, date: '2027-01-01', status: 'APPROVED', quantity: '2', warehouse: '乙仓', current: false },
        ] },
      { seq: 8, material: '扣子', accessoryFlag: true, quantity: '12', receivedQty: '0', pendingQty: '12', remainingQty: '0',
        receipts: [{ number: 'AI-03', seq: 2, date: '2027-01-01', status: 'DRAFT', quantity: '12', warehouse: '辅料仓', current: kind === 'accessoryin' }] },
    ],
  };
}
const cleanups: (() => void)[] = [];
function mount(kind: MaterialTraceKind = 'fabricin') {
  const row = reactive({ ...anchors[kind] });
  const app = renderer.createApp(Trace, { kind, row });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const tag of ['a-button', 'a-modal', 'a-alert', 'a-spin', 'a-select']) app.component(tag, container(tag));
  const root = node('root');
  app.mount(root);
  cleanups.push(() => app.unmount());
  return { root, row };
}
beforeEach(() => {
  io.current = true;
  io.denied.clear();
  io.get.mockReset().mockResolvedValue({ data: sample('fabricin') });
});
afterEach(() => cleanups.splice(0).forEach((dispose) => dispose()));

describe('物料加工产出入库核对', () => {
  for (const kind of ['material', 'fabricin', 'accessoryin'] as const) {
    it(kind + ' 只传已存单据长键和当前版本，定位实际原行', async () => {
      io.get.mockResolvedValueOnce({ data: sample(kind) });
      const { root } = mount(kind);
      expect(io.get).not.toHaveBeenCalled();
      await click(root, '入库核对');
      expect(io.get).toHaveBeenCalledExactlyOnceWith('/admin/cooperation/' + kind + '/' + id + '/material-receipt-trace',
        { version: anchors[kind].version });
      const text = content(root);
      expect(text).toContain('MT-01');
      expect(text).not.toContain(id);
      expect(text).toContain('未接入应付对账');
      if (kind === 'material') {
        expect(text).toContain('暂无有效入库');
        expect(text).not.toContain('FI-02');
      } else {
        expect(text).toContain(anchors[kind].number);
        expect(text).toContain('当前单据');
        expect(text).toContain(kind === 'fabricin' ? '2.99999999' : '辅料仓');
        expect(text).toContain(kind === 'fabricin' ? '已过账' : '草稿');
      }
      await click(root, '关闭');
      expect(content(root)).not.toContain('MT-01');
    });
  }

  it('选择同料另一原行时无合并，重读同一版本保留已选行', async () => {
    const { root } = mount();
    await click(root, '入库核对');
    const select = all(root).find((n) => n.type === 'a-select')!;
    expect(select.props.value).toBe(5);
    select.props['onUpdate:value'](4);
    await settle();
    expect(content(root)).toContain('暂无有效入库');
    expect(content(root)).not.toContain('5.00000001');
    await click(root, '重新核对');
    expect(all(root).find((n) => n.type === 'a-select')?.props.value).toBe(4);
  });

  it('任一相关权限撤回，三类单据都不允许查看整份核对', () => {
    for (const key of ['cooperation:material:query', 'cooperation:material:progress', 'cooperation:fabricin:query',
      'cooperation:accessoryin:query', 'basic:warehouse:query', 'basicWarehouse.name', 'partnerFactory.name',
      'cooperationMaterial.factoryId', 'cooperationMaterial.receivedQty', 'cooperationMaterial.lineType', 'cooperationMaterial.available',
      'cooperationFabricin.spec', 'cooperationFabricin.lines', 'cooperationFabricin.materialId', 'cooperationFabricin.warehouseId',
      'cooperationAccessoryin.sourceLineId', 'cooperationAccessoryin.sourceId', 'cooperationAccessoryin.date', 'cooperationAccessoryin.quantity']) {
      io.denied.add(key);
      for (const kind of ['material', 'fabricin', 'accessoryin'] as const) {
        expect(materialTraceEntry(kind, anchors[kind]), key).toBeUndefined();
      }
      io.denied.clear();
    }
    io.denied.add('cooperationMaterial.sourceBomId');
    expect(materialTraceEntry('material', { ...anchors.material, productionId: '99' })).toBeUndefined();
    expect(materialTraceEntry('material', anchors.material)).toBeDefined();
    expect(io.get).not.toHaveBeenCalled();
  });

  it('拒绝非入库来源、未审加工单、非法键、同号冒充及跨品类', () => {
    for (const patch of [{ status: 'VOID' }, { status: 'DRAFT' }, { id: '01' }, { id: '9?x' }, { version: -1 }, { number: '' }]) {
      expect(materialTraceEntry('material', { ...anchors.material, ...patch })).toBeUndefined();
    }
    expect(materialTraceEntry('refund', anchors.fabricin)).toBeUndefined();
    expect(materialTraceEntry('fabricin', { ...anchors.fabricin, id: 10 as unknown as string })).toBeUndefined();
    const entry = materialTraceEntry('fabricin', anchors.fabricin)!;
    expect(initialOutput(sample('material'), entry)).toBeUndefined();
    expect(initialOutput(sample('fabricin'), { ...entry, kind: 'accessoryin' })).toBeUndefined();
    expect(initialOutput(sample('fabricin'), { ...entry, status: 'APPROVED' })).toBeUndefined();
    const duplicate = sample('fabricin');
    duplicate.lines[0].seq = 5;
    expect(initialOutput(duplicate, entry)).toBeUndefined();
  });

  it('切换、变版、撤权、会话失效和关闭时丢弃迟到响应', async () => {
    for (const mode of ['switch', 'version', 'revoked', 'session', 'close']) {
      io.current = true;
      io.denied.clear();
      let finish!: (value: unknown) => void;
      io.get.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
      const { root, row } = mount();
      const pending = click(root, '入库核对');
      await settle();
      if (mode === 'switch') row.id = '702';
      if (mode === 'version') row.version++;
      if (mode === 'revoked') { io.denied.add('cooperationMaterial.receivedQty'); revision.value++; }
      if (mode === 'session') io.current = false;
      if (mode === 'close') await click(root, '关闭');
      finish({ data: sample('fabricin') });
      await pending;
      await settle();
      expect(content(root), mode).not.toContain('MT-01');
      expect(all(root).some((n) => n.type === 'a-modal'), mode).toBe(false);
    }
  });

  it('重查失败时清除全份旧数据且不暴露错误原文', async () => {
    const { root } = mount();
    await click(root, '入库核对');
    io.get.mockRejectedValueOnce(new Error('PRIVATE-BODY'));
    await click(root, '重新核对');
    expect(content(root)).not.toContain('PRIVATE-BODY');
    expect(content(root)).not.toContain('FI-02');
    io.get.mockResolvedValueOnce({ data: sample('material') });
    await click(root, '重新核对');
    expect(all(root).find((n) => n.type === 'a-alert')?.props.message).toContain('一致');
  });
});
