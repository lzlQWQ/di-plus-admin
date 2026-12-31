<template>
  <a-tooltip v-for="button in buttons" :key="button.key" :title="button.reason || undefined" :trigger="['hover', 'focus', 'click']">
    <span class="state-button" :tabindex="button.reason ? 0 : undefined" :aria-label="button.reason ? button.label + '，' + button.reason : undefined">
      <a-button :data-design-button="changeState ? button.label : undefined" :disabled="!!button.reason" @click="begin(button.key)">
        {{ button.label }}
      </a-button>
    </span>
  </a-tooltip>
  <a-modal v-if="action" open :title="confirmation" :mask-closable="false" :closable="!busy" :keyboard="!busy" @cancel="cancel">
    <a-alert v-if="notice" type="warning" :message="notice" show-icon />
    <p v-else-if="action !== 'formalize'">{{ commands[action].hint }}</p>
    <p v-if="!warning">本次操作 {{ selected.length }} 款{{ selected.length > 1 ? '，任一款不符合条件时整批取消' : '' }}。</p>
    <ul v-if="!warning && names.length" class="state-targets">
      <li v-for="item in names" :key="item.id">{{ item.label }}</li>
    </ul>
    <div v-if="action === 'formalize' && !notice" class="formal-options">
      <p v-if="checking" role="status">正在核对原款号和规格…</p>
      <template v-else>
        <div v-if="rights.number && !rights.lock" class="formal-code">
          <strong>转正后的款号</strong>
          <a-radio-group v-model:value="draft.mode" aria-label="转正后的款号" :disabled="busy">
            <a-radio-button value="keep">沿用原款号</a-radio-button>
            <a-radio-button value="auto">系统生成新款号</a-radio-button>
            <a-radio-button v-if="selected.length === 1" value="manual">手填新款号</a-radio-button>
          </a-radio-group>
          <a-input v-if="draft.mode === 'manual'" v-model:value="draft.code" placeholder="填写正式款号" aria-label="正式款号"
            :maxlength="64" :status="numberError ? 'error' : undefined" :disabled="busy" allow-clear />
          <div v-if="numberError" role="alert" class="state-error">{{ numberError }}</div>
          <p v-if="draft.mode === 'auto'">正式款号由系统在提交时分配{{ selected.length > 1 ? '，每款单独编号' : '' }}。</p>
          <p v-if="changingCode">已有设计号将保留，空白设计号用原款号补入。已有规格或业务引用的款号无法改号。</p>
          <p v-else-if="draft.mode === 'manual' && draft.code.trim()">与原款号相同，将沿用原款号。</p>
        </div>
        <p v-else>{{ rights.lock || commands.formalize.hint }}</p>
        <template v-if="rights.generate">
          <a-checkbox v-model:checked="draft.generate" :disabled="busy" aria-label="同时补齐货品规格">同时补齐货品规格</a-checkbox>
          <p v-if="draft.generate">按启用的款色、款码和适用品牌补齐缺少的组合。已有条码保留，新增规格默认停用。</p>
          <div v-if="draft.generate && issues.length" role="alert" class="state-issues">
            <div v-for="issue in issues.slice(0, 4)" :key="issue.row.id + issue.field">
              <span>{{ issue.row.code }} · {{ issue.message }}</span>
              <a-button type="link" size="small" :disabled="busy" @click="resolve(issue)">前往{{ issue.field === 'brands' ? '关联品牌' : '款色与款码' }}</a-button>
            </div>
            <p v-if="issues.length > 4">另有 {{ issues.length - 4 }} 项待补充。</p>
            <a-button size="small" :disabled="busy" @click="draft.generate = false">取消补规格，仅转正式款</a-button>
          </div>
          <p v-else-if="draft.generate && selected.length > 1">提交时逐款复核，缺少启用的款色、款码或适用品牌时整批取消。</p>
          <p v-else-if="!draft.generate">本次只转正，可在「货品规格」中另行生成。</p>
        </template>
        <p v-else>本次不生成规格，转正后可由有权人员在「货品规格」中另行生成。</p>
        <div v-if="failure" class="state-error" role="alert">{{ failure }}</div>
      </template>
    </div>
    <template #footer>
      <div style="text-align: left">
        <a-space>
          <a-button :disabled="busy" @click="cancel">{{ warning ? '关闭' : '取消' }}</a-button>
          <a-button type="primary" :loading="busy" :disabled="busy || !!notice || incomplete" @click="submit">{{ confirmation }}</a-button>
        </a-space>
      </div>
    </template>
  </a-modal>
</template>
<script lang="ts">
  import { canReadItem, itemStageAccess, type Item } from '/@/api/business/product/item/item-model';
  import { useUserStore } from '/@/store/modules/system/user';

  export interface ItemStateCheck {
    before: Item;
    verify: (row: Item) => boolean;
    nextDesignFlag?: boolean;
  }
  const commands = {
    batchApprove: { label: '款号审核', field: 'approvedFlag', value: true, hint: '审核后锁定普通修改。修改前请先反审核，或按授权强制修改。' },
    batchRevoke: { label: '款号反审核', field: 'approvedFlag', value: false, hint: '撤销款号主档审核，款图、技术附件和套装组成的审核状态不变。' },
    design: { label: '转设计款', field: 'designFlag', value: true, hint: '保留款号、已有规格和条码。存在套装组成、工序分类、工艺路线或下游业务引用时不能转回设计款。' },
    formalize: { label: '转正式款', field: 'designFlag', value: false, hint: '沿用原款号，保留原设计号和关联资料。' },
    allowOrder: { label: '允许下单', field: 'orderAllowedFlag', value: true, hint: '允许所选款号下单。普通修改前须先取消下单。本次操作不会创建订单。' },
    cancelOrder: { label: '取消下单', field: 'orderAllowedFlag', value: false, hint: '取消所选款号的下单许可，已有订单不受影响。' },
  } as const;
  type Action = keyof typeof commands;
  const actions = Object.keys(commands) as Action[];
  function allowed(user: ReturnType<typeof useUserStore>, key: Action) {
    if (!canReadItem(user) || !user.hasPermission('product:item:' + key)) return false;
    const field = commands[key].field;
    if (!user.canViewField('productItem', field)) return false;
    if (field !== 'designFlag') return true;
    const { formal, design } = itemStageAccess(user);
    return formal && design && user.canViewField('productItem', 'approvedFlag');
  }
  export function itemStateVisible(user: ReturnType<typeof useUserStore>) {
    return actions.some((key) => allowed(user, key));
  }
</script>
<script setup lang="ts">
  import { computed, onBeforeUnmount, reactive, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { flowInput, type FormalizationInput, type ItemStage } from '/@/api/business/product/item/item-model';
  import {
    formalizationInput, formalizationRights, generationPreference, keptOriginal, numberProblem, prerequisites, verifiedFormalization,
    type FormalizeOptions, type Requirement,
  } from './formalization';
  import { errorReporter } from '/@/lib/error-reporter';
  import { captureSession, isCurrentSession, isStaleSessionError, readSaveFailure } from '/@/lib/session-response';
  import type { Id } from '/@/types/id';

  const props = defineProps<{
    targets: Item[];
    stage?: ItemStage;
    blocked?: string;
    refreshTargets?: (batch: Item[], current: () => boolean, nextDesignFlag?: boolean) => Promise<Map<Id, Item> | undefined>;
    changeState?: (write: (row: Item) => Promise<unknown>, success: string, check: ItemStateCheck) => Promise<boolean | undefined>;
  }>();
  const emit = defineEmits<{ resolve: [issue: Requirement] }>();
  const user = useUserStore();
  const view = (field: string) => user.canViewField('productItem', field);
  const permitted = (key: Action) => allowed(user, key);
  // 详情只认已读主档，列表按入口显示方向。全部入口保留两个方向及混选原因。
  function available(key: Action) {
    if (!permitted(key)) return false;
    if (key !== 'design' && key !== 'formalize') return true;
    if (props.changeState) {
      const flag = props.targets[0]?.designFlag;
      return typeof flag === 'boolean' && flag === (key === 'formalize');
    }
    return props.stage === 'all' || props.stage === (key === 'design' ? 'formal' : 'design');
  }
  const action = ref<Action>();
  const confirmation = computed(() => action.value ? '确认' + commands[action.value].label : '');
  const selected = shallowRef<Item[]>([]);
  const busy = ref(false);
  const warning = ref('');
  // 结果未明时即使关闭确认框也不能重发。重新查询后列表会换成新对象。
  const unchecked = new WeakSet<Item>();
  let session = captureSession();
  const names = computed(() => selected.value.map((item) => ({
    id: item.id, label: [view('code') && item.code, view('name') && item.name].filter(Boolean).join(' · '),
  })).filter((item) => item.label));

  function reason(key: Action) {
    const rows = props.targets;
    if (props.blocked) return props.blocked;
    if (!rows.length) return '请先选择款号';
    if (rows.some(row => !canReadItem(user, row))) return '款号范围已变化，请重新查询';
    if (rows.length > 500) return '一次最多选择 500 款';
    if (rows.some((row) => unchecked.has(row))) return '上次操作尚未核对，请先重新查询';
    if (new Set(rows.map((row) => row.id)).size !== rows.length ||
        rows.some((row) => typeof row.id !== 'string' || !row.id.trim() || !Number.isSafeInteger(row.version) || row.version < 0)) return '款号或版本异常，请重新查询';
    if (rows.some((row) => row.ownerSetId)) return '套装内建款不能单独流转';
    if (view('disabledFlag') && rows.some((row) => row.disabledFlag)) return '包含停用款号，请先启用';
    if (view('quoteSubmittedFlag') && rows.some((row) => row.quoteSubmittedFlag)) return '报价送审中，请先撤回送审';
    if (key === 'allowOrder' || key === 'cancelOrder') {
      if (rows.some((row) => typeof row.orderAllowedFlag !== 'boolean')) return '未取得允许下单状态，请重新查询';
      if (key === 'allowOrder') return rows.some((row) => row.orderAllowedFlag) ? '已允许下单的款号不能重复允许' : '';
      return rows.some((row) => !row.orderAllowedFlag) ? '只能取消已允许下单的款号' : '';
    }
    if (rows.some((row) => typeof row.approvedFlag !== 'boolean')) return '未取得款号审核状态，请重新查询';
    if (key === 'batchApprove') return rows.some((row) => row.approvedFlag) ? '只能审核未审核的款号' : '';
    if (key === 'batchRevoke') return rows.some((row) => !row.approvedFlag) ? '只能对已审核款号反审核' : '';
    if (rows.some((row) => row.approvedFlag)) return '已审核款号须先反审核';
    if (rows.some((row) => typeof row.designFlag !== 'boolean')) return '未取得款号阶段，请重新查询';
    if (key === 'formalize') return rows.some((row) => !row.designFlag) ? '仅设计款可转正式款' : '';
    if (rows.some((row) => row.designFlag)) return '仅正式款可转设计款';
    if (view('parts') && rows.some((row) => row.parts?.length)) return '已有套装组成，不能转设计款';
    return '';
  }
  const buttons = computed(() => actions.filter(available)
    .map((key) => ({ key, label: commands[key].label, reason: busy.value ? '正在处理' : reason(key) })));
  const notice = computed(() => {
    if (busy.value || !action.value) return '';
    if (warning.value) return warning.value;
    if (selected.value.length !== props.targets.length || selected.value.some((row, i) =>
      props.targets[i].id !== row.id || props.targets[i].version !== row.version)) return '所选款号或版本已变化，请取消后重新选择';
    return reason(action.value);
  });
  const checking = ref(false);
  const preview = shallowRef<Item>();
  const failure = ref('');
  const draft = reactive<FormalizeOptions>({ mode: 'keep', code: '', generate: false });
  const subjects = computed(() => preview.value ? [preview.value] : props.targets);
  const rights = computed(() => formalizationRights(subjects.value, user));
  const issues = computed(() => rights.value.generate && draft.generate ? prerequisites(subjects.value) : []);
  const changingCode = computed(() => draft.mode === 'auto' ||
    (draft.mode === 'manual' && draft.code.trim() && draft.code.trim() !== selected.value[0]?.code));
  const numberError = computed(() => numberProblem(subjects.value, draft, rights.value));
  const incomplete = computed(() => action.value === 'formalize' &&
    (checking.value || !!numberError.value || (draft.generate && (!rights.value.generate || !!issues.value.length))));
  watch(draft, () => { failure.value = ''; });
  function resolve(issue: Requirement) {
    if (busy.value || action.value !== 'formalize' || notice.value || checking.value || !isCurrentSession(session) ||
        !issues.value.includes(issue) || !view(issue.field)) return;
    cancel();
    emit('resolve', issue);
  }
  // 单选只补读这一款。批量转正由服务端按所有锁定版本一次核对，避免逐款请求。
  async function prepareFormalization() {
    const source = props.targets[0];
    const snapshot = session;
    const choice = selected.value;
    const current = () => action.value === 'formalize' && session === snapshot && selected.value === choice &&
      isCurrentSession(snapshot) && permitted('formalize');
    if (!props.changeState && choice.length === 1 && (rights.value.number || rights.value.generate)) {
      checking.value = true;
      try {
        const { data } = await itemApi.detail(source.id);
        if (!current()) return;
        if (!data || !canReadItem(user, data) || data.id !== source.id || data.version !== source.version || data.ownerSetId ||
            data.designFlag !== true || data.approvedFlag !== false || (view('code') && data.code !== source.code)) {
          warning.value = '款号资料已变化，请关闭后重新查询。';
          return;
        }
        preview.value = data;
      } catch (error) {
        if (!current() || isStaleSessionError(error)) return;
        warning.value = '未能核对款号和规格，请关闭后重新查询。';
        errorReporter.captureError(error);
        return;
      } finally {
        if (current()) checking.value = false;
      }
    }
    if (current()) draft.generate = rights.value.generate && generationPreference(user);
  }
  function begin(key: Action) {
    if (action.value || busy.value || !available(key) || reason(key)) return;
    session = captureSession();
    selected.value = props.targets.map((row) => ({
      id: row.id, version: row.version, code: view('code') ? row.code : undefined, name: view('name') ? row.name : undefined,
    }));
    action.value = key;
    if (key === 'formalize') void prepareFormalization();
  }
  function cancel() {
    if (busy.value) return;
    action.value = undefined;
    selected.value = [];
    warning.value = '';
    failure.value = '';
    checking.value = false;
    preview.value = undefined;
    Object.assign(draft, { mode: 'keep', code: '', generate: false });
  }
  function invalidate() {
    busy.value = false;
    cancel();
  }
  watch([() => user.permissionVersion, () => user.sessionGeneration, () => user.fieldPermissionMap, () => JSON.stringify(itemStageAccess(user)),
    () => !action.value || permitted(action.value)], invalidate, { flush: 'sync' });
  onBeforeUnmount(invalidate);

  async function submit() {
    const key = action.value;
    if (!key || busy.value || !available(key) || notice.value || incomplete.value || !isCurrentSession(session)) return;
    const snapshot = session;
    const current = () => action.value === key && session === snapshot && isCurrentSession(snapshot) && permitted(key);
    const batch = selected.value;
    const targets = props.targets;
    const { label, field, value } = commands[key];
    const nextDesignFlag = field === 'designFlag' ? value : undefined;
    const sources = new Map(subjects.value.map(row => [row.id, row]));
    const options: FormalizationInput | undefined = key === 'formalize' ? formalizationInput(subjects.value, draft, user) : undefined;
    const remember = !!options && rights.value.generate;
    const matches = (row: Item | undefined, previous: Item) => {
      if (!row || !canReadItem(user, row) || row.id !== previous.id || row.ownerSetId ||
          !Number.isSafeInteger(row.version) || row.version <= previous.version || row[field] !== value) return false;
      if (field === 'orderAllowedFlag' && view('orderAllowedTime')) return !!row.orderAllowedTime?.trim() === value;
      if (field !== 'designFlag') return true;
      const before = sources.get(row.id);
      if (!before || row.version !== previous.version + 1) return false;
      if (options) return verifiedFormalization(before, row, options, user, !!props.changeState || batch.length === 1);
      return keptOriginal(before, row, user, !!props.changeState) &&
        (!view('formalTime') || !before.formalTime || before.formalTime === row.formalTime);
    };
    async function write(rows: Item[]) {
      if (!options) return itemApi[key!](flowInput(rows));
      failure.value = '';
      try {
        return await itemApi.formalize(options);
      } catch (error) {
        const { code, msg } = readSaveFailure(error);
        if (current() && code && ![30004, 30005, 30038].includes(code) && msg) failure.value = msg;
        throw error;
      }
    }
    let saved = false;
    let done = false;
    busy.value = true;
    try {
      if (props.changeState) {
        // 详情沿用原地回填，普通业务失败返回 undefined，保留确认窗口供核对。
        const result = await props.changeState((row) => write([row]), label + '成功', {
          before: batch[0], verify: (row) => matches(row, batch[0]), nextDesignFlag,
        });
        if (result === true && current() && remember) generationPreference(user, !!options?.generateSkus);
        done = result !== undefined;
        return;
      }
      if (!props.refreshTargets) return;
      await write(batch);
      if (!current()) return;
      saved = true;
      const latest = await props.refreshTargets(batch, current, nextDesignFlag);
      if (!current()) return;
      const needSkus = options && (options.generateSkus || sources.get(batch[0].id)?.skus?.length);
      if (latest && batch.length === 1 && needSkus && !latest.get(batch[0].id)?.skus?.length) {
        const { data } = await itemApi.detail(batch[0].id);
        if (!current()) return;
        latest.set(batch[0].id, data);
      }
      if (!batch.every((row) => matches(latest?.get(row.id), row))) {
        warning.value = label + '已提交，未能核对全部款号的版本和状态。请关闭后重新查询，勿重复提交。';
        return;
      }
      done = true;
      if (remember) generationPreference(user, !!options?.generateSkus);
      const newCode = batch.length === 1 && (options?.itemCode || options?.autoGenerateItemCode) && view('code')
        ? latest?.get(batch[0].id)?.code : undefined;
      message.success(label + '成功' + (newCode ? '，正式款号为 ' + newCode : ''));
    } catch (error) {
      if (!current() || isStaleSessionError(error)) return;
      const { code } = readSaveFailure(error);
      if (saved) warning.value = label + '已提交，回读失败。请关闭后重新查询，勿重复提交。';
      else if (code === 30005) {
        selected.value = [];
        warning.value = '操作权限已变化，请关闭后重新查询。';
      } else if (!code || code === 30004 || code === 30038) {
        warning.value = '款号已变化或请求结果未知，请关闭后重新查询，勿重复提交。';
      }
      errorReporter.captureError(error);
    } finally {
      if (session === snapshot && action.value === key) {
        if (warning.value) {
          const ids = new Set(batch.map((row) => row.id));
          targets.forEach((row) => unchecked.add(row));
          for (const row of props.targets) if (ids.has(row.id)) unchecked.add(row);
        }
        busy.value = false;
        if (done || !current()) cancel();
      }
    }
  }
</script>
<style scoped>
  .state-button { display: inline-flex; flex-shrink: 0; max-width: 100%; }
  .state-button:has(> button:is(.company-hidden, .design-concealed)) { display: none; }
  .state-button[tabindex] { cursor: not-allowed; }
  .state-button[tabindex] > button { pointer-events: none; }
  .state-targets { overflow: auto; max-height: 22vh; padding-inline-start: 1.5em; overflow-wrap: anywhere; }
  .formal-options { max-height: 48vh; overflow: auto; overflow-wrap: anywhere; }
  .formal-options p { color: var(--ant-color-text-secondary, #616872); margin: 6px 0; }
  .formal-code { margin-bottom: 12px; }
  .formal-code > strong { display: block; margin-bottom: 6px; }
  .formal-code :deep(.ant-radio-group) { display: flex; flex-wrap: wrap; row-gap: 5px; margin-bottom: 5px; }
  .formal-code :deep(.ant-radio-button-wrapper) { padding-inline: 10px; }
  .state-issues { border-left: 3px solid #d99016; padding: 5px 10px; }
  .state-issues > div { display: flex; justify-content: space-between; flex-wrap: wrap; align-items: center; }
  .state-issues > button { margin-top: 6px; }
  .state-error { color: var(--ant-color-error, #c23838); margin-top: 8px; }
  @media (max-width: 520px) {
    .formal-code :deep(.ant-radio-button-wrapper) { font-size: 13px; padding-inline: 5px; }
  }
  @container (max-width: 520px) {
    .state-button > button { padding-inline: 8px; }
  }
  @media (max-width: 520px) {
    .state-button > button { padding-inline: 8px; }
  }
</style>
