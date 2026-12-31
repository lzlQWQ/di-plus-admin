import { describe, it, expect, vi } from 'vitest';
import { distributeTask, evidenceError, percent, planRequest, previewPlan, repairSeed } from '/@/api/business/sample/repair';
import { configs, changes, isOption, exportReview } from '/@/api/business/sample/sample-api';
import { refreshUsage, scheduleSeed } from '/@/api/business/sample/sample-drafts';
import { postRequest, getDownload } from '/@/lib/axios';
import { nodeTotals, taskId } from '/@/api/business/sample/task-source';
vi.mock('/@/lib/axios', () => ({ postRequest: vi.fn(), getDownload: vi.fn() }));

describe('按组派工', () => {
  const task = {
    id: '1', orderLineId: '9007199254740993', orderLineName: '第1行 · 红 · M', quantity: '5', repairLineId: '2', nodeId: '3', startDate: '2026-12-28', endDate: '2026-12-29',
    rowExtensions: { code: ['甲'] }, lineRemark: '原行',
  };
  const people = [{ id: '6', label: '陈' }, { id: '7', label: '李' }];
  it('整件分配，首行保留原键与扩展，新增行只带允许的派工信息', () => {
    const rows = distributeTask(task, '  一组 ', people)!;
    expect(rows.map((row) => row.quantity)).toEqual(['3', '2']);
    expect(rows[0]).toMatchObject({ id: '1', teamName: '一组', employeeId: '6', lineRemark: '原行' });
    expect(rows[1]).toMatchObject({ orderLineId: task.orderLineId, orderLineName: task.orderLineName, repairLineId: '2', employeeId: '7' });
    expect(rows[1].id).toBeUndefined();
    expect(rows[1].rowExtensions).toBeUndefined();
    expect(rows[1].lineRemark).toBeUndefined();
  });
  it('分配前必须显选配码，节点合计只归集相同原行，不合并同色同码或同名节点', () => {
    expect(distributeTask({ ...task, orderLineId: undefined }, '一组', people)).toBeUndefined();
    expect(distributeTask({ ...task, orderLineName: undefined }, '一组', people)).toBeUndefined();
    for (const value of [1, '1.0', '001', '0', ' ', '9223372036854775808']) expect(taskId(value)).toBe(false);
    const totals = nodeTotals([task, task, { ...task, nodeId: '4' }, { ...task, orderLineId: '22' }, { ...task, quantity: '0.1' }]);
    expect(totals).toEqual(new Map([['9007199254740993/3', 10n], ['9007199254740993/4', 5n], ['22/3', 5n]]));
  });
  it('拒绝重复人员和人数超过件数，超大整数不丢精度', () => {
    expect(distributeTask(task, '一组', [people[0], people[0]])).toBeUndefined();
    expect(distributeTask({ ...task, quantity: '1' }, '一组', people)).toBeUndefined();
    const rows = distributeTask({ ...task, quantity: '999999999999999999' }, '一组', people)!;
    expect(rows[1].quantity).toBe('499999999999999999');
  });
});

describe('评审导出及按排期填报', () => {
  const plan = {
    status: 'APPROVED',
    sourceId: '1',
    sourceName: 'YP01',
    lines: [{ id: '3', repairLineId: '5', employeeId: '6', employeeName: '甲', quantity: '2', nodeId: '7', nodeName: '裁剪', lineRemark: '内部' }],
  };
  it('按明确版本下载整份双表', () => {
    exportReview('891', 0);
    expect(getDownload).toHaveBeenCalledWith('/admin/sample/review/891/evidence-export', { version: 0 });
  });
  it('按同一样品订单汇总评审时仅传选中单号与版本，来源由后端核验', () => {
    exportReview('9007199254740993', 2, true);
    expect(getDownload).toHaveBeenLastCalledWith('/admin/sample/review/9007199254740993/evidence-export', { version: 2, allReviews: true });
  });
  it('人员、计划数量及节点可参照，保留实际工时与进度待填，不复制未授权关联值', () => {
    const row = { employeeId: '6', employeeName: '甲', quantity: '2' };
    expect(scheduleSeed(plan, 'capacity', [1])).toEqual({ sourceId: '1', sourceName: 'YP01', lines: [row] });
    expect(scheduleSeed(plan, 'progress', [1])?.lines).toEqual([{ ...row, nodeId: '7', nodeName: '裁剪' }]);
    expect(scheduleSeed({ ...plan, lines: [row] }, 'progress', [1])).toBeUndefined();
    expect(scheduleSeed({ ...plan, status: 'DRAFT' }, 'capacity', [1])).toBeUndefined();
    expect(scheduleSeed({ ...plan, sourceId: undefined }, 'capacity', [1])).toBeUndefined();
  });
  it('进度与产能共用排期任务条码，未授权或无条码时不推测工作号', () => {
    const source = { ...plan, lines: [{ ...plan.lines[0], taskCode: 'YP-001-10001' }] };
    for (const kind of ['progress', 'capacity'] as const) {
      expect(scheduleSeed(source, kind, [1], true)?.lines?.[0].workCode).toBe('YP-001-10001');
      expect(scheduleSeed(source, kind, [1], false)?.lines?.[0].workCode).toBeUndefined();
      expect(scheduleSeed(plan, kind, [1], true)?.lines?.[0].workCode).toBeUndefined();
    }
  });
});

describe('报价用料更新', () => {
  const source = { materialId: '21', spec: 'A', quantity: '1.25', price: '8' };
  const original = { id: '7', materialId: '21', spec: 'A', quantity: '1', price: '0', rowExtensions: { spec: ['备注'] } };
  it('含损耗用量更新保留已有零价、原行键及扩展，空价才补', () => {
    expect(refreshUsage([original], [source], [source], true)).toEqual([{ ...original, quantity: '1.25' }]);
    expect(refreshUsage([{ ...original, price: '' }], [source], [source], true)?.[0].price).toBe('8');
    expect(refreshUsage([{ ...original, price: '' }], [source], [source], false)?.[0].price).toBe('');
    expect(original.quantity).toBe('1');
  });
  it('一侧重复或规格不匹配时整批不改', () => {
    expect(refreshUsage([original, original], [source], [source], true)).toBeUndefined();
    expect(refreshUsage([original], [source, source], [source], true)).toBeUndefined();
    expect(refreshUsage([{ ...original, spec: 'B' }], [source], [source], true)).toBeUndefined();
  });
});

describe('评审问题转返修派工', () => {
  const reviewed = {
    id: '9012381238123812351',
    sourceId: '9012381238123812352',
    sourceName: 'YP01',
    status: 'APPROVED',
    number: 'PS01',
    version: 3,
    result: '返修',
    employeeId: '123',
    lines: [{ id: '9012381238123812354', part: '左袖', issue: '偏短', annotation: '内部意见', reviewImageId: '987' }],
  };
  it('仅复核过的逐件码归属能预填配码，缺少授权或缺失名称时回到手选', () => {
    const linked = { orderLineId: '9007199254740993', orderLineName: '第3行 · 红 · L' };
    const source = { ...reviewed, lines: [{ ...reviewed.lines[0], pieceCode: 'YP-3', ...linked }] };
    expect(repairSeed(source, reviewed, true)?.lines?.[0]).toMatchObject(linked);
    expect(repairSeed(source, reviewed, true)?.lines?.[0].pieceCode).toBeUndefined();
    expect(repairSeed(source, reviewed, false)?.lines?.[0].orderLineId).toBeUndefined();
    expect(repairSeed(reviewed, reviewed, true)?.lines?.[0].orderLineId).toBeUndefined();
  });
  it('只带入刚复核的关联键和授权名称，明细不复制图片、内部意见和原主键', () => {
    expect(repairSeed(reviewed, reviewed)).toEqual({
      sourceId: reviewed.sourceId,
      sourceName: 'YP01',
      repairReviewId: reviewed.id,
      repairReviewName: 'PS01',
      lines: [{ repairLineId: reviewed.lines[0].id, repairLineName: '左袖 · 偏短' }],
    });
  });
  it.each([
    { status: 'VOID' },
    { result: '通过' },
    { id: '1' },
    { version: 4 },
    { sourceId: '' },
    { lines: [] },
    { lines: [{ id: '1', part: '左袖' }] },
  ])('拒绝状态变化、来源失效和字段裁剪 %o', (override) => {
    expect(repairSeed({ ...reviewed, ...override }, reviewed)).toBeUndefined();
  });
});

describe('样板试排', () => {
  const line = { employeeId: '9012381238123812351', nodeId: '100', repairLineId: '9012381238123812354', quantity: '3', lineRemark: '内部备注' };
  const doc = { id: '1', sourceId: '2', repairReviewId: '3', lines: [line, { ...line, nodeId: '101' }] };
  const start = '2026-12-30';
  it('仅明确选择工作日时传入开关，不改变工期或原订单', () => {
    const natural = planRequest(doc, start, [2, 1]);
    if (typeof natural === 'string') throw Error(natural);
    expect(natural).not.toHaveProperty('useWorkday');
    expect(planRequest(doc, start, [2, 1], true)).toEqual({ ...natural, useWorkday: true });
    expect(doc).not.toHaveProperty('useWorkday');
  });
  it('依次保留各任务和工期，仅调用计划试算接口', () => {
    const params = planRequest(doc, start, [1, 365]);
    expect(params).toEqual({
      sourceId: '2',
      scheduleId: '1',
      repairReviewId: '3',
      startDate: start,
      tasks: [
        { employeeId: line.employeeId, nodeId: '100', repairLineId: line.repairLineId, days: 1 },
        { employeeId: line.employeeId, nodeId: '101', repairLineId: line.repairLineId, days: 365 },
      ],
    });
    if (typeof params === 'string') throw Error(params);
    void previewPlan(params);
    expect(postRequest).toHaveBeenCalledExactlyOnceWith('/admin/sample/schedule/plans', params);
    expect(doc.lines[0]).not.toHaveProperty('startDate');
  });
  it.each([0, 366, 1.5, null, NaN])('第 2 行工期不正确 %s', (value) => {
    expect(planRequest(doc, start, [1, value])).toContain('第 2 行');
  });
  it('来源缺失、未选员工、节点缺失、明细不完整时不试排', () => {
    expect(planRequest({}, start, [])).toContain('样品订单');
    expect(planRequest({ ...doc, lines: [] }, start, [])).toContain('明细');
    expect(planRequest({ ...doc, lines: [{ employeeId: '1' }] }, start, [1])).toContain('节点');
    expect(planRequest({ ...doc, lines: [{ nodeId: '1' }] }, start, [1])).toContain('人员');
    expect(planRequest({ ...doc, repairReviewId: undefined }, start, [1, 1])).toContain('评审来源');
  });
});

describe('图片与批注', () => {
  it('比例随图片实际尺寸计算，边界和原点都可标注', () => {
    expect([percent(-1, 200), percent(45, 300), percent(2, 3), percent(200, 180)]).toEqual(['0', '15', '66.67', '100']);
    expect(evidenceError(true, '0', '100.00', '领口')).toBeUndefined();
  });
  it('允许只传图片和图文，禁止孤立批注、超长、半个标记和空批注', () => {
    expect(evidenceError(true, '', '', '')).toBeUndefined();
    expect(evidenceError(true, '', '', '袖口')).toBeUndefined();
    expect(evidenceError(false, '', '', '袖口')).toContain('上传');
    expect(evidenceError(true, '', '', '甲'.repeat(301))).toContain('300');
    expect(evidenceError(true, '0', '', '袖口')).toContain('百分比');
    expect(evidenceError(true, '0', '0', ' ')).toContain('填写批注');
  });
  it.each(['100.01', '1.000', '-1', 'x', '1e1'])('非法坐标 %s', (x) => expect(evidenceError(true, x, '1', '领口')).toContain('百分比'));
  it('按可写列构造提交，图片传文件 ID，清除批注不上传 URL 或文件对象', () => {
    const fields = configs.review[2].split(' ').filter((key) => key !== 'issue');
    expect(isOption('reviewImageId')).toBe(false);
    for (const key of ['reviewImage2Id', 'reviewImage3Id', 'reviewImage4Id']) {
      expect(isOption(key)).toBe(false);
      expect(changes({ [key]: '123' }, {}, fields)).toEqual({ [key]: '123' });
    }
    expect(changes({ reviewImageId: '2', reviewImage: { fileUrl: '不可转发' }, issue: '无写权' }, { annotation: '删除' }, fields)).toEqual({
      reviewImageId: '2',
      annotation: null,
    });
  });
});
