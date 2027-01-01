import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Vue from 'vue';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { all, click, container, node, renderer, settle } from '/@/test-utils/renderer';
import { designKey, type provideDesign } from '../page-design';
import { provideRowSheet, type DetailRow } from '../row-columns';
import RowSettings from '../row-settings.vue';

const state = vi.hoisted(() => ({ confirm: vi.fn(), warn: vi.fn(), download: vi.fn(), upload: vi.fn(), success: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ postRequest: state.upload, getDownload: state.download }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => 1, isCurrentSession: () => true }));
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
});
function mount(group = 'lines', resource = 'productionOrder', duplicate = false) {
  const root = node('root');
  const layoutStale = Vue.ref(false);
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
        schema: Vue.computed(() => ({ fields: fields.value, revision: 1 })),
        rights: Vue.ref({ rows: false, required: false }),
      } as unknown as ReturnType<typeof provideDesign>);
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
  return { fields, draft, importSheet, layoutStale, hasExcel, root };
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
    state.confirm.mock.lastCall![0].onOk();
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
    state.confirm.mock.lastCall![0].onOk();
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
    state.confirm.mock.lastCall![0].onOk();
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
        state.confirm.mock.lastCall![0].onOk();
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
    state.confirm.mock.lastCall![0].onOk();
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
    state.confirm.mock.lastCall![0].onOk();
    expect(state.warn).toHaveBeenCalled();
    expect(state.success).not.toHaveBeenCalled();
    expect(view.draft.lines.every(row => !row.rowExtensions)).toBe(true);
  });

  it('PO 分码同步到整组，独立保存各行的值，重复确认不会二次填入', async () => {
    const view = mount('poRows');
    state.upload.mockResolvedValueOnce(result);
    await view.importSheet();
    const confirm = state.confirm.mock.lastCall![0].onOk;
    confirm();
    confirm();
    expect(state.success).toHaveBeenCalledOnce();
    expect(view.draft.lines[0].rowExtensions?.ext_a).toEqual(['蓝色']);
    expect(view.draft.lines[1].rowExtensions?.ext_a).toEqual(['蓝色']);
    expect(view.draft.lines[0].rowExtensions?.ext_a).not.toBe(view.draft.lines[1].rowExtensions?.ext_a);
  });
});
