import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import { all, click, content, container, node, renderer, settle } from '/@/test-utils/renderer';
import ScoreForm from '/@/views/business/srm/score/form.vue';

const api = vi.hoisted(() => ({
  queryDetail: vi.fn(),
  application: vi.fn(),
  preview: vi.fn(),
  submit: vi.fn(),
  approve: vi.fn(),
  withdraw: vi.fn(),
  reassign: vi.fn(),
}));
const denied = reactive(new Set<string>());
vi.mock('/@/api/business/srm/score/score-api', () => ({ scoreApi: api }));
vi.mock('/@/store/modules/system/user', () => ({
  useUserStore: () => ({
    permissionsReady: true,
    hasPermission: (key: string) => !['srm:evidence:query', 'srm:rules:query'].includes(key) && !denied.has(key),
    canViewField: (resource: string, key: string) => !denied.has(resource + '.' + key),
    canEditField: (resource: string, key: string) => !denied.has(resource + '.' + key),
  }),
}));
vi.mock('/@/lib/axios', () => import('/@/test-utils/no-http'));
vi.mock('/@/lib/session-response', () => ({ captureSession: () => ({}), isCurrentSession: () => true, readSaveFailure: () => ({ code: 30004 }) }));
vi.mock('/@/lib/error-reporter', () => ({ errorReporter: { captureError: vi.fn() } }));
vi.mock('ant-design-vue', () => ({ message: { warning: vi.fn(), success: vi.fn() } }));
vi.mock('/@/views/business/srm/evidence/form.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/inline-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-settings.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/row-fields.vue', () => ({ default: () => null }));
vi.mock('/@/components/business/design/inline', () => ({
  useInlineFields: () => ({
    design: {},
    patch: { value: {} },
    load: vi.fn(),
    ready: { value: true },
    problem: { value: '' },
    validate: () => true,
    attach: (value: unknown) => value,
  }),
}));
vi.mock('/@/components/business/design/row-columns', () => ({ useRowColumns: () => ({ missing: vi.fn(), patch: vi.fn() }) }));
vi.mock('/@/components/framework/record-panel/index.vue', () => ({
  default: defineComponent({
    setup(_, { slots, attrs, expose }) {
      expose({
        resetChanges: vi.fn(),
        requestClose: () => {
          (attrs.onClose as () => void)?.();
          return true;
        },
      });
      return () => h('panel', attrs, attrs.open ? [slots.default?.(), slots.footer?.()] : []);
    },
  }),
}));
let dispose: (() => void) | undefined;
function mount(supplyBlocked = false) {
  const root = node('root');
  const app = renderer.createApp(ScoreForm, { supplyBlocked });
  for (const tag of [
    'skeleton',
    'alert',
    'collapse',
    'collapse-panel',
    'space',
    'card',
    'button',
    'tag',
    'tabs',
    'tab-pane',
    'input',
    'textarea',
    'modal',
    'checkbox',
    'empty',
  ])
    app.component('a-' + tag, container(tag));
  const form = app.mount(root) as InstanceType<typeof ScoreForm>;
  dispose = () => app.unmount();
  const button = (name: string) => all(root).find((el) => el.type === 'button' && content(el).trim() === name);
  return { root, form, button };
}
beforeEach(() => {
  vi.clearAllMocks();
  api.queryDetail.mockResolvedValue({
    data: {
      id: '1',
      relationId: '7',
      version: 4,
      ruleId: '88',
      allowedCenters: ['DEV'],
      devManual: false,
      items: [...['ypjq', 'sjjg', 'pz', 'kfnl'].map((code) => ({ center: 'DEV', code, score: '6' })), { center: 'SUPPLY', code: 'zl', score: '9' }],
    },
  });
  api.application.mockResolvedValue({
    data: {
      id: '8',
      version: 2,
      canApprove: true,
      canReturnOrReject: true,
      status: 'PENDING',
      needConfirm: true,
      currentVersion: 9,
      currentGrade: 'A',
      effectiveGrade: 'B',
      currentOtherVersion: 3,
      otherVersion: 2,
    },
  });
});
afterEach(() => {
  dispose?.();
  denied.clear();
});

describe('评分面板', () => {
  it.each([
    ['退回', 'RETURNED', true],
    ['驳回', 'REJECTED', false],
  ] as const)('失效组合的原审批人按服务端能力%s，不能批准或确认分数', async (buttonName, decision, embedded) => {
    api.application.mockResolvedValueOnce({
      data: { id: '8', version: 2, canApprove: false, canReturnOrReject: true, needConfirm: true, currentVersion: 9, status: 'PENDING' },
    });
    const { root, form, button } = mount(embedded);
    await form.showApplication('8');
    await settle();
    expect(button('批准')).toBeUndefined();
    expect(all(root).some((item) => item.type === 'alert' && item.props.message?.includes('仍可退回或驳回'))).toBe(true);
    expect(all(root).some((item) => item.type === 'alert' && item.props.message?.includes('再批准'))).toBe(false);
    all(root).find((item) => item.type === 'textarea')!.props['onUpdate:value']('请补充依据');
    api.approve.mockResolvedValueOnce({ data: decision });
    await click(root, buttonName);
    expect(button('确定')?.props.disabled).toBe(false);
    await click(root, '确定');
    expect(api.approve).toHaveBeenCalledExactlyOnceWith({ id: '8', version: 2, opinion: '请补充依据', decision, confirmVersion: 9 });
  });
  it.each(['srm:score:approve', 'srmScore.opinion'])('退回确认时撤销 %s，即使另有撤回权仍不允许提交', async (key) => {
    api.application.mockResolvedValueOnce({
      data: { id: '8', version: 2, canApprove: false, canReturnOrReject: true, canWithdraw: true, status: 'PENDING' },
    });
    const { root, form, button } = mount(true);
    await form.showApplication('8');
    await settle();
    all(root).find((item) => item.type === 'textarea')!.props['onUpdate:value']('核对资料');
    await click(root, '退回');
    const confirm = button('确定')!.props.onClick;
    denied.add(key);
    await settle();
    expect(button('退回')).toBeUndefined();
    expect(button('驳回')).toBeUndefined();
    expect(button('确定')?.props.disabled).toBe(true);
    await confirm();
    expect(api.approve).not.toHaveBeenCalled();
    expect(api.withdraw).not.toHaveBeenCalled();
  });
  it('缺少原节点资格时不能把发起人撤回权当作退回权', async () => {
    api.application.mockResolvedValueOnce({
      data: { id: '8', version: 2, canApprove: false, canReturnOrReject: false, canWithdraw: true, status: 'PENDING' },
    });
    const { form, button } = mount();
    await form.showApplication('8');
    await settle();
    expect(button('撤回')).toBeDefined();
    for (const name of ['退回', '驳回', '批准']) expect(button(name)).toBeUndefined();
  });
  it('供货受限时禁止发起评分及批准，原节点仍能按权限驳回', async () => {
    const { form, root, button } = mount(true);
    await form.showModal('7', 'DEV');
    await settle();
    expect(api.queryDetail).toHaveBeenCalledWith('7');
    expect(all(root).filter((el) => el.type === 'input')).toHaveLength(0);
    expect(button('提交评估')).toBeUndefined();
    await form.showApplication('8');
    await settle();
    expect(api.application).toHaveBeenCalledWith('8');
    expect(button('批准')?.props.disabled).toBe(true);
    expect(button('批准')?.props.title).toContain('供货资格');
    all(root).find((item) => item.type === 'textarea')!.props['onUpdate:value']('请补充依据');
    await button('批准')!.props.onClick();
    await settle();
    expect(api.approve).not.toHaveBeenCalled();
    api.approve.mockResolvedValueOnce({ data: 'REJECTED' });
    await click(root, '驳回');
    await click(root, '确定');
    expect(api.approve).toHaveBeenCalledExactlyOnceWith({ id: '8', version: 2, opinion: '请补充依据', decision: 'REJECTED', confirmVersion: 9 });
  });
  it.each([true, false])('供货受限时原评分申请可按服务端标志和操作权撤回，操作权 %s', async (allowed) => {
    if (!allowed) denied.add('srm:score:withdraw');
    api.application.mockResolvedValueOnce({ data: { id: '8', version: 3, canApprove: false, canWithdraw: true, status: 'PENDING' } });
    const { form, root, button } = mount(true);
    await form.showApplication('8');
    await settle();
    expect(button('批准')).toBeUndefined();
    if (allowed) {
      all(root).find((item) => item.type === 'textarea')!.props['onUpdate:value']('撤回核实');
      api.withdraw.mockResolvedValueOnce({ data: 'WITHDRAWN' });
      await click(root, '撤回');
      await click(root, '确定');
      expect(api.withdraw).toHaveBeenCalledExactlyOnceWith({ id: '8', version: 3, opinion: '撤回核实' });
    } else {
      expect(button('撤回')).toBeUndefined();
      expect(api.withdraw).not.toHaveBeenCalled();
    }
  });
  it('本中心首评先核实再试算，输入变化必须重算，送审只提交本中心，拦截连点', async () => {
    const { form, root, button } = mount();
    await form.showModal('7', 'DEV');
    await settle();
    const inputs = all(root).filter((el) => el.type === 'input');
    expect(inputs).toHaveLength(4);
    expect(inputs.every((el) => el.props.value == null)).toBe(true);
    await click(root, '试算');
    expect(api.preview).not.toHaveBeenCalled();
    inputs.forEach((item, i) => item.props['onUpdate:value'](i === 0 ? '0' : '8'));
    api.preview.mockResolvedValue({ data: { effectiveGrade: 'C', totalScore: '6.30' } });
    await click(root, '试算');
    expect(button('提交评估')?.props.disabled).toBe(false);
    inputs[1].props['onUpdate:value']('9');
    await settle();
    expect(button('提交评估')?.props.disabled).toBe(true);
    await click(root, '试算');
    const submit = button('提交评估')!.props.onClick;
    api.submit.mockResolvedValueOnce({ data: '8' });
    await Promise.all([submit(), submit()]);
    await settle();
    expect(form.isOpen).toBe(true);
    expect(api.application).toHaveBeenCalledExactlyOnceWith('8');
    expect(button('提交评估')).toBeUndefined();
    expect(button('批准')).toBeDefined();
    await submit();
    expect(api.submit).toHaveBeenCalledExactlyOnceWith({
      relationId: '7',
      ruleId: '88',
      version: 4,
      center: 'DEV',
      items: [
        { code: 'ypjq', score: '0' },
        { code: 'sjjg', score: '9' },
        { code: 'pz', score: '8' },
        { code: 'kfnl', score: '8' },
      ],
    });
  });
  it('对方中心更新后要求确认最新试算并传递申请和结果版本', async () => {
    const { root, form, button } = mount();
    await form.showApplication('8');
    await settle();
    all(root)
      .find((el) => el.type === 'textarea')!
      .props['onUpdate:value']('已核实');
    await click(root, '批准');
    expect(content(root)).toContain('B → A');
    expect(button('确定')?.props.disabled).toBe(true);
    await button('确定')!.props.onClick();
    expect(api.approve).not.toHaveBeenCalled();
    all(root)
      .find((el) => el.type === 'checkbox')!
      .props['onUpdate:checked'](true);
    await settle();
    api.approve.mockResolvedValue({ data: 'APPROVED' });
    await click(root, '确定');
    expect(api.approve).toHaveBeenCalledExactlyOnceWith({ id: '8', version: 2, opinion: '已核实', decision: 'APPROVED', confirmVersion: 9 });
  });
  it.each([true, false])('试算展示本中心审批路径，按姓名权和服务端可审批标记提示下一步 %s', async (visible) => {
    if (!visible) denied.add('systemUser.realName');
    const { root, form } = mount();
    await form.showModal('7', 'DEV');
    await settle();
    all(root)
      .filter((el) => el.type === 'input')
      .forEach((el) => el.props['onUpdate:value']('8'));
    api.preview.mockResolvedValueOnce({ data: { center: 'DEV', approverName: '开发审批员', canApprove: visible } });
    await click(root, '试算');
    const routing = all(root).find((el) => el.type === 'alert' && el.props.message?.includes('→'))!;
    expect(routing.props.message).toContain('开发中心评分');
    if (visible) {
      expect(routing.props.message).toContain('开发审批员');
      expect(routing.props.message).toContain('待我审批');
    } else {
      expect(routing.props.message).not.toMatch(/开发审批员|待我审批/);
      expect(content(root)).not.toContain('开发审批员');
    }
  });
  it('审批快照的定标小数与手工输入显示相同贡献，保留零分和空项的区别', async () => {
    api.application.mockResolvedValueOnce({
      data: {
        id: '8',
        center: 'SUPPLY',
        items: [
          { center: 'SUPPLY', code: 'zl', weight: '30.00', score: '7.20' },
          { center: 'SUPPLY', code: 'jh', weight: '70.00', score: '0.00' },
          { center: 'SUPPLY', code: 'jg', weight: '10.00', score: null },
        ],
      },
    });
    const { root, form } = mount();
    await form.showApplication('8');
    await settle();
    const values = all(root).filter((el) => el.type === 'span' && content(el).startsWith('贡献'));
    expect(values.map(content)).toEqual(['贡献 2.16', '贡献 0', '贡献 —']);
  });
  it.each(['RETURNED', 'REJECTED', 'WITHDRAWN'])('%s 可查意见，再次发起使用最新组合和评分项，不沿用旧申请分值', async (status) => {
    api.application.mockResolvedValueOnce({
      data: {
        id: '8',
        version: 4,
        relationId: '7',
        center: 'DEV',
        status,
        opinion: '补充依据',
        items: [{ center: 'DEV', code: 'ypjq', score: '9' }],
      },
    });
    const { root, form } = mount();
    await form.showApplication('8');
    await settle();
    expect(all(root).find((el) => el.type === 'alert')?.props.description).toContain('补充依据');
    await click(root, '按最新档案重新评分');
    expect(api.queryDetail).toHaveBeenCalledExactlyOnceWith('7');
    const inputs = all(root).filter((el) => el.type === 'input');
    expect(inputs).toHaveLength(4);
    expect(inputs.every((el) => el.props.value == null)).toBe(true);
    expect(api.submit).not.toHaveBeenCalled();
  });
  it.each(['RETURNED', 'REJECTED', 'WITHDRAWN'])('%s 办理意见和重新发起各自按授权显示', async (status) => {
    denied.add('srmScore.opinion');
    denied.add('srm:score:submit');
    api.application.mockResolvedValueOnce({
      data: { id: '8', relationId: '7', center: 'SUPPLY', status, opinion: '隐藏意见' },
    });
    const { root, form, button } = mount();
    await form.showApplication('8');
    await settle();
    expect(all(root).find((el) => el.type === 'alert')?.props.description).toBeUndefined();
    expect(content(root)).not.toContain('隐藏意见');
    expect(button('按最新档案重新评分')).toBeUndefined();
  });
  it.each(['PENDING', 'APPROVED', 'CANCELLED'])('%s 不显示按最新档案重新评分', async (status) => {
    api.application.mockResolvedValueOnce({ data: { id: '8', relationId: '7', center: 'DEV', status } });
    const { form, button } = mount();
    await form.showApplication('8');
    await settle();
    expect(button('按最新档案重新评分')).toBeUndefined();
  });
  it('失效审批人改派仅向后台提交申请版本和意见，不允许指定接管人', async () => {
    api.application.mockResolvedValueOnce({ data: { id: '8', version: 7, canReassign: true } });
    const { form, root, button } = mount();
    await form.showApplication('8');
    await settle();
    expect(button('批准')).toBeUndefined();
    all(root)
      .find((el) => el.type === 'textarea')!
      .props['onUpdate:value']('原负责人已离职');
    await click(root, '改派审批人');
    expect(content(root)).toContain('本评分中心当前指定的审批人');
    await click(root, '确定');
    expect(api.reassign).toHaveBeenCalledExactlyOnceWith({ id: '8', version: 7, opinion: '原负责人已离职' });
  });
  it.each([
    ['srm:score:submit', '当前账号没有发起评分权限'],
    ['srmScore.ruleId', '规则版本'],
    ['srmScore.cooperationState', '供应商配置 → 组织与周期'],
    ['', '供货组合与交接'],
  ])('无可评分中心时只按可见字段说明处理途径 %s', async (deny, expected) => {
    if (deny) denied.add(deny);
    api.queryDetail.mockResolvedValueOnce({ data: { id: '1', relationId: '7', ruleId: '88', allowedCenters: [], cooperationState: 'PAUSED' } });
    const { form, root } = mount();
    await form.showModal('7');
    await settle();
    const message = all(root).find((el) => el.type === 'alert')!.props.message;
    expect(message).toContain(expected);
    if (deny) expect(message).not.toContain('已暂停合作');
  });
  it('不能向未授权中心提交，也不能绕过评分新增字段权限', async () => {
    denied.add('srmScoreCreate.score');
    const { form, button } = mount();
    await form.showModal('7', 'DEV');
    await settle();
    expect(button('提交评估')).toBeUndefined();
    denied.clear();
    await form.showModal('7', 'SUPPLY');
    await settle();
    expect(button('提交评估')).toBeUndefined();
  });
  it('审批依赖原分查看权，办理意见不可修改时不显示写入口', async () => {
    denied.add('srmScore.oldScore');
    const { form, button } = mount();
    await form.showApplication('8');
    await settle();
    expect(button('批准')?.props.disabled).toBe(true);
    denied.add('srmScore.opinion');
    dispose?.();
    const other = mount();
    await other.form.showApplication('8');
    await settle();
    expect(other.button('批准')).toBeUndefined();
    expect(other.button('退回')).toBeUndefined();
  });
});
