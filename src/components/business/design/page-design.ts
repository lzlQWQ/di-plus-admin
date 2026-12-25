import { modules, type Module } from './modules';
import { computed, inject, provide, ref, watch, type InjectionKey } from 'vue';
import { getRequest, postRequest, putRequest } from '/@/lib/axios';
import { captureSession, isCurrentSession } from '/@/lib/session-response';
import { useUserStore } from '/@/store/modules/system/user';
import { message } from 'ant-design-vue';

export const types = { SINGLE: '字典单选', MULTI: '字典多选', TEXT: '文本', NUMBER: '数值', DATE: '日期' };
export type Field = {
  code?: string;
  name: string;
  kind: keyof typeof types;
  dictionary?: string;
  anchor: string;
  searchable: boolean;
  inList: boolean;
  active: boolean;
  required?: boolean;
  serverValidate?: boolean | null;
};
type Option = { id: string; code: string; label: string };
export type Visible = { field: Field & { code: string }; create: boolean; edit: boolean; options: Option[] };
export type Values = Record<string, string[]>;
export type Appearance = {
  order: string[];
  hidden: string[];
  formHidden: string[];
  buttons: string[];
  requiredFields?: string[];
  clientOnlyFields?: string[];
};
export type Designer = {
  requiredCandidates?: { value: string; label: string }[];
  page: { appearance: Appearance; revision: number; fields: Field[]; actions: { trigger: string; label: string; target: string }[] };
  dictionaries: Option[];
  targets: string[];
  events: { eventNo: string; created: string; actionCode: string; targetKey: string; result: string }[];
};
type Schema = { appearance: Appearance; revision: number; fields: Visible[]; buttons: string[] };
const paths = { productItem: 'product/item', materialItem: 'material/item', materialAccessory: 'material/accessory' };
export type Resource = Module;
export const designKey: InjectionKey<ReturnType<typeof provideDesign>> = Symbol('archive-design');

// 旧单允许保留历史空值。未提交的键不改值，显式清空必须按原值判断。
export function missingRequired(fields: Visible[], values: Values, initial: Values, creating: boolean) {
  return fields.find(({ field, create, edit }) => {
    if (!field.active || !field.required || !(creating ? create : edit)) return false;
    if (!creating && (!Object.hasOwn(values, field.code) || !initial[field.code]?.some((v) => v.trim()))) return false;
    return !values[field.code]?.some((v) => v.trim());
  });
}

export function changedValues(fields: Visible[], values: Values, initial: Values, creating: boolean) {
  const changes: Values = {};
  for (const f of fields) {
    if (!(creating ? f.create : f.edit)) continue;
    const code = f.field.code;
    // 先读取响应式属性，旧记录首次填写不存在的键也必须触发脏状态重算。
    const next = values[code] ?? [];
    if (!Object.hasOwn(values, code)) continue;
    if (JSON.stringify(next) !== JSON.stringify(initial[code] ?? [])) changes[code] = next;
  }
  return changes;
}

// 同一模块可能同时有列表、抽屉与嵌入编辑器。发布后同步最新授权布局。
const published = ref<Partial<Record<Module,number>>>({});
export function provideDesign(resource: Resource, workspace = false) {
  const user = useUserStore();
  const base = workspace ? '/admin/pageFields/' + resource : '/admin/' + paths[resource as keyof typeof paths];
  const path = '/admin/system/pageDesign/' + resource;
  const fields = ref<Visible[]>([]);
  const schema = ref<Schema>();
  const designing = ref(false);
  const anchor = ref('');
  const creating = ref(false);
  const values = ref<Values>({});
  const initial = ref<Values>({});
  const filters = ref<Values>({});
  const busy = ref(false);
  const searchable = computed(() => fields.value.filter((f) => f.field.searchable));
  const activeCount = computed(() => searchable.value.filter((f) => filters.value[f.field.code]?.length).length);
  const patch = computed(() => changedValues(fields.value, values.value, initial.value, creating.value));
  const writable = computed(() => fields.value.some((f) => (creating.value ? f.create : f.edit)));
  const columns = computed(() =>
    fields.value
      .filter((f) => f.field.inList)
      .map(({ field }) => ({
        title: field.name,
        dataIndex: field.code,
        width: 156,
        headerQuery: false,
      }))
  );
  let version = 0;
  async function refresh() {
    const seq = ++version;
    const session = captureSession();
    const result = (await getRequest(base + '/extensions')) as unknown as { data: Schema };
    if (seq !== version || !isCurrentSession(session)) return;
    schema.value = result.data;
    fields.value = result.data.fields;
    filters.value = Object.fromEntries(Object.entries(filters.value).filter(([key]) => searchable.value.some((f) => f.field.code === key)));
  }
  watch(
    () => [user.permissionsReady, user.permissionVersion, user.fieldPermissionMap] as const,
    () => {
      version++;
      fields.value = [];
      schema.value = undefined;
      values.value = {};
      initial.value = {};
      filters.value = {};
      designing.value = false;
      if (
        user.permissionsReady &&
        (resource === 'supplyInventory'
          ? user.hasPermission('supply:inbound:inventory') && user.hasPermission('supply:inbound:query')
          : (workspace ? ['query'] : ['query', 'add']).some((op) => user.hasPermission(modules[resource].permission + ':' + op)))
      )
        void refresh().catch(() => {
          if (user.permissionsReady && !schema.value) message.warning('扩展字段加载失败，请刷新页面重试');
        });
    },
    { immediate: true }
  );
  watch(() => published.value[modules[resource].source], revision => {
    if (schema.value && revision != null && revision !== schema.value.revision)
      void refresh().catch(() => message.warning('页面设置已变化，请刷新页面'));
  });
  function reset(row: unknown, isNew: boolean) {
    designing.value = false;
    creating.value = isNew;
    const source = (row as { extensions?: Values })?.extensions ?? {};
    initial.value = isNew ? {} : source;
    values.value = isNew
      ? Object.fromEntries(fields.value.filter((f) => f.create).map((f) => [f.field.code, source[f.field.code] ?? []]))
      : { ...source };
  }
  function display(key: string, row: { extensions?: Values }) {
    const entry = fields.value.find((f) => f.field.code === key);
    if (!entry) return '';
    return (
      row.extensions?.[key]?.map((v) => (entry.field.dictionary ? entry.options.find((o) => o.id === v)?.label ?? '已失效' : v)).join('、') || '—'
    );
  }
  async function notify(id: string) {
    if (!id || busy.value || !schema.value?.buttons.length) return;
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
    await putRequest(path, page);
    if (!isCurrentSession(session)) return;
    await refresh();
    if (!isCurrentSession(session)) return;
    designing.value = false;
    published.value[modules[resource].source] = schema.value?.revision;
    message.success('页面已发布，适用于全公司');
  }
  function configure() {
    return getRequest(path) as unknown as Promise<{ data: Designer }>;
  }
  const design = {
    resource,
    fields,
    searchable,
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
    designing,
    anchor,
    schema,
    busy,
    notify,
    publish,
    configure,
    refresh,
    shown: (key: string) => designing.value || !schema.value?.appearance?.formHidden.includes(key),
  };
  provide(designKey, design);
  return design;
}

export function useDesign() {
  const design = inject(designKey);
  if (!design) throw new Error('未初始化档案设计');
  return design;
}
