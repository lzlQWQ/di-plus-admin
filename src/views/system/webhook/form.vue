<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :title="(subscription ? '业务订阅' : '按钮通知') + (current ? '详情' : ' · 新建') + (current?.name ? ' · ' + current.name : '')"
    :navigation="current && navigation?.recordKey === current.id ? navigation : undefined"
    :dialog-width="fixed ? 1120 : undefined"
    :busy="busy"
    :draft="draft"
    :change-labels="labels"
    :tracking-ready="!!baseline"
    :save-changes="hasWritableField ? save : undefined"
    @close="clear"
  >
    <template v-if="current" #extra>
      <a-tag :color="current.disabled ? 'default' : 'green'">{{ current.disabled ? '停用' : '启用' }}</a-tag>
    </template>
    <a-alert v-if="recheck" type="warning" show-icon :message="recheck" />
    <a-spin :spinning="busy">
      <a-form v-if="options" :disabled="busy || !!recheck" :model="draft" layout="vertical" class="hook-form">
        <template v-if="subscription">
          <a-alert v-if="current && !operation?.bind" type="warning" show-icon message="缺少绑定权限或业务动作权限，此订阅仅可查看。" />
          <div v-if="!current" class="operation-picker">
            <a-form-item label="业务分组">
              <a-select :value="group" :options="groups" show-search option-filter-prop="label" @change="changeOperation('', $event)" />
            </a-form-item>
            <a-form-item name="resource" label="订阅动作" required>
              <a-select
                :value="resource || undefined"
                show-search
                option-filter-prop="label"
                placeholder="搜索分组、动作名称或接口路径"
                :options="choices"
                :virtual="true"
                @change="changeOperation($event)"
              />
            </a-form-item>
          </div>
          <div v-if="operation" class="operation">
            <strong>{{ operationTitle(operation) }}</strong>
            <code>{{ operation.key }}</code>
          </div>
          <p v-if="localChange">仅通知原来源应用。管理端实际保存更正后，应用须仍能查看该记录和至少一项更正内容。</p>
          <p v-else>启用后，有发送权限的用户在管理端成功执行该动作就会触发通知，无需发布页面。接收方可凭独立授权回查业务详情。</p>
        </template>
        <a-form-item
          v-if="localChange && see('mapping') && (!current || sourceAppId)"
          label="来源应用"
          name="sourceAppId"
          :required="!current"
        >
          <a-input v-if="current" :value="sourceAppId" readonly />
          <a-select
            v-else
            :value="sourceAppId || undefined"
            :disabled="!can('mapping') || !operation?.recipients?.length"
            :options="operation?.recipients"
            show-search
            option-filter-prop="label"
            placeholder="选择已获本模块详情授权的来源应用"
            @change="changeRecipient"
          />
          <div v-if="!current && !operation?.recipients?.length" class="denied">
            暂无可选来源应用。请先启用应用、签发密钥，并授权本模块的外部已办详情接口。
          </div>
          <div v-else class="binding-note">请使用该应用的专属 HTTPS 接收地址。保存后来源应用固定，切换应用需另建订阅。</div>
        </a-form-item>
        <div class="metadata" :class="{ subscription }">
          <a-form-item v-if="!subscription" label="业务模块" name="resource"
            ><a-select
              show-search
              option-filter-prop="label"
              :options="available"
              :disabled="!!current || !!fixed"
              :value="resource"
              @change="switchResource"
          /></a-form-item>
          <a-form-item v-if="see('category')" name="category" label="分类" :required="can('category')" :help="hint('category')">
            <a-auto-complete
              v-model:value="category"
              :disabled="!can('category')"
              :options="categories"
              placeholder="选择或输入新分类"
              :filter-option="match"
            />
          </a-form-item>
          <a-form-item v-if="see('name')" name="name" label="配置名称" :required="can('name')" :help="hint('name')"
            ><a-input v-model:value="name" :disabled="!can('name')" placeholder="例如 同步款号到商品中心" :maxlength="64"
          /></a-form-item>
        </div>
        <a-tabs v-model:active-key="tab">
          <a-tab-pane key="request" tab="请求设置">
            <a-form-item v-if="see('address')" name="address" label="接收地址" :required="!current && can('address')" :help="hint('address')">
              <a-input
                v-model:value="address"
                addon-before="POST"
                autocomplete="off"
                :disabled="!can('address')"
                :placeholder="current ? (current.origin || '已保存') + ' · 留空保留原地址' : 'https://api.example.com/webhooks/products'"
              />
            </a-form-item>
            <a-form-item v-if="subscription && !localChange && see('mapping')" name="allowOpen" label="允许开放应用主动通知" :help="hint('mapping')">
              <BooleanSelect v-model:value="allowOpen" :allow-clear="false" :disabled="!can('mapping')" true-label="允许" false-label="关闭" />
              <p>
                默认关闭。允许后，具备发送权限的应用调用者须在写入时传入 <code>X-Webhook-Notify: 1</code>。接收方回写时仅传入
                <code>X-Webhook-Origin: 事件请求 ID</code>，避免重复通知。
              </p>
            </a-form-item>
            <div v-if="see('headers')" data-change-field="headers">
              <div class="sub">
                <strong>请求头</strong
                ><a-button v-if="can('headers')" :disabled="headers.length >= 20" @click="headers.push({ key: '', value: '' })">添加请求头</a-button>
              </div>
              <div class="fixed"><code>Content-Type</code> application/json</div>
              <div class="fixed"><code>X-Request-Id</code> 每次自动生成唯一 UUID</div>
              <div v-for="(header, i) in headers" :key="i" class="header">
                <a-input v-model:value="header.key" :disabled="!can('headers')" placeholder="如 Authorization" aria-label="请求头名称" />
                <a-input-password
                  v-model:value="header.value"
                  :disabled="!can('headers')"
                  autocomplete="new-password"
                  aria-label="请求头值"
                  :placeholder="current?.headers?.includes(header.key) ? '留空保留原值' : '输入值，可插入 ' + token"
                />
                <a-button v-if="can('headers')" danger type="text" @click="headers.splice(i, 1)">移除</a-button>
              </div>
              <p>密钥只写。更换接收地址后请重新输入全部请求头值。请求头支持 {{ token }}，与正文中的请求 ID 一致。</p>
              <span v-if="hint('headers')" class="denied">{{ hint('headers') }}</span>
            </div>
            <a-button v-if="see('mapping')" @click="tab = 'mapping'">{{ subscription ? '查看通知示例' : '配置 JSON 正文' }} →</a-button>
          </a-tab-pane>
          <a-tab-pane v-if="see('mapping')" key="mapping" tab="JSON 正文">
            <template v-if="subscription">
              <p v-if="localChange">每次只通知一条本地记录。使用 ids 中的本地主键回查本模块外部已办详情，确认版本和本地更正状态。</p>
              <p v-else>通知仅包含请求 ID、业务动作、UTC 事件时间和可识别的记录 ID。记录 ID 可能为空，通知中不含单据正文。</p>
              <DocCode
                v-if="operation"
                :value="{ requestId: sampleId, operation: operation.key, occurredAt: '2026-12-30T08:30:00Z', ids: ['10001'] }"
              />
              <a-empty v-else description="请先选择订阅动作" />
            </template>
            <div v-else class="composer" data-change-field="mapping">
              <section>
                <div class="sub">
                  <strong>输出字段</strong
                  ><a-space v-if="can('mapping')" wrap>
                    <a-button size="small" @click="applyTemplate()">主表样例</a-button>
                    <a-button size="small" v-for="s in samples" :key="s.path" @click="applyTemplate(s.path)">{{ s.label }}样例</a-button>
                  </a-space>
                </div>
                <p>左侧填接收方的键名，右侧选本表字段。用「数组」展开所选主记录、款码等明细。多条主记录没有外层数组时会自动包装成数组。</p>
                <MappingTree v-if="can('mapping')" :nodes="mapping" :sources="options.sources" prefix="" :depth="0" />
                <DocCode v-else :value="mapping" />
              </section>
              <aside>
                <div class="sub">
                  <strong>实时示例</strong
                  ><a-radio-group size="small" v-model:value="batch"
                    ><a-radio-button :value="false">单条</a-radio-button><a-radio-button :value="true">多条</a-radio-button></a-radio-group
                  >
                </div>
                <p>演示数据，不读取实际档案。显示值优先取字典标签或关联名称，没有显示名时保留原值。Base64 仅示意。</p>
                <DocCode :value="preview" />
              </aside>
            </div>
          </a-tab-pane>
        </a-tabs>
      </a-form>
    </a-spin>
    <template #footer="{ close }"
      ><a-space wrap
        ><a-button :disabled="busy" @click="close">取消</a-button>
        <a-button
          v-if="hasWritableField"
          type="primary"
          :loading="busy"
          :disabled="(!!current && unchanged) || (subscription && !operation?.bind)"
          @click="save"
          >{{ fixed ? '保存并选用' : '保存' }}</a-button
        >
        <span v-if="fixed">保存配置后，仍需发布页面使新绑定生效。</span></a-space
      ></template
    >
  </RecordPanel>
</template>
<script setup lang="ts">
  import { modules, type Module } from '/@/components/business/design/modules';
  import { nextTick, onBeforeUnmount, computed, reactive, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import { draftValue } from '/@/components/framework/record-panel/draft-value';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import BooleanSelect from '/@/components/framework/boolean-select/index.vue';
  import DocCode from '/@/views/system/openapi/components/doc-code.vue';
  import MappingTree from './mapping-tree.vue';
  import {
    archives,
    hooksApi,
    example,
    template,
    operationChoices,
    operationTitle,
    isOperation,
    isLocalChange,
    hasRecipient,
    sampleId,
    hookPayload,
    type Hook,
    type Options,
    type Mapping,
    type HookDraft,
    type HookOperation,
  } from './hooks';
  const props = defineProps<{ navigation?: RecordNavigation; operations?: ReadonlyMap<string, HookOperation> }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const emit = defineEmits<{ saved: [id: string] }>();
  const token = '{{requestId}}';
  const user = useUserStore();
  const available = computed(() => archives.filter((a) => user.hasPermission(modules[a.value as Module].permission + ':query')));
  watch(
    () => [user.permissionsReady, user.permissionVersion, user.fieldPermissionMap],
    () => {
      clear();
      busy.value = false;
    }
  );
  const open = ref(false),
    busy = ref(false),
    fixed = ref(''),
    resource = ref(''),
    tab = ref('request');
  const name = ref(''),
    category = ref(''),
    address = ref('');
  const current = ref<Hook>(),
    options = ref<Options>();
  const headers = ref<{ key: string; value: string }[]>([]),
    mapping = ref<Mapping[]>([]);
  const subscription = ref(false);
  const allowOpen = ref(false);
  const sourceAppId = ref('');
  const catalog = shallowRef<HookOperation[]>([]);
  const group = ref('');
  const groups = computed(() => [
    { value: '', label: '全部分组' },
    ...[...new Set(catalog.value.map((op) => op.group))].map((value) => ({ label: value, value })),
  ]);
  const choices = computed(() => operationChoices(catalog.value, group.value));
  const operation = computed(() =>
    current.value ? props.operations?.get(resource.value) : catalog.value.find((op) => op.resource === resource.value)
  );
  const localChange = computed(() => isLocalChange(operation.value));
  const recheck = ref('');
  const writable = computed(
    () =>
      !recheck.value && user.hasPermission('system:webhook:' + (current.value ? 'update' : 'add')) &&
      (!subscription.value || (user.hasPermission('system:webhook:bind') && (!current.value || operation.value?.bind === true)))
  );
  const see = (k: string) => !!options.value?.view.includes(k);
  const write = (k: string) => writable.value && see(k) && !!options.value?.[current.value ? 'edit' : 'add'].includes(k);
  const can = (k: string) =>
    write(k) && (k !== 'address' || !current.value || (user.hasPermission('system:webhook:bind') && write('headers') && write('mapping')));
  const hint = (k: string) => (recheck.value || (subscription.value && current.value && !operation.value?.bind) || can(k) ? undefined : '无修改权限');
  const hasWritableField = computed(() => ['name', 'category', 'address', 'headers', 'mapping'].some(can));
  const categories = computed(() => [...new Set(options.value?.items.flatMap((i) => (i.category ? [i.category] : [])))].map((value) => ({ value })));
  const match = (text: string, option: { value: string }) => option.value.toLowerCase().includes(text.toLowerCase());
  const batch = ref(false);
  const preview = computed(() => {
    const fields = options.value?.sources ?? [];
    const first = example(mapping.value, fields, 0, batch.value);
    return !batch.value || mapping.value.some((n) => n.kind === 'ARRAY' && n.path === 'records')
      ? first
      : [first, example(mapping.value, fields, 1, true)];
  });
  const samples = computed(() => options.value?.sources.filter((s) => s.path !== 'records' && !s.path.includes('.') && s.type === 'ARRAY') ?? []);
  const labels = {
    name: '配置名称',
    category: '分类',
    address: '接收地址',
    headers: '请求头',
    mapping: 'JSON 映射',
    resource: '业务模块或动作',
    allowOpen: '允许开放应用主动通知',
    sourceAppId: '来源应用',
  };
  // 表单项在 change 当次同步校验，保持同一个 model 才能读到刚写入的值。
  const draft: HookDraft = reactive({ name, category, address, headers, mapping, resource, allowOpen, sourceAppId });
  const baseline = shallowRef<HookDraft>();
  const payload = computed(() => hookPayload(draft, current.value ? baseline.value : undefined, current.value?.version ?? 0, can, operation.value));
  const unchanged = computed(() => Object.keys(payload.value).every((key) => key === 'resource' || key === 'version'));
  let seq = 0;
  function clear() {
    ++seq;
    recheck.value = '';
    open.value = false;
    address.value = category.value = name.value = group.value = resource.value = '';
    allowOpen.value = false;
    sourceAppId.value = '';
    subscription.value = false;
    catalog.value = [];
    headers.value = [];
    mapping.value = [];
    options.value = undefined;
    current.value = undefined;
    baseline.value = undefined;
  }
  onBeforeUnmount(clear);
  const requestClose = () => panel.value?.requestClose() ?? true;
  function applyTemplate(section?: string) {
    if (busy.value || !can('mapping') || subscription.value) return;
    const next = template(options.value?.sources ?? [], section);
    if (draftValue(next) === draftValue(mapping.value)) return;
    const turn = seq;
    const apply = () => {
      if (turn === seq && !busy.value && can('mapping') && !subscription.value) mapping.value = next;
    };
    if (!mapping.value.length) return apply();
    Modal.confirm({
      title: '用样例替换当前映射？',
      content: '当前 JSON 映射将被全部替换，保存配置后生效。',
      okText: '替换映射',
      cancelText: '取消',
      onOk: apply,
    });
  }
  function switchResource(value: string) {
    if (busy.value || current.value || fixed.value || value === resource.value || !baseline.value) return;
    const turn = seq;
    const apply = () => {
      if (turn === seq) return show(undefined, undefined, value);
    };
    const changed = (['name', 'category', 'address', 'headers', 'mapping', 'allowOpen', 'sourceAppId'] as const)
      .filter((key) => draftValue(draft[key]) !== draftValue(baseline.value?.[key]))
      .map((key) => labels[key]);
    if (!changed.length) return apply();
    Modal.confirm({
      title: '重置当前配置并切换模块？',
      content: '切换后将丢失以下修改：' + changed.join('、') + '。',
      okText: '重置并切换',
      cancelText: '取消',
      onOk: apply,
    });
  }
  // 新建时切换来源必须明确清空旧目的地址和凭据，取消则完整保留原草稿。
  function switchDestination(apply: () => void, target: string) {
    const cleared = [address.value.trim() && labels.address, headers.value.length && labels.headers].filter(Boolean);
    if (!cleared.length) return apply();
    const turn = seq;
    Modal.confirm({
      title: '切换' + target + '将清空' + cleared.join('和') + '，继续吗？',
      okText: '清空并切换',
      cancelText: '取消',
      onOk: () => {
        if (turn !== seq || current.value || busy.value) return;
        address.value = '';
        headers.value = [];
        apply();
      },
    });
  }
  function changeOperation(value: string, nextGroup = group.value) {
    if (current.value || busy.value || (value === resource.value && group.value === nextGroup)) return;
    const next = catalog.value.find((item) => item.resource === value);
    const apply = () => {
      group.value = nextGroup;
      resource.value = value;
      sourceAppId.value = '';
      allowOpen.value = false;
    };
    if (localChange.value || isLocalChange(next)) return switchDestination(apply, '订阅');
    apply();
  }
  function changeRecipient(value: string) {
    if (current.value || busy.value || value === sourceAppId.value || !can('mapping') || !hasRecipient(operation.value, value)) return;
    const apply = () => {
      sourceAppId.value = value;
    };
    if (sourceAppId.value) return switchDestination(apply, '来源应用');
    apply();
  }
  function subscribe(first?: HookOperation) {
    if (!user.hasPermission('system:webhook:bind')) return;
    return show(undefined, undefined, first?.bind ? first.resource : undefined, true);
  }
  async function show(item?: Hook, scope?: string, first?: string, createOperation = false) {
    if (busy.value || !user.hasPermission('system:webhook:query') || (!item && !user.hasPermission('system:webhook:add'))) return;
    clear();
    const request = ++seq,
      session = captureSession();
    fixed.value = scope ?? '';
    subscription.value = createOperation || (!!item && isOperation(item.resource));
    resource.value = scope ?? item?.resource ?? first ?? (createOperation ? '' : available.value[0]?.value ?? '');
    if (!resource.value && !subscription.value) return message.warning('请先取得业务模块查询权限');
    current.value = item;
    tab.value = 'request';
    open.value = true;
    busy.value = true;
    try {
      const [opts, detail, actions] = await Promise.all([
        hooksApi.list(createOperation ? undefined : resource.value),
        item ? hooksApi.detail(item.id) : undefined,
        createOperation ? hooksApi.operations() : [],
      ]);
      if (request !== seq || !isCurrentSession(session)) return;
      if (!item) {
        const missing = (['name', 'category', 'address', 'mapping'] as const).filter((key) => !opts.add.includes(key) || !opts.view.includes(key));
        if (missing.length) {
          clear();
          return message.warning('缺少查看或新增权限：' + missing.map((key) => labels[key]).join('、'));
        }
      }
      if (createOperation) {
        catalog.value = actions.filter((op) => op.bind);
        if (!catalog.value.length) {
          clear();
          return message.warning('没有可订阅的业务动作，请核对业务操作权限');
        }
        if (!operation.value) resource.value = '';
      }
      applyDetail(opts, detail);
    } catch {
      if (request === seq) clear();
    } finally {
      if (request === seq || !open.value) busy.value = false;
    }
  }
  function applyDetail(opts: Options, detail?: Hook) {
    options.value = opts;
    current.value = detail;
    address.value = '';
    category.value = detail?.category ?? '';
    name.value = detail?.name ?? '';
    headers.value = detail?.headers?.map((key) => ({ key, value: '' })) ?? [];
    mapping.value = subscription.value ? [] : detail?.mapping ?? template(opts.sources);
    allowOpen.value = detail?.allowOpen === true;
    sourceAppId.value = detail?.sourceAppId ?? '';
    baseline.value = JSON.parse(JSON.stringify(draft));
  }
  async function save() {
    if (busy.value || !open.value || !user.hasPermission('system:webhook:query') || !hasWritableField.value || (current.value && unchanged.value))
      return;
    if (subscription.value && !operation.value?.bind) return message.warning('请先选择有绑定权限的业务动作');
    if (localChange.value && !current.value && !hasRecipient(operation.value, sourceAppId.value)) {
      return message.warning('请选择已获本模块详情授权的来源应用');
    }
    if (!current.value && !['name', 'category', 'address', 'mapping'].every(can)) return message.warning('缺少必需字段的查看或新增权限');
    if ((can('name') && !name.value.trim()) || (can('category') && !category.value.trim()) || (!current.value && !address.value.trim())) {
      tab.value = 'request';
      return message.warning('请填写名称、分类和接收地址');
    }
    if (address.value.trim() && current.value && headers.value.some((header) => !header.value.trim())) {
      tab.value = 'request';
      return message.warning('更换地址后请重新填写或移除全部请求头');
    }
    const hasRecords = mapping.value.some((n) => n.kind === 'ARRAY' && n.path === 'records');
    if (
      can('mapping') &&
      hasRecords &&
      mapping.value.some((n) => ['RAW', 'DISPLAY', 'URL', 'BASE64', 'OBJECT'].includes(n.kind) || (n.kind === 'ARRAY' && n.path !== 'records'))
    ) {
      tab.value = 'mapping';
      return message.warning('使用所选主记录数组时，请把业务字段放进数组内');
    }
    const session = captureSession(),
      turn = seq;
    busy.value = true;
    try {
      const restore = panel.value?.captureScroll?.();
      const previous = current.value;
      const id = await hooksApi.save(previous?.id, payload.value);
      if (turn !== seq || !isCurrentSession(session)) return false;
      // 请求地址和新填入的凭据只用于本次提交，不可保留在回读基线中。
      address.value = '';
      headers.value = [];
      message.success('Webhook 配置已保存');
      try {
        if (!id || !user.hasPermission('system:webhook:query')) throw new Error();
        const [opts, detail] = await Promise.all([hooksApi.list(resource.value), hooksApi.detail(id)]);
        if (turn !== seq || !isCurrentSession(session)) return false;
        if (!user.hasPermission('system:webhook:query') || detail.id !== id || detail.resource !== resource.value ||
            detail.version == null || (previous && detail.version <= previous.version)) throw new Error();
        applyDetail(opts, detail);
      } catch {
        if (turn !== seq || !isCurrentSession(session)) return false;
        options.value = undefined;
        current.value = undefined;
        name.value = category.value = sourceAppId.value = '';
        mapping.value = [];
        baseline.value = undefined;
        recheck.value = '配置已保存，无法读取最新内容。请关闭后重新打开核对。';
      }
      await nextTick();
      if (turn !== seq || !isCurrentSession(session)) return false;
      panel.value?.resetChanges?.();
      if (id) emit('saved', id);
      await restore?.();
      return !recheck.value;
    } catch (error) {
      if (turn !== seq || !isCurrentSession(session)) return false;
      const { code } = readSaveFailure(error);
      address.value = '';
      headers.value = headers.value.map(({ key }) => ({ key, value: '' }));
      if (code == null || [30004, 30038, 409].includes(code)) recheck.value = '保存结果或版本待核对，请关闭后重新打开配置。';
      message.warning(recheck.value || '请核对配置和授权，重新填写接收地址和请求头');
      return false;
    } finally {
      if (turn === seq) busy.value = false;
    }
  }
  defineExpose({ show, open, subscribe, requestClose });
</script>
<style scoped>
  .hook-form {
    container-type: inline-size;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .hook-form :deep(.ant-form-item-explain),
  .denied {
    color: var(--record-danger);
  }
  .operation code {
    display: block;
    color: var(--di-secondary);
  }
  .binding-note {
    margin-top: 4px;
    color: var(--di-secondary);
    line-height: 1.5;
  }
  .operation-picker,
  .metadata.subscription {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
    gap: 12px;
  }
  .metadata,
  .composer,
  .header,
  .fixed {
    display: grid;
    gap: 12px;
    align-items: start;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.4fr);
  }
  .composer {
    grid-template-columns: minmax(0, 1.75fr) minmax(290px, 1fr);
    gap: 22px;
  }
  .header {
    grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
    margin-top: 10px;
  }
  .fixed {
    grid-template-columns: 160px auto;
    padding: 10px 0;
    border-bottom: 1px solid var(--di-border);
  }
  .sub {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 12px;
  }
  aside {
    min-width: 0;
    position: sticky;
    top: 0;
  }
  p {
    color: var(--di-subtle);
    line-height: 1.65;
    margin: 10px 0 16px;
  }
  @container (max-width:840px) {
    .composer {
      grid-template-columns: minmax(0, 1fr);
    }
    aside {
      position: static;
    }
  }
  @container (max-width:540px) {
    .operation-picker,
    .metadata.subscription,
    .fixed,
    .metadata,
    .header {
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
    }
  }
</style>
