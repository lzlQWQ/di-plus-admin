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
    <p v-else>{{ commands[action].hint }}</p>
    <p v-if="!warning">本次操作 {{ selected.length }} 款{{ selected.length > 1 ? '，任一款不符合条件时整批取消' : '' }}。</p>
    <ul v-if="!warning && names.length" class="state-targets">
      <li v-for="item in names" :key="item.id">{{ item.label }}</li>
    </ul>
    <template #footer>
      <div style="text-align: left">
        <a-space>
          <a-button :disabled="busy" @click="cancel">{{ warning ? '关闭' : '取消' }}</a-button>
          <a-button type="primary" :loading="busy" :disabled="busy || !!notice" @click="submit">{{ confirmation }}</a-button>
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
    design: { label: '转设计款', field: 'designFlag', value: true, hint: '保留原款号编码。已有规格、套装组成、工序分类、工艺路线或下游业务引用时不能转回设计款。' },
    formalize: { label: '转正式款', field: 'designFlag', value: false, hint: '保留原款号编码和关联资料。如需货品规格，请转正后另行生成。' },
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
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { itemApi } from '/@/api/business/product/item/item-api';
  import { flowInput, type ItemStage } from '/@/api/business/product/item/item-model';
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
    if (view('skus') && rows.some((row) => row.skus?.length)) return '已有货品规格，不能转设计款';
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
  function begin(key: Action) {
    if (action.value || busy.value || !available(key) || reason(key)) return;
    session = captureSession();
    selected.value = props.targets.map((row) => ({
      id: row.id, version: row.version, code: view('code') ? row.code : undefined, name: view('name') ? row.name : undefined,
    }));
    action.value = key;
  }
  function cancel() {
    if (busy.value) return;
    action.value = undefined;
    selected.value = [];
    warning.value = '';
  }
  function invalidate() {
    busy.value = false;
    cancel();
  }
  watch([() => user.permissionVersion, () => user.sessionGeneration, () => JSON.stringify(itemStageAccess(user)),
    () => !action.value || permitted(action.value)], invalidate, { flush: 'sync' });
  onBeforeUnmount(invalidate);

  async function submit() {
    const key = action.value;
    if (!key || busy.value || !available(key) || notice.value || !isCurrentSession(session)) return;
    const snapshot = session;
    const current = () => action.value === key && session === snapshot && isCurrentSession(snapshot) && permitted(key);
    const batch = selected.value;
    const targets = props.targets;
    const { label, field, value } = commands[key];
    const nextDesignFlag = field === 'designFlag' ? value : undefined;
    const matches = (row: Item | undefined, previous: Item) => !!row && canReadItem(user, row) && row.id === previous.id && !row.ownerSetId &&
      Number.isSafeInteger(row.version) && row.version > previous.version && row[field] === value &&
      (field !== 'orderAllowedFlag' || !view('orderAllowedTime') || !!row.orderAllowedTime?.trim() === value);
    let saved = false;
    let done = false;
    busy.value = true;
    try {
      if (props.changeState) {
        // 详情沿用原地回填，普通业务失败返回 undefined，保留确认窗口供核对。
        const result = await props.changeState((row) => itemApi[key](flowInput([row])), label + '成功', {
          before: batch[0], verify: (row) => matches(row, batch[0]), nextDesignFlag,
        });
        done = result !== undefined;
        return;
      }
      if (!props.refreshTargets) return;
      await itemApi[key](flowInput(batch));
      if (!current()) return;
      saved = true;
      const latest = await props.refreshTargets(batch, current, nextDesignFlag);
      if (!current()) return;
      if (!batch.every((row) => matches(latest?.get(row.id), row))) {
        warning.value = label + '已提交，未能核对全部款号的版本和状态。请关闭后重新查询，勿重复提交。';
        return;
      }
      done = true;
      message.success(label + '成功');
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
  .state-targets { overflow: auto; max-height: 35vh; padding-inline-start: 1.5em; overflow-wrap: anywhere; }
  @container (max-width: 520px) {
    .state-button > button { padding-inline: 8px; }
  }
  @media (max-width: 520px) {
    .state-button > button { padding-inline: 8px; }
  }
</style>
