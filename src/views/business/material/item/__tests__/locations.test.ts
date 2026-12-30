/**
 * 面辅料货位和业务关联的查询与表单权限。
 * @author lzl
 */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { h, reactive } from 'vue';
import type { FormInstance } from 'ant-design-vue';
import { renderer, node } from '/@/test-utils/renderer';
import { useCatalogEditor, useCatalogTable } from '/@/components/business/product/catalog';
import { provideDesign } from '/@/components/business/design/page-design';
import { columns, fields, libraryColumns, materialLinks } from '/@/constants/business/material/item/item-const';
import { archives } from '/@/api/business/archive-import-api';

const api = vi.hoisted(() => ({ queryDetail: vi.fn(), queryPage: vi.fn(), update: vi.fn(), create: vi.fn() }));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/material/item/item-api', () => ({ materialItemApi: api, materialAccessoryApi: api }));
vi.mock('/@/lib/axios', () => ({}));
vi.mock('ant-design-vue', () => ({ message: { success: vi.fn(), info: vi.fn(), warning: vi.fn() }, theme: { useToken: () => ({ token: { value: {} } }) }, Modal: {} }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, isStaleSessionError: () => false }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    hasPermission: (perm: string) => !denied.has(perm),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key) && !denied.has(resource + '.' + key + ':edit'),
  }),
}));

const cleanup: (() => void)[] = [];
function setup<T>(hook: () => T) {
  let result!: T;
  const app = renderer.createApp({
    setup() {
      result = hook();
      return () => h('div');
    },
  });
  app.mount(node('root'));
  cleanup.push(() => app.unmount());
  return result;
}

const line = { id: '8', locationId: '9', locationName: '东区', specName: '20 cm', colorCode: '001', enabled: false };
const row = { id: '10', version: 2, locations: [line] };
beforeEach(() => {
  denied.clear();
  vi.clearAllMocks();
  api.queryDetail.mockResolvedValue({ data: row });
  api.queryPage.mockResolvedValue({ data: { list: [], total: 0 } });
});
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

describe.each(['materialItem', 'materialAccessory'] as const)('%s 业务关联', (resource) => {
  const links = {
    customerIds: ['90071992547409998', '90071992547409999'], bindItemId: '90071992547409997',
    clothingCategoryId: '90071992547409996', voucherSubjectId: '90071992547409995',
  };
  const linked = {
    id: row.id, version: row.version, ...links,
    customerNames: ['客户甲', '客户乙'], bindItemName: '秋装', clothingCategoryName: '外套', voucherSubjectName: '面辅料',
  };
  function editor() {
    const form = setup(() => useCatalogEditor(resource, fields, vi.fn()));
    form.formRef.value = { validateFields: vi.fn().mockResolvedValue({}) } as unknown as FormInstance;
    return form;
  }
  it('复制多色档案后保留新档，颜色明细带回新行键，再次编辑不得提交原档行键', async () => {
    const form = editor();
    const colors = [{ code: '001', name: '湖蓝' }, { code: '002', name: '浅蓝' }];
    await form.showModal(undefined, { colors: colors.map((color, i) => ({ ...color, id: String(i + 10) })) }, false, false, true);
    const copy = { id: '900719925474099601', version: 1, colors: colors.map((color, i) => ({ ...color, id: String(i + 90) })) };
    api.create.mockResolvedValueOnce({ data: copy.id });
    api.queryDetail.mockResolvedValueOnce({ data: copy });
    await form.save();
    expect(api.create).toHaveBeenCalledWith({ colors }, { params: { pageActions: JSON.stringify({ buttons: [], copy: true }) } });
    expect(form.open.value).toBe(true);
    expect(form.dirty.value).toBe(false);
    expect(form.draft.value.colors).toEqual(copy.colors);
    form.draft.value.colors![1].name = '天蓝';
    const updated = { ...copy, version: 4, colors: [copy.colors[0], { ...copy.colors[1], name: '天蓝' }] };
    api.queryDetail.mockResolvedValueOnce({ data: updated });
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: copy.id, version: 1, colors: updated.colors });
    expect(api.create).toHaveBeenCalledOnce();
    expect(form.draft.value.version).toBe(4);
    expect(form.dirty.value).toBe(false);
  });

  it('系统发放的编码可按编辑授权改为手填，保留前导零和原版本', async () => {
    api.queryDetail.mockResolvedValue({ data: { ...row, code: 'MI2612290000001234', autoCode: true } });
    const form = editor();
    await form.showModal(row);
    expect(form.writable('code')).toBe(true);
    expect(form.panelTitle.value).toContain('编辑');
    form.draft.value.code = ' 0001-原码 ';
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: row.id, version: row.version, code: '0001-原码' });
  });

  it('待审核及已合并档案即使拥有编辑权也只能查看，换到正常记录后恢复编辑', async () => {
    const form = editor();
    for (const state of [{ changeState: 'PENDING' }, { mergedIntoId: '20' }]) {
      api.queryDetail.mockResolvedValueOnce({ data: { ...row, ...state } });
      await form.showModal(row);
      expect(form.readOnly.value).toBe(true);
      expect(form.writable('code')).toBe(false);
      form.close();
    }
    await form.showModal(row);
    expect(form.readOnly.value).toBe(false);
    expect(form.writable('code')).toBe(true);
  });

  it('仅有新增编码权限时，已有记录的编码置灰且不回传', async () => {
    denied.add(resource + '.code:edit');
    api.queryDetail.mockResolvedValue({ data: { ...row, code: '001A', autoCode: false } });
    const form = editor();
    await form.showModal(row);
    expect(form.writable('code')).toBe(false);
    Object.assign(form.draft.value, { code: '非法', name: '改名' });
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: row.id, version: row.version, name: '改名' });
  });

  it('新增与修改独立，复制只复制可新增的来源键，名称不提交', async () => {
    denied.add(resource + 'Create.voucherSubjectId:edit');
    denied.add(resource + '.bindItemId:edit');
    const form = editor();
    await form.showModal(undefined, linked);
    expect(form.draft.value.voucherSubjectId).toBeUndefined();
    expect(form.draft.value.voucherSubjectName).toBeUndefined();
    expect(form.draft.value.customerNames).toEqual(linked.customerNames);
    expect(form.writable('bindItemId')).toBe(true);
    form.draft.value.voucherSubjectId = '6';
    const copied = { ...linked, id: '900719925474099391', version: 0, voucherSubjectId: undefined, voucherSubjectName: undefined };
    api.create.mockResolvedValueOnce({ data: copied.id });
    api.queryDetail.mockResolvedValueOnce({ data: copied });
    await form.save();
    expect(api.create).toHaveBeenCalledWith({
      bindItemId: links.bindItemId, customerIds: links.customerIds, clothingCategoryId: links.clothingCategoryId,
    });
    expect(api.queryDetail).toHaveBeenCalledWith(copied.id);
    expect(form.open.value).toBe(true);
    expect(form.original.value.id).toBe(copied.id);
    expect(form.draft.value.id).toBe(copied.id);
    expect(form.dirty.value).toBe(false);
    expect(form.writable('bindItemId')).toBe(false);
    api.queryDetail.mockResolvedValue({ data: linked });
    await form.showModal(linked);
    expect(form.writable('bindItemId')).toBe(false);
    expect(form.writable('voucherSubjectId')).toBe(true);
    form.draft.value.customerIds = [...links.customerIds].reverse();
    expect(form.dirty.value).toBe(false);
    Object.assign(form.draft.value, { customerIds: [], bindItemId: null, voucherSubjectId: undefined });
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: row.id, version: row.version, customerIds: [], voucherSubjectId: null });
  });
  it('不可见来源禁止重绑，不等同为空；失权撤回草稿，恢复授权不重放', async () => {
    api.queryDetail.mockResolvedValue({ data: { id: row.id, version: row.version, customerNames: [], bindItemName: '' } });
    const form = editor();
    await form.showModal(row);
    expect(form.writable('voucherSubjectId')).toBe(false);
    expect(form.view('clothingCategoryId')).toBe(false);
    expect(form.writable('customerIds')).toBe(true);
    form.revealField('bindItemId');
    expect(form.tab.value).toBe('业务关联');
    Object.assign(form.draft.value, links);
    denied.add('productItem.disabledFlag');
    expect(form.view('bindItemId')).toBe(false);
    denied.clear();
    expect(form.draft.value.bindItemId).toBeUndefined();
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: row.id, version: row.version, customerIds: links.customerIds });
  });
  it.each(materialLinks)('$title 列及筛选逐项校验来源，撤权同步移除导出条件', async (link) => {
    expect(archives[resource].columns).toContainEqual(expect.objectContaining({ field: link.excel, title: link.title + '编码' }));
    const page = setup(() => useCatalogTable(resource, columns));
    expect(page.columns.value.some((c) => c.dataIndex === link.label)).toBe(true);
    for (const deniedKey of [resource + '.' + link.key, link.permission, ...link.requires.map((key) => link.source + '.' + key)]) {
      page.query[link.filter] = '42';
      await page.search();
      expect(page.appliedQuery()[link.filter]).toBe('42');
      denied.add(deniedKey);
      expect(page.view(link.key)).toBe(false);
      expect(page.view(link.label)).toBe(false);
      expect(page.query[link.filter]).toBeUndefined();
      expect(page.appliedQuery()[link.filter]).toBeUndefined();
      denied.clear();
    }
    page.query[link.filter] = '43';
    await page.search();
    await page.reset();
    expect(page.appliedQuery()[link.filter]).toBeUndefined();
  });
});

describe.each(['materialItem', 'materialAccessory'] as const)('%s 货位', (resource) => {
  function editor() {
    const design = setup(() => provideDesign(resource));
    design.fields.value = [
      {
        field: { code: 'ext_number', name: '打样克重', kind: 'NUMBER', anchor: 'name', searchable: true, inList: true, active: true },
        create: true, edit: true, options: [],
      },
      {
        field: { code: 'ext_read', name: '历史编号', kind: 'TEXT', anchor: 'name', searchable: true, inList: true, active: true },
        create: false, edit: false, options: [],
      },
    ];
    const form = setup(() => useCatalogEditor(resource, fields, vi.fn(), design));
    const validate = vi.fn().mockResolvedValue({});
    form.formRef.value = { validateFields: validate } as unknown as FormInstance;
    return { form, design, validate };
  }

  it('历史档案单改动态字段时跳过固定校验，显式清空只提交有权字段', async () => {
    api.queryDetail.mockResolvedValue({ data: { ...row, extensions: { ext_number: ['9'], ext_read: ['旧'] } } });
    const { form, design, validate } = editor();
    await form.showModal(row);
    design.values.value.ext_read = ['不可提交'];
    expect(form.dirty.value).toBe(false);
    design.values.value.ext_number = [];
    expect(form.dirty.value).toBe(true);
    expect(form.onlyExtensions.value).toBe(true);
    await form.save();
    expect(validate).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledWith({ id: '10', version: 2, extensions: { ext_number: [] } });
  });

  it('同时修改物料名称时保留固定校验并提交数值零', async () => {
    const { form, design, validate } = editor();
    await form.showModal(row);
    design.values.value.ext_number = ['0'];
    form.draft.value.name = '新名称';
    expect(form.onlyExtensions.value).toBe(false);
    await form.save();
    expect(validate).toHaveBeenCalledOnce();
    expect(api.update).toHaveBeenCalledWith({ id: '10', version: 2, name: '新名称', extensions: { ext_number: ['0'] } });
  });

  it('新增时保持原校验并按字符串提交高精度小数', async () => {
    const { form, design, validate } = editor();
    await form.showModal();
    design.values.value.ext_number = ['0.00000011'];
    design.values.value.ext_read = ['不可提交'];
    expect(form.onlyExtensions.value).toBe(false);
    const created = { id: '900719925474099392', version: 3, extensions: { ext_number: ['0.00000011'] } };
    api.create.mockResolvedValueOnce({ data: created.id });
    api.queryDetail.mockResolvedValueOnce({ data: created });
    await form.save();
    expect(validate).toHaveBeenCalledOnce();
    expect(api.create).toHaveBeenCalledWith({ extensions: { ext_number: ['0.00000011'] } });
    expect(api.queryDetail).toHaveBeenCalledWith(created.id);
    expect(form.open.value).toBe(true);
    expect(form.draft.value).toMatchObject(created);
    expect(form.dirty.value).toBe(false);
    design.values.value.ext_number = ['0.00000012'];
    api.queryDetail.mockResolvedValueOnce({ data: { ...created, version: 6, extensions: { ext_number: ['0.00000012'] } } });
    await form.save();
    expect(api.create).toHaveBeenCalledOnce();
    expect(api.update).toHaveBeenCalledWith({ id: created.id, version: 3, extensions: { ext_number: ['0.00000012'] } });
    expect(form.draft.value.version).toBe(6);
    expect(form.dirty.value).toBe(false);
  });

  it('保存回显的停用行仅携带行键与可编辑列，复制不带原货位', async () => {
    denied.add(resource + '.locationColorCode');
    const form = setup(() => useCatalogEditor(resource, fields, vi.fn()));
    form.formRef.value = { validateFields: vi.fn().mockResolvedValue({}) } as unknown as FormInstance;
    await form.showModal(row);
    expect(form.draft.value.locations).toEqual([line]);
    form.draft.value.locations = [{ ...line, locationId: '12' }];
    await form.save();
    expect(api.update).toHaveBeenCalledWith({ id: '10', version: 2, locations: [{ id: '8', specName: '20 cm', locationId: '12' }] });
    await form.showModal(undefined, row);
    expect(form.draft.value.locations).toBeUndefined();
  });

  it('筛选、导出与重置使用同一条件，来源或组列失权时撤下汇总', async () => {
    const page = setup(() => useCatalogTable(resource, columns));
    expect(page.columns.value.some((col) => col.dataIndex === 'locationNames')).toBe(true);
    page.query.locationName = '东区';
    await page.search();
    expect(api.queryPage).toHaveBeenCalledWith(expect.objectContaining({ locationName: '东区' }));
    expect(page.appliedQuery().locationName).toBe('东区');
    denied.add('basic:location:query');
    expect(page.appliedQuery().locationName).toBeUndefined();
    expect(page.query.locationName).toBeUndefined();
    denied.clear();
    page.query.locationName = '西区';
    await page.search();
    await page.reset();
    expect(page.appliedQuery().locationName).toBeUndefined();
    for (const key of [resource + '.locations', resource + '.locationId', 'basicLocation.name', 'basic:warehouse:query', 'basic:location:query']) {
      denied.add(key);
      expect(page.view('locations')).toBe(false);
      expect(page.view('locationNames')).toBe(false);
      denied.clear();
    }
  });
});


describe.each(['materialItem', 'materialAccessory'] as const)('%s 供货范围', resource => {
  it('未获供货分类或对应节点权限时，列表与详情均隐藏供货路径，原物料分类权独立保留', async () => {
    const page = setup(() => useCatalogTable(resource, columns));
    const form = setup(() => useCatalogEditor(resource, fields, vi.fn()));
    await form.showModal();
    expect(form.view('srmCategoryName')).toBe(true);
    for (const source of ['srm:directory:query', 'material:category:query', 'srmDirectory.mainName', 'srmDirectory.firstName',
      'srmDirectory.name', 'srmDirectory.enabled', 'srmDirectory.materialCategoryIds']) {
      denied.add(source);
      expect(page.view('normalizeIssue')).toBe(false);
      expect(page.view('srmCategoryName')).toBe(false);
      expect(form.view('srmCategoryName')).toBe(false);
      expect(form.view('categoryId')).toBe(true);
      denied.delete(source);
    }
    expect(form.view('srmCategoryName')).toBe(true);
  });
  it('档案可筛选已匹配和待整理，重置回全部并保留每页条数', async () => {
    const page = setup(() => useCatalogTable(resource, columns));
    for (const group of [columns, libraryColumns]) {
      expect(new Set(group.map(c => c.dataIndex)).size).toBe(group.length);
      expect(group.map(c => c.dataIndex)).toEqual(expect.arrayContaining(['categoryId', 'normalizeIssue', 'firstName', 'srmCategoryName']));
    }
    const pageSize = page.query.pageSize;
    for (const normalized of [true, false]) {
      Object.assign(page.query, { normalized, keyword: '布', locationName: '东区', pageNum: 3 });
      await page.search();
      expect(api.queryPage).toHaveBeenLastCalledWith(expect.objectContaining({ normalized, keyword: '布', locationName: '东区', pageNum: 1 }));
      expect(page.appliedQuery().normalized).toBe(normalized);
      await page.reset();
      expect(page.appliedQuery()).toMatchObject({ normalized: undefined, keyword: undefined, locationName: undefined, pageSize });
    }
  });
  it('档案撤回整理原因查看权时移除匹配状态，保留有权查看的供货分类', async () => {
    const page = setup(() => useCatalogTable(resource, columns));
    Object.assign(page.query, { normalized: true, srmCategoryId: '5' });
    await page.search();
    denied.add(resource + '.normalizeIssue');
    expect(page.view('normalizeIssue')).toBe(false);
    expect(page.query.normalized).toBeUndefined();
    expect(page.appliedQuery().normalized).toBeUndefined();
    expect(page.appliedQuery().srmCategoryId).toBe('5');
    denied.clear();
    expect(page.appliedQuery().normalized).toBeUndefined();
  });
  it('重置保留供方范围，撤权清空查询草稿和已应用条件', async () => {
    const page = setup(() => useCatalogTable(resource, libraryColumns));
    const scope = { normalized: true, supplierId: '90071992547409995' };
    Object.assign(page.query, scope, { srmCategoryId: '6', firstName: '一级', supplierArchiveCode: 'PS2', code:'004', name:'网纱' });
    await page.search();
    expect(page.appliedQuery()).toMatchObject({ ...scope, supplierArchiveCode:'PS2', srmCategoryId:'6' });
    denied.add('partnerSupplier.code');
    denied.add('srmDirectory.firstName');
    expect(page.view('supplierArchiveCode')).toBe(false);
    expect(page.view('supplierArchiveName')).toBe(true);
    expect(page.view('normalizeIssue')).toBe(false);
    expect(page.query.normalized).toBeUndefined();
    expect(page.appliedQuery().normalized).toBeUndefined();
    expect(page.query.srmCategoryId).toBeUndefined();
    expect(page.appliedQuery().supplierArchiveCode).toBeUndefined();
    expect(page.appliedQuery().firstName).toBeUndefined();
    denied.clear();
    for (const source of ['srmDirectory.enabled', 'srmDirectory.materialCategoryIds', 'material:category:query', resource + '.categoryId']) {
      denied.add(source);
      expect(page.view('normalizeIssue')).toBe(false);
      denied.delete(source);
    }
    await page.reset();
    expect(page.appliedQuery()).toMatchObject({ supplierId: scope.supplierId, normalized: undefined });
    expect(page.appliedQuery().code).toBeUndefined();
    expect(page.appliedQuery().name).toBeUndefined();
  });
  it('更换分类携带对应确认信息，不在无关修改中重发', async () => {
    const metadata = { selectionConfirmed:true, selectionReason:'交期', selectionStamp:'v1', srmCategoryId:'7' };
    const form = setup(() => useCatalogEditor(resource, fields, vi.fn(), undefined, () => metadata));
    form.formRef.value = { validateFields: vi.fn().mockResolvedValue({}) } as unknown as FormInstance;
    const data = { ...row, categoryId:'3', supplierId:'90071992547409992', supplierName:'甲' };
    api.queryDetail.mockResolvedValue({data});
    await form.showModal(data);
    form.draft.value.categoryId = '4';
    await form.save();
    expect(api.update).toHaveBeenCalledWith({id:row.id,version:row.version,categoryId:'4',...metadata});
    await form.showModal(data);
    form.draft.value.remark = '仅备注';
    await form.save();
    expect(api.update).toHaveBeenLastCalledWith({id:row.id,version:row.version,remark:'仅备注'});
  });
});
