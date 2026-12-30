<template>
  <RecordPanel
    ref="panel"
    :navigation="navigation"
    :open="true"
    :initial-dock-width="grant ? 960 : undefined"
    :title="grant ? '接口授权 · ' + title : row ? '应用详情 · ' + title : '新建应用'"
    :busy="busy || !!secret"
    :draft="draft"
    :tracking-ready="ready"
    :change-labels="appLabels"
    :save-changes="writable && !recheck ? save : undefined"
    @close="leave"
  >
    <div class="content" v-if="ready">
      <a-alert v-if="recheck" type="warning" show-icon :message="recheck" />
      <template v-if="grant">
        <div class="tools">
          <a-radio-group v-if="view('level')" v-model:value="draft.level" :disabled="locked || !write('level')" button-style="solid">
            <a-radio-button value="READ">只读 · GET</a-radio-button><a-radio-button value="WRITE">允许读写</a-radio-button>
          </a-radio-group>
          <a-tag v-if="changes.length" color="processing">{{ changes.length }} 项变更待保存</a-tag>
        </div>
        <a-tabs v-model:active-key="tab">
          <a-tab-pane v-if="draft.routes" key="routes" :tab="'接口授权 · ' + draft.routes.length">
            <p>按接口选择可调用的操作。用户管理决定账号的权限上限。选中接口后可单独限制字段，取消接口并保存会一并移除其字段限制。</p>
            <a-alert
              v-if="inactiveWrites"
              type="warning"
              show-icon
              :message="`已选的 ${inactiveWrites} 个非 GET 接口在只读级别下不能调用。改为读写后会同时生效，请先核对选择。`"
            />
            <EndpointList
              v-if="can('catalog')"
              :model-value="draft.routes"
              :route-fields="draft.routeFields"
              :disabled="locked || !write('routes')"
              @update:model-value="updateRoutes"
              @fields="showFields"
            />
            <a-alert v-else message="需要接口文档查看权才能选择接口" type="info" />
          </a-tab-pane>
          <a-tab-pane v-if="draft.routes && draft.routeFields && can('catalog')" key="fields" :tab="'字段限制 · ' + draft.routeFields.length">
            <RouteFieldPanel
              v-if="draft.routes.length"
              v-model:route="activeRoute"
              :routes="draft.routes"
              :model-value="draft.routeFields"
              :baseline="base.routeFields || []"
              :readonly="locked || !write('routes')"
              @update:model-value="updateFields"
            />
            <a-empty v-else description="请先在接口授权中勾选接口" />
          </a-tab-pane>
          <a-tab-pane v-if="draft.delegates" key="delegates" :tab="'代办人员 · ' + draft.delegates.length">
            <p>代办人员须有对应业务权限。所有接口均拒绝名单外人员代办。未指定代办时以应用专用账号执行。</p>
            <p>档案互通的接收与回执查询仅限应用自己的账号调用，即使已加入名单也不能代办。</p>
            <p>移除人员仅影响之后发起的请求。</p>
            <a-select
              v-model:value="draft.delegates"
              mode="multiple"
              allow-clear
              placeholder="搜索可代办的普通人员"
              option-filter-prop="label"
              :options="people"
              :disabled="locked || !write('delegates')"
              style="width: 100%"
            />
          </a-tab-pane>
          <a-tab-pane key="check" tab="核对变更">
            <a-empty v-if="!diff.length" description="没有待保存的修改" />
            <div v-if="changes.length > 1" class="tools review-filter">
              <a-input
                v-model:value="reviewKeyword"
                placeholder="搜索变更内容，多个词用空格分隔"
                aria-label="搜索变更内容"
                allow-clear
                style="width: min(100%, 320px)"
              />
              <span role="status">显示 {{ visibleChanges.length }} / {{ changes.length }} 项，保存时应用全部变更。</span>
            </div>
            <a-empty v-if="changes.length && !visibleChanges.length" description="没有匹配的变更">
              <a-button @click="reviewKeyword = ''">清除筛选</a-button>
            </a-empty>
            <div class="changes" v-for="(line, i) in visibleChanges" :key="i">{{ line }}</div>
          </a-tab-pane>
        </a-tabs>
      </template>
      <template v-else>
        <a-alert v-if="!row" type="info" show-icon message="将创建同名 API 专用账号，归属你的部门。默认停用、无角色、无密钥。名称创建后固定。" />
        <a-descriptions v-else :column="1" bordered size="small">
          <a-descriptions-item v-for="k in info" :key="k" :label="appLabels[k]">
            <a-typography-text v-if="['account', 'appId'].includes(k)" copyable>{{ row[k] }}</a-typography-text>
            <template v-else-if="k === 'enabled'">{{ row.enabled ? '启用' : '停用' }}</template>
            <template v-else>{{ row[k] ?? '—' }}</template>
          </a-descriptions-item>
        </a-descriptions>
        <div v-if="row" class="tools">
          <a-button v-for="op in ops" :key="op" :danger="op === 'disable' || op === 'rotate'" :disabled="locked || !!diff.length" @click="act(op)">{{
            actions[op]
          }}</a-button>
          <span v-if="diff.length">请先保存配置</span>
        </div>
        <a-form layout="vertical" class="settings">
          <a-form-item v-if="!row && view('name')" label="应用名称" required
            ><a-input v-model:value="draft.name" :disabled="locked || !write('name')" :maxlength="40" placeholder="如 ERP 采购同步"
          /></a-form-item>
          <a-form-item
            v-for="key in nums.filter(view)"
            :key="key"
            :label="appLabels[key]"
            :extra="key === 'rpm' ? '1 至 10000 次 / 分钟' : '1 至 3650 天'"
          >
            <a-input-number
              v-model:value="draft[key]"
              :min="1"
              :max="key === 'rpm' ? 10000 : 3650"
              :precision="0"
              :disabled="locked || !write(key)"
              style="width: 100%"
            />
          </a-form-item>
        </a-form>
        <p>日志仅保存调用摘要。缩短留存期限后，超过新期限的记录将在下一轮清理时移除。防重键继续保留。</p>
      </template>
    </div>
    <a-spin v-else />
    <template #footer="{ close }">
      <a-space
        ><a-button :disabled="busy" @click="close">关闭</a-button>
        <a-button v-if="writable && !recheck" type="primary" :disabled="!ready || (!diff.length && !!row)" :loading="busy" @click="save">{{
          grant && tab !== 'check' ? '核对变更' : '保存'
        }}</a-button></a-space
      >
    </template>
  </RecordPanel>
  <a-modal :open="!!secret" title="请立即保存密钥" :mask-closable="false" :keyboard="false" :closable="false">
    <p>仅本次显示。离开后无法再次查看，遗失时请轮换密钥。</p>
    <a-typography-text copyable code>{{ secret }}</a-typography-text>
    <template #footer
      ><div class="tools"><a-button type="primary" @click="finish">我已保存</a-button></div></template
    >
  </a-modal>
</template>
<script setup lang="ts">
  import { ref, computed, nextTick, onMounted, onBeforeUnmount, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import EndpointList from './components/endpoint-list.vue';
  import RouteFieldPanel from './components/route-field-panel.vue';
  import { fieldChanges, sortedFields } from './components/route-fields';
  import { platform, appLabels, actions, type AppRow, type Grants, type RouteFields } from '/@/api/system/open-api';
  const props = defineProps<{ row?: AppRow; grant: boolean; navigation?: RecordNavigation }>();
  const row = ref<AppRow | undefined>(props.row);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  defineExpose({ requestClose: () => panel.value?.requestClose() });
  const emit = defineEmits(['saved', 'close', 'refresh']);
  const user = useUserStore(),
    can = (op: string) => user.hasPermission('open:app:' + op);
  const view = (k: string) => user.canViewField(row.value ? 'openApp' : 'openAppCreate', k);
  const write = (field: string) => {
    const k = field === 'routeFields' ? 'routes' : field;
    return (
      view(k) &&
      user.canEditField(row.value ? 'openApp' : 'openAppCreate', k) &&
      can(!row.value ? 'add' : props.grant ? 'grant' : 'update') &&
      (k !== 'routes' || can('catalog'))
    );
  };
  const nums = ['rpm', 'successDays', 'failureDays'] as const;
  const info = computed(() => ['name', 'appId', 'account', 'enabled', 'keyTime', 'created', 'updated'].filter(view));
  const title = computed(() => (view('name') && row.value?.name) || (view('appId') && row.value?.appId) || '应用');
  const ready = ref(false),
    busy = ref(false),
    secret = ref(''),
    people = ref<Grants['people']>([]);
  const session = captureSession();
  let alive = true;
  const current = () => alive && isCurrentSession(session);
  type Draft = { name?: string; level?: string; rpm?: number; successDays?: number; failureDays?: number } & Omit<Grants, 'people'>;
  const draft = ref<Draft>({}),
    base = ref<Draft>({});
  const tab = ref('routes');
  const recheck = ref('');
  const locked = computed(() => busy.value || !!recheck.value);
  const activeRoute = ref('');
  // 取消后又勾回接口时恢复草稿，避免无意间放宽原有限制。
  const removed = new Map<string, RouteFields[]>();
  function updateRoutes(routes: string[]) {
    if (locked.value || !current() || !write('routes')) return;
    const next = new Set(routes);
    const scopes = draft.value.routeFields;
    if (scopes) {
      const retained: RouteFields[] = [];
      for (const scope of scopes) {
        if (next.has(scope.route)) retained.push(scope);
        else {
          if (!removed.has(scope.route)) removed.set(scope.route, []);
          removed.get(scope.route)!.push(scope);
        }
      }
      for (const route of next) {
        retained.push(...(removed.get(route) || []));
        removed.delete(route);
      }
      draft.value.routeFields = sortedFields(retained);
    }
    draft.value.routes = routes;
    if (!next.has(activeRoute.value)) activeRoute.value = routes[0] || '';
  }
  function updateFields(scopes: RouteFields[]) {
    if (!locked.value && current() && draft.value.routeFields && write('routes')) draft.value.routeFields = sortedFields(scopes);
  }
  function showFields(route: string) {
    if (!draft.value.routeFields || !draft.value.routes?.includes(route) || !can('catalog')) return;
    activeRoute.value = route;
    tab.value = 'fields';
  }
  const writable = computed(() => (!row.value ? write('name') : Object.keys(draft.value).some(write)));
  const inactiveWrites = computed(() => (draft.value.level === 'READ' ? draft.value.routes?.filter((route) => !route.startsWith('GET ')).length : 0));
  const ops = computed(() =>
    [
      ...(view('keyTime') ? [row.value?.keyTime ? 'rotate' : 'issue'] : []),
      ...(view('enabled') ? [row.value?.enabled ? 'disable' : 'enable'] : []),
    ].filter(can)
  );
  const diff = computed(() =>
    (Object.keys(draft.value) as (keyof Draft)[]).filter((k) => write(k) && JSON.stringify(draft.value[k]) !== JSON.stringify(base.value[k]))
  );
  const changes = computed(() =>
    diff.value.flatMap((k) => {
      if (k === 'routeFields') return fieldChanges(base.value.routeFields || [], draft.value.routeFields || [], draft.value.routes || []);
      const from = base.value[k],
        to = draft.value[k];
      if (!Array.isArray(from) || !Array.isArray(to)) return [appLabels[k] + ' · ' + from + ' → ' + to];
      const label = (x: string) => (k === 'delegates' ? people.value?.find((p) => p.value === x)?.label || '已选人员' : x);
      const oldSet = new Set(from),
        newSet = new Set(to);
      return [
        ...to.filter((v) => !oldSet.has(v)).map((v) => '新增 · ' + label(v)),
        ...from.filter((v) => !newSet.has(v)).map((v) => '移除 · ' + label(v)),
      ];
    })
  );
  const reviewKeyword = ref('');
  const visibleChanges = computed(() => {
    const query = reviewKeyword.value.trim().toLowerCase();
    if (!query || changes.value.length < 2) return changes.value;
    const terms = query.split(/\s+/);
    return changes.value.filter((line) => {
      const text = line.toLowerCase();
      return terms.every((term) => text.includes(term));
    });
  });
  watch(tab, () => {
    reviewKeyword.value = '';
  });
  onMounted(() => populate());
  async function populate(retain = false) {
    const r = row.value;
    let value: Draft = {};
    if (!r) value = { name: '', rpm: 60, successDays: 7, failureDays: 30 };
    else if (props.grant) {
      try {
        const { data } = await platform.grants(r.id);
        if (!current()) return;
        if (view('level')) value.level = r.level;
        if (view('routes') && data.routes) {
          value.routes = [...data.routes].sort();
          if (can('catalog') && data.routeFields) {
            value.routeFields = sortedFields(data.routeFields);
            if (!retain || !value.routes.includes(activeRoute.value)) activeRoute.value = value.routeFields[0]?.route || value.routes[0] || '';
          }
        }
        if (view('delegates') && user.hasPermission('system:user:query') && user.canViewField('systemUser', 'realName') && data.delegates) {
          people.value = data.people || [];
          value.delegates = [...data.delegates].sort();
        }
        if (!retain) tab.value = value.routes ? 'routes' : value.delegates ? 'delegates' : 'check';
      } catch (error) {
        if (retain) throw error;
        if (current()) leave();
        return;
      }
    } else for (const k of nums) if (view(k)) value[k] = r[k] as number;
    draft.value = value;
    base.value = JSON.parse(JSON.stringify(value));
    ready.value = true;
  }
  function leave() {
    secret.value = '';
    emit('close');
  }
  async function afterWrite(id: string, restore?: () => Promise<void>) {
    try {
      if (!can('query') || !id) throw new Error();
      const result = await platform.list();
      if (!current()) return false;
      const latest = result.data.find((item) => item.id === id);
      if (!latest || !can('query') || latest.version == null || (row.value && latest.version <= row.value.version)) throw new Error();
      row.value = latest;
      removed.clear();
      await populate(true);
      if (!current()) return false;
      await nextTick();
      if (!current()) return false;
      panel.value?.resetChanges?.();
      emit('saved');
      await restore?.();
      return true;
    } catch {
      if (current()) {
        recheck.value = '已保存，无法读取最新应用或授权。请关闭后重新打开核对。';
        secret.value = '';
        draft.value = {};
        base.value = {};
        people.value = [];
        removed.clear();
        row.value = id ? { id, version: -1 } : undefined;
        await nextTick();
        panel.value?.resetChanges?.();
        emit('refresh');
      }
      return false;
    }
  }
  async function finish() {
    if (!secret.value || busy.value || !row.value || !current()) return;
    secret.value = '';
    busy.value = true;
    try {
      await afterWrite(row.value.id, panel.value?.captureScroll?.());
    } finally {
      busy.value = false;
    }
  }
  async function save() {
    if (locked.value || !ready.value || !current() || !writable.value || !!secret.value || (row.value && !diff.value.length)) return false;
    if (props.grant && tab.value !== 'check') {
      tab.value = 'check';
      return false;
    }
    busy.value = true;
    try {
      const r = row.value;
      if (!r && !draft.value.name?.trim()) {
        message.warning('请填写应用名称');
        return false;
      }
      const keys = r ? diff.value : (Object.keys(draft.value) as (keyof Draft)[]).filter(write);
      const payload = Object.fromEntries(keys.map((k) => [k, draft.value[k]]));
      if (keys.some((k) => payload[k] == null)) {
        message.warning('请填写完整的数值');
        return false;
      }
      const restore = panel.value?.captureScroll?.();
      const id = r ? r.id : (await platform.create(payload)).data;
      if (r && props.grant) await platform.assign(r.id, { ...payload, version: r.version });
      else if (r) await platform.update(r.id, { ...payload, version: r.version });
      if (!current()) return false;
      message.success('已保存');
      return await afterWrite(id, restore);
    } catch (error) {
      if (!current()) return false;
      const { code, msg } = readSaveFailure(error);
      if (code == null || [30004, 30009, 30038, 409].includes(code) || msg?.includes('应用状态已变更')) {
        recheck.value = (code == null || code === 30004 || code === 30009 ? '保存结果未知' : '应用已被修改') + '，请关闭后重新打开核对。本次草稿仅供参考。';
        emit('refresh');
      }
      return false;
    } finally {
      busy.value = false;
    }
  }
  function act(op: string) {
    const r = row.value;
    if (!r || locked.value || !ops.value.includes(op)) return;
    Modal.confirm({
      title: actions[op] + ' · ' + title.value,
      content:
        op === 'rotate'
          ? '原密钥立即失效，请与调用方协调切换。'
          : op === 'disable'
          ? '停用后新请求将被拒绝。'
          : op === 'enable'
          ? '确认专用账号及接口均已按需授权。'
          : '密钥仅显示一次，请妥善保存。',
      okText: '确认',
      cancelText: '取消',
      async onOk() {
        if (!current() || locked.value || row.value !== r || diff.value.length || !ops.value.includes(op)) return;
        busy.value = true;
        try {
          const { data } = await platform.change(r, op);
          if (!current()) return;
          if (op === 'issue' || op === 'rotate') secret.value = data;
          else {
            message.success('操作成功');
            await afterWrite(r.id, panel.value?.captureScroll?.());
          }
        } finally {
          busy.value = false;
        }
      },
    });
  }
  onBeforeUnmount(() => {
    alive = false;
    secret.value = '';
  });
</script>
<style scoped>
  .content {
    padding: 16px;
    display: grid;
    gap: 16px;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
  }
  .tools {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
  }
  .settings {
    display: grid;
    gap: 0 16px;
    grid-template-columns: repeat(auto-fit, minmax(min(205px, 100%), 1fr));
  }
  .changes {
    padding: 8px;
    border-bottom: 1px solid var(--di-border);
    overflow-wrap: anywhere;
  }
  .review-filter {
    margin-bottom: 12px;
    color: var(--di-secondary);
  }
  p {
    color: var(--di-secondary);
    line-height: 1.7;
  }
</style>
