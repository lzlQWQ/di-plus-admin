import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, ref } from 'vue';
import { all, click, container, content, node, renderer, settle } from '/@/test-utils/renderer';
import { inspectionAccess, inspectionChanges, inspectionDisplay, inspectionIssue, type InspectionKind } from '/@/api/business/supply/quality-model';
import InspectionForm from '/@/components/business/supply/inspection/form.vue';
import InspectionList from '/@/components/business/supply/inspection/list.vue';
import InspectionLinks from '/@/components/business/supply/inspection/links.vue';

const api = vi.hoisted(() => ({
  getRequest: vi.fn(), postRequest: vi.fn(), putRequest: vi.fn(), warning: vi.fn(), confirm: vi.fn(),
  denied: new Set<string>(), readonly: new Set<string>(), current: true, saveOnly: vi.fn(), dynamic: false,
}));
vi.mock('/@/lib/axios', () => api);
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
  useInlineFields: () => ({
    ready: ref(true), writable: ref(true), dirty: ref(api.dynamic), load: vi.fn(), validate: () => true, saveOnly: api.saveOnly,
    attach: (body: object) => api.dynamic ? {...body, extensions:{weight:['0']}} : body,
    design: {shown: () => true, schema: ref(), actionConfig: () => undefined},
  }),
}));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({default: () => null}));
vi.mock('/@/components/business/design/company-tools.vue', () => ({default: () => null}));
vi.mock('/@/components/business/design/quick-filter.vue', () => ({default: container('filters')}));
vi.mock('/@/components/support/table-operator/index.vue', () => ({default: () => null}));
vi.mock('/@/components/support/file-upload/index.vue', () => ({default: container('files')}));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({default: container('table')}));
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
  for (const name of ['a-button','a-checkbox-group','a-form','a-form-item','a-input','a-date-picker','a-tag','a-space','a-textarea','a-descriptions',
    'a-descriptions-item','a-typography-text','a-row','a-card','a-alert','a-pagination','a-result','a-tabs','a-tab-pane']) app.component(name, container(name));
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
  api.current = true;
  api.confirm.mockReturnValue({destroy:vi.fn()});
  api.getRequest.mockResolvedValue({data:row});
});
afterEach(() => unmount?.());

describe('送货前检与分项质检', () => {
  it('采购收货转检验带入送货卷号，改成其他卷时拒绝保存', async () => {
    api.getRequest.mockResolvedValue({ data: [{ value: row.sourceId, label: '采购收货', remaining: '6', rollNumber: 'R-6' }] });
    const { vm, root, draft } = await mount('FabricQuality');
    await vm.showModal(undefined, { type: 'RECEIPT', id: row.sourceId });
    await settle();
    await click(root, '新增卷匹');
    expect(JSON.parse(draft().rolls)).toEqual([{ rollNo: 'R-6', rollRejected: '0' }]);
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
    expect(JSON.parse(draft().rolls)).toEqual([{ rollNo: 'R-4', rollRejected: '0' }]);
    await click(root, '新增疵点');
    expect(JSON.parse(draft().flaws)).toEqual([{ flawRollNo: 'R-4', flawQuantity: '1' }]);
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
        quantity: '100', samplingLevel: 'II', qualityLevel: '2.5',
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

describe.each(['FabricQuality','AccessoryQuality'] as const)('%s 独立授权检验单', (kind) => {
  const resource = 'supply' + kind;
  const path = '/admin/supply/' + kind;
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
    await click(root,'批量保存（2）');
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
    expect(all(root).filter(item => item.type === 'choice')).toHaveLength(1);
  });
  it('追溯操作独立校验采购入库和不良退货的转单权', async () => {
    api.denied.add('supply:reject:transfer');
    api.getRequest.mockResolvedValue({data:[{kind,id:row.id,number:row.number,status:'APPROVED',available:'0.00000001',returnable:'2'}]});
    const root = node('root');
    const app = renderer.createApp(InspectionLinks, {kind,id:row.id});
    for (const name of ['a-space','a-button','a-alert','a-tag']) app.component(name, container(name));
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
      kind === 'FabricQuality' ? ['fabricQualitySource','fabricQualityInspector'] : ['accessoryQualitySource','accessoryQualityInspector']);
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
  it('业务错误保留草稿，未知结果关闭并刷新，禁止重发', async () => {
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
    expect(vm.open).toBe(false);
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
