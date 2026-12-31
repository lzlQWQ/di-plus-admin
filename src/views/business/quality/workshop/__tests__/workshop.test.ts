import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowed, inspectionMaterials, operations, summaryKeys, useWorkshop } from '/@/constants/business/quality/workshop/workshop-const';

import { reactive, ssrContextKey } from 'vue';
import { node, renderer } from '/@/test-utils/renderer';
import Form from '../form.vue';

const hidden = reactive(new Set<string>());
const api = vi.hoisted(() => ({ detail: vi.fn(), page: vi.fn(), project: vi.fn(), save: vi.fn(), transition: vi.fn(), warning: vi.fn() }));
vi.mock('/@/api/business/quality/workshop/workshop-api', () => ({ workshopApi: api }));
vi.mock('/@/api/business/project/project-api', () => ({ projectApi: () => ({ detail: api.project, page: api.page }) }));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true }));
vi.mock('ant-design-vue', () => ({ message: { warning: api.warning, success: vi.fn() } }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({ default: 'panel' }));
vi.mock('/@/components/system/common-select/index.vue', () => ({ default: 'select' }));
vi.mock('/@/components/support/file-upload/index.vue', () => ({ default: 'upload' }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: 'inline-fields' }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    dirty: { value: false }, problem: { value: '' }, ready: { value: true },
    design: { shown: () => true, values: { value: {} }, actionConfig: () => ({}) },
    load: vi.fn(), validate: () => true, attach: (body: unknown) => body,
  }),
}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true, id: '201',
    hasPermission: (key: string) => !hidden.has(key),
    canViewField: (resource: string, key: string) => !hidden.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !hidden.has(resource + '.' + key + '.edit'),
  }),
}));
describe('车间质检操作', () => {
  it('筛去未中标和不可见用料后仍展示原行号', () => {
    const line = { passed: true, materialId: '5', materialIdLabel: '全棉斜纹布', quantity: 2 };
    const rows = inspectionMaterials([
      { ...line, id: '10', passed: false },
      { ...line, id: '11', materialIdLabel: undefined },
      { ...line, id: '12' },
    ]);
    expect(rows).toEqual([{ ...line, id: '12', position: 3 }]);
  });
  it('项目不显示派工和返修，派工保留有值来源，确认时不重复显示录入项', () => {
    const project = summaryKeys({ projectNumber: 'BJ1', materialName: '全棉斜纹布', repairedQty: '0' }, false);
    expect(project).toContain('projectNumber');
    expect(project).toContain('materialName');
    expect(project).not.toContain('dispatchNo');
    expect(project).not.toContain('repairedQty');
    const dispatch = { dispatchNo: 'DP1', mpsNo: 'ZD1' };
    expect(summaryKeys(dispatch, false)).toEqual(expect.arrayContaining(['dispatchNo', 'mpsNo', 'repairedQty']));
    expect(summaryKeys(dispatch, false)).not.toContain('projectNumber');
    expect(summaryKeys(dispatch, true)).not.toContain('badQty');
  });
  it('只允许委派、确认、生成结果逐步流转', () => {
    expect(operations.filter((op) => allowed({ status: 'DRAFT' }, op))).toEqual(['assign', 'void']);
    expect(operations.filter((op) => allowed({ status: 'ASSIGNED' }, op))).toEqual(['confirm', 'reverse']);
    expect(operations.filter((op) => allowed({ status: 'CONFIRMED' }, op))).toEqual(['result', 'reverse']);
    expect(operations.filter((op) => allowed({ status: 'VOID' }, op))).toEqual([]);
    expect(allowed({ status: 'RESULT', repairedQty: '0.0000' }, 'reverse')).toBe(true);
    expect(allowed({ status: 'RESULT', repairedQty: '2' }, 'reverse')).toBe(false);
    expect(allowed({ status: 'RESULT' }, 'reverse')).toBe(false);
  });
  it('全部来源件数不可见或不良缺权时不展示合格数', () => {
    const { view, write } = useWorkshop();
    expect(view('acceptedQty')).toBe(true);
    hidden.add('dispatchJob.quantity');
    expect(view('acceptedQty')).toBe(true);
    hidden.add('bidProject.quantity');
    expect(view('acceptedQty')).toBe(false);
    hidden.clear();
    hidden.add('qualityWorkshop.badQty');
    expect(view('acceptedQty')).toBe(false);
    expect(write('badQty')).toBe(false);
    hidden.clear();
  });
  it('委派人姓名、制单、草稿新增修改分别受控', () => {
    const { view, write } = useWorkshop();
    hidden.add('systemUser.realName');
    hidden.add('mpsOrder.number');
    hidden.add('qualityWorkshopCreate.remark.edit');
    expect(view('inspectorName')).toBe(false);
    expect(view('mpsNo')).toBe(false);
    expect(write('remark', true)).toBe(false);
    expect(write('remark')).toBe(true);
    hidden.clear();
  });
});

const bid = { id: '9007199254740998', status: 'ARCHIVED', passed: true, version: 2, number: 'DEMO-BID' };
const line = { id: '51', materialId: '31', materialIdLabel: '演示用料', quantity: 2, passed: true };
const quality = { id: '61', dispatchId: '41', inspectorId: '201', version: 1, status: 'CONFIRMED' as const, inspectionQty: '3', badQty: '1', acceptedQty: '2' };
interface FormState {
  visible: boolean;
  showModal: (id?: string, mode?: string) => Promise<void>;
  save: () => Promise<void>;
  draft: Record<string, unknown>;
  projects: (typeof bid)[];
  materials: (typeof line)[];
  projectName: string;
  selecting: boolean;
  original?: unknown;
  loadProjects: (page: number) => Promise<void>;
  chooseProject: (id: string) => Promise<void>;
  selectMaterial: (id: string) => void;
}
let dispose: (() => void) | undefined;
function mount() {
  const app = renderer.createApp({ ...Form, render: () => null });
  app.provide(ssrContextKey, { modules: new Set() });
  const form = Reflect.get(app.mount(node('root')).$, 'setupState') as FormState;
  dispose = () => app.unmount();
  return form;
}
beforeEach(() => {
  hidden.clear();
  api.page.mockReset().mockResolvedValue({ list: [bid], total: 1 });
  api.project.mockReset().mockResolvedValue({ ...bid, lines: [line] });
  api.detail.mockReset().mockResolvedValue({ data: quality });
});
afterEach(() => {
  dispose?.();
  dispose = undefined;
  vi.clearAllMocks();
});

it('项目与派工独立，面料辅料至少有一种可查，失去派工权不影响已授权的项目送检', () => {
  const { canAdd, canMaterial, view } = useWorkshop();
  hidden.add('mpsOrder.lines');
  expect(canAdd(false)).toBe(false);
  expect(canAdd(true)).toBe(true);
  expect(view('dispatchNo')).toBe(false);
  hidden.add('materialItem.code');
  expect(canMaterial('item')).toBe(false);
  expect(canMaterial('accessory')).toBe(true);
  expect(canAdd(true)).toBe(true);
  hidden.add('material:accessory:query');
  expect(canAdd(true)).toBe(false);
  expect(view('inspectionQty')).toBe(false);
});

it('派工不良件生成及撤销分别核返工、冲销和可改件数，已返修或来源隐藏不放行', () => {
  const { canAct } = useWorkshop();
  const result = { ...quality, status: 'RESULT' as const, repairedQty: '0' };
  expect(canAct(quality, 'result')).toBe(true);
  expect(canAct(result, 'reverse')).toBe(true);
  expect(canAct({ ...result, repairedQty: '1' }, 'reverse')).toBe(false);
  hidden.add('dispatch:job:rework');
  expect(canAct(quality, 'result')).toBe(false);
  expect(canAct(result, 'reverse')).toBe(true);
  expect(canAct({ ...quality, dispatchId: undefined, projectId: bid.id }, 'result')).toBe(true);
  hidden.clear();
  hidden.add('dispatch:job:reverse');
  expect(canAct(result, 'reverse')).toBe(false);
  expect(canAct({ ...result, badQty: '0' }, 'reverse')).toBe(true);
  hidden.clear();
  for (const key of ['dispatchJob.reworkQuantity.edit', 'dispatchJob.reworkQuantity', 'qualityWorkshop.dispatchId', 'qualityWorkshop.badQty']) {
    hidden.add(key);
    expect(canAct(quality, 'result')).toBe(false);
    expect(canAct(result, 'reverse')).toBe(false);
    hidden.clear();
  }
});

it('项目候选、单头与原行同时核对，切换项目后旧用料点击不能重新写回', async () => {
  const form = mount();
  await form.showModal(undefined, 'project');
  await form.chooseProject('91');
  expect(api.project).not.toHaveBeenCalled();
  await form.chooseProject(bid.id);
  const old = form.selectMaterial;
  old(line.id);
  expect(form.draft).toMatchObject({ projectId: bid.id, projectVersion: 2, projectLineId: line.id });
  form.projectName = '演示';
  expect(form.materials).toEqual([]);
  expect(form.projects).toEqual([]);
  await form.loadProjects(1);
  await form.chooseProject(bid.id);
  old(line.id);
  form.selectMaterial('52');
  expect(form.draft.projectLineId).toBeUndefined();
  form.selectMaterial(line.id);
  form.draft.inspectorId = '201';
  api.save.mockResolvedValueOnce({ data: '61' });
  api.detail.mockResolvedValueOnce({ data: { id: '61', version: 1, status: 'DRAFT', projectId: bid.id, projectLineId: line.id } });
  await form.save();
  expect(api.save).toHaveBeenCalledWith({ projectId: bid.id, projectVersion: 2, projectLineId: line.id, inspectorId: '201' }, {});
  expect(form.visible).toBe(true);
  expect(form.materials).toEqual([]);
});

it('项目回读拒绝错单、同号换版本和未中标，失效后不提交旧行', async () => {
  const form = mount();
  await form.showModal(undefined, 'project');
  for (const patch of [{ id: '18' }, { version: 3 }, { number: 'DEMO-X' }, { passed: false }, { status: 'DRAFT' }]) {
    api.project.mockResolvedValueOnce({ ...bid, ...patch, lines: [line] });
    await form.chooseProject(bid.id);
    expect(form.draft.projectId).toBeUndefined();
    expect(form.materials).toEqual([]);
  }
  await form.save();
  expect(api.save).not.toHaveBeenCalled();
});

it('在途用料查询撤权再恢复后清空项目及草稿，不能回填', async () => {
  const form = mount();
  await form.showModal(undefined, 'project');
  let finish!: (value: unknown) => void;
  api.project.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const task = form.chooseProject(bid.id);
  hidden.add('bidProject.quantity');
  hidden.clear();
  finish({ ...bid, lines: [line] });
  await task;
  expect(form.visible).toBe(false);
  expect(form.draft).toEqual({});
  expect(form.materials).toEqual([]);
  expect(form.projects).toEqual([]);
  expect(form.selecting).toBe(false);
});

it('返回其他质检任务或撤销返工权限时禁止生成结果', async () => {
  const form = mount();
  api.detail.mockResolvedValueOnce({ data: { ...quality, id: '62' } });
  await form.showModal(quality.id, 'result');
  expect(form.visible).toBe(false);
  await form.showModal(quality.id, 'result');
  expect(form.visible).toBe(true);
  hidden.add('dispatch:job:rework');
  expect(form.visible).toBe(false);
  expect(form.original).toBeUndefined();
  expect(form.draft).toEqual({});
  await form.save();
  expect(api.transition).not.toHaveBeenCalled();
});
