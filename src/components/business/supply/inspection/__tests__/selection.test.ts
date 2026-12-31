import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, provide, ref } from 'vue';
import { designKey } from '/@/components/business/design/page-design';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { inspectionAccess, inspectionChanges, inspectionDisplay, inspectionIssue, type InspectionKind } from '/@/api/business/supply/quality-model';
import InspectionForm from '/@/components/business/supply/inspection/form.vue';
import InspectionList from '/@/components/business/supply/inspection/list.vue';
import InspectionLinks from '/@/components/business/supply/inspection/links.vue';
import { inspectionPaper } from '../print-inspection';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn(), warning: vi.fn(), confirm: vi.fn(),
  denied: new Set<string>(), readonly: new Set<string>(), current: true, saveOnly: vi.fn(), dynamic: false, labColumns: false, upload: vi.fn(),
}));
vi.mock('/@/lib/axios', () => api);
vi.mock('/@/api/support/file-api', () => ({ fileApi: { upload: api.upload } }));
vi.mock('/@/lib/session-response', () => ({captureSession: () => ({}), isCurrentSession: () => api.current}));
vi.mock('/@/lib/error-reporter', () => ({errorReporter: {captureError: vi.fn()}}));
vi.mock('ant-design-vue', () => ({
  message: {warning: api.warning, success: vi.fn()}, Modal: {confirm: api.confirm},
  theme: {useToken: () => ({token: ref({})})},
}));
vi.mock('@ant-design/icons-vue', () => ({PlusOutlined: () => null, SearchOutlined: () => null, ReloadOutlined: () => null}));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !api.denied.has(key),
    canViewField: (name: string, key: string) => !api.denied.has(name + '.' + key),
    canEditField: (name: string, key: string) => !api.readonly.has(name + '.' + key),
  }),
}));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => {
    const design = {shown: () => true, schema: ref(), actionConfig: () => undefined, rowFields: ref(api.labColumns ? [
      {field: {anchor: 'rows.rolls', code: 'mill', name: '织厂', active: true, kind: 'TEXT'}, create: true, edit: true},
      {field: {anchor: 'rows.flaws', code: 'grade', name: '级别', active: true, kind: 'TEXT'}, create: true, edit: true},
      {field: {anchor: 'rows.flaws', code: 'hidden', name: '只读项', active: true, kind: 'TEXT'}, create: false, edit: false},
      {field: {anchor: 'rows.tests', code: 'lab', name: '实验室', active: true, required: true, kind: 'TEXT'}, create: true, edit: true},
      {field: {anchor: 'rows.tests', code: 'locked', name: '只读项', active: true, kind: 'TEXT'}, create: false, edit: false},
    ] : [])};
    provide(designKey as symbol, design);
    return {
    ready: ref(true), problem: ref(''), writable: ref(true), dirty: ref(api.dynamic), load: vi.fn(), validate: () => true, saveOnly: api.saveOnly,
    attach: (body: object) => api.dynamic ? {...body, extensions:{weight:['0']}} : body,
    design,
    };
  },
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({default: () => null}));
vi.mock('/@/components/business/design/row-settings.vue', () => ({default: container('row-settings')}));
vi.mock('/@/components/business/design/row-cell.vue', () => ({default: container('row-cell')}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({default: () => null}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({default: container('filters')}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({default: () => null}));
vi.mock('/@/components/support/file-upload/index.vue', () => ({default: container('files')}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({default: defineComponent({
  setup: (_, { attrs, slots, expose }) => {
    const hasQuery = ref(false);
    const hideSource = ref(false);
    expose({ hasQuery, reset: () => { hasQuery.value = false; } });
    return () => {
      const columns = attrs.columns as { key: string }[];
      const lab = columns.some(column => ['testName', 'deltaE', 'flawName'].includes(column.key));
      const source = (attrs['data-source'] ?? attrs.dataSource) as object[];
      if (columns.some(column => column.key === 'sourceId')) {
        const visible = hasQuery.value ? source.slice(1) : source;
        const shown = columns.filter(column => column.key === 'idx' || (!hideSource.value && column.key === 'sourceId'));
        return h('table', { ...attrs, filter: () => { hasQuery.value = true; }, hideSource: () => { hideSource.value = true; } },
          visible.flatMap((record, index) => shown.map(column => slots.bodyCell?.({ record, column, index }))));
      }
      return h('table', { ...attrs, filter: () => { hasQuery.value = true; } }, lab ? source.flatMap(record => columns.map(column => slots.bodyCell?.({ record, column }))) : []);
    };
  },
})}));
vi.mock('/@/components/framework/record-panel/record-section.vue', () => ({default: defineComponent({
  setup: (_, { slots }) => () => h('section', [...slots.meta?.() || [], ...slots.default?.() || []]),
})}));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup: (_, {slots, attrs}) => () => h('panel', attrs, attrs.open ? [...slots.default!(), ...slots.footer!({close:vi.fn()})] : []),
  }),
}));
vi.mock('/@/components/system/common-select/index.vue', () => ({default: container('choice')}));
vi.mock('/@/components/framework/enum-select/index.vue', () => ({default: container('enum')}));
vi.mock('/@/components/framework/decimal-number.vue', () => ({default: container('decimal')}));
vi.mock('/@/views/business/quality/criterion/components/criterion-picker.vue', () => ({default: container('criterion-picker')}));
const row = {
  id:'9007199254740993000', number:'JY001', status:'DRAFT', version:5, bizDate:'2026-12-28',
  inspectorId:'9007199254740993001', inspectorIdLabel:'李华', sourceId:'9007199254740993002', sourceIdLabel:'SH001',
  inspectionType:'SAMPLE', quantity:'100.0000000000', sampleQuantity:'5', rejected:'0', accepted:'100', result:'合格', remark:'原始备注',
};
let unmount: () => void;
async function mount(kind: InspectionKind, list = false) {
  const root = node('root');
  const reload = vi.fn();
  const app = renderer.createApp(list ? InspectionList : InspectionForm, {kind, navigation:{}, onReloadList:reload});
  for (const name of ['a-button','a-select','a-checkbox','a-checkbox-group','a-form','a-form-item','a-input','a-date-picker','a-range-picker','a-tag','a-space','a-textarea','a-descriptions',
    'a-descriptions-item','a-typography-text','a-row','a-card','a-alert','a-spin','a-pagination','a-result','a-tabs','a-tab-pane']) app.component(name, container(name));
  const vm = app.mount(root) as unknown as InstanceType<typeof InspectionForm>;
  unmount = () => app.unmount();
  await settle();
  const props = (type: string) => all(root).find((item) => item.type === type)!.props;
  return { vm, root, reload, props, draft: () => props('panel').draft };
}
beforeEach(() => {
  vi.resetAllMocks();
  api.denied.clear();
  api.readonly.clear();
  api.dynamic = false;
  api.labColumns = false;
  api.current = true;
  api.confirm.mockReturnValue({destroy:vi.fn()});
  api.getRequest.mockResolvedValue({data:row});
});
afterEach(() => unmount?.());

describe('送货前检与分项质检', () => {
  it.each(['FabricQuality', 'AccessoryQuality'] as const)('%s 选用理化项目后锁定来源名称及等级，实测修改保留零版本和长主键', async kind => {
    const { vm, root, draft } = await mount(kind);
    await vm.showModal(row);
    await settle();
    const picker = all(root).find(item => item.type === 'criterion-picker' && item.props.kind === 'ITEM')!;
    const item = { id: '9007199254740993891', version: 0, kind: 'ITEM', name: '色牢度', disabledFlag: false };
    const levels = ['A', 'B'].map(name => ({ name, kind:'LEVEL', disabledFlag:false, accepted: name === 'A' }));
    const pick = picker.props['apply-batch'];
    expect(pick([{ item, levels }])).toBeUndefined();
    await settle();
    expect(content(root)).toContain('档案版本 0');
    expect(all(root).some(node => node.type === 'a-input' && ['色牢度', 'A,B', 'A'].includes(node.props.value))).toBe(false);
    expect(picker.props.existing(item)).toBe('已带入');
    expect(pick([{ item, levels }])).toContain('同名项目');
    const actual = all(root).find(node => node.type === 'enum' && node.props.placeholder === '先填值域')!;
    actual.props.onChange('A');
    await settle();
    expect(JSON.parse(draft().tests)[0].criterionVersion).toBe('0');
    await click(root, '保存');
    expect(JSON.parse(api.putRequest.mock.calls[0][1].values.tests)).toEqual([{
      criterionId:item.id, criterionVersion:'0', testName:item.name, levelValues:'A,B', levelAccepted:'A', levelActual:'A',
    }]);
  });
  it.each(['FabricQuality', 'AccessoryQuality'] as const)('%s 批量带入数值和级别，重复名称或级别缺合格项时整批不改', async kind => {
    const { vm, root, draft } = await mount(kind);
    await vm.showModal(row);
    await settle();
    const picker = all(root).find(item => item.type === 'criterion-picker' && item.props.kind === 'ITEM')!;
    const pick = picker.props['apply-batch'];
    const first = { id: '9007199254740993891', version: 0, kind: 'ITEM', name: '色牢度', disabledFlag: false };
    const second = { ...first, id: '9007199254740993892', version: 9, name: '缩水率' };
    const levels = ['A', 'B'].map(name => ({ name, kind:'LEVEL', disabledFlag:false, accepted: name === 'A' }));
    expect(pick([{ item: first, levels }, { item: { ...second, name: first.name }, levels: [] }])).toContain('同名项目');
    expect(pick([{ item: second, levels: [] }, { item: first, levels: [levels[1]] }])).toContain('合格级别');
    expect(pick(Array(201).fill({ item: first, levels }))).toContain('200');
    expect(draft().tests).toBeFalsy();
    expect(pick([{ item: second, levels: [] }, { item: first, levels }])).toBeUndefined();
    await settle();
    const added = JSON.parse(draft().tests);
    expect(added).toMatchObject([
      { testName: second.name, criterionVersion: '9' },
      { testName: first.name, criterionVersion: '0', levelValues: 'A,B', levelAccepted: 'A' },
    ]);
    expect(added[0].draftKey).not.toBe(added[1].draftKey);
    expect(picker.props.remaining).toBe(198);
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('同一批不良定义按勾选顺序带入，另一卷可以再次登记相同缺陷', async () => {
    const { vm, root, draft } = await mount('FabricQuality');
    await vm.showModal();
    await settle();
    const picker = all(root).find(item => item.type === 'criterion-picker' && item.props.kind === 'BAD')!;
    const pick = picker.props['apply-batch'];
    const first = { item: { id: '11', version: 0, kind:'BAD', name:'跳针', disabledFlag:false }, levels: [] };
    const second = { item: { ...first.item, id: '12', name:'破洞' }, levels: [] };
    expect(pick([first, second])).toBeUndefined();
    await settle();
    expect(pick([first])).toBeUndefined();
    await settle();
    expect(JSON.parse(draft().flaws)).toMatchObject([{ flawName:'跳针' }, { flawName:'破洞' }, { flawName:'跳针' }]);
  });
  it('疵点行拍照同时关联本单与当前行，图片键不进入打印内容', async () => {
    const { vm, root, draft } = await mount('FabricQuality');
    await vm.showModal();
    await click(root, '新增疵点');
    await settle();
    const capture = all(root).find(item => item.type === 'input' && item.props.capture === 'environment')!;
    const trigger = (name: string) => capture.props.onChange({
      target: { files: [new File(['abc'], name, { type: 'image/jpeg' })] },
    });
    trigger('不支持.gif');
    expect(api.upload).not.toHaveBeenCalled();
    const id = '9007199254740993088';
    api.upload.mockResolvedValue({ data: { id, fileName: '样本.jpg' } });
    trigger('样本.jpg');
    await settle();
    expect(api.upload).toHaveBeenCalledOnce();
    expect(draft().defectImages).toBe(id);
    expect(JSON.parse(draft().flaws)[0].flawImages).toBe(id);
    const access = inspectionAccess('FabricQuality');
    const paper = inspectionPaper({ ...row, ...draft() }, 'FabricQuality', access, access.view, []);
    expect(JSON.stringify(paper)).not.toContain(id);
    expect(JSON.stringify(paper)).toContain('1 张');
    api.denied.add('support:file:upload');
    trigger('样本.jpg');
    expect(api.upload).toHaveBeenCalledOnce();
  });
  it('打印重新核对导出权限与版本，版本变化不打印旧数据', async () => {
    const { vm, root } = await mount('AccessoryQuality');
    await vm.showModal(row);
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: { ...row, version: 6 } });
    await click(root, '打印检验单');
    expect(api.getRequest).toHaveBeenLastCalledWith('/admin/supply/AccessoryQuality/' + row.id, { print: true });
    expect(api.warning).toHaveBeenCalledWith('单据已变化，请重新打开后打印');
    api.denied.add('supply:accessoryquality:export');
    api.getRequest.mockClear();
    await click(root, '打印检验单');
    expect(api.getRequest).not.toHaveBeenCalled();
  });
  it.each(['FabricQuality', 'AccessoryQuality'] as const)('%s 勾选检验单按一批审核，只发送原主键版本', async kind => {
    const other = { ...row, id: '9007199254740993011', version: 0 };
    api.getRequest.mockResolvedValue({ data: { list: [row, other], total: 2 } });
    const { root, props } = await mount(kind, true);
    props('table').rowSelection.onChange([row.id, other.id]);
    await settle();
    await click(root, '批量审核');
    const dialog = api.confirm.mock.calls[0][0];
    api.denied.add('supply:' + kind.toLowerCase() + ':approve');
    await dialog.onOk();
    expect(api.postRequest).not.toHaveBeenCalled();
    api.denied.clear();
    await dialog.onOk();
    expect(api.postRequest).toHaveBeenCalledWith('/admin/supply/' + kind + '/inspection-approvals', {
      rows: [{ id: row.id, version: 5 }, { id: other.id, version: 0 }],
    });
  });

  it.each(['FabricQuality', 'AccessoryQuality'] as const)('%s 已提交锁定编辑，撤回和审核各自授权', kind => {
    const access = inspectionAccess(kind);
    expect(access.operations(row)).toEqual(['approve', 'void']);
    expect(access.operations({...row, submitted: '未提交'})).toEqual(['submit', 'void']);
    const submitted = {...row, submitted: '已提交'};
    expect(access.editable(submitted)).toBe(false);
    expect(access.operations(submitted)).toEqual(['unsubmit', 'approve']);
    api.denied.add('supply:' + kind.toLowerCase() + ':unsubmit');
    expect(access.operations(submitted)).toEqual(['approve']);
    expect(access.operations({...submitted, status: 'APPROVED'})).toEqual(['reverse']);
    expect(access.meta.write).not.toContain('submitted');
    expect(access.meta.write).not.toContain('scoreResult');
    expect(access.view('scoreResult')).toBe(kind === 'FabricQuality');
  });

  it('采购收货转检验带入送货卷号，改成其他卷时拒绝保存', async () => {
    api.getRequest.mockResolvedValue({ data: [{ value: row.sourceId, label: '采购收货', remaining: '6', rollNumber: 'R-6' }] });
    const { vm, root, draft } = await mount('FabricQuality');
    await vm.showModal(undefined, { type: 'RECEIPT', id: row.sourceId });
    await settle();
    await click(root, '新增卷匹');
    expect(JSON.parse(draft().rolls)).toEqual([{ draftKey: expect.any(String), rollNo: 'R-6', rollRejected: '0' }]);
    Object.assign(draft(), { inspectorId: row.inspectorId, rolls: '[{"rollNo":"R-7","rollQuantity":"6","rollRejected":"0"}]' });
    await settle();
    await click(root, '保存');
    expect(api.warning).toHaveBeenCalledWith('请核对来源，仅可登记送货卷号 R-6');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it.each([true, false])('手选采购收货仅带入有权查看的送货卷号，卷号查看权 %s', async (readable) => {
    if (!readable) api.denied.add('supplyFabricDelivery.rollNumber');
    api.getRequest.mockResolvedValue({ data: [{ value: row.sourceId, label: '采购收货', remaining: '7', rollNumber: 'R-7' }] });
    const { vm, root, draft, props } = await mount('FabricQuality');
    await vm.showModal();
    await settle();
    draft().sourceId = row.sourceId;
    await props('choice').onChange();
    await settle();
    await click(root, '新增卷匹');
    expect(JSON.parse(draft().rolls)[0].rollNo).toBe(readable ? 'R-7' : undefined);
  });
  it('送货前检不要求仓库，有权选择送货行并带入卷号，无权后关闭来源', async () => {
    api.denied.add('basic:warehouse:query');
    const access = inspectionAccess('FabricQuality');
    expect(access.write('sourceId', undefined, 'DELIVERY')).toBe(true);
    api.getRequest.mockResolvedValue({ data: [{ value: row.sourceId, label: '送货单', remaining: '45', rollNumber: 'R-4' }] });
    const { vm, root, draft } = await mount('FabricQuality');
    await vm.showModal(undefined, { type: 'DELIVERY', id: row.sourceId });
    await settle();
    await click(root, '新增卷匹');
    expect(JSON.parse(draft().rolls)).toEqual([{ draftKey: expect.any(String), rollNo: 'R-4', rollRejected: '0' }]);
    await click(root, '新增疵点');
    expect(JSON.parse(draft().flaws)).toEqual([{ draftKey: expect.any(String), flawRollNo: 'R-4', flawQuantity: '1' }]);
    Object.assign(draft(), { inspectorId: row.inspectorId, rolls: '[{"rollNo":"R-4","rollQuantity":"45","rollRejected":"0"}]',
      flaws: '[{"flawRollNo":"R-4","flawName":"色斑","flawPoints":"1","flawQuantity":"1"}]' });
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith('/admin/supply/FabricQuality', expect.objectContaining({
      values: expect.objectContaining({ sourceType: 'DELIVERY', sourceId: row.sourceId, quantity: '45' }),
    }), undefined);
    api.denied.add('supplyFabricDelivery.quantity');
    expect(access.write('sourceId', undefined, 'DELIVERY')).toBe(false);
  });
  it('已有疵点缺少子列查看权限，保留整组且仅提交可改内容', async () => {
    api.denied.add('supplyFabricQuality.flawPosition');
    api.getRequest.mockResolvedValue({ data: { ...row, flaws: '[{"flawName":"色斑","flawQuantity":"1","flawPoints":"2"}]' } });
    const { vm, root, draft } = await mount('FabricQuality');
    await vm.showModal(row);
    await settle();
    expect(content(root)).not.toContain('新增疵点');
    draft().flaws = '[]';
    draft().remark = '核对完成';
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/supply/FabricQuality', {
      id: row.id, version: row.version, values: { remark: '核对完成' },
    }, undefined);
  });
  it('新增权不沿用修改权，卷量子列只读时不能增加卷匹', async () => {
    api.readonly.add('supplyFabricQualityCreate.rollQuantity');
    const { vm, root } = await mount('FabricQuality');
    await vm.showModal();
    await settle();
    expect(content(root)).not.toContain('新增卷匹');
    expect(content(root)).toContain('新增疵点');
    expect(inspectionAccess('FabricQuality').lineWrite('rolls', 'rollQuantity', row)).toBe(true);
  });
  it.each(['FabricQuality', 'AccessoryQuality'] as const)('%s 数量合格不覆盖理化的不合格项，修改时隐藏旧结论', async kind => {
    const tests = JSON.stringify([
      { testName: '幅宽', testMin: '100', testValue: '120', testResult: '合格' },
      { testName: '色牢度', levelValues: '甲,乙', levelAccepted: '甲', levelActual: '乙', testResult: '不合格' },
    ]);
    api.getRequest.mockResolvedValue({ data: { ...row, tests } });
    const { vm, root, draft } = await mount(kind);
    await vm.showModal(row);
    await settle();
    expect(content(root)).toContain('数量判定 · 合格');
    expect(content(root)).toContain('理化判定 · 不合格');
    draft().remark = '补充信息';
    await settle();
    expect(content(root)).not.toContain('理化判定 ·');
    expect(content(root)).not.toContain('数量判定 ·');
  });
  it.each(['被裁剪的项目', '实测数未授权', '引用来源已撤权', '实测与判定矛盾'])('不拼凑理化结论，%s', async reason => {
    const item = { testName: '幅宽', testMin: '100', testValue: '120', testResult: '合格' };
    if (reason === '实测数未授权') api.denied.add('supplyFabricQuality.testValue');
    if (reason === '引用来源已撤权') api.denied.add('quality:criterion:query');
    const tests = JSON.stringify([item, reason === '被裁剪的项目' ? {} : {
      ...item, testName: '长度', criterionId: '9007199254740993033', criterionVersion: '0', testValue: reason === '实测与判定矛盾' ? '33' : '110',
    }]);
    api.getRequest.mockResolvedValue({ data: { ...row, tests } });
    const { vm, root } = await mount('FabricQuality');
    await vm.showModal(row);
    await settle();
    expect(content(root)).toContain('数量判定 · 合格');
    expect(content(root)).not.toContain('理化判定 ·');
  });
  it('AQL 新档位等待预览，失败或阈值断档不保存，重试成功再提交', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { vm, root, draft } = await mount('AccessoryQuality');
      await vm.showModal(row);
      api.getRequest.mockRejectedValueOnce(new Error('预览失败'))
        .mockResolvedValueOnce({ data: { aqlSample: 5, aqlAc: 1, aqlRe: 3 } })
        .mockResolvedValueOnce({ data: { aqlSample: 5, aqlAc: 1, aqlRe: 2 } });
      Object.assign(draft(), { samplingLevel: 'II', qualityLevel: '2.5' });
      await settle();
      await click(root, '保存');
      expect(api.warning).toHaveBeenCalledWith('抽样规则正在匹配，请核对后再保存');
      for (let i = 0; i < 2; i++) {
        await vi.advanceTimersByTimeAsync(300);
        await click(root, '保存');
        expect(api.warning).toHaveBeenLastCalledWith('请重试抽样规则预览后再保存');
        expect(api.putRequest).not.toHaveBeenCalled();
        await click(root, '重试');
      }
      await vi.advanceTimersByTimeAsync(300);
      await click(root, '保存');
      expect(api.putRequest).toHaveBeenCalledWith('/admin/supply/AccessoryQuality', {
        id: row.id, version: row.version, values: { samplingLevel: 'II', qualityLevel: '2.5' },
      }, undefined);
    } finally {
      vi.useRealTimers();
    }
  });
  it('AQL 规则按本批数量查询并手工带入，不将服务端计算字段作为输入', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { vm, root, draft } = await mount('AccessoryQuality');
      await vm.showModal(row);
      api.getRequest.mockResolvedValueOnce({ data: { aqlSample: 20, aqlAc: 1, aqlRe: 2 } });
      Object.assign(draft(), { samplingLevel: 'II', qualityLevel: '2.5' });
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      expect(api.getRequest).toHaveBeenCalledWith('/admin/supply/AccessoryQuality/aql', {
        quantity: '100', samplingLevel: 'II', qualityLevel: '2.5', bizDate: row.bizDate,
      });
      expect(draft().sampleQuantity).toBe('5');
      await click(root, '带入抽检数量');
      await click(root, '保存');
      expect(api.putRequest).toHaveBeenCalledWith('/admin/supply/AccessoryQuality', {
        id: row.id, version: row.version, values: { samplingLevel: 'II', qualityLevel: '2.5', sampleQuantity: '20' },
      }, undefined);
    } finally {
      vi.useRealTimers();
    }
  });
  it('AQL 沿用既有档位，未授权拒收数时不发预览请求', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      api.denied.add('supplyAccessoryQuality.aqlRe');
      api.getRequest.mockResolvedValue({ data: { ...row, samplingLevel: 'II', qualityLevel: '2.5', aqlSample: '5', aqlAc: '0' } });
      const { vm, root, draft } = await mount('AccessoryQuality');
      await vm.showModal(row);
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      expect(api.getRequest).toHaveBeenCalledTimes(1);
      draft().qualityLevel = '1.5';
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      expect(api.getRequest).toHaveBeenCalledTimes(1);
      expect(content(root)).not.toContain('拒收数 Re');
    } finally {
      vi.useRealTimers();
    }
  });
  it('AQL 关闭后只清空抽样配置，历史计算值不回传', async () => {
    api.getRequest.mockResolvedValue({ data: { ...row, samplingLevel: 'II', qualityLevel: '2.5', aqlAc: 1, aqlRe: 2 } });
    const { vm, root } = await mount('AccessoryQuality');
    await vm.showModal(row);
    await settle();
    const method = all(root).find(item => item.type === 'enum' && item.props['enum-name'])!.props;
    method['onUpdate:value']('FULL');
    method.onChange('FULL');
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/supply/AccessoryQuality', {
      id: row.id, version: row.version, values: { inspectionType: 'FULL', samplingLevel: null, qualityLevel: null },
    }, undefined);
  });
});

describe('按送检日锁定方案和抽样档位', () => {
  it('历史草稿改抽检时仅按原版主键读取建议，不能替换成更新的版本', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const qualityPlanId = '9007199254740993979';
      api.getRequest.mockResolvedValueOnce({data: { ...row, inspectionType: 'FULL', qualityPlanId, qualityPlanName: '历史方案' }})
        .mockResolvedValueOnce({data: {id: qualityPlanId, samplingLevel: 'I', qualityLevel: '4.0'}});
      const { vm, root, draft } = await mount('AccessoryQuality');
      await vm.showModal(row);
      draft().inspectionType = 'SAMPLE';
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      expect(api.getRequest).toHaveBeenLastCalledWith('/admin/quality/plan/' + qualityPlanId);
      await click(root, '带入抽样级别');
      expect(draft().qualityLevel).toBe('4.0');
      api.denied.add('qualityPlan.firstQty');
      expect(inspectionAccess('AccessoryQuality').view('aqlSample')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
  it('删除色差数值显式发送空值，避免按旧客户端省略字段处理', async () => {
    const roll = { rollNo:'R1', rollQuantity:'5', rollRejected:'0', dyeLot:'A', shade:'蓝', deltaE:'1.1' };
    api.getRequest.mockResolvedValueOnce({data: { ...row, rolls: JSON.stringify([roll]) }});
    const { vm, root } = await mount('FabricQuality');
    await vm.showModal(row);
    await settle();
    const control = all(root).find(item => item.type === 'decimal' && item.props['aria-label'] === '色差 ΔE')!;
    control.props['onUpdate:value'](null);
    await settle();
    await click(root,'保存');
    expect(JSON.parse(api.putRequest.mock.calls[0][1].values.rolls)).toEqual([{...roll,deltaE:''}]);
  });
  it('无行键的历史疵点调整顺序后保留草稿行身份，保存不传临时键', async () => {
    const first = {flawName:'断纱', flawQuantity:'1'};
    const second = {flawName:'色斑', flawQuantity:'2'};
    api.getRequest.mockResolvedValueOnce({ data: { ...row, flaws: JSON.stringify([first, second]) } });
    const { vm, root } = await mount('AccessoryQuality');
    await vm.showModal(row);
    await settle();
    const items = () => all(root).find(item => item.type === 'table' &&
      item.props.columns.some((c: {key: string}) => c.key === 'flawName'))!.props['data-source'];
    const key = items()[0].key;
    await click(root, '下移');
    expect(items()[1].key).toEqual(key);
    await click(root, '保存');
    expect(JSON.parse(api.putRequest.mock.calls[0][1].values.flaws)).toEqual([second, first]);
  });
  it('按需补录旧单行标识，保留历史实测信息并仅重提目标组', async () => {
    const roll = {rollNo:'R', rollQuantity:'5', rollRejected:'0'};
    const flaw = {flawRollNo:'R', flawName:'色斑', flawQuantity:'1'};
    api.getRequest.mockResolvedValueOnce({ data: { ...row, rolls: JSON.stringify([roll]), flaws: JSON.stringify([flaw]) } });
    const { vm, root } = await mount('FabricQuality');
    await vm.showModal(row);
    await settle();
    const checkbox = all(root).find(item => item.type === 'a-checkbox' && content(item).includes('历史疵点明细'))!;
    checkbox.props.onChange({target:{checked:true}});
    await settle();
    await click(root,'保存');
    expect(api.putRequest.mock.calls[0][1].values).toEqual({ flaws: JSON.stringify([flaw]) });
  });
  it('面料逐卷、疵点工作簿按组写回，保留原行键，只提交增量和显式清空', async () => {
    api.labColumns = true;
    const roll = { id:'9007199254740993101', rollNo:'R', rollQuantity:'5', rollRejected:'0' };
    const flaw = { id:'9007199254740993102', flawRollNo:'R', flawName:'色斑', flawQuantity:'1' };
    api.getRequest.mockResolvedValueOnce({data: { ...row,
      rolls:JSON.stringify([{...roll, rowExtensions:{mill:['原厂']}}]),
      flaws:JSON.stringify([{...flaw, rowExtensions:{grade:['A'], hidden:['内部']}}]),
    }});
    const { vm, root } = await mount('FabricQuality');
    await vm.showModal(row);
    await settle();
    const cells = (group: string) => all(root).find(item => item.type === 'row-cell' && item.props.group === group)!.props.rows;
    cells('rolls')[0].rowExtensions = {mill:['新厂']};
    cells('flaws')[0].rowExtensions = {grade:[], hidden:['内部']};
    await settle();
    await click(root,'保存');
    const values = api.putRequest.mock.calls[0][1].values;
    expect(JSON.parse(values.rolls)).toEqual([{...roll, rowExtensions:{mill:['新厂']}}]);
    expect(JSON.parse(values.flaws)).toEqual([{...flaw, rowExtensions:{grade:[]}}]);
    expect(values.tests).toBeUndefined();
  });
  it('辅料疵点复制不带图片、原键、只读列和实测位置，新行上移后与原行分开保存', async () => {
    api.labColumns = true;
    const flaw = { id:'9007199254740993102', flawName:'色斑', flawPosition:'中间', flawQuantity:'3' };
    api.getRequest.mockResolvedValueOnce({data: { ...row,
      flaws:JSON.stringify([{...flaw, rowExtensions:{grade:['A'], hidden:['内部']}}]),
    }});
    const { vm, root } = await mount('AccessoryQuality');
    await vm.showModal(row);
    await settle();
    await click(root,'复制');
    await click(root,'下移');
    await click(root,'保存');
    const values = api.putRequest.mock.calls[0][1].values;
    expect(JSON.parse(values.flaws)).toEqual([
      {flawName:'色斑', flawQuantity:'1', rowExtensions:{grade:['A']}}, flaw,
    ]);
    expect(values.rolls).toBeUndefined();
  });
  it('明细工作簿回填后仅发送变化的理化动态列，保留行主键与非空必填值', async () => {
    api.labColumns = true;
    const lab = { id:'9007199254740993987', testName:'硬度', testMin:'1', testValue:'3', testResult:'合格',
      rowExtensions: {lab:['原实验室'],locked:['只读值']} };
    api.getRequest.mockResolvedValueOnce({data: { ...row, tests:JSON.stringify([lab]) }});
    const { vm, root } = await mount('AccessoryQuality');
    await vm.showModal(row);
    await settle();
    const table = all(root).find(item => item.type === 'table' &&
      item.props.columns.some((c: {key: string}) => c.key === 'testName'))!;
    const target = table.props['data-source'][0].row;
    target.rowExtensions = { ...target.rowExtensions, lab:[] };
    await settle();
    await click(root,'保存');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('实验室'));
    expect(api.putRequest).not.toHaveBeenCalled();
    target.rowExtensions = { ...target.rowExtensions, lab:['新实验室'] };
    await settle();
    await click(root,'保存');
    expect(JSON.parse(api.putRequest.mock.calls[0][1].values.tests)).toEqual([
      { id:lab.id, testName:'硬度',testMin:'1',testValue:'3',rowExtensions:{lab:['新实验室']} },
    ]);
  });
  it('新理化行需补齐必填动态值，复制不沿用旧行主键、实测值或判定', async () => {
    api.labColumns = true;
    const lab = { id:'9007199254740993987', testName:'硬度', testMin:'1', testValue:'3', testResult:'合格' };
    api.getRequest.mockResolvedValueOnce({data: { ...row, tests:JSON.stringify([lab]) }});
    const { vm, root, draft } = await mount('AccessoryQuality');
    await vm.showModal(row);
    await settle();
    await click(root, '复制');
    const copy = JSON.parse(draft().tests)[1];
    expect(copy).toEqual({ draftKey:expect.any(String), testMin:'1' });
    const last = (name:string) => all(root).filter(item => String(item.props['aria-label']).startsWith(name)).at(-1)!;
    last('理化项目').props['onUpdate:value']('耐磨');
    await settle();
    last('实测值').props['onUpdate:value']('2');
    await settle();
    await click(root,'保存');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('实验室'));
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('筛选或排序期间不能移动到隐含行，恢复原顺序后可移动，新增时自动清除筛选', async () => {
    const tests = ['硬度', '耐磨'].map((testName, index) => ({ id: '900719925474099398' + index, testName, testMin:'1', testValue:'3' }));
    api.getRequest.mockResolvedValueOnce({data: { ...row, tests: JSON.stringify(tests) }});
    const { vm, root, draft } = await mount('AccessoryQuality');
    await vm.showModal(row);
    await settle();
    const table = all(root).find(item => item.type === 'table' && item.props.columns.some((column: { key: string }) => column.key === 'testName'))!;
    const move = () => all(root).find(item => item.type === 'a-button' && content(item) === '下移')!;
    table.props.filter();
    await settle();
    expect(move().props.disabled).toBe(true);
    move().props.onClick();
    expect(JSON.parse(draft().tests)[0].testName).toBe('硬度');
    await click(root, '清除筛选与排序');
    await click(root, '下移');
    expect(JSON.parse(draft().tests)[0].testName).toBe('耐磨');
    table.props.filter();
    await settle();
    await click(root, '新增理化项目');
    expect(content(root)).not.toContain('清除筛选与排序');
    expect(JSON.parse(draft().tests)).toHaveLength(3);
  });
  it('理化复制仅带可新增动态值，移动和移除保留正确行，新增不带临时键', async () => {
    api.labColumns = true;
    const lab = { id:'9007199254740993987', testName:'硬度', testMin:'1', testValue:'3', rowExtensions:{ lab:['A区'], locked:['内部'] } };
    api.getRequest.mockResolvedValueOnce({data: { ...row, tests:JSON.stringify([lab]) }});
    const { vm, root, draft } = await mount('AccessoryQuality');
    await vm.showModal(row);
    await settle();
    await click(root,'复制');
    const fields = (name:string) => all(root).filter(item => String(item.props['aria-label']).startsWith(name));
    fields('理化项目')[1].props['onUpdate:value']('抗拉');
    await settle();
    fields('实测值')[1].props['onUpdate:value']('2');
    await settle();
    await click(root,'下移');
    expect(JSON.parse(draft().tests).map((item:{testName:string})=>item.testName)).toEqual(['抗拉','硬度']);
    expect(JSON.parse(draft().tests)[0].rowExtensions).toEqual({ lab:['A区'] });
    const remove = all(root).filter(item => item.type === 'a-button' && content(item) === '移除');
    remove[1].props.onClick();
    await settle();
    await click(root,'保存');
    expect(JSON.parse(api.putRequest.mock.calls[0][1].values.tests)).toEqual([
      { testName:'抗拉', testMin:'1', testValue:'2', rowExtensions:{ lab:['A区'] } },
    ]);
  });
  it('换来源必须确认后才能显式沿用原理化行，计算字段不得回传', async () => {
    const lab = { id:'9007199254740993987', testName:'硬度', testMin:'1', testValue:'3' };
    api.getRequest.mockResolvedValueOnce({data: { ...row, sourceType:'MATERIAL', tests:JSON.stringify([{ ...lab, testResult:'合格' }]) }});
    const { vm, root, draft, props } = await mount('AccessoryQuality');
    await vm.showModal(row);
    draft().sourceId = '9007199254740993901';
    await settle();
    await click(root,'保存');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('确认沿用'));
    expect(api.putRequest).not.toHaveBeenCalled();
    props('a-checkbox').onChange({target:{checked:true}});
    await settle();
    await click(root,'保存');
    expect(JSON.parse(api.putRequest.mock.calls[0][1].values.tests)).toEqual([lab]);
  });
  it('面辅料比例按十进制计算，定额不超过批量，AQL 不使用手工比例', async () => {
    const { suggestedSample } = await import('../plan-preview');
    expect(suggestedSample('315.000001', { inspectionMethod: 'RATE', inspectionRate: '12.5' })).toBe('39.375000125');
    expect(suggestedSample('0.0000000001', { inspectionMethod: 'RATE', inspectionRate: '1' })).toBe('0.0000000001');
    expect(suggestedSample('50', { inspectionMethod: 'FIXED', fixedQty: '95' })).toBe('50');
    expect(suggestedSample('50', { inspectionMethod: 'AQL', inspectionRate: '5' })).toBeUndefined();
  });
  it('只撤本单方案主键查看权时可看历史名称，但不能查询或预填动态建议', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      api.denied.add('supplyAccessoryQuality.qualityPlanId');
      api.getRequest.mockResolvedValueOnce({ data: { ...row, qualityPlanName: '历史方案' } })
        .mockResolvedValueOnce({ data: { id: '9007199254740993991', name: '新方案', inspectionMethod: 'RATE', inspectionRate: '10', samplingLevel: 'III', qualityLevel: '1.5' } });
      const { vm, root, draft } = await mount('AccessoryQuality');
      await vm.showModal(row);
      expect(content(root)).toContain('历史方案');
      draft().bizDate = '2026-12-29';
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      expect(api.getRequest).toHaveBeenCalledTimes(1);
      expect(content(root)).not.toContain('带入抽样级别');
      expect(content(root)).not.toContain('带入建议数量');
      await click(root, '保存');
      expect(api.putRequest.mock.calls[0][1]).not.toHaveProperty('expectedPlanId');
    } finally {
      vi.useRealTimers();
    }
  });
  it('预填后再撤本单方案主键查看权，不能省略版本提交旧建议', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { vm, root, draft } = await mount('AccessoryQuality');
      await vm.showModal(row);
      api.getRequest.mockResolvedValueOnce({ data: { id: '9007199254740993991', name: '预览方案', inspectionMethod: 'RATE', inspectionRate: '10' } });
      draft().bizDate = '2026-12-29';
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      await click(root, '带入建议数量');
      expect(draft().sampleQuantity).toBe('10');
      api.denied.add('supplyAccessoryQuality.qualityPlanId');
      await click(root, '保存');
      expect(api.putRequest).not.toHaveBeenCalled();
      expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('方案权限'));
    } finally {
      vi.useRealTimers();
    }
  });
  it('预填比例抽检后再换日期须核对新版本，提交新版本主键和已确认的实际数量', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { vm, root, draft } = await mount('AccessoryQuality');
      await vm.showModal(row);
      const nextId = '9007199254740993992';
      api.getRequest.mockResolvedValueOnce({ data: { id: '9007199254740993991', name: '方案甲', inspectionMethod: 'RATE', inspectionRate: '10' } })
        .mockResolvedValueOnce({ data: { id: nextId, name: '方案乙', inspectionMethod: 'RATE', inspectionRate: '20' } });
      draft().bizDate = '2026-12-29';
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      await click(root, '带入建议数量');
      draft().bizDate = '2026-12-30';
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      expect(content(root)).toContain('方案乙');
      await click(root, '保存');
      expect(api.putRequest).not.toHaveBeenCalled();
      await click(root, '已核对新方案');
      await click(root, '保存');
      expect(api.putRequest.mock.calls[0][1]).toMatchObject({ expectedPlanId: nextId, values: { sampleQuantity: '10', bizDate: '2026-12-30' } });
    } finally {
      vi.useRealTimers();
    }
  });
  it('同物料换来源时带上空版本，保存冲突后须核对新方案再提交', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      api.getRequest.mockResolvedValueOnce({ data: { ...row, qualityPlanName: '原版' } });
      const { vm, root, draft } = await mount('AccessoryQuality');
      await vm.showModal(row);
      const next = '9007199254740993124';
      api.getRequest.mockResolvedValueOnce({ data: null });
      draft().sourceId = next;
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      expect(content(root)).toContain('送检日无适用的已发布方案');
      api.putRequest.mockRejectedValueOnce({ data: { code: 30001 } });
      api.getRequest.mockResolvedValueOnce({ data: { id: '9007199254740993801', name: '新生效方案' } });
      await click(root, '保存');
      expect(api.putRequest.mock.calls[0][1].expectedPlanId).toBe('0');
      await vi.advanceTimersByTimeAsync(300);
      await settle();
      expect(content(root)).toContain('新生效方案');
      await click(root, '保存');
      expect(api.putRequest).toHaveBeenCalledTimes(1);
      await click(root, '已核对新方案');
      await click(root, '保存');
      expect(api.putRequest.mock.calls[1][1].expectedPlanId).toBe('9007199254740993801');
    } finally {
      vi.useRealTimers();
    }
  });
  it('客户或日期变化后预览方案，拒绝回写旧请求，点击后按新日期试算', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const customerId = '9007199254740993137';
      api.getRequest.mockResolvedValueOnce({ data: { ...row, qualityPlanName: '原检验方案', qualityRequirement: '原要求', qualityDate: '2026-01-01' } });
      const { vm, root, draft } = await mount('AccessoryQuality');
      await vm.showModal(row);
      draft().remark = '只改备注';
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      expect(api.getRequest).toHaveBeenCalledTimes(1);
      expect(content(root)).toContain('原检验方案');
      let finish!: (result: object) => void;
      api.getRequest.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
      draft().qualityCustomerId = customerId;
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      expect(content(root)).not.toContain('原检验方案');
      expect(api.getRequest).toHaveBeenLastCalledWith('/admin/quality/plan/matches', {
        kind: 'ACCESSORY', customerId, inspectionDate: row.bizDate, quantity: '100',
      });
      api.getRequest.mockResolvedValueOnce({ data: { id: '9007199254740993991', name: '新版', effectiveDate: '2026-12-29', samplingLevel: 'III', qualityLevel: '1.5' } });
      draft().bizDate = '2026-12-29';
      await settle();
      await vi.advanceTimersByTimeAsync(300);
      finish({ data: { name: '过期返回' } });
      await settle();
      expect(content(root)).toContain('新版');
      expect(content(root)).not.toContain('过期返回');
      expect(draft().samplingLevel).toBeUndefined();
      api.getRequest.mockResolvedValueOnce({ data: { aqlSample: 5, aqlAc: 0, aqlRe: 1 } });
      await click(root, '带入抽样级别');
      await vi.advanceTimersByTimeAsync(300);
      expect(api.getRequest).toHaveBeenLastCalledWith('/admin/supply/AccessoryQuality/aql', {
        quantity: '100', samplingLevel: 'III', qualityLevel: '1.5', bizDate: '2026-12-29',
      });
      await click(root, '保存');
      expect(api.putRequest).toHaveBeenCalledWith('/admin/supply/AccessoryQuality', {
        id: row.id, version: row.version, expectedPlanId: '9007199254740993991', values: {
          samplingLevel: 'III', qualityLevel: '1.5', qualityCustomerId: customerId, bizDate: '2026-12-29', remark: '只改备注',
        },
      }, undefined);
    } finally {
      vi.useRealTimers();
    }
  });
  it('权限收窄后不加载客户候选，不预览客户方案，也不回传派生理化判定', async () => {
    api.denied.add('customer.name');
    api.denied.add('quality:plan:query');
    api.readonly.add('supplyFabricQuality.testResult');
    const lab = { id: '9007199254740993987', testName: '耐磨', testMin: '3', testValue: '3', testResult: '合格' };
    api.getRequest.mockResolvedValueOnce({ data: { ...row, qualityCustomerId: row.sourceId, qualityPlanName: '隐藏的方案', tests: JSON.stringify([lab]) } });
    const { vm, root, draft } = await mount('FabricQuality');
    await vm.showModal(row);
    await settle();
    expect(all(root).some(item => item.type === 'choice' && item.props.type === 'customer')).toBe(false);
    expect(content(root)).not.toContain('隐藏的方案');
    expect(draft().qualityCustomerId).toBeUndefined();
    draft().tests = JSON.stringify([{ ...lab, testValue: '4' }]);
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith('/admin/supply/FabricQuality', {
      id: row.id, version: row.version, values: { tests: JSON.stringify([{ id: lab.id, testName: '耐磨', testMin: '3', testValue: '4' }]) },
    }, undefined);
  });
});

describe.each(['FabricQuality','AccessoryQuality'] as const)('%s 独立授权检验单', (kind) => {
  const resource = 'supply' + kind;
  const path = '/admin/supply/' + kind;
  it('统计沿用单号、来源、检验方式和扩展筛选但不沿用状态，剔除无权的统计列', async () => {
    api.denied.add(resource + '.testMin');
    api.getRequest.mockResolvedValue({data:{list:[row], total:1}});
    const { props, root } = await mount(kind, true);
    props('filters').onApplyDefaults({ keyword: 'JY', status: 'DRAFT', sourceType: 'MATERIAL', inspectionType: 'FULL' }, '{"weight":["0"]}');
    await settle();
    api.getRequest.mockResolvedValueOnce({ data: [{ bizDate: row.bizDate, batches: 1, testedItems: 2 }] });
    await click(root, '检验统计');
    const args = api.getRequest.mock.calls.at(-1)!;
    expect(args[0]).toBe(path + '/statistics');
    expect(args[1]).toMatchObject({ keyword: 'JY', sourceType: 'MATERIAL', inspectionType: 'FULL', extensionFilter: '{"weight":["0"]}' });
    expect(args[1]).not.toHaveProperty('status');
    const stats = all(root).filter(item => item.type === 'table').at(-1)!;
    const keys = stats.props.columns.map((col: { dataIndex: string }) => col.dataIndex);
    expect(keys).toContain('testedItems');
    expect(keys).not.toContain('failedItems');
    expect(keys.includes('dyeLots')).toBe(kind === 'FabricQuality');
    props('a-range-picker')['onUpdate:value'](['2026-12-01', row.bizDate]);
    await all(root).filter(item => item.type === 'a-form').at(-1)!.props.onFinish();
    expect(api.getRequest).toHaveBeenLastCalledWith(path + '/statistics', expect.objectContaining({ startDate: '2026-12-01', endDate: row.bizDate }));
  });
  it('撤销统计操作或判定字段时不可统计，理化判定不能编辑', () => {
    const access = inspectionAccess(kind);
    expect(access.canStatistics()).toBe(true);
    expect(access.lineWrite('tests', 'testResult')).toBe(false);
    const op = 'supply:' + kind.toLowerCase() + ':statistics';
    api.denied.add(op);
    expect(access.canStatistics()).toBe(false);
    api.denied.delete(op);
    api.denied.add(resource + '.result');
    expect(access.canStatistics()).toBe(false);
  });
  it('换来源不沿用原客户，重新选回相同客户仍显式提交', async () => {
    const qualityCustomerId = '9007199254740993311';
    const sourceId = '9007199254740993312';
    api.getRequest.mockResolvedValueOnce({data: { ...row, sourceType: 'MATERIAL', qualityCustomerId, qualityCustomerIdLabel: '客户甲' }});
    const {vm, root, draft, props} = await mount(kind);
    await vm.showModal(row);
    await settle();
    api.getRequest.mockResolvedValueOnce({data: [{value: sourceId, label: '另一笔物料'}]});
    draft().sourceId = sourceId;
    await props('choice').onChange();
    await settle();
    expect(draft().qualityCustomerId).toBeNull();
    draft().qualityCustomerId = qualityCustomerId;
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith(path, {id: row.id, version: row.version, values: {sourceId, qualityCustomerId}}, undefined);
  });
  it('无收货权限时仍可登记物料前置检验，来源和图片都使用完整字符串主键', async () => {
    api.denied.add('supply:receipt:query');
    api.denied.add('basic:warehouse:query');
    api.getRequest.mockResolvedValue({data:[{value: row.sourceId, label:'示例物料'}]});
    const { vm, draft, root, props } = await mount(kind);
    await vm.showModal(undefined, { type:'MATERIAL', id:row.sourceId });
    await settle();
    expect(api.getRequest).toHaveBeenCalledWith(path+'/inspection-sources', { sourceType:'MATERIAL',sourceId:row.sourceId });
    expect(props('choice').params).toEqual({ inspectionSource:'MATERIAL' });
    Object.assign(draft(), { inspectorId:row.inspectorId, quantity:'9' });
    props('files').onChange([{ id:'9007199254740993005' }, { id:'9007199254740993006' }]);
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith(path, expect.objectContaining({values:expect.objectContaining({
      sourceType:'MATERIAL', sourceId:row.sourceId, quantity:'9', defectImages:'9007199254740993005,9007199254740993006',
    })}),undefined);
  });
  it('批量检验筛选后按原单编号，隐藏行未通过校验时恢复可见', async () => {
    const { vm, root, draft } = await mount(kind);
    await vm.showModal(undefined, undefined, true);
    await settle();
    draft().inspectorId = row.inspectorId;
    api.getRequest.mockResolvedValueOnce({data:[
      {value:'9007199254740993004',label:'收货A',remaining:'1'},
      {value:'9007199254740993005',label:'收货B',remaining:'2'},
    ]});
    await click(root,'选择收货单');
    all(root).find(item => item.type === 'table' && item.props['row-selection'])!.props['row-selection']
      .onChange(['9007199254740993004', '9007199254740993005']);
    await settle();
    await click(root,'带入所选');
    const table = all(root).find(el => el.type === 'table' && content(el).includes('收货B'))!;
    const rows = table.props['data-source'] ?? table.props.dataSource;
    rows[0].values.inspectionType = 'EXEMPT';
    table.props.filter();
    await settle();
    expect(content(table)).toContain('2收货B');
    expect(content(table)).not.toContain('收货A');
    table.props.hideSource();
    await settle();
    expect(content(table)).toBe('2');
    await click(root,'批量保存（2）');
    expect(api.warning).toHaveBeenCalledWith(expect.stringContaining('第 1 行不符合免检条件'));
    expect(content(table)).toBe('12');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('收货批量选取在两次搜索间保留已选，明细与动态字段逐单提交', async () => {
    api.dynamic = true;
    const { vm, root, draft } = await mount(kind);
    await vm.showModal(undefined, undefined, true);
    await settle();
    draft().inspectorId = row.inspectorId;
    api.getRequest.mockResolvedValueOnce({data:[{value:'9007199254740993004',label:'收货A',remaining:'12.5000'}]})
      .mockResolvedValueOnce({data:[{value:'9007199254740993005',label:'收货B',remaining:'3'}]});
    const select = () => all(root).find(item => item.type === 'table' && item.props['row-selection'])!.props['row-selection'];
    await click(root,'选择收货单');
    select().onChange(['9007199254740993004']);
    await click(root,'查询');
    select().onChange(['9007199254740993005']);
    await settle();
    await click(root,'带入所选');
    api.postRequest.mockResolvedValueOnce({ data: ['501', '502'] });
    await click(root,'批量保存（2）');
    expect(vm.open).toBe(true);
    expect(vm.dirty).toBe(false);
    expect(content(root)).toContain('已保存 2 张单据');
    expect(content(root)).not.toContain('批量保存（2）');
    expect(api.postRequest).toHaveBeenCalledWith(path + '/batches',{rows:[
      { extensions:{weight:['0']},values:expect.objectContaining({sourceId:'9007199254740993004',quantity:'12.5',inspectorId:row.inspectorId}) },
      { extensions:{weight:['0']},values:expect.objectContaining({sourceId:'9007199254740993005',quantity:'3',inspectorId:row.inspectorId}) },
    ]},undefined);
  });
  it('撤销批量权限不能直接调用批量入口，缺陷图片撤权后不渲染文件', async () => {
    api.denied.add('supply:' + kind.toLowerCase() + ':batch');
    api.denied.add(resource + '.defectImages');
    const { vm, root } = await mount(kind);
    await vm.showModal(undefined, undefined, true);
    expect(vm.open).toBe(false);
    await vm.showModal();
    await settle();
    expect(all(root).some(item => item.type === 'files')).toBe(false);
  });
  it('已过账入库单复检不得选择免检', async () => {
    api.getRequest.mockResolvedValue({data:[{value: row.sourceId,label:'采购入库A',remaining:'7'}]});
    const { vm, root, draft } = await mount(kind);
    await vm.showModal(undefined, {type:'INBOUND',id:row.sourceId});
    await settle();
    expect(draft().quantity).toBe('7');
    expect(all(root).find(item => item.type === 'enum' && item.props['enum-name'])?.props['disabled-option']).toContain('EXEMPT');
    Object.assign(draft(), {inspectorId:row.inspectorId,inspectionType:'EXEMPT'});
    await click(root,'保存');
    expect(api.warning).toHaveBeenCalledWith('仅收货检验可选免检');
    expect(api.postRequest).not.toHaveBeenCalled();
  });
  it('原收货草稿已占满额度时可按详情免检资格切换，抽检数不回传', async () => {
    api.getRequest.mockResolvedValue({ data: { ...row, sourceType:'RECEIPT', exempt:true } });
    const { vm, root } = await mount(kind);
    await vm.showModal(row);
    await settle();
    const method = all(root).find(item => item.type === 'enum' && item.props['enum-name'])!.props;
    expect(method['disabled-option']).not.toContain('EXEMPT');
    method['onUpdate:value']('EXEMPT');
    method.onChange('EXEMPT');
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenCalledWith(path, { id:row.id, version:row.version, values:{inspectionType:'EXEMPT'} }, undefined);
  });
  it('分类免检字段撤权后锁定原免检来源及方式，不允许审核', async () => {
    api.denied.add('materialCategory.inspectionFree');
    api.getRequest.mockResolvedValue({ data:{ ...row, sourceType:'RECEIPT', inspectionType:'EXEMPT' } });
    const { vm, root } = await mount(kind);
    await vm.showModal(row);
    await settle();
    expect(content(root)).not.toContain('审核');
    expect(all(root).some(item => item.type === 'enum')).toBe(false);
    expect(all(root).filter(item => item.type === 'choice').map(item => item.props.type)).toEqual(
      [kind === 'FabricQuality' ? 'fabricQualityInspector' : 'accessoryQualityInspector', 'customer']);
  });
  it('追溯操作独立校验采购入库和不良退货的转单权', async () => {
    api.denied.add('supply:reject:transfer');
    api.getRequest.mockResolvedValue({data:[{kind,id:row.id,number:row.number,status:'APPROVED',available:'0.00000001',returnable:'2'}]});
    const root = node('root');
    const app = renderer.createApp(InspectionLinks, {kind,id:row.id});
    for (const name of ['a-space','a-button','a-alert','a-tag','a-spin']) app.component(name, container(name));
    app.mount(root);
    unmount = () => app.unmount();
    await settle();
    expect(content(root)).toContain('转采购入库');
    expect(content(root)).not.toContain('转不良退货');
  });
  it('按实际入口选来源及检验员，全检不回传抽检量，保留大主键、零和动态字段', async () => {
    api.dynamic = true;
    const {vm, root, draft, reload} = await mount(kind);
    await vm.showModal();
    await settle();
    expect(all(root).filter((item) => item.type === 'choice').map((item) => item.props.type)).toEqual(
      kind === 'FabricQuality' ? ['fabricQualitySource','fabricQualityInspector','customer'] : ['accessoryQualitySource','accessoryQualityInspector','customer']);
    const values = draft();
    Object.assign(values, {sourceId:row.sourceId, inspectorId:row.inspectorId, quantity:'99999999999999.1234567891', sampleQuantity:'1', result:'合格'});
    await click(root, '保存');
    expect(api.postRequest).toHaveBeenCalledWith(path, {id:undefined, version:undefined, extensions:{weight:['0']}, values:{
      bizDate:values.bizDate, sourceId:row.sourceId, inspectorId:row.inspectorId, quantity:'99999999999999.1234567891', rejected:'0', inspectionType:'FULL',
    }}, undefined);
    expect(reload).toHaveBeenCalledOnce();
  });
  it('新增缺权统一阻止打开，修改与新增授权互不代替',async () => {
    api.readonly.add(resource + 'Create.inspectorId');
    api.readonly.add(resource + 'Create.quantity');
    const {vm,root,draft} = await mount(kind);
    await vm.showModal();
    expect(vm.open).toBe(false);
    expect(api.warning).toHaveBeenCalledWith(expect.stringMatching(/检验员.*本批数量/));
    await vm.showModal(row);
    await settle();
    draft().remark = '';
    draft().quantity = '100';
    await settle();
    await click(root,'保存');
    expect(api.putRequest).toHaveBeenCalledWith(path,{id:row.id, version:5, values:{remark:null}},undefined);
  });
  it('仅动态值修改走独立保存，未修改的受控字段不回传', async () => {
    api.dynamic = true;
    api.readonly.add(resource + '.quantity');
    const {vm,root} = await mount(kind);
    await vm.showModal(row);
    await settle();
    expect(content(root)).toContain('无修改权限');
    await click(root,'保存');
    expect(api.saveOnly).toHaveBeenCalledOnce();
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('筛选复用分页，重置保留每页条数，默认条件过滤非法状态', async () => {
    api.getRequest.mockResolvedValue({data:{list:[row], total:1}});
    const {props,root} = await mount(kind,true);
    props('a-pagination').onChange(3, 20);
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(path + '/page',expect.objectContaining({pageNum:3,pageSize:20}));
    const headerFilters = [{ field: 'inspectionType', value: '抽检' }];
    const headerSort = { field: 'quantity', asc: false };
    Object.assign(props('table').query, { headerFilters, headerSort });
    props('table').onQueryChange();
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(path + '/page', expect.objectContaining({ pageNum: 1, pageSize: 20, headerFilters, headerSort }));
    props('filters').onApplyDefaults({keyword:'JY',status:'POSTED'},'{"weight":["0"]}');
    await settle();
    expect(api.getRequest).toHaveBeenLastCalledWith(path + '/page',{pageNum:1,pageSize:20,status:undefined,keyword:'JY',extensionFilter:'{"weight":["0"]}'});
      props('filters').onApplyDefaults({sourceType:'MATERIAL',inspectionType:'FULL'});
      await settle();
      expect(api.getRequest).toHaveBeenLastCalledWith(path + '/page',expect.objectContaining({sourceType:'MATERIAL',inspectionType:'FULL'}));
    await click(root,'重置');
    expect(api.getRequest).toHaveBeenLastCalledWith(path + '/page',{pageNum:1,pageSize:20,status:undefined,keyword:undefined,extensionFilter:undefined});
  });
  it('审核独立授权，撤权后确认不执行，已审核不提供写入口',async () => {
    const {vm,root} = await mount(kind);
    vm.transition(row, 'approve');
    api.denied.add('supply:' + kind.toLowerCase() + ':approve');
    await api.confirm.mock.calls[0][0].onOk();
    expect(api.postRequest).not.toHaveBeenCalled();
    api.confirm.mock.calls[0][0].afterClose();
    api.getRequest.mockResolvedValue({data:{...row,status:'APPROVED'}});
    await vm.showModal(row);
    await settle();
    expect(content(root)).not.toContain('保存');
    expect(content(root)).toContain('冲销');
    expect(content(root)).toContain('李华');
    expect(content(root)).not.toContain(row.inspectorId);
  });
  it('会话变化后丢弃迟到的详情，不允许提交旧记录', async () => {
    const {vm} = await mount(kind);
    const pending = vm.showModal(row);
    api.current = false;
    await pending;
    expect(vm.open).toBe(false);
    expect(vm.busy).toBe(false);
    expect(api.putRequest).not.toHaveBeenCalled();
  });
  it('检验保存保留当前页签和新版本，再修改仍为同一单据', async () => {
    const { vm, root, draft, reload, props } = await mount(kind);
    await vm.showModal(row);
    await settle();
    draft().remark = '第一次';
    props('a-tabs')['onUpdate:activeKey']('tests');
    api.putRequest.mockResolvedValue({ data: row.id });
    api.getRequest.mockResolvedValue({ data: { ...row, remark: '第一次', version: 8 } });
    await settle();
    await click(root, '保存');
    expect(vm.open).toBe(true);
    expect(vm.dirty).toBe(false);
    expect(props('a-tabs')['active-key']).toBe('tests');
    expect(reload).toHaveBeenCalledWith(row.id);
    draft().remark = '第二次';
    api.getRequest.mockResolvedValue({ data: { ...row, remark: '第二次', version: 9 } });
    await settle();
    await click(root, '保存');
    expect(api.putRequest).toHaveBeenLastCalledWith(path, { id: row.id, version: 8, values: { remark: '第二次' } }, undefined);
    expect(vm.open).toBe(true);
    expect(vm.dirty).toBe(false);
  });
  it('业务错误保留草稿，未知结果保留面板并刷新，禁止重发', async () => {
    const {vm, root, draft, reload} = await mount(kind);
    await vm.showModal(row);
    await settle();
    draft().remark = '核对缺陷';
    await settle();
    api.putRequest.mockRejectedValueOnce({data:{code:400}}).mockRejectedValueOnce({data:{code:30004}});
    await click(root,'保存');
    expect(vm.open).toBe(true);
    expect(draft().remark).toBe('核对缺陷');
    await click(root,'保存');
    expect(vm.open).toBe(true);
    expect(content(root)).not.toContain('保存');
    expect(all(root).some(el => String(el.props.message).includes('保存结果未确认'))).toBe(true);
    expect(reload).toHaveBeenCalledOnce();
    expect(api.putRequest).toHaveBeenCalledTimes(2);
  });
  it('来源或员工姓名撤权时不可新增并隐藏原选项', () => {
    const access = inspectionAccess(kind);
    api.denied.add('systemUser.realName');
    api.denied.add('supplyReceipt.quantity');
    expect(access.write('sourceId')).toBe(false);
    expect(access.view('inspectorId')).toBe(false);
    expect(inspectionDisplay({...row,inspectorIdLabel:undefined},'inspectorId')).toBe('—');
  });
  it('收货快照字段分别追加来源权限，当前单据的独立字段不跟随隐藏', () => {
    const access = inspectionAccess(kind);
    for (const field of ['unit','spec','color','purchaseId','batch','warehouseId','party']) {
      expect(access.view(field)).toBe(true);
      api.denied.add('supplyReceipt.' + field);
      expect(access.view(field)).toBe(false);
    }
    expect(access.view('quantity')).toBe(true);
    expect(access.view('result')).toBe(true);
  });
});
it('精确判断抽检与本批上限、不合格量和非空缺陷，切回全检不得回传抽检量', () => {
  const issue = (patch: Record<string,string>) => inspectionIssue('FabricQuality',
    {inspectionType:'SAMPLE',quantity:'99999999999999.0000000001',sampleQuantity:'5',rejected:'0',...patch},undefined,() => true,(key) => key==='defect' && !!patch.rejected);
  expect(issue({sampleQuantity:'99999999999999.0000000002'})?.key).toBe('sampleQuantity');
  expect(issue({rejected:'5.0000000001',defect:'破损'})?.key).toBe('rejected');
  expect(issue({rejected:'5'})?.key).toBe('defect');
  expect(issue({rejected:'0.0000000001',defect:'破损'})).toBeUndefined();
  expect(inspectionChanges('FabricQuality',{inspectionType:'FULL',sampleQuantity:'5'},{inspectionType:'SAMPLE',sampleQuantity:'5'},() => true))
    .toEqual({inspectionType:'FULL'});
});
