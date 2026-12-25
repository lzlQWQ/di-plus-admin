<template>
  <span v-if="!embedded" ref="mountPoint" hidden />
  <div v-if="user.administratorFlag || (schema?.buttons?.length && id)" class="design-actions">
    <a-button
      v-if="schema?.buttons?.length && id"
      data-design-button="独立通知"
      :loading="busy"
      :disabled="disabled || designing"
      @click="notify(id)"
    >
      {{ schema.buttons[0] }}
    </a-button>
    <template v-if="user.administratorFlag">
      <template v-if="!embedded">
        <a-button v-if="!designing" type="dashed" :disabled="disabled" @click="designing = true"
          ><template #icon><EditOutlined /></template>编辑页面</a-button
        >
        <template v-else>
          <a-button @click="openEditor()"
            ><template #icon><FormOutlined /></template>字段与按钮</a-button
          >
          <a-button @click="designing = false">退出设计</a-button>
          <span class="tip">点按钮或字段配置，点 ＋ 插入</span>
        </template>
      </template>
      <a-drawer
        :open="open"
        title="编辑页面"
        :width="'min(600px, 100vw)'"
        :mask-closable="!saving"
        :closable="!saving"
        :keyboard="!saving"
        @close="close"
      >
        <a-spin :spinning="saving">
          <template v-if="draft">
            <a-alert show-icon message="发布后全公司共用此布局，数据按档案和字段权限显示。" type="info" />
            <a-tabs v-model:active-key="tab">
              <a-tab-pane v-if="picked" key="picked" :tab="picked.label">
                <div class="quick-detail">
                  <strong>{{ picked.label }}</strong>
                  <a-switch
                    v-if="canHide"
                    :checked="!hidden"
                    checked-children="全公司显示"
                    un-checked-children="全公司隐藏"
                    @change="toggleDisplay"
                  />
                  <small v-else>保存入口与必填项保持显示</small>
                </div>
                <CompanyRequired
                  v-if="picked.field && (pickedDynamic || systemRequired(resource, picked.field) || draft.requiredCandidates?.some(c => c.value === picked?.field))"
                  :dynamic="pickedDynamic"
                  :locked="systemRequired(resource, picked.field)"
                  :appearance="draft.page.appearance" :field="picked.field" :label="picked.label"
                />
                <a-button v-if="picked.field?.startsWith('ext_')" @click="tab = 'fields'">编辑字段与插入位置</a-button>
                <template v-if="quickActions.length">
                  <p>操作成功后通知一次。选择接收目标即可绑定。</p>
                  <a-alert v-if="!draft.targets.length" message="暂无接收目标，请先配置服务端 diplus.page-hooks。" type="warning" show-icon />
                  <div v-for="op in quickActions" :key="op.value" class="action-row">
                    <strong>{{ op.label }}</strong>
                    <a-select allow-clear :value="binding(op.value)?.target" placeholder="不发送通知" :options="targets" @change="bind(op, $event)" />
                  </div>
                  <a-input
                    v-if="picked.action === 'manual' && manual"
                    v-model:value.trim="manual.label"
                    placeholder="输入独立按钮名称"
                    :maxlength="24"
                  />
                </template>
                <p v-else-if="picked.button">此按钮仅在页面内操作，未单独保存。需要在保存后通知时，请配置底部的保存按钮。</p>
              </a-tab-pane>
              <a-tab-pane key="fields" tab="动态字段">
                <div class="design-bar">
                  <a-select
                    v-model:value="index"
                    show-search
                    option-filter-prop="label"
                    style="flex: 1; min-width: 0"
                    placeholder="选择字段"
                    :options="fieldOptions"
                  />
                  <a-button @click="add(anchors[0].value)"
                    ><template #icon><PlusOutlined /></template>新增字段</a-button
                  >
                </div>
                <a-form v-if="selected" layout="vertical" :model="selected" class="design-form">
                  <a-form-item label="字段名称" required>
                    <a-input v-model:value.trim="selected.name" placeholder="例如 IP" :maxlength="32" />
                  </a-form-item>
                  <a-form-item label="插入位置" required>
                    <a-select v-model:value="selected.anchor" show-search option-filter-prop="label" :options="anchors" />
                  </a-form-item>
                  <a-form-item label="类型" :extra="selected.code ? '已发布字段锁定类型和数据来源，旧值会一直保留。' : ''">
                    <a-radio-group
                      v-model:value="selected.kind" option-type="button" button-style="solid"
                      :disabled="!!selected.code"
                      :options="kindOptions"
                      @change="selected.dictionary = undefined"
                    />
                  </a-form-item>
                  <a-form-item v-if="isDictionary(selected)" label="数据字典" required>
                    <a-select
                      v-model:value="selected.dictionary"
                      :disabled="!!selected.code"
                      show-search
                      option-filter-prop="label"
                      placeholder="选择已启用的数据字典"
                      :options="dictOptions"
                    />
                  </a-form-item>
                  <div class="design-bar">
                    <a-checkbox v-model:checked="selected.inList">列表显示</a-checkbox>
                    <a-checkbox v-model:checked="selected.searchable">允许筛选</a-checkbox>
                    <a-checkbox v-model:checked="selected.required" :disabled="!!selected.code && draft.page.appearance.formHidden.includes(selected.code)"
                      @change="selected.serverValidate = true">必填</a-checkbox>
                    <a-checkbox :checked="!!selected.required && selected.serverValidate !== false" :disabled="!selected.required"
                      @change="selected.serverValidate = $event.target.checked">后端校验</a-checkbox>
                    <a-switch v-model:checked="selected.active" checked-children="已启用" un-checked-children="已停用" />
                  </div>
                  <p v-if="selected.required" class="tip">
                    {{ selected.serverValidate === false ? '仅页面要求填写，接口和导入不额外校验。' : '页面、接口和导入都校验。' }}无填写权限免填，历史空值可保留。
                  </p>
                  <div class="design-bar">
                    <a-button @click="move(-1)" :disabled="index === 0">上移</a-button>
                    <a-button @click="move(1)" :disabled="index >= draft.page.fields.length - 1">下移</a-button>
                    <a-button v-if="!selected.code" danger type="text" @click="remove">移除未发布字段</a-button>
                  </div>
                  <a-typography-text type="secondary"
                    >同一位置按字段顺序排列。新字段默认仅管理员可见。请在系统管理的角色或个人字段权限中搜索字段名称，分别勾选查看、新增填写和修改。</a-typography-text
                  >
                </a-form>
                <a-empty v-else description="暂无动态字段，点击「新增字段」开始配置" />
              </a-tab-pane>
              <a-tab-pane v-if="draft.requiredCandidates?.length" key="required" tab="主字段必填">
                <p>系统必填项不可取消。关闭后端校验后，网页仍要求填写。历史空值可以保留。</p>
                <a-input v-model:value="requiredSearch" allow-clear placeholder="查找主字段" />
                <div v-for="c in requiredOptions" :key="c.value" class="rule-row">
                  <span>{{ c.label }}</span>
                  <CompanyRequired :appearance="draft.page.appearance" :label="c.label" :field="c.value" :locked="systemRequired(resource, c.value)" />
                </div>
                <a-empty v-if="!requiredOptions.length" description="未找到匹配字段" />
              </a-tab-pane>
              <a-tab-pane v-if="original" key="actions" tab="按钮联动">
                <p>业务操作成功后通知一次。独立按钮放在详情底部，使用者还需「调用 Webhook」权限。</p>
                <a-alert
                  v-if="!draft.targets.length"
                  message="尚未设置接收目标，请在服务端配置 diplus.page-hooks 后再绑定。"
                  show-icon
                  type="warning"
                />
                <div v-for="op in actions" :key="op.value" class="action-row">
                  <strong>{{ op.label }}</strong>
                  <a-select
                    allow-clear
                    :value="binding(op.value)?.target"
                    placeholder="不发送通知"
                    :options="targets"
                    style="width: 100%"
                    @change="bind(op, $event)"
                  />
                  <a-input v-if="op.value === 'manual' && manual" v-model:value.trim="manual.label" placeholder="输入独立按钮名称" :maxlength="24" />
                </div>
              </a-tab-pane>
              <a-tab-pane v-if="original" key="history" tab="最近投递">
                <a-empty v-if="!draft.events.length" description="暂无通知记录" />
                <a-list :data-source="draft.events" size="small">
                  <template #renderItem="{ item }">
                    <a-list-item>
                      <div>
                        {{ actions.find((a) => a.value === item.actionCode)?.label }} → {{ item.targetKey }}<br /><small
                          >{{ item.created }} · {{ item.eventNo }}</small
                        >
                      </div>
                      <a-tag :color="item.result.startsWith('HTTP_2') ? 'green' : 'default'">{{ item.result }}</a-tag>
                    </a-list-item>
                  </template>
                </a-list>
              </a-tab-pane>
            </a-tabs>
          </template>
        </a-spin>
        <template #footer>
          <a-space>
            <a-button type="primary" :loading="saving" :disabled="!draft" @click="save">发布页面</a-button>
            <a-button :disabled="saving" @click="close">取消</a-button>
          </a-space>
        </template>
      </a-drawer>
    </template>
  </div>
</template>
<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { EditOutlined, FormOutlined, PlusOutlined } from '@ant-design/icons-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { useDesign, types, type Field, type Designer } from './page-design';
  import { useDetailPick, type DetailTarget } from './detail-pick';
  import CompanyRequired from './company-required.vue';
  import { isRequired, systemRequired, systemFields } from './required-fields';
  const props = defineProps<{ embedded?: boolean; id?: string; disabled: boolean; anchors: { label: string; value: string }[] }>();
  const { designing, anchor, resource, schema, busy, notify, configure, publish } = useDesign();
  const user = useUserStore();
  const original = ['productItem', 'materialItem', 'materialAccessory'].includes(resource);
  defineExpose({ openEditor });
  const open = ref(false);
  const index = ref(0);
  const saving = ref(false);
  const tab = ref('fields');
  const draft = ref<Designer>();
  const requiredSearch = ref('');
  const requiredOptions = computed(() => {
    const labels: Record<string, string> = {
      requestType: '申购类型', partyId: resource === 'productionOrder' ? '客户' : '供应商',
      orderDate: '开单日期', deliveryDate: '交货日期',
    };
    const fixed = systemFields(resource).map(value => ({
      value, label: labels[value] ?? props.anchors.find(a => a.value === value)?.label.replace(/ 后$/, '') ?? value,
    }));
    return [...fixed, ...(draft.value?.requiredCandidates ?? [])].filter(c =>
      c.label.toLowerCase().includes(requiredSearch.value.trim().toLowerCase()));
  });
  const selected = computed(() => draft.value?.page.fields[index.value]);
  const pickedDynamic = computed(() => draft.value?.page.fields.find(f => f.code === picked.value?.field && !!f.code));
  const fieldOptions = computed(
    () => draft.value?.page.fields.map((f, i) => ({ label: i + 1 + ' · ' + (f.name || '新字段') + (f.active ? '' : '（停用）'), value: i }))
  );
  const dictOptions = computed(() => draft.value?.dictionaries.map((d) => ({ value: d.code, label: d.label + ' · ' + d.code })));
  const kindOptions = Object.entries(types).map(([value, label]) => ({ label, value }));
  const targets = computed(() => draft.value?.targets.map((value) => ({ value, label: value })));
  const actions = Object.entries({
    manual: '独立通知按钮',
    create: '新建保存',
    update: '修改保存',
    delete: '删除',
    updateStatus: '启用 / 停用',
    updateCategory: '移动分类',
    ...(resource === 'productItem'
      ? {
          generateSkus: '生成规格',
          updateSkuStatus: '规格启停',
          updatePrices: '更新价格',
          updatePriceApproval: '审核 / 撤审价格',
          updateMappings: '套装规格对照',
          updatePictures: '批量导入图片',
        }
      : { updateReferences: '同步款号' }),
  }).map(([value, label]) => ({ value, label }));
  const picked = ref<DetailTarget>();
  const quickActions = computed(() =>
    actions.filter((op) => (picked.value?.label === '保存' ? ['create', 'update'].includes(op.value) : op.value === picked.value?.action))
  );
  const canHide = computed(() => {
    const key = picked.value?.field;
    if (!key) return picked.value?.label !== '保存';
    return !systemRequired(resource, key) && !isRequired(draft.value?.page.appearance, key)
      && !draft.value?.page.fields.some(f => f.code === key && f.required);
  });
  const hiddenKeys = computed(() => (picked.value?.field ? draft.value?.page.appearance.formHidden : draft.value?.page.appearance.buttons));
  const pickedKey = computed(() => picked.value?.field ?? picked.value?.button ?? '');
  const hidden = computed(() => hiddenKeys.value?.includes(pickedKey.value));
  function toggleDisplay() {
    const list = hiddenKeys.value;
    if (!list || !canHide.value) return;
    if (hidden.value) list.splice(list.indexOf(pickedKey.value), 1);
    else list.push(pickedKey.value);
  }
  const mountPoint = useDetailPick(
    designing,
    () => schema.value?.appearance,
    (item) => {
      if (open.value || props.embedded) return;
      if (item.field)
        item.label =
          schema.value?.fields.find((f) => f.field.code === item.field)?.field.name ??
          props.anchors.find((a) => a.value === item.field)?.label.replace(/ 后$/, '') ??
          item.label;
      void openEditor(undefined, item.field, undefined, item);
    }
  );
  const binding = (key: string) => draft.value?.page.actions.find((a) => a.trigger === key);
  const manual = computed(() => binding('manual'));
  const isDictionary = (field: Field) => ['SINGLE', 'MULTI'].includes(field.kind);
  function bind(op: { value: string; label: string }, target?: string) {
    if (!draft.value) return;
    const label = binding(op.value)?.label ?? op.label;
    const list = draft.value.page.actions.filter((a) => a.trigger !== op.value);
    if (target) list.push({ trigger: op.value, label, target });
    draft.value.page.actions = list;
  }
  function add(after: string) {
    if (!draft.value) return;
    index.value = draft.value.page.fields.push({ name: '', kind: 'TEXT', anchor: after, searchable: true, inList: true, active: true, required: false, serverValidate: true }) - 1;
  }
  function move(direction: number) {
    const list = draft.value!.page.fields;
    const next = index.value + direction;
    list.splice(next, 0, ...list.splice(index.value, 1));
    index.value = next;
  }
  function remove() {
    draft.value?.page.fields.splice(index.value, 1);
    index.value = Math.max(0, index.value - 1);
  }
  let baseline = '';
  let seq = 0;
  watch(anchor, (value) => {
    if (value) {
      anchor.value = '';
      void openEditor(value);
    }
  });
  watch(designing, (value) => {
    if (!value) {
      seq++;
      open.value = false;
      draft.value = undefined;
    }
  });
  async function openEditor(after?: string, code?: string, action?: string, target?: DetailTarget) {
    if (!user.administratorFlag || saving.value || props.disabled) return;
    const session = captureSession();
    const request = ++seq;
    picked.value = target;
    requiredSearch.value = '';
    tab.value = target ? 'picked' : 'fields';
    open.value = true;
    saving.value = true;
    draft.value = undefined;
    index.value = 0;
    try {
      const result = await configure();
      if (request !== seq || !isCurrentSession(session)) return;
      draft.value = result.data;
      baseline = JSON.stringify(result.data.page);
      if (after) add(after);
      if (code)
        index.value = Math.max(
          0,
          result.data.page.fields.findIndex((f) => f.code === code)
        );
      if (action && original) {
        tab.value = 'actions';
        actions.sort((a, b) => Number(b.value === action) - Number(a.value === action));
      }
    } catch {
      open.value = false;
    } finally {
      saving.value = false;
    }
  }
  function close() {
    if (saving.value) return;
    if (draft.value && baseline !== JSON.stringify(draft.value.page)) {
      const confirmation = Modal.confirm({
        title: '放弃未发布的页面修改？',
        okText: '放弃',
        cancelText: '继续编辑',
        onOk: () => {
          confirmation.destroy();
          open.value = false;
        },
      });
    } else open.value = false;
  }
  async function save() {
    if (!draft.value || saving.value || props.disabled) return;
    const page = draft.value.page;
    const invalid = page.fields.findIndex((f) => !f.name.trim() || (isDictionary(f) && !f.dictionary));
    if (invalid >= 0) {
      tab.value = 'fields';
      index.value = invalid;
      message.warning('请填写字段名称和对应字典');
      return;
    }
    if (manual.value && !manual.value.label) {
      tab.value = 'actions';
      message.warning('请填写按钮名称');
      return;
    }
    saving.value = true;
    try {
      await publish(page);
      open.value = false;
    } finally {
      saving.value = false;
    }
  }
</script>
<style scoped>
  .rule-row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    padding-block: 10px;
    border-bottom: 1px solid var(--di-line);
  }
  .quick-detail {
    display: flex;
    gap: 16px;
    align-items: center;
    margin: 16px 0;
  }
  :global(.design-concealed) {
    display: none !important;
  }
  :global(.design-muted) {
    opacity: 0.55;
  }
  :global(.picking-detail [data-design-button]),
  :global(.picking-detail [data-design-field] .ant-form-item-label) {
    outline: 1px dashed var(--di-purple);
    outline-offset: 1px;
    cursor: pointer;
  }
  :global(.picking-detail [data-design-field] :is(input, textarea, .ant-select, .ant-input-number)),
  :global(.picking-detail [data-design-button]:disabled) {
    pointer-events: none !important;
  }
  .design-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }
  .design-actions > .ant-btn {
    margin: 0;
  }

  .design-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-bottom: 16px;
  }
  .design-form {
    padding: 14px 0;
    border-top: 1px solid var(--ant-color-border-secondary, #8883);
  }
  .action-row {
    display: grid;
    grid-template-columns: minmax(94px, 1fr) minmax(0, 2fr);
    align-items: center;
    gap: 8px;
    padding: 12px 0;
    border-bottom: 1px solid #8883;
  }
  .action-row input {
    grid-column: 2;
  }
  .tip,
  small {
    font-size: 12px;
    opacity: 0.8;
  }
  @media (max-width: 850px) {
    .tip {
      display: none;
    }
  }
</style>
