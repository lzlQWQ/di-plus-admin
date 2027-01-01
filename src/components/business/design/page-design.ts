import { canCreateItem, canReadItem } from '/@/api/business/product/item/item-stage';
import { violation, type FieldRule } from './value-rule';
import { companyRuleAvailable } from './required-fields';
import { invalidatePublished, published } from './published';
import { modules, designRights, workspaceRights, isDelivery, isNotice, isStatement, type Module } from './modules';
import { computed, inject, provide, ref, toRaw, watch, type InjectionKey } from 'vue';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import { message } from 'ant-design-vue';

const detailTitles: Record<string,string> = {
  tests:'理化明细',rolls:'逐卷检验',flaws:'疵点明细',revision:'版本用料',movements:'库存流水',history:'处理记录',contacts:'联系人',locations:'货位',rates:'汇率',addresses:'地址',
  files:'文件',attachments:'附件',items:'明细',products:'产品',details:'明细',lines:'明细',
  routes:'款工艺路线',poRows:'PO 配码',productionBom:'订单 BOM',measurements:'尺寸',ratioPlans:'配比方案',milestones:'周期节点',
  adjustmentCrafts:'工序计价',adjustmentTerms:'付款分期',adjustmentFees:'合同费用',
  installments:'分期付款',expenses:'其他费用',colors:'款色',sizes:'款码',factories:'指定加工厂',materials:'面辅料',
  brands:'品牌',parts:'套装组成',crafts:'工艺',operations:'工序',customers:'客户',specs:'规格',units:'辅助单位',
  seasons:'年份季节',elements:'成分',attributes:'扩展属性',risks:'风险评估',
  techConsumption:'配色分码',techPack:'包装',techWash:'洗唛',techFee:'其他费用',
  techStandard:'标准包装',techCustoms:'报关资料',techPaper:'纸样',techPattern:'图样',techCustomer:'客户尺寸',
  techGrade:'尺寸推码',techFitting:'定制量体',techFill:'充绒',techBox:'箱规',
  calculations:'推算目标',terms:'推算参与项',
};
// 同名数组在不同档案含义不同，优先使用当前单据的标题。
const sectionTitles: Record<string, Record<string, string>> = {
  sampleOrder: { lines: '款色与尺码', materials: '样单用料', crafts: '工序', measurements: '客户尺寸', packaging: '包装', pictures: '样衣图档' },
  sampleReview: { lines: '评审意见', experiments: '样衣实验' },
  sampleQuote: { schemes: '币种方案', crafts: '报价工序', pictures: '特殊工艺图' },
  materialPricing: { parts: '报价分项' },
  materialProcess: { steps: '加工工序', materials: '加工用料', crafts: '工艺明细' },
  salesOrder: { lines: '销售明细', costs: '销售物料与费用' },
  qualityPhysical: { tests: '检测明细' },
  workpaySheet: { items: '工资工票' },
  stockPacking: { boxes: '箱贴明细' },
  stockFrame: { lines: '辅料唯一码明细' },
  basicPallet: { lines: '托盘明细' },
  annualPlan: { lines: '企划额度' },
  annualAllocation: { lines: '设计师分配' },
  productLabel: { lines: '打印明细' },
  salesPackaging: { lines: '包装物' },
  stockTransport: { lines: '装运货品' },
  financeVoucher: { lines: '分录' },
  costShare: { projects: '制造项目' },
  orderCustom: { lines: '定制与通知明细' },
  workstationPlan: { lines: '工位分配' },
  personnelEmployee: { operationSkills: '工序技能' },
  designTask: { lines: '设计师任务明细' },
  bidProject: { lines: '招投标项目明细' },
  srmBid: { lines: '询价需求明细', quotes: '供应商报价明细' },
  srmScore: { items: '分类评分明细' },
  productPattern: { actions: '工艺动作', sizes: '部位尺码比例', sizeRatios: '尺码比' },
  productCraftBank: { actions: '工艺动作' },
  apsWorkflow: { rows: '流程节点', children: '流程子节点' },
  apsPeriod: { rows: '周期明细', children: '周期子节点' },
};
export function rowLabel(resource:string, group:string) {
  const label = sectionTitles[resource]?.[group];
  if (label) return label;
  if (group === 'rows') return '明细';
  if (group === 'children') return '子项';
  if (resource==='sampleLoan' && group==='returns') return '归还记录';
  if (resource==='productItem' && group==='skus') return '货品规格';
  if (resource==='productItem' && group==='mappings') return '套装规格对照';
  if (resource==='partnerFactory' && group==='lines') return '生产线';
  if (resource==='partnerSupplier' && group==='payTypes') return '付款方式';
  if (resource==='partnerSupplier' && group==='attachments') return '附件列表';
  if (resource==='customer' && group==='addresses') return '收货地址';
  if (resource==='finishedInspection' && group==='lines') return '检验项目';
  if (resource==='mpsOrder' && group==='lines') return '制单明细';
  if (resource==='mpsOrder' && group==='steps') return '制单工序';
  if (isNotice(resource) && group==='lines') return '通知明细';
  return group==='lines' ? (resource==='productionOrder'?'分码明细':resource.endsWith('Purchase')?'采购明细':resource.endsWith('Requisition')?'申购明细':'明细')
    : detailTitles[group] ?? group;
}

export const types = { SINGLE: '字典单选', MULTI: '字典多选', USER: '人员单选', USERS: '人员多选', TEXT: '文本', NUMBER: '数值', DATE: '日期' };
export type Field = {
  code?: string;
  name: string;
  kind: keyof typeof types;
  dictionary?: string;
  anchor: string;
  searchable: boolean;
  inList: boolean;
  active: boolean;
  rule?: FieldRule | null;
  required?: boolean;
  serverValidate?: boolean | null;
};
type Option = { id: string; code: string; label: string };
export type Visible = { field: Field & { code: string }; create: boolean; edit: boolean; options: Option[] };
export type Values = Record<string, string[]>;
export type FilterPreset = { pins: string[]; values: Values; base?: Record<string,string> };

// 只取当前可见、可筛选且仍有效的选项。浏览器缓存不能恢复已收回的人员或字段。
export function activePreset(input: FilterPreset | undefined | null, fields: Visible[]): FilterPreset {
  const source = input?.values ?? {};
  const values: Values = {};
  for (const entry of fields) {
    const { field, options } = entry;
    const list = source[field.code];
    if (!field.active || !field.searchable || !Array.isArray(list) || !list.length || !list.every(v => typeof v === 'string')) continue;
    if (!personValuesVisible(entry, list, true) || (field.dictionary && !list.every(v => options.some(o => o.id === v)))) continue;
    values[field.code] = [...list];
  }
  const pins = Array.isArray(input?.pins)
    ? input.pins.filter(key => fields.some(({ field }) => field.active && field.searchable && field.code === key))
    : [];
  return { pins, values, base: input?.base ?? {} };
}
export const personField = (field: Field) => field.kind === 'USER' || field.kind === 'USERS';
// “本人”仅是筛选别名。员工范围可能只包含其他部门，不能用登录成功或同名候选推断本人可选。
export function canFilterSelf(entry: Visible) {
  if (!entry.field.active || !entry.field.searchable || !personField(entry.field)) return false;
  const user = useUserStore();
  return user.permissionsReady && !!user.id && user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName') &&
    entry.options.some(option => option.id === user.id && !!option.label?.trim());
}
// 目录刷新时旧单、草稿和选项可能分两次到达。人员多选须全员有权，不能回显或提交部分名单。
export function personValuesVisible(entry: Visible, selected?: string[], filter = false) {
  if (!personField(entry.field) || !selected?.length) return true;
  return entry.field.active && selected.every(id => id === '@me'
    ? filter && canFilterSelf(entry)
    : entry.options.some(option => option.id === id && !!option.label?.trim()));
}

export function extensionLabel(entry: Visible, values?: Values) {
  const selected = values?.[entry.field.code];
  if (!selected?.length || !personValuesVisible(entry, selected)) return '';
  if (!entry.field.dictionary && !personField(entry.field)) return selected.join('、');
  return selected.map(v => entry.options.find(o => o.id === v)?.label ?? '已失效').join('、');
}
export type Appearance = {
  preset?: FilterPreset | null;
  aliases?:Record<string,string>;
  flows?:Record<string,{kind:'WEBHOOK';hook:string;trigger:string}>;
  order: string[];
  hidden: string[];
  formHidden: string[];
  buttons: string[];
  valueRules?: Record<string, FieldRule>;
  requiredFields?: string[];
  clientOnlyFields?: string[];
};
export type Designer = {
  usedFields?: string[];
  requiredCandidates?: { value: string; label: string; ruleKind?: FieldRule['kind'] }[];
  page: { removed?: string[]; appearance: Appearance; revision: number; fields: Field[]; actions: { trigger: string; label: string; target: string }[] };
  dictionaries: Option[];
  targets: string[];
  events: { eventNo: string; created: string; actionCode: string; targetKey: string; result: string }[];
};
type Schema = { staffFilters?: Visible[]; appearance: Appearance; revision: number; fields: Visible[]; buttons: string[] };
// 旧布局可能只持久化过隐藏项，补齐缺失数组并保留已有设置。
function normalizeAppearance(value?: Partial<Appearance>): Appearance {
  return {
    ...value,
    order: value?.order ?? [],
    hidden: value?.hidden ?? [],
    formHidden: value?.formHidden ?? [],
    buttons: value?.buttons ?? [],
  };
}
const paths = { productItem: 'product/item', materialItem: 'material/item', materialAccessory: 'material/accessory' };
export type Resource = Module;
export function webhookPath(resource: Module) {
  return '/admin/' + (Object.hasOwn(paths, resource) ? paths[resource as keyof typeof paths] : 'pageFields/' + resource) + '/webhook-events';
}
export function webhookPermission(resource: Module) {
  return (Object.hasOwn(paths, resource) ? modules[resource].permission : 'design:' + resource) + ':webhook';
}

const listActions: Record<string, string> = {
  新建: 'create', 详情: 'click', 复制新增: 'copy', '列表·独立发送': 'manual', 启用: 'enable', 停用: 'disable',
};
const archiveActions: Record<string, string> = {
  批量移动分类: 'updateCategory', 同步款号: 'updateReferences', 批量导图: 'updatePictures',
};
const salesActions: Record<string, string> = {
  提交: 'submit', 撤回: 'withdraw', 财审: 'finance', 撤销财审: 'unfinance',
  按款财审: 'financeStyle', 按款撤销财审: 'unfinanceStyle',
  手工转生产: 'produce',
  按款审核: 'approveStyle', 按款撤审: 'unapproveStyle', 关闭明细: 'closeLine', 恢复明细: 'reopenLine',
};
const purchaseActions: Record<string, string> = {
  提交: 'submit', 撤回: 'withdraw', 复审: 'purchaseRecheck', 撤销复审: 'unrecheck',
  工厂财审: 'factoryFinance', 撤销工厂财审: 'unfactoryFinance', 审后调价: 'reprice',
};

const documentActions: Partial<Record<Module, Record<string, string>>> = {
  orderTask: { 改派: 'assign', 接收: 'receive', 完成: 'complete', 撤销: 'cancel', 催办: 'remind', 设置办理仓库: 'warehouse' },
  finishedInspection: { 复检: 'recheck', 审核: 'approve', 反审核: 'unapprove', 作废: 'void' },
  materialPricing: { 审核: 'approve', 停用: 'disable' },
  qualityPlan: { 发布: 'publish', 复制换版: 'copy', 批量换版: 'copyBatch' },
};

// 依据业务原始按钮名选择触发时机。来源页和不支持的操作不提供绑定。
export function listButtonTrigger(resource: Module, key: string) {
  if (modules[resource].source !== resource) return;
  // 日历按月补缺、制单按来源下达，没有普通新建或复制入口。
  if (resource === 'workday' && !['详情', '保存', '列表·独立发送'].includes(key)) return;
  if (resource === 'mpsOrder' && ['新建', '复制新增'].includes(key)) return;
  const actions = documentActions[resource];
  if (actions && !['新建', '详情', '列表·独立发送'].includes(key)) return Object.hasOwn(actions, key) ? actions[key] : undefined;
  if (Object.hasOwn(listActions, key)) return listActions[key];
  if (Object.hasOwn(paths, resource)) return Object.hasOwn(archiveActions, key) ? archiveActions[key] : undefined;
  if (resource === 'cooperationProcess' && key === '批量保存草稿') return 'allocationBatch';
  if (resource === 'cooperationProcess' || resource === 'cooperationMaterial') {
    if (key === '提交调整') return 'adjust';
    if (key === '审核通过') return 'approveAdjustment';
    if (key === '驳回') return 'rejectAdjustment';
  }
  const document = resource.startsWith('cooperation') || resource.startsWith('stock') || resource.startsWith('finance');
  const reversibleApproval = document || resource === 'salesOrder' || resource === 'mpsOrder' || isNotice(resource);
  const inspection = resource === 'supplyFabricQuality' || resource === 'supplyAccessoryQuality';
  if (resource === 'mpsOrder') {
    if (key === '从生产订单下达') return 'create';
    if (key === '允许开裁') return 'allowCut';
    if (key === '取消开裁') return 'cancelCut';
  }
  if (resource === 'supplySchedule') {
    if (key === '拆分排期') return 'split';
    if (key === '锁排') return 'lock';
    if (key === '解锁') return 'unlock';
    if (key === '顺延') return 'shift';
    if (key === '排产甘特') return 'move';
    if (key === '分组下达') return 'releaseGroup';
    if (key === '分组冲销') return 'reverseGroup';
    if (key === '作废') return 'void';
    if (key === '冲销') return 'reverse';
  }
  if (isNotice(resource)) {
    if (key === '配库') return 'allocate';
    if (key === '取消配库') return 'release';
    if (key === '转领料') return 'transfer';
  }
  if (key === '批量检验' && inspection) return 'inspectionBatch';
  if (resource === 'supplyHold' || resource === 'supplyTransit') {
    if (key === '批量保存') return 'reservationBatch';
    if (key === '批量审核') return 'reservationApprove';
    if (key === '批量作废') return 'reservationVoid';
    if (key === '批量冲销') return 'reservationReverse';
    if (key === '作废') return 'void';
    if (key === '冲销') return 'reverse';
  }
  if (key === '批量审核' && inspection) return 'inspectionApprovalBatch';
  if (key === '提交' && inspection) return 'submit';
  if (key === '撤回' && inspection) return 'unsubmit';
  if (resource === 'salesOrder' && Object.hasOwn(salesActions, key)) return salesActions[key];
  if ((resource === 'fabricPurchase' || resource === 'accessoryPurchase') && Object.hasOwn(purchaseActions, key)) return purchaseActions[key];
  if (key === '撤审' && resource.startsWith('sample')) return 'revoke';
  if (resource === 'sampleOrder' || resource === 'sampleQuote' || resource === 'fabricRequisition' || resource === 'accessoryRequisition') {
    if (key === '财审') return 'finance';
    if (key === '撤销财审') return 'unfinance';
  }
  if (resource === 'fabricRequisition' || resource === 'accessoryRequisition') {
    if (key === '提交') return 'submit';
    if (key === '撤回') return 'withdraw';
  }
  if (resource === 'sampleQuote' && key === '报价签名') return 'sign';
  if (resource === 'sampleQuote' && key === '撤销签名') return 'unsign';
  if (resource === 'sampleOrder' && key === '登记送厂') return 'sendFactory';
  if (resource === 'sampleOrder' && key === '撤销送厂') return 'cancelFactory';
  if (resource === 'sampleReview' && key === '复议') return 'reconsider';
  if (resource === 'sampleProgress' && key === '关闭') return 'close';
  if (resource === 'sampleProgress' && key === '重开') return 'reopen';
  if (key === '批量送货' && isDelivery(resource)) return 'deliveryBatch';
  if (resource === 'stockAllocate' || resource === 'salesOrder') {
    if (key === '关闭余量') return 'close';
    if (key === '恢复余量') return 'reopen';
  }
  if (isStatement(resource)) {
    if (key === '结算') return 'settle';
    if (key === '撤销结算') return 'unsettle';
  }
  if (key === '作废' && (reversibleApproval || inspection || isDelivery(resource) || resource.startsWith('sample'))) return 'void';
  if (key === '冲销' && (document || inspection || isDelivery(resource))) return 'reverse';
  if (key === '反审核' && reversibleApproval) return 'unapprove';
  if (key === '过账' && document) return 'post';
  if (key === '归还' && resource === 'sampleLoan') return 'return';
  if (key === '禁用' && resource === 'apsPeriod') return 'disable';
  if (key === '审核') return 'approve';
  if (key === '保存') return 'save';
}

export const designKey: InjectionKey<ReturnType<typeof provideDesign>> = Symbol('archive-design');

// 旧单允许保留历史空值。未提交的键不改值，显式清空必须按原值判断。
export function missingRequired(fields: Visible[], values: Values, initial: Values, creating: boolean) {
  return fields.find(({ field, create, edit }) => {
    if (!field.active || !field.required || !(creating ? create : edit)) return false;
    if (!creating && (!Object.hasOwn(values, field.code) || !initial[field.code]?.some((v) => v.trim()))) return false;
    return !values[field.code]?.some((v) => v.trim());
  });
}

export function fieldIssue(fields: Visible[], values: Values, initial: Values, creating: boolean) {
  const missing = missingRequired(fields, values, initial, creating);
  if (missing) return { field: missing.field, message: '请填写「' + missing.field.name + '」' };
  for (const item of fields) {
    const { field, create, edit } = item;
    if (!field.active || !(creating ? create : edit)) continue;
    if (personField(field) && Object.hasOwn(values, field.code) &&
        (creating || JSON.stringify(values[field.code] ?? []) !== JSON.stringify(initial[field.code] ?? [])) &&
        !personValuesVisible(item, values[field.code])) {
      return { field, message: '「' + field.name + '」人员范围已变化，请刷新后核对' };
    }
    if (!field.rule) continue;
    const reason = violation(field.rule, values[field.code], creating ? undefined : initial[field.code]);
    if (reason) return { field, message: '「' + field.name + '」' + reason };
  }
}

export function changedValues(fields: Visible[], values: Values, initial: Values, creating: boolean) {
  const changes: Values = {};
  for (const f of fields) {
    if (!(creating ? f.create : f.edit)) continue;
    const code = f.field.code;
    // 先读取响应式属性，旧记录首次填写不存在的键也必须触发脏状态重算。
    const next = values[code] ?? [];
    if (!Object.hasOwn(values, code)) continue;
    // 未触碰的旧值与 initial 相同不会进入 patch；用户显式改选或清空时只校验提交的新值完整可见，避免旧基线部分失权锁死重选。
    if (!personValuesVisible(f, next)) continue;
    if (JSON.stringify(next) !== JSON.stringify(initial[code] ?? [])) changes[code] = next;
  }
  return changes;
}

// 页面发布可能同时更换字段含义和操作权限。只合并兼容的可编辑输入，基线不能跟着草稿重置。
export function reconcileDraft(previous: Visible[], shown: Visible[], values: Values, initial: Values, creating: boolean, editable: boolean) {
  const changes = changedValues(previous, values, initial, creating);
  const old = new Map(previous.map(({ field }) => [field.code, field]));
  const kept: Values = {}, baseline: Values = {};
  for (const item of shown) {
    const { code, kind, dictionary, active } = item.field;
    const before = old.get(code);
    if (!before || !active || before.kind !== kind || before.dictionary !== dictionary) continue;
    if (!creating && !personValuesVisible(item, initial[code])) continue;
    if (!creating && Object.hasOwn(initial, code)) baseline[code] = [...initial[code]];
    if (editable && (creating ? item.create : item.edit) && Object.hasOwn(changes, code) && personValuesVisible(item, changes[code])) {
      kept[code] = [...changes[code]];
    }
  }
  // changedValues 会提前剔除人员不可见的值，但 discarded 须统计全部未保留的草稿差异，避免静默丢草稿或不应用清理结果。
  const dirty: string[] = [];
  for (const { field, create, edit } of previous) {
    if (!(creating ? create : edit) || !Object.hasOwn(values, field.code)) continue;
    if (JSON.stringify(values[field.code] ?? []) !== JSON.stringify(initial[field.code] ?? [])) dirty.push(field.code);
  }
  const count = Object.keys(kept).length;
  const discarded = dirty.filter((code) => !Object.hasOwn(kept, code)).length;
  return { initial: baseline, values: { ...structuredClone(baseline), ...kept }, count, discarded };
}

// 查询条件按当前授权重新构造。只整理查询文本，保留编辑草稿和原始数值精度。
export function filterValues(fields: Visible[], values: Values) {
  const active: Values = {};
  for (const item of fields) {
    const { field } = item;
    if (!field.active || !field.searchable) continue;
    const selected = values[field.code]?.map(value => value.trim()).filter(Boolean);
    if (selected?.length && personValuesVisible(item, selected, true)) active[field.code] = selected;
  }
  return active;
}

// 同一模块可能同时有列表、抽屉与嵌入编辑器。发布后同步最新授权布局。
// 仅显式打开详情时登记，详情在主记录成功加载后匹配本次请求。取消、加载失败和切换记录均不发。
const pendingDetails = new Map<Module, { id: string; ready: boolean }>();
export async function openBusinessDetail(resource: Module, id: string | undefined, open: () => unknown, send: (id: string) => void) {
  if (!id) return open();
  const request = { id, ready: false };
  pendingDetails.set(resource, request);
  try {
    await open();
    if (pendingDetails.get(resource) === request && request.ready) send(id);
  } finally {
    if (pendingDetails.get(resource) === request) pendingDetails.delete(resource);
  }
}
export function markDetailOpened(resource: Module, id: string) {
  const request = pendingDetails.get(resource);
  if (request?.id === id) request.ready = true;
}

type Grants = ReturnType<typeof useUserStore>['fieldPermissionMap'];
type Actions = ReturnType<typeof useUserStore>['pointsList'];
// 登录资料回读会重建字段索引。同一会话内按授权内容比较，不能把等价的新 Map 当作撤权。
function sameFieldGrants(current: Grants, previous?: Grants) {
  if (current === previous) return true;
  if (!(previous instanceof Map) || !(current instanceof Map) || previous.size !== current.size) return false;
  const before = toRaw(previous);
  for (const [key, grant] of toRaw(current)) {
    const old = before.get(key);
    if (!old || old.canView !== grant.canView || old.canEdit !== grant.canEdit) return false;
  }
  return true;
}

function sameActions(current: Actions, previous?: Actions) {
  if (current === previous) return true;
  if (!current || !previous || current.length !== previous.length) return false;
  const allowed = new Set(toRaw(previous).map(point => point.webPerms));
  const next = new Set(toRaw(current).map(point => point.webPerms));
  return allowed.size === next.size && [...next].every(permission => allowed.has(permission));
}

export function provideDesign(resource: Resource, workspace = false) {
  const user = useUserStore();
  const base = workspace ? '/admin/pageFields/' + resource : '/admin/' + paths[resource as keyof typeof paths];
  const path = '/admin/system/pageDesign/' + resource;
  const fields = ref<Visible[]>([]);
  const schema = ref<Schema>();
  // 从会话合并后的操作点计算。分类与主档可共用查询权限，设计权按资源隔离。
  const rights = computed(() => designRights(resource, user));
  const access = computed(() => workspaceRights(resource, user));
  // 跨部门责任人可在本人任务中读取授权扩展值，工作簿仍需来源权限。
  const mayLoadSchema = computed(() => access.value.query ||
    (resource === 'orderTask' && user.permissionsReady && user.hasPermission(modules.orderTask.permission + ':query')));
  const canLoad = computed(() => {
    if (workspace) return mayLoadSchema.value;
    // 款号的专用目录也受阶段权限限制，仅新增时不借用查询或历史权限。
    if (resource === 'productItem') return canReadItem(user) || canCreateItem(user);
    return ['query', 'add'].some((op) => user.hasPermission(modules[resource].permission + ':' + op));
  });
  const owner = modules[resource].source;
  // 仅约束本实例尚未完成的读取，不能把上个登录会话的版本强加给新页面。
  const minimum = ref<number>();
  // 保留原草稿和比较基线。置空 schema 会被业务表单视为撤权，触发关窗和数据重置。
  const layoutStale = computed(() => user.permissionsReady && canLoad.value &&
    minimum.value != null && (schema.value?.revision ?? -1) < minimum.value);
  const readingLayout = ref(false);
  const designing = ref(false);
  const publishing = ref(false);
  const anchor = ref('');
  const creating = ref(false);
  const values = ref<Values>({});
  const initial = ref<Values>({});
  const filters = ref<Values>({});
  const busy = ref(false);
  const rowFields = computed(() => layoutStale.value ? [] : (schema.value?.fields ?? []).filter(f => f.field.anchor?.startsWith('rows.')));
  const searchable = computed(() => layoutStale.value ? [] : [...(schema.value?.staffFilters ?? []), ...fields.value, ...rowFields.value.map(f => ({
    ...f, field: { ...f.field, name: rowLabel(resource, f.field.anchor.slice(5)) + ' · ' + f.field.name },
  }))].filter(f => f.field.searchable));
  const filterKey = () => 'di-plus:filters:v1:' + user.id + ':' + resource;
  const personal = ref<FilterPreset>();
  function loadPersonal() {
    try {
      personal.value = user.id ? JSON.parse(localStorage.getItem(filterKey()) || 'null') ?? undefined : undefined;
    } catch { personal.value = undefined; }
  }
  function savePersonal(preset?: FilterPreset) {
    if (!user.id) throw new Error('请重新登录');
    if (preset) localStorage.setItem(filterKey(), JSON.stringify(preset));
    else localStorage.removeItem(filterKey());
    personal.value = preset;
  }
  const defaults = computed(() => activePreset(personal.value ?? schema.value?.appearance.preset, searchable.value));
  const pinned = computed(() => searchable.value.filter(f => defaults.value.pins.includes(f.field.code)));
  const activeCount = computed(() => Object.keys(filterValues(searchable.value, filters.value)).length);
  const patch = computed(() => changedValues(fields.value, values.value, initial.value, creating.value));
  const writable = computed(() => fields.value.some((f) => (creating.value ? f.create : f.edit)));
  const columns = computed(() =>
    layoutStale.value ? [] : fields.value
      .filter((f) => f.field.active && f.field.inList)
      .map(({ field }) => ({
        title: field.name,
        dataIndex: field.code,
        width: 156,
        headerQuery: 'resize' as const,
        headerFilterGroup: field.searchable ? resource : undefined,
      }))
  );
  let version = 0;
  let reading: { seq: number; revision: number; task: Promise<void> } | undefined;
  function refresh(): Promise<void> {
    if (!user.permissionsReady || !canLoad.value) return Promise.resolve();
    const revision = minimum.value;
    if (layoutStale.value && reading?.seq === version && reading.revision === revision) return reading.task;
    const seq = ++version;
    const task = readLayout(seq).finally(() => {
      if (reading?.seq === seq) {
        reading = undefined;
        readingLayout.value = false;
      }
    });
    // 同一实例的发布、父子布局同步和显式重试合用一次回读。普通手动刷新仍以后一次为准。
    if (layoutStale.value && revision != null) {
      reading = { seq, revision, task };
      readingLayout.value = true;
    }
    return task;
  }
  async function readLayout(seq: number) {
    const session = captureSession();
    const result = (await getRequest(base + '/extensions')) as unknown as { data: Schema };
    if (seq !== version || !isCurrentSession(session) || !user.permissionsReady || !canLoad.value) return;
    const revision = result.data?.revision;
    if (!Array.isArray(result.data?.fields) || (minimum.value != null && (!Number.isSafeInteger(revision) || revision < minimum.value))) {
      throw new Error('未取得最新页面设置');
    }
    const previous = schema.value;
    const firstLoad = !previous;
    const appearance = normalizeAppearance(result.data.appearance);
    const header = result.data.fields.filter((f: Visible) => !f.field.anchor?.startsWith('rows.'));
    // 款号、面料和辅料主档直接提供设计上下文，不经过内联工作簿的回读流程。
    if (!workspace && previous && previous.revision !== revision) {
      const shown = header.filter(item => !appearance.formHidden.includes(item.field.code));
      const draft = reconcileDraft(fields.value, shown, values.value, initial.value, creating.value, true);
      initial.value = draft.initial;
      values.value = draft.values;
      if (draft.discarded) message.warning('页面设置已更新，已移除隐藏、失权或类型变化的字段修改');
      else if (draft.count) message.warning('页面设置已更新，已保留尚未保存的修改，请核对后再保存');
    }
    loadPersonal();
    schema.value = { ...result.data, buttons: result.data.buttons ?? [], appearance };
    fields.value = header;
    filters.value = firstLoad ? structuredClone(defaults.value.values)
      : activePreset({pins:[], values:filters.value},searchable.value).values;
  }
  // 不能仅凭相同的字段权限保留草稿。切换身份、部门或操作范围均须使旧请求和输入失效。
  const accessGeneration = ref(0);
  watch(
    [() => user.fieldPermissionMap, () => user.pointsList, () => user.permissionsReady, () => user.permissionVersion, canLoad,
      () => user.sessionGeneration, () => user.loginStamp, () => user.id, () => user.departmentId, () => user.administratorFlag] as const,
    ([current, actions, ...scope], [previous, oldActions, ...before]) => {
      if (scope.length === before.length && scope.every((item, i) => item === before[i]) &&
          sameActions(actions, oldActions) && sameFieldGrants(current, previous)) return;
      accessGeneration.value++;
      version++;
      reading = undefined;
      readingLayout.value = false;
      minimum.value = undefined;
      fields.value = [];
      schema.value = undefined;
      values.value = {};
      initial.value = {};
      filters.value = {};
      personal.value = undefined;
      designing.value = false;
      if (user.permissionsReady && canLoad.value)
        void refresh().catch(() => {
          if (user.permissionsReady && !schema.value) message.warning('扩展字段加载失败，请刷新页面重试');
        });
    },
    { immediate: true }
  );
  async function retryLayout() {
    const session = captureSession();
    try {
      await refresh();
      return isCurrentSession(session) && canLoad.value && user.permissionsReady && !!schema.value && !layoutStale.value;
    } catch {
      if (isCurrentSession(session) && layoutStale.value && !publishing.value)
        message.warning({ key: 'layout-' + owner, content: '页面设置已变化，请重新读取设置' });
      return false;
    }
  }
  watch(() => published.value[owner], revision => {
    if (revision == null || !user.permissionsReady || !canLoad.value) return;
    minimum.value = Math.max(revision, minimum.value ?? 0);
    if (!layoutStale.value) return;
    // 即使首次读取尚未结束，也立即使发布前的请求失效。
    version++;
    void retryLayout();
  }, { flush: 'sync' });
  const pending=new Map<string,number>();
  watch(() => schema.value?.revision, () => pending.clear());
  function callable(key:string,trigger?:string) {
    const appearance=schema.value?.appearance,flow=appearance?.flows?.[key];
    return !layoutStale.value && !!flow && (!trigger||trigger===flow.trigger) && !appearance?.buttons.includes(key)
      && user.permissionsReady && modules[resource].source === resource && user.hasPermission('system:webhook:send') && user.hasPermission(webhookPermission(resource))
      && user.hasPermission(modules[resource].permission+':query');
  }
  async function runHook(button:string,ids:string[],selection?:{section:string;ids:string[]}) {
    if (busy.value || !schema.value || (!callable(button, 'manual') && !callable(button, 'click'))) return false;
    if (!button.startsWith('明细·') && selection) return false;
    if (button.startsWith('明细·') && (ids.length !== 1 || !selection || selection.section !== button.slice(3) ||
        !selection.ids.length || selection.ids.length > 200 || selection.ids.some((id) => !id) ||
        new Set(selection.ids).size !== selection.ids.length)) {
      message.warning('请选择 1 至 200 条已保存的明细');
      return false;
    }
    if(!ids.length||ids.length>100||ids.some(id=>!id)||new Set(ids).size!==ids.length){message.warning('请选择 1 至 100 条已保存的记录');return}
    const session=captureSession();
    busy.value=true;
    try{
      const result=await postRequest(webhookPath(resource),{button,revision:schema.value.revision,ids,selection});
      if(isCurrentSession(session)) {
        message.success('已入队 · '+result.data);
        return true;
      }
    }catch{
      if(isCurrentSession(session))message.warning('未确认通知入队，请检查投递日志');
    }finally{busy.value=false}
  }
  function queue(button:string) {
    if(!callable(button,'saved')||!schema.value)return;
    pending.set(button,schema.value.revision);
    message.info('请先保存，成功后将发送已保存的数据');
  }
  let copying=false;
  function actionConfig(){
    if (layoutStale.value) {
      message.warning('页面设置已变化，请重新读取设置后再保存');
      throw new Error('页面设置已变化');
    }
    const revision=schema.value?.revision;
    const buttons=[...pending].filter(([key,rev])=>rev===revision&&callable(key,'saved')).map(([key])=>key);
    return buttons.length||copying ? {params:{pageActions:JSON.stringify({revision,buttons,copy:copying})}} : undefined;
  }
  function reset(row: unknown, isNew: boolean, keepDesigner = false) {
    pending.clear();
    copying=isNew&&!!(row as {id?:string})?.id;
    if (!keepDesigner) designing.value = false;
    creating.value = isNew;
    const source = (row as { extensions?: Values })?.extensions ?? {};
    initial.value = isNew ? {} : source;
    values.value = isNew
      // 直接从业务详情复制时也只带入当前表单能填写的主表字段。保留原档和列表各自的显示规则。
      ? Object.fromEntries(fields.value
          .filter(({ field, create }) => create && field.active && !schema.value?.appearance?.formHidden.includes(field.code))
          .filter(item => personValuesVisible(item, source[item.field.code]))
          .map(({ field }) => [field.code, [...(source[field.code] ?? [])]]))
      : { ...source };
  }
  function display(key: string, row: { extensions?: Values }) {
    if (layoutStale.value) return '';
    const entry = fields.value.find((f) => f.field.code === key);
    if (!entry) return '';
    return extensionLabel(entry, row.extensions) || '—';
  }
  async function notify(id: string) {
    if (!id || busy.value || layoutStale.value || !schema.value?.buttons.length) return;
    busy.value = true;
    const session = captureSession();
    try {
      await postRequest(base + '/' + id + '/webhook?revision=' + schema.value.revision, {});
      if (isCurrentSession(session)) message.success('通知已进入发送队列');
    } finally {
      busy.value = false;
    }
  }
  async function publish(page: Designer['page']) {
    const session = captureSession();
    if (!rights.value.publish) throw new Error('没有发布页面权限');
    if (layoutStale.value || (schema.value && schema.value.revision > page.revision))
      throw new Error('页面设置已更新，请重新读取后再发布');
    if (publishing.value) throw new Error('正在发布页面');
    // 服务端为无编码的新字段分配主键，删除则必须显式列出。排序、显隐和启停不改变授权目录。
    const catalogChanged = !!page.removed?.length || page.fields.some(field => !field.code?.trim());
    publishing.value = true;
    try {
      await putRequest(path, page);
      if (!isCurrentSession(session)) return;
      invalidatePublished(owner, page.revision, catalogChanged);
      if (!rights.value.edit) return;
      // 发布接口不返回版本或新字段编码。运行时授权字段和完整设计稿均以服务端回读为准。
      const [runtime, editor] = await Promise.allSettled([refresh(), configure()]);
      if (!isCurrentSession(session) || !rights.value.edit) return;
      const revision = schema.value?.revision;
      if (runtime.status === 'fulfilled' && !layoutStale.value && revision != null && revision > page.revision) {
        if (editor.status === 'fulfilled' && editor.value.data?.page?.revision === revision) {
          message.success('页面已发布，适用于全公司');
          return editor.value.data;
        }
      }
      message.warning('页面已发布，未能读取最新设置，请重新读取后核对');
    } finally {
      publishing.value = false;
    }
  }
  async function configure() {
    if (!rights.value.edit) throw new Error('没有编辑页面权限');
    const result = (await getRequest(path)) as unknown as { data: Designer };
    result.data.requiredCandidates = result.data.requiredCandidates?.filter((item) => companyRuleAvailable(resource, item.value));
    result.data.page.appearance = normalizeAppearance(result.data.page.appearance);
    return result;
  }
  const design = {
    resource,
    markCopy: () => { copying = true; },
    opened: (id: string) => markDetailOpened(resource, id),
    fields,
    rowFields,
    searchable,
    defaults, pinned, personal, savePersonal,
    activeCount,
    columns,
    display,
    reset,
    values,
    initial,
    creating,
    patch,
    writable,
    filters,
    rights,
    access,
    accessGeneration,
    designing,
    publishing,
    anchor,
    schema,
    busy,
    notify,callable,runHook,actionConfig,queue,
    publish,
    configure,
    refresh,
    layoutStale,
    readingLayout,
    retryLayout,
    shown: (key: string) => !(layoutStale.value && key.startsWith('ext_')) &&
      (designing.value || !schema.value?.appearance?.formHidden.includes(key)),
  };
  provide(designKey, design);
  return design;
}

export function useDesign() {
  const design = inject(designKey);
  if (!design) throw new Error('未初始化档案设计');
  return design;
}
