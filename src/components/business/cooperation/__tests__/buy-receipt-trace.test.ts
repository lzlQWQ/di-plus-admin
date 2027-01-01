import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { reactive, ref, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, container, content } from '/@/test-utils/renderer';
import Trace from '../components/BuyReceiptTrace.vue';
import { traceEntry, includesEntry, type BuyKind, type BuyReceiptTrace } from '/@/api/business/cooperation/buy-receipt-trace-api';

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

// 与外协表单同样使用内存渲染器，避免读真实会话。
const component = Trace as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../components/BuyReceiptTrace.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const compiled = compileTemplate({ source: descriptor.template!.content, filename, id: filename, ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings } });
  component.render = new Function('Vue', compiled.code)(VueRuntime);
}

const id = '9007199254740993';
const totals = { postedReturn: '2', pendingReturn: '0.5', netInbound: '5.00000001', reviewed: '4.50000001', awaiting: '0' };
const data: BuyReceiptTrace = {
  number: 'WB-1',
  lines: [{ seq: 2, style: '样款', quantity: '21', pendingInbound: '1', postedInbound: '7.00000001', totals,
    receipts: [{ number: 'WI-2', seq: 4, quantity: '7.00000001', status: 'POSTED', financeApproved: true, totals,
      returns: [
        { number: 'WR-3', seq: 9, quantity: '2', status: 'POSTED' },
        { number: 'WR-4', seq: 1, quantity: '0.5', status: 'APPROVED' },
      ],
    }],
  }],
};
const anchors = {
  buy: { id, version: 0, number: 'WB-1', status: 'APPROVED' },
  buyin: { id, version: 1, number: 'WI-2', status: 'POSTED' },
  buyreturn: { id, version: 2, number: 'WR-4', status: 'APPROVED' },
};
const cleanups: (() => void)[] = [];
function mount(kind: BuyKind = 'buyreturn') {
  const row = reactive({ ...anchors[kind] });
  const app = renderer.createApp(Trace, { kind, row });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['a-button', 'a-modal', 'a-alert', 'a-spin']) app.component(name, container(name));
  const root = node('root');
  app.mount(root);
  cleanups.push(() => app.unmount());
  return { root, row };
}
beforeEach(() => {
  io.current = true;
  io.denied.clear();
  io.get.mockReset().mockResolvedValue({ data });
});
afterEach(() => cleanups.splice(0).forEach((dispose) => dispose()));

describe('外购收退核对', () => {
  for (const kind of ['buy', 'buyin', 'buyreturn'] as const) {
    it(kind + ' 只按查看中的单据字符串主键和版本请求，保留原入退行序和小数', async () => {
      const { root } = mount(kind);
      expect(io.get).not.toHaveBeenCalled();
      await click(root, '收退核对');
      expect(io.get).toHaveBeenCalledExactlyOnceWith('/admin/cooperation/' + kind + '/' + id + '/buy-receipt-trace',
        { version: anchors[kind].version });
      const text = content(root);
      for (const value of ['WB-1', 'WI-2', 'WR-3', 'WR-4', '第 9 行', '5.00000001', '4.50000001', '未接入应付对账']) expect(text).toContain(value);
      expect(text).not.toContain(id);
      expect(text).not.toContain('可对账数量');
      await click(root, '关闭');
      expect(content(root)).not.toContain('WI-2');
    });
  }

  it('任一查询、原档、来源、仓库、数量、财审或组权限缺失即隐藏', () => {
    for (const key of ['cooperation:buy:query', 'cooperation:buyin:query', 'cooperation:buyreturn:query',
      'cooperationBuy.supplierId', 'cooperationBuy.available', 'cooperationBuyin.financeApproved', 'cooperationBuyin.warehouseId',
      'cooperationBuyin.sourceLineId', 'cooperationBuyreturn.sourceId', 'cooperationBuyreturn.lines', 'cooperationBuyreturn.quantity',
      'cooperationBuyreturn.styleId', 'basicWarehouse.name', 'partnerSupplier.name']) {
      io.denied.add(key);
      expect(traceEntry('buyin', anchors.buyin), key).toBeUndefined();
      io.denied.clear();
    }
    expect(io.get).not.toHaveBeenCalled();
  });

  it('拒绝异类、已作废来源、未审核外购、非法版本和数字主键', () => {
    for (const patch of [{ status: 'VOID' }, { status: 'DRAFT' }, { id: '01' }, { id: '1?token=x' }, { version: -1 }, { version: 0.5 }, { number: '' }]) {
      expect(traceEntry('buy', { ...anchors.buy, ...patch })).toBeUndefined();
    }
    expect(traceEntry('buy', { ...anchors.buy, id: 10 as unknown as string })).toBeUndefined();
    expect(traceEntry('processin', anchors.buyin)).toBeUndefined();
    const current = traceEntry('buyreturn', anchors.buyreturn)!;
    expect(includesEntry(data, { ...current, number: 'WI-2' })).toBe(false);
    expect(includesEntry(data, { ...current, number: 'WR-9' })).toBe(false);
  });

  it('切换单据、撤回权限、会话过期及主动关闭都丢弃慢响应', async () => {
    for (const mode of ['switch', 'revoked', 'session', 'close']) {
      io.current = true;
      io.denied.clear();
      let finish!: (value: unknown) => void;
      io.get.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
      const { root, row } = mount();
      const request = all(root).find((item) => item.props.onClick && content(item) === '收退核对')!.props.onClick();
      await settle();
      if (mode === 'switch') row.version += 1;
      if (mode === 'revoked') { io.denied.add('cooperationBuyin.financeApproved'); revision.value++; }
      if (mode === 'session') io.current = false;
      if (mode === 'close') await click(root, '关闭');
      finish({ data });
      await request;
      await settle();
      expect(content(root), mode).not.toContain('WB-1');
      expect(all(root).some((item) => item.type === 'a-modal'), mode).toBe(false);
    }
  });

  it('重读失败或原单不符，清空前次合计并隐藏后端原文', async () => {
    const { root } = mount();
    await click(root, '收退核对');
    io.get.mockRejectedValueOnce(new Error('PRIVATE-BODY'));
    await click(root, '重新核对');
    expect(content(root)).not.toContain('WB-1');
    expect(content(root)).not.toContain('PRIVATE-BODY');
    io.get.mockResolvedValueOnce({ data: { ...data, lines: [] } });
    await click(root, '重新核对');
    expect(all(root).find((n) => n.type === 'a-alert')?.props.message).toContain('变动');
  });
});
