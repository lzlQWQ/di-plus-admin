import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { defineComponent, h, ssrContextKey } from 'vue';
import * as VueRuntime from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, node, renderer, settle, click, content, container } from '/@/test-utils/renderer';
import Review from '/@/components/business/finance/payable-review.vue';
import { payableLabels, useFinanceAccess } from '/@/api/business/finance/finance-model';
import type { FinanceDocument, Line } from '/@/api/business/finance/finance-api';

const mocks = vi.hoisted(() => ({ update: vi.fn(), denied: new Set<string>() }));
vi.mock('/@/lib/axios', () => ({ putRequest: mocks.update }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (perm: string) => !mocks.denied.has(perm),
    canEditField: (_: string, field: string) => !mocks.denied.has('edit.' + field),
    canViewField: (_: string, field: string) => !mocks.denied.has(field),
  }),
}));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), warning: vi.fn() } }));
vi.mock('@ant-design/icons-vue', () => ({ DownOutlined: () => null }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup: (_, ctx) => () => h('panel', [...(ctx.slots.default?.() ?? []), ...(ctx.slots.footer?.({ close: vi.fn() }) ?? [])]),
  }),
}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: container('decimal') }));
vi.mock('/@/components/business/finance/components/invoice-parts.vue', () => ({ default: container('invoice-parts') }));

const component = Review as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../payable-review.vue', import.meta.url));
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

const row: FinanceDocument = {
  id: '9007199254740993',
  version: 4,
  status: 'DRAFT',
  partnerType: 'SUPPLIER',
  partnerId: '21',
  currencyId: '22',
  accountId: '23',
  baseAmount: '102.59',
  totalAmount: '102.59',
  reviewRequired: true,
};
let unmount: (() => void) | undefined;
async function mount(target: FinanceDocument, refreshAfterSave?: (id: string) => Promise<unknown>, lines?: Line[]) {
  const app = renderer.createApp(Review, { kind: lines ? 'payablestatement' : 'prepayment', targets: [target], blocked: false, refreshAfterSave, lines });
  app.provide(ssrContextKey, { modules: new Set() });
  for (const name of ['menu', 'menu-item', 'button', 'form', 'form-item', 'space', 'date-picker', 'input', 'alert'])
    app.component('a-' + name, container(name));
  app.component('a-dropdown', defineComponent({ setup: (_, ctx) => () => h('dropdown', ctx.slots.overlay?.()) }));
  const root = node('root');
  app.mount(root);
  unmount = () => app.unmount();
  await settle();
  return root;
}
beforeEach(() => {
  mocks.denied.clear();
  mocks.update.mockReset();
});
afterEach(() => unmount?.());

describe('应付审批交互', () => {
  it('发票登记后留在同张单据，清空时按新版本撤回登记，回读失败不能重提', async () => {
    const current = VueRuntime.reactive({ ...row, status: 'APPROVED' });
    const refresh = vi.fn().mockImplementationOnce(async () => {
      Object.assign(current, { version: 7, invoiceNo: '00012', invoiceAmount: '102.59' });
    }).mockRejectedValueOnce(new Error('offline'));
    const root = await mount(current, refresh);
    const form = () => all(root).find((item) => item.type === 'invoice-parts')?.props;
    const submit = () => all(root).find((n) => n.type === 'button' && content(n) === '登记发票')?.props;
    mocks.update.mockResolvedValue({ data: [row.id] });
    await click(root, '登记发票');
    form()!['onUpdate:rows']([{ invoiceNo: '00012', invoiceAmount: '102.59' }]);
    await settle();
    await submit()!.onClick();
    await settle();
    expect(refresh).toHaveBeenCalledWith(row.id);
    expect(mocks.update).toHaveBeenCalledWith('/admin/finance/prepayment/reviews/invoice', {
      id: row.id, version: 4, invoiceNo: '00012', invoiceAmount: '102.59',
    });
    expect(form()!.rows[0].invoiceNo).toBe('00012');
    expect(submit()!.disabled).toBe(true);
    form()!['onUpdate:rows']([{ invoiceNo: '', invoiceAmount: null }]);
    await settle();
    await submit()!.onClick();
    await settle();
    expect(mocks.update).toHaveBeenLastCalledWith('/admin/finance/prepayment/reviews/invoice', {
      id: row.id, version: 7, invoiceNo: '', invoiceAmount: null,
    });
    expect(submit()).toBeUndefined();
    expect(all(root).find((n) => n.type === 'alert')?.props.message).toContain('已保存');
  });
  it('批量调价按回读后的行键和金额继续操作，行顺序变化不能串行', async () => {
    const current = VueRuntime.reactive({ ...row });
    const source = VueRuntime.reactive([{ id: '91', sourceId: '71', amount: '50' }, { id: '92', sourceId: '72', amount: '52.59' }]);
    const refresh = vi.fn().mockImplementationOnce(async () => {
      current.version = 8;
      source[0].amount = '58.00';
      source.reverse();
    }).mockResolvedValueOnce(false);
    const root = await mount(current, refresh, source);
    const price = (index: number) => all(root).filter((n) => n.type === 'decimal')[index].props;
    const submit = () => all(root).find((n) => n.type === 'button' && content(n) === '批量调价')!.props;
    mocks.update.mockResolvedValue({ data: [row.id] });
    await click(root, '批量调价');
    price(0)['onUpdate:value']('58');
    await settle();
    await submit().onClick();
    await settle();
    expect(current.version).toBe(8);
    expect(price(1).value).toBe('58.00');
    expect(submit().disabled).toBe(true);
    price(0)['onUpdate:value']('51.15');
    await settle();
    await submit().onClick();
    expect(mocks.update).toHaveBeenLastCalledWith('/admin/finance/payablestatement/reviews/price', {
      id: row.id, version: 8, lines: [{ id: '92', amount: '51.15' }, { id: '91', amount: '58.00' }],
    });
  });
  it('新单审核前强制提交，旧单按原流程审核', () => {
    const { allowed } = useFinanceAccess('prepayment');
    expect(allowed(row, 'approve')).toBe(false);
    expect(allowed({ ...row, reviewRequired: false }, 'approve')).toBe(true);
    expect(allowed({ ...row, submitTime: '2026-12-29' }, 'approve')).toBe(true);
    expect(allowed({ ...row, status: 'APPROVED', submitTime: '2026-12-29' }, 'post')).toBe(false);
  });
  it('无票号修改权不得登记发票，无审批权不展示按钮', async () => {
    mocks.denied.add('edit.invoiceNo');
    mocks.denied.add('finance:prepayment:managerCheck');
    const root = await mount({ ...row, status: 'APPROVED' });
    expect(content(root)).not.toContain('登记发票');
    expect(all(root).some((x) => content(x) === '主管审批')).toBe(false);
    expect(content(root)).toContain('财审');
  });
  it.each(['invoiceNo', 'invoiceAmount'])('撤销 %s 查看权后隐藏登记、票审和撤审', async (key) => {
    mocks.denied.add(key);
    const root = await mount({ ...row, status: 'APPROVED', invoiceNo: '01、02', invoiceSplit: true });
    expect(content(root)).toContain('财审');
    for (const label of [payableLabels.invoice, payableLabels.invoiceCheck, payableLabels.invoiceUndo]) {
      expect(all(root).some((entry) => entry.type === 'menu-item' && content(entry) === label)).toBe(false);
    }
  });
  it('来源金额裁剪导致分票明细缺失时禁用审票', async () => {
    const root = await mount({ ...row, status: 'APPROVED', invoiceNo: '01、02', invoiceSplit: true });
    const check = all(root).find((entry) => entry.type === 'menu-item' && content(entry) === payableLabels.invoiceCheck);
    expect(check?.props.disabled).toBe(true);
  });
  it('采购付款申请只发已保存的版本，明确确认后执行', async () => {
    const root = await mount(row);
    await click(root, '采购付款申请');
    expect(mocks.update).not.toHaveBeenCalled();
    const save = all(root).find((n) => n.type === 'button' && content(n) === '采购付款申请');
    expect(save).toBeDefined();
    await save!.props.onClick();
    expect(mocks.update).toHaveBeenCalledWith('/admin/finance/prepayment/reviews/purchaseRequest', { items: [{ id: row.id, version: 4 }] });
  });
});
