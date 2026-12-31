import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive, ref } from 'vue';
import { all, container, node, renderer, settle } from '/@/test-utils/renderer';
import type { Kind, Line, Option } from '/@/api/business/cooperation/cooperation-api';
import { entryOptions, entryRequest, codeSearch } from '/@/components/business/cooperation/entry-options';
import { describeArchive } from '/@/components/business/archive-options';
import EntryField from '/@/components/business/cooperation/components/entry-field.vue';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }));
vi.mock('/@/lib/axios', () => ({ getRequest: api.get, postRequest: api.post, putRequest: api.put }));
vi.mock('/@/lib/session-response', () => ({
  captureSession: () => ({ login: user.loginStamp, permission: user.permissionVersion }),
  isCurrentSession: (s: { login: string; permission: string }) => user.permissionsReady && s.login === user.loginStamp && s.permission === user.permissionVersion,
}));
vi.mock('/@/store/modules/system/user', () => ({ useUserStore: () => user }));
vi.mock('/@/components/framework/record-list/record-table.vue', () => ({ default: container('record-table') }));
vi.mock('/@/components/framework/decimal-number.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/reference-fields', () => ({
  useReferenceFields: () => ({ loading: ref(false), failed: ref(false), columns: ref([]) }),
}));
const denied = reactive(new Set<string>());
const user = reactive({
  loginStamp: 'initial', permissionVersion: 'before', permissionsReady: true,
  hasPermission: (p: string) => !denied.has(p),
  canViewField: (r: string, f: string) => !denied.has(r + '.' + f),
});
const factory = { value: '9123456789012345678', label: 'F-007 · 演练工厂' };
const dispose: Array<() => void> = [];
beforeEach(() => {
  denied.clear();
  Object.assign(user, { loginStamp: 'initial', permissionVersion: 'before', permissionsReady: true });
  api.get.mockReset().mockResolvedValue({ data: [factory] });
});
afterEach(() => {
  dispose.splice(0).forEach(fn => fn());
  expect(api.put).not.toHaveBeenCalled();
  expect(api.post).not.toHaveBeenCalled();
});
function mount(kind: Kind = 'process', field = 'factoryId', input: Line = {}, label = '加工厂') {
  const row = ref<Line>(input), readonly = ref(false), warehouse = ref('22')
  const host = node('root')
  const onChange = vi.fn()
  const app = renderer.createApp(defineComponent({
    setup: () => () => h(EntryField, { kind, row: row.value, field, readonly: readonly.value, label, warehouse: warehouse.value, onChange }),
  }))
  app.config.warnHandler = () => {}
  for (const tag of ['a-select', 'a-button', 'a-modal', 'a-input', 'a-pagination']) app.component(tag, container(tag))
  app.mount(host)
  dispose.push(() => app.unmount())
  const find = (type: string) => all(host).find(n => n.type === type)
  const button = () => all(host).find(n => n.type === 'a-button' && n.props['aria-label'] === '浏览' + label)
  const control = () => all(host).find(n => n.props.class === 'browse-control')
  const open = async () => {
    control()!.props.onDblclickCapture({ target: {}, preventDefault: vi.fn(), stopPropagation: vi.fn() })
    await settle()
  }
  const enter = async (code: string, composition = false) => {
    const input = find('a-input')!
    input.props['onUpdate:value'](code)
    await settle()
    await input.props.onKeydown({ key: 'Enter', keyCode: composition ? 229 : 13, isComposing: composition,
      preventDefault: vi.fn(), stopPropagation: vi.fn() })
    await settle()
  }
  const table = () => find('record-table')!.props
  const doubleClick = (i = 0) => {
    const props = table()
    const handler = props['custom-row'](props['data-source'][i])
    return () => handler.onDblclick({ target: {}, preventDefault: vi.fn(), stopPropagation: vi.fn() })
  }
  return { row, readonly, warehouse, find, button, control, open, enter, table, doubleClick, onChange }
}
describe('外协加工、物料加工与入库候选', () => {
  it.each(['process', 'material'] as const)('%s 加工厂原字段双击与浏览按钮都可进入，唯一编码回填原始字符串主键', async kind => {
    const ui = mount(kind)
    expect(ui.button()).toBeDefined()
    expect(api.get).not.toHaveBeenCalled()
    await ui.open()
    expect(ui.find('a-select')!.props.disabled).toBe(true)
    expect(ui.table()['data-source'][0].label).toBe(factory.label)
    ui.find('a-modal')!.props.onCancel()
    await settle()
    expect(ui.onChange).not.toHaveBeenCalled()
    ui.button()!.props.onClick({ stopPropagation: vi.fn() })
    await settle()
    await ui.enter('F-007', true)
    expect(api.get).toHaveBeenCalledTimes(2)
    await ui.enter('F-007')
    expect(api.get).toHaveBeenLastCalledWith('/admin/cooperation/' + kind + '/options/factoryId', expect.objectContaining({ keyword: 'F-007' }))
    expect(ui.onChange).toHaveBeenCalledExactlyOnceWith(factory.value, factory)
    expect(ui.find('a-modal')).toBeUndefined()
    expect(ui.find('a-select')!.props.disabled).toBe(false)
  })
  it('模糊词或同码多行不自动选中，双击仅带入一次', async () => {
    const ui = mount()
    await ui.open()
    await ui.enter('F-00')
    expect(ui.onChange).not.toHaveBeenCalled()
    api.get.mockResolvedValueOnce({ data: [factory, { value: '100', label: 'F-007 · 第二厂' }] })
    await ui.enter('F-007')
    expect(ui.onChange).not.toHaveBeenCalled()
    api.get.mockResolvedValueOnce({ data: [{ value: '100', label: 'F-007 · 第二厂' }] })
    const select = ui.doubleClick(1)
    select(); select()
    await settle()
    expect(ui.onChange).toHaveBeenCalledExactlyOnceWith('100', { value: '100', label: 'F-007 · 第二厂' })
  })
  it.each([
    ['同名不同主键', [{ ...factory, value: '23' }]],
    ['同一主键改名', [{ ...factory, label: 'F-007 · 新厂' }]],
    ['停用', [{ ...factory, disabledFlag: true }]],
    ['重复主键', [factory, factory]],
    ['超出范围', []],
  ] as const)('确认时%s不带入，旧行清空，需重新查询', async (_, data) => {
    const ui = mount()
    await ui.open()
    api.get.mockResolvedValueOnce({ data })
    ui.doubleClick()()
    await settle()
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(ui.table()['data-source']).toEqual([])
    expect(ui.onChange).not.toHaveBeenCalled()
  })
  it.each(['version', 'account', 'revoke', 'replace', 'cancel'])('复核中发生 %s，迟到结果不影响再次打开的候选或原草稿', async state => {
    const ui = mount()
    await ui.open()
    let resolve!: (result: { data: Option[] }) => void
    api.get.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    ui.doubleClick()()
    await settle()
    if (state === 'version') user.permissionVersion = 'after'
    if (state === 'account') user.loginStamp = 'other'
    if (state === 'replace') ui.row.value = { id: '23' }
    if (state === 'revoke') denied.add('partner:factory:query')
    if (state === 'cancel') ui.find('a-modal')!.props.onCancel()
    await settle()
    expect(ui.find('a-modal')).toBeUndefined()
    denied.clear()
    await settle()
    api.get.mockResolvedValueOnce({ data: [{ ...factory, value: '45' }] })
    await ui.open()
    resolve({ data: [factory] })
    await settle()
    expect(ui.table()['data-source'][0].id).toBe('45')
    expect(ui.onChange).not.toHaveBeenCalled()
  })
  it.each(['partner:factory:query', 'partnerFactory.code', 'partnerFactory.name', 'cooperationProcess.factoryId'])(
    '%s 失权立刻清除窗口、历史标签和原下拉，恢复后只用新候选', async permission => {
      const ui = mount('process', 'factoryId', { factoryId: '11', factoryName: '旧厂' })
      await ui.open()
      const stale = ui.doubleClick()
      denied.add(permission)
      await settle()
      expect(ui.button()).toBeUndefined()
      expect(ui.find('a-modal')).toBeUndefined()
      expect(ui.find('a-select')).toBeUndefined()
      denied.clear()
      await settle()
      stale()
      await settle()
      expect(ui.onChange).not.toHaveBeenCalled()
      await ui.open()
      expect(api.get).toHaveBeenCalledTimes(2)
    })
  it.each(['replace', 'version', 'account', 'locked', 'loading'])('在途请求遇到 %s 放弃旧结果且不改草稿', async state => {
    let resolve!: (result: { data: Option[] }) => void
    api.get.mockImplementationOnce(() => new Promise(done => { resolve = done }))
    const ui = mount()
    await ui.open()
    if (state === 'replace') ui.row.value = { id: '23' }
    if (state === 'version') user.permissionVersion = 'after'
    if (state === 'account') user.loginStamp = 'other'
    if (state === 'locked') ui.readonly.value = true
    if (state === 'loading') user.permissionsReady = false
    await settle()
    resolve({ data: [factory] })
    await settle()
    expect(ui.find('a-modal')).toBeUndefined()
    expect(ui.onChange).not.toHaveBeenCalled()
  })
  it('入库库位严格绑定当前仓库，换仓后旧点击不可带入', async () => {
    const ui = mount('processin', 'binId', {}, '库位')
    await ui.open()
    expect(api.get).toHaveBeenLastCalledWith('/admin/cooperation/processin/options/binId', expect.objectContaining({ warehouseId: '22' }))
    const stale = ui.doubleClick()
    ui.warehouse.value = '23'
    await settle()
    stale()
    await settle()
    expect(ui.find('a-modal')).toBeUndefined()
    expect(ui.onChange).not.toHaveBeenCalled()
    expect(entryRequest('processin', 'binId', {})).toBeUndefined()
  })
  it('档案清单按现有单据配置，禁止来源明细、生产用料、条款正文和无权员工', async () => {
    for (const field of ['sourceLineId', 'sourceBomId', 'productionLineId', 'contractText', 'payCompanyId']) {
      expect(entryRequest('process', field, {})).toBeUndefined()
    }
    const person = entryRequest('process', 'employeeId', {})!
    expect(codeSearch(person)).toBe(false)
    denied.add('systemUser.realName')
    expect(await entryOptions(person, 'abc')).toEqual([])
    denied.add('basicCovenant.covenantType')
    expect(entryRequest('material', 'contractId', {})).toBeUndefined()
    denied.add('cooperation:process:transfer')
    expect(entryRequest('process', 'productionId', {})).toBeUndefined()
    expect(api.get).not.toHaveBeenCalled()
  })
  it('普通下拉仍走原接口，清除及选择只回传当次候选', async () => {
    const ui = mount()
    const select = ui.find('a-select')!.props
    select.onDropdownVisibleChange(true)
    await settle()
    select.onChange('stale')
    expect(ui.onChange).not.toHaveBeenCalled()
    select.onChange(factory.value)
    expect(ui.onChange).toHaveBeenCalledWith(factory.value, factory)
    select.onChange(undefined)
    expect(ui.onChange).toHaveBeenLastCalledWith(undefined, undefined)
  })
  it('制单、入库规格与领料批次均跟随真实来源，不能扩大父级范围或混入不可用主键', async () => {
    expect(entryRequest('process', 'mpsId', {})).toBeUndefined()
    expect(entryRequest('process', 'mpsId', { productionId: '17' })?.parent).toBe('17')
    const sku = entryRequest('buyin', 'skuId', { styleId: '19', color: '蓝', size: 'M' })!
    api.get.mockResolvedValueOnce({ data: [
      { value: '1001', label: '蓝 M', color: '蓝', size: 'M' }, { value: '1002', label: '蓝 L', color: '蓝', size: 'L' },
      { value: 1003, label: '无效', color: '蓝', size: 'M' },
    ] })
    expect((await entryOptions(sku)).map(r => r.id)).toEqual(['1001'])
    expect(api.get).toHaveBeenLastCalledWith('/admin/cooperation/buyin/options/skuId', expect.objectContaining({ parent: '19', keyword: '蓝' }))
    expect(entryRequest('fabricissue', 'stockId', { materialId: '9' }, '10')).toBeUndefined()
    const batch = entryRequest('fabricissue', 'stockId', { materialId: '9', sourceLineId: '13' }, '10')!
    await entryOptions(batch, 'B-001')
    expect(api.get).toHaveBeenLastCalledWith('/admin/cooperation/fabricissue/options/stockId',
      expect.objectContaining({ parent: '13', warehouseId: '10', materialId: '9', keyword: 'B-001' }))
    expect(describeArchive(batch).tableId).not.toBe(describeArchive(sku).tableId)
  })
})
