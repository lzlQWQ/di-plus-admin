import { describe, expect, it } from 'vitest';
import {
  canTransferProcessing, matchesProcessingDraft, processingRequest, sampleDraft, type ProcessingSource,
} from './sample-processing';

const source: ProcessingSource = {
  id: '9007199254740998', version: 0, number: 'YP11', styleId: '31', styleName: '款号',
  factoryId: '11', factoryName: '示例工厂', dueDate: '2099-01-20',
  lines: [
    { id: '9007199254740999', version: 1, color: '灰', size: 'M', quantity: '2.00000' },
    { id: '9007199254741000', version: 0, color: '灰', size: 'M', quantity: '3' },
  ],
};
const first = { lineType: 'OUTPUT', styleId: '31', color: '灰', size: 'M', quantity: '2', price: '0.001', rowExtensions: { mark: ['甲'] } };
const second = { lineType: 'OUTPUT', styleId: '31', color: '灰', size: 'M', quantity: '3.0' };
const material = { lineType: 'BOM', materialId: '99', quantity: '1.24' };
const draft = {
  date: '2027-01-01', dueDate: '2027-01-03', factoryId: '11', processId: '32', lines: [first, material, second],
  extensions: { memo: ['样单外协'] },
};

describe('样单转外协', () => {
  it('目标单权限和来源字段必须同时获授，查询、送厂或转产权限不能替代转外协', () => {
    const denied = new Set<string>();
    const actor = {
      permissionsReady: true,
      hasPermission: (key: string) => !denied.has(key),
      canViewField: (name: string, field: string) => !denied.has(name + '.' + field),
      canEditField: (name: string, field: string) => !denied.has(name + '.' + field),
    };
    const allowed = () => canTransferProcessing(actor, key => !denied.has(key));
    expect(allowed()).toBe(true);
    for (const key of ['sample:order:transferProcess', 'sample:order:query', 'cooperation:process:transfer',
      'cooperation:process:query', 'cooperation:process:add', 'process:outsource:query', 'product:item:query',
      'partner:factory:query', 'sampleOrder.lines', 'sampleOrder.quantity', 'sampleOrder.factoryId',
      'sampleOrder.number', 'cooperationProcessCreate.quantity', 'cooperationProcessCreate.processId',
      'cooperationProcessCreate.factoryId', 'sampleOrderId', 'styleId', 'size', 'status']) {
      denied.add(key);
      expect(allowed()).toBe(false);
      denied.clear();
    }
    actor.permissionsReady = false;
    expect(allowed()).toBe(false);
  });

  it('预览核对单头版本和长主键，同色同码保留两行，过期交期不自动顺延', () => {
    const seed = sampleDraft(source, source, '2027-01-01')!;
    expect(seed.lines?.length).toBe(2);
    expect(seed.lines?.[0].id).toBeUndefined();
    expect(seed.lines?.[0].quantity).toBe('2.00000');
    expect(seed.dueDate).toBe(source.dueDate);
    expect(sampleDraft(source, source, '2099-02-01')?.dueDate).toBeUndefined();
    expect(sampleDraft(source, { ...source, version: 1 }, '2027-01-01')).toBeUndefined();
    expect(sampleDraft(source, { ...source, id: '21' }, '2027-01-01')).toBeUndefined();
    for (const value of [
      { lines: [] }, { factoryName: '' }, { styleId: '099' }, { factoryId: '9223372036854775808' },
      { lines: [source.lines[0], source.lines[0]] }, { lines: [{ ...source.lines[0], version: -1 }] },
      { lines: [{ ...source.lines[0], quantity: '0.000' }] }, { lines: [{ ...source.lines[0], quantity: '1e3' }] },
    ]) expect(sampleDraft({ ...source, ...value }, source, '2027-01-01')).toBeUndefined();
  });

  it('目标表单同时保留用户原料、真实工序与动态列，不能用另一来源、另一行或手工换量', () => {
    const request = processingRequest(source, draft)!;
    expect(request.lines).toEqual(source.lines.map(({ id, version }) => ({ id, version })));
    expect(request.draft).toEqual(draft);
    expect(processingRequest({ ...source, factoryId: undefined, factoryName: undefined }, draft)?.draft.factoryId).toBe('11');
    for (const patch of [
      { id: '1' }, { productionId: '1' }, { sampleOrderId: source.id }, { mpsId: '9' }, { processId: '0' },
      { factoryId: '22' }, { dueDate: '2026-10-01' }, { lines: [first] }, { lines: [first, first] },
      { lines: [second, first] }, { lines: [{ ...first, quantity: '2.00000001' }, second] },
      { lines: [{ ...first, color: '蓝' }, second] }, { lines: [first, { ...second, styleId: '53' }] },
      { lines: [{ ...first, sampleLineId: source.lines[0].id }, second] },
      { lines: [{ ...first, productionLineId: '66' }, second] },
      { lines: [first, { ...material, materialId: '' }, second] },
    ]) expect(processingRequest(source, { ...draft, ...patch })).toBeUndefined();
  });

  it('加工草稿回执逐行复核金额输入与主从扩展，串单、重复行、并发改写均不能报成功', () => {
    const request = processingRequest(source, draft)!;
    const one = { ...first, id: '101', quantity: '2.00000000', price: '0.00100000' };
    const two = { ...material, id: '102' };
    const three = { ...second, id: '103' };
    const saved = { ...draft, id: '600', version: 0, status: 'DRAFT', sampleOrderId: source.id,
      sampleOrderName: source.number, lines: [one, two, three] };
    expect(matchesProcessingDraft(saved, '600', source, request)).toBe(true);
    for (const patch of [
      { id: '601' }, { version: 1 }, { sampleOrderId: '5' }, { sampleOrderName: 'YP12' },
      { status: 'APPROVED' }, { factoryId: '22' }, { processId: '07' }, { mpsId: '5' },
      { extensions: {} }, { lines: [one, three] }, { lines: [{ ...one, rowExtensions: {} }, two, three] },
      { lines: [{ ...one, price: '0.002' }, two, three] }, { lines: [one, two, { ...three, id: '101' }] },
      { lines: [three, two, one] }, { lines: [one, { ...two, quantity: '1.25' }, three] },
    ]) expect(matchesProcessingDraft({ ...saved, ...patch }, '600', source, request)).toBe(false);
  });
});
