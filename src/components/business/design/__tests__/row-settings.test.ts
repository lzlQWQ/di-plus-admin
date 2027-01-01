import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import { designKey, type provideDesign } from '../page-design';
import { provideSheetImports } from '../row-import';
import { provideRowSheet, type DetailRow } from '../row-columns';
import RowSettings from '../row-settings.vue';

const state = vi.hoisted(() => ({ current: true, confirm: vi.fn(), warn: vi.fn(), download: vi.fn(), upload: vi.fn(), success: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ postRequest: state.upload, getDownload: state.download }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => state.current }));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => ({ hasPermission: (key: string) => key !== revoked.value }) }));
vi.mock('ant-design-vue', () => ({ Modal: { confirm: state.confirm }, message: { warning: state.warn, success: state.success } }));
vi.mock('@ant-design/icons-vue', () => ({ TableOutlined: () => null }));
vi.mock('../design-tools.vue', () => ({ default: { render: () => null } }));

const component = RowSettings as unknown as Record<string, unknown>;
if (!component.render && component.ssrRender) {
  const filename = fileURLToPath(new URL('../row-settings.vue', import.meta.url));
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const { bindings } = compileScript(descriptor, { id: filename });
  const template = compileTemplate({
    source: descriptor.template!.content,
    filename,
    id: filename,
    ssr: false,
    compilerOptions: { mode: 'function', bindingMetadata: bindings },
  });
  component.render = new Function('Vue', template.code)(Vue);
}

const revoked = Vue.ref('');
let unmount: () => void;
afterEach(() => {
  unmount?.();
  revoked.value = '';
  state.current = true;
  state.upload.mockReset();
});
function mount(group = 'lines', resource = 'productionOrder', duplicate = false) {
  const root = node('root');
  const layoutStale = Vue.ref(false);
  const accessGeneration = Vue.ref(1);
  const revision = Vue.ref(1);
  let tracker!: ReturnType<typeof provideSheetImports>;
  const draft = Vue.reactive({ id: '1', version: 3, lines: [{ id: '2' }, { id: '3' }] as DetailRow[] });
  if (group !== 'lines' && group !== 'poRows') Reflect.set(draft, group, draft.lines);
  const fields = Vue.ref(['ext_a', 'ext_b'].map(code => ({
    field: { code, anchor: 'rows.' + group, active: true }, edit: true, create: false,
  })));
  const app = renderer.createApp({
    setup() {
      Vue.provide(designKey, {
        resource,
        layoutStale,
        accessGeneration,
        schema: Vue.computed(() => ({ fields: fields.value, revision: revision.value })),
        rights: Vue.ref({ rows: false, required: false }),
      } as unknown as ReturnType<typeof provideDesign>);
      tracker = provideSheetImports(() => draft);
      provideRowSheet(() => draft, () => true);
      return () => Vue.h(RowSettings, { group, poGroups: group === 'poRows' ? (duplicate ? [draft.lines, [draft.lines[0]]] : [draft.lines]) : undefined });
    },
  });
  app.provide(Vue.ssrContextKey, { modules: new Set() });
  for (const name of ['a-button', 'a-menu', 'a-menu-item']) app.component(name, container(name));
  app.component('a-dropdown', Vue.defineComponent({
    setup: (_props, { slots }) => () => Vue.h('a-dropdown', [...(slots.default?.() ?? []), ...(slots.overlay?.() ?? [])]),
  }));
  app.mount(root);
  unmount = () => app.unmount();
  function importSheet() {
    const input = all(root).find(item => item.type === 'input')!;
    Object.assign(input, { files: [new Blob(['sheet'])] });
    return input.props.onChange();
  }
  const hasExcel = () => all(root).some(item => item.type === 'input');
  return { fields, draft, importSheet, layoutStale, hasExcel, root, accessGeneration, revision, tracker };
}

const result = { data: { '2': { ext_a: ['蓝色'] } } };
describe('明细表格工作簿', () => {
  const cases = [
    ['workstationPlan', 'workstation/plan', 'workstation:plan', 'lines'],
    ['personnelEmployee', 'business/personnel/employees', 'personnel:employee', 'operationSkills'],
    ['annualPlan', 'annual/plan', 'annual:plan', 'lines'],
    ['annualAllocation', 'annual/allocation', 'annual:allocation', 'lines'],
    ['materialPricing', 'material/pricing', 'material:pricing', 'parts'],
    ['materialProcess', 'material/process', 'material:process', 'steps'],
    ['materialProcess', 'material/process', 'material:process', 'materials'],
    ['materialProcess', 'material/process', 'material:process', 'crafts'],
  ] as const;

  it.each(cases)('%s 工作簿使用原页面和已保存的稳定行键，确认前撤销导入权时不得回填', async (resource, path, permission, group) => {
    const view = mount(group, resource);
    const base = '/admin/' + path + '/1/row-fields/';
    await click(view.root, '导出已保存的动态列');
    expect(state.download).toHaveBeenCalledWith(base + 'export', { section: group });
    view.draft.lines[0].id = '9007199254740993';
    state.upload.mockResolvedValueOnce({ data: { '9007199254740993': { ext_a: ['试填'] } } });
    await view.importSheet();
    expect(state.upload).toHaveBeenCalledWith(base + 'import?section=' + group, expect.any(FormData));
    expect((state.upload.mock.lastCall?.[1] as FormData).get('file')).toBeInstanceOf(Blob);
    expect(state.confirm).toHaveBeenCalledOnce();
    revoked.value = permission + ':import';
    await settle();
    await state.confirm.mock.lastCall![0].onOk();
    expect(view.draft.lines[0].rowExtensions).toBeUndefined();
    expect(state.success).not.toHaveBeenCalled();
    await view.importSheet();
    expect(state.upload).toHaveBeenCalledOnce();
    expect(state.warn).toHaveBeenCalled();
  });

  it.each(cases)('%s 允许单独导入到草稿，禁止返回错误的行号', async (resource, _path, permission, group) => {
    revoked.value = permission + ':export';
    const view = mount(group, resource);
    view.draft.lines[0].id = '9007199254740993';
    state.upload.mockResolvedValueOnce({ data: { '9007199254740992': { ext_a: ['错行'] } } });
    await view.importSheet();
    expect(state.confirm).not.toHaveBeenCalled();
    state.upload.mockResolvedValueOnce({ data: { '9007199254740993': { ext_a: ['试填'] } } });
    await view.importSheet();
    state.upload.mockResolvedValueOnce({ data: { '9007199254740993': { ext_a: ['试填'] } } });
    await state.confirm.mock.lastCall![0].onOk();
    expect(state.upload).toHaveBeenCalledTimes(3);
    expect(view.draft.lines[0].rowExtensions).toEqual({ ext_a: ['试填'] });
    expect(view.draft.lines[1].rowExtensions).toBeUndefined();
    expect(state.download).not.toHaveBeenCalled();
  });

  it('凭证分录使用记账接口，页面财务路由不代替业务接口', async () => {
    const view = mount('lines', 'financeVoucher');
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    expect(state.upload.mock.lastCall?.[0]).toBe('/admin/accounting/voucher/1/row-fields/import?section=lines');
  });

  it('导入期间已编辑当前草稿，晚到的预览不得覆盖', async () => {
    const view = mount();
    state.upload.mockResolvedValueOnce(result);
    const pending = view.importSheet();
    view.draft.lines[0].rowExtensions = { ext_a: ['红色'] };
    await pending;
    expect(state.confirm).not.toHaveBeenCalled();
    expect(view.draft.lines[0].rowExtensions).toEqual({ ext_a: ['红色'] });
  });

  it.each(['撤销一个字段', '替换等值行', '切换单据'])('确认时重新检查草稿和字段权限，%s整份作废', async change => {
    const view = mount();
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    expect(state.confirm).toHaveBeenCalledOnce();
    const prior = view.draft.lines[0];
    if (change === '撤销一个字段') view.fields.value[0].edit = false;
    if (change === '替换等值行') view.draft.lines[0] = { id: '2' };
    if (change === '切换单据') view.draft.id = '9';
    await settle();
    await state.confirm.mock.lastCall![0].onOk();
    expect(state.warn).toHaveBeenCalled();
    expect(prior.rowExtensions).toBeUndefined();
    expect(view.draft.lines[0].rowExtensions).toBeUndefined();
  });

  it.each(['上传前', '回包前', '确认前'])('发布后尚未取得新设置，%s失效不得沿用旧工作簿', async stage => {
    const view = mount();
    if (stage === '上传前') {
      view.layoutStale.value = true;
      await view.importSheet();
      expect(state.upload).not.toHaveBeenCalled();
    } else {
      state.upload.mockResolvedValueOnce(result);
      const pending = view.importSheet();
      if (stage === '回包前') view.layoutStale.value = true;
      await pending;
      if (stage === '确认前') {
        expect(state.confirm).toHaveBeenCalledOnce();
        view.layoutStale.value = true;
        await state.confirm.mock.lastCall![0].onOk();
      } else expect(state.confirm).not.toHaveBeenCalled();
      expect(state.warn).toHaveBeenCalled();
    }
    await settle();
    expect(view.hasExcel()).toBe(false);
    expect(view.draft.lines[0].rowExtensions).toBeUndefined();
    expect(state.success).not.toHaveBeenCalled();
  });

  it('只有新增填写权时不允许把预览补丁写入已保存明细', async () => {
    const view = mount();
    Object.assign(view.fields.value[0], { create: true, edit: false });
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    expect(state.confirm).not.toHaveBeenCalled();
    expect(state.warn).toHaveBeenCalledWith(expect.stringContaining('权限'));
    expect(view.draft.lines[0].rowExtensions).toBeUndefined();
  });

  it('同一尺码重复出现在两个 PO 分组时拒绝整组回填', async () => {
    const view = mount('poRows', 'productionOrder', true);
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    expect(state.confirm).not.toHaveBeenCalled();
    expect(state.warn).toHaveBeenCalledWith(expect.stringContaining('PO'));
  });

  it('草稿存在重复主键时不按首条猜行，也不发送预览请求', async () => {
    const view = mount();
    view.draft.lines.push({ id: '2' });
    await view.importSheet();
    expect(state.upload).not.toHaveBeenCalled();
    expect(state.confirm).not.toHaveBeenCalled();
    expect(state.warn).toHaveBeenCalledWith(expect.stringContaining('主键重复'));
  });

  it('未保存的空行不抢占稳定行键，只能写到精确匹配的原行', async () => {
    const view = mount();
    view.draft.lines.unshift({}, {});
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    state.upload.mockResolvedValueOnce(result);
    await state.confirm.mock.lastCall![0].onOk();
    expect(view.draft.lines.map(row => row.rowExtensions)).toEqual([undefined, undefined, { ext_a: ['蓝色'] }, undefined]);
  });

  it.each(['仅新增填写', '版本变更', '同单换序'])('预览后%s，整次导入取消', async change => {
    const view = mount();
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    expect(state.confirm).toHaveBeenCalledOnce();
    if (change === '仅新增填写') Object.assign(view.fields.value[0], { create: true, edit: false });
    if (change === '版本变更') view.draft.version++;
    if (change === '同单换序') view.draft.lines.reverse();
    await settle();
    await state.confirm.mock.lastCall![0].onOk();
    expect(state.warn).toHaveBeenCalled();
    expect(state.success).not.toHaveBeenCalled();
    expect(view.draft.lines.every(row => !row.rowExtensions)).toBe(true);
  });

  it.each(['撤导入权', '跨会话换版', '原单过期', '第二次请求失败'])('本地授权未刷新，原单复核拒绝%s时整单不回填', async reason => {
    const view = mount('lines', 'annualPlan');
    state.upload.mockResolvedValueOnce(result).mockRejectedValueOnce(new Error(reason));
    await view.importSheet();
    await state.confirm.mock.lastCall![0].onOk();
    expect(state.upload).toHaveBeenCalledTimes(2);
    expect(state.upload.mock.calls[0][0]).toBe(state.upload.mock.calls[1][0]);
    const files = state.upload.mock.calls.map(call => (call[1] as FormData).get('file') as Blob);
    expect(await files[0].text()).toBe(await files[1].text());
    expect(state.upload.mock.calls[0][1]).not.toBe(state.upload.mock.calls[1][1]);
    expect(view.draft.lines.every(row => !row.rowExtensions)).toBe(true);
    expect(state.success).not.toHaveBeenCalled();
    expect(state.warn).toHaveBeenCalled();
  });

  it.each(['切换登录', '角色范围变更', '新布局', '手工改值', '换成等值行', '关闭原页'])('确认复核返回前%s，保留现草稿', async action => {
    const view = mount('lines', 'annualAllocation');
    let respond!: (data: typeof result) => void;
    state.upload.mockResolvedValueOnce(result).mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }));
    await view.importSheet();
    const confirming = state.confirm.mock.lastCall![0].onOk();
    expect(state.upload).toHaveBeenCalledTimes(2);
    if (action === '切换登录') state.current = false;
    if (action === '角色范围变更') view.accessGeneration.value++;
    if (action === '新布局') view.revision.value++;
    if (action === '手工改值') view.draft.lines[0].rowExtensions = { ext_b: ['手工'] };
    if (action === '换成等值行') view.draft.lines[0] = { id: '2' };
    if (action === '关闭原页') { unmount(); unmount = () => {}; }
    const before = JSON.stringify(view.draft);
    respond(result);
    await confirming;
    expect(JSON.stringify(view.draft)).toBe(before);
    expect(state.success).not.toHaveBeenCalled();
    if (!state.current) expect(state.warn).not.toHaveBeenCalled();
  });

  it.each(['多一行', '少一行', '第二行变值', '少一列'])('前后两次工作簿%s时不得改动首行', async change => {
    const view = mount('lines', 'annualPlan');
    const first = { '2': { ext_a: ['甲'] }, '3': { ext_b: ['乙'] } };
    const second: Record<string, Record<string, string[]>> = structuredClone(first);
    if (change === '多一行') second['4'] = { ext_a: ['丙'] };
    if (change === '少一行') delete second['3'];
    if (change === '第二行变值') second['3'].ext_b = ['丙'];
    if (change === '少一列') delete second['3'].ext_b;
    state.upload.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: second });
    await view.importSheet();
    await state.confirm.mock.lastCall![0].onOk();
    expect(state.success).not.toHaveBeenCalled();
    expect(view.draft.lines.every(row => !row.rowExtensions)).toBe(true);
    expect(state.warn).toHaveBeenCalled();
  });

  it('导入后可手工改原列，重开和其他手工列不继承原导入版本，不混合新版', async () => {
    const view = mount('lines', 'annualPlan');
    const first = { '2': { ext_a: ['甲'] }, '3': { ext_b: [] } };
    const second = { '3': { ext_b: [] }, '2': { ext_a: ['甲'] } };
    state.upload.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: second });
    await view.importSheet();
    await state.confirm.mock.lastCall![0].onOk();
    expect(view.draft.lines[0].rowExtensions).toEqual({ ext_a: ['甲'] });
    expect(view.draft.lines[1].rowExtensions).toEqual({ ext_b: [] });
    view.draft.lines[0].rowExtensions!.ext_a = ['后续编辑'];
    const { revisionFor } = view.tracker;
    expect(revisionFor(view.draft, view.draft.lines)).toBe(1);
    expect(revisionFor(view.draft, [{ id: '2', rowExtensions: { ext_b: ['手工'] } }])).toBeUndefined();
    expect(revisionFor({}, view.draft.lines)).toBeUndefined();
    view.revision.value = 2;
    state.upload.mockResolvedValueOnce(result).mockResolvedValueOnce(result);
    await view.importSheet();
    await state.confirm.mock.lastCall![0].onOk();
    expect(state.success).toHaveBeenCalledOnce();
    expect(view.draft.lines[0].rowExtensions!.ext_a).toEqual(['后续编辑']);
    expect(revisionFor(view.draft, view.draft.lines)).toBe(1);
  });

  it('PO 分码同步到整组，独立保存各行的值，重复确认不会二次填入', async () => {
    const view = mount('poRows');
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    const confirm = state.confirm.mock.lastCall![0].onOk;
    state.upload.mockResolvedValueOnce(result);
    await Promise.all([confirm(), confirm()]);
    await confirm();
    expect(state.upload).toHaveBeenCalledTimes(2);
    expect(state.success).toHaveBeenCalledOnce();
    expect(view.draft.lines[0].rowExtensions?.ext_a).toEqual(['蓝色']);
    expect(view.draft.lines[1].rowExtensions?.ext_a).toEqual(['蓝色']);
    expect(view.draft.lines[0].rowExtensions?.ext_a).not.toBe(view.draft.lines[1].rowExtensions?.ext_a);
  });
});
