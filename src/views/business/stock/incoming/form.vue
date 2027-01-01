<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :busy="busy"
    :dirty="dirty"
    :title="title"
    :initial-dock-width="820"
    :navigation="!saveIssue && original.id ? navigation : undefined"
    :draft="tracked"
    :change-labels="labels"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="close"
  >
    <a-alert v-if="saveIssue" type="warning" show-icon :message="saveIssue" />
    <RecordSection v-else title="来料信息">
      <a-alert v-if="source" type="info" show-icon :message="sourceMessage" />
      <a-alert
        v-else-if="direct"
        type="info"
        show-icon
        message="直接收货不占用做板计划。已有做板单请从「待收」选单收货。"
      />
      <template v-if="source && open && can('query')">
        <ReferenceValues
          v-if="source.number && view('number') && view('sourceId') && view('sourceNumber') && extra.design.shown('sourceId')"
          source="stockIncoming"
          label="来源单"
          :id="source.id"
          enabled
        />
        <ReferenceValues
          v-if="source.customerName && view('customerName') && view('customerId') && extra.design.shown('customerId')"
          source="customer"
          label="客户"
          :id="source.customerId"
          enabled
        />
      </template>
      <a-form :model="draft" layout="vertical" class="incoming-grid">
        <a-form-item v-for="key in shown" :key="key" :label="labels[key]" :required="required.includes(key)" :data-change-field="key">
          <CommonSelect
            v-if="key === 'customerId'"
            v-model:value="draft.customerId"
            type="customer"
            :historical-label="draft.customerName"
            :disabled="busy"
          />
          <CommonSelect
            v-else-if="key === 'warehouseId'"
            v-model:value="draft.warehouseId"
            type="stockIncomingWarehouse"
            :historical-label="draft.warehouseName"
            :disabled="busy"
          />
          <CommonSelect
            v-else-if="key === 'incomingProcessIds'"
            v-model:value="draft.incomingProcessIds"
            type="processIncoming"
            multiple
            remote-search
            :historical-labels="original.incomingProcessLabels"
            :disabled="busy"
          />
          <CommonSelect
            v-else-if="key === 'processId'"
            v-model:value="draft.processId"
            type="processOutsource"
            :historical-label="draft.processName"
            :disabled="busy"
          />
          <a-date-picker v-else-if="key === 'date'" v-model:value="draft.date" value-format="YYYY-MM-DD" :disabled="busy" style="width: 100%" />
          <DecimalNumber v-else-if="key === 'price' || key === 'quantity'" v-model:value="draft[key]" :disabled="busy" :controls="false" />
          <a-textarea
            v-else-if="key === 'remark' || key === 'processRemark'"
            v-model:value="draft[key]"
            :maxlength="500"
            :disabled="busy"
            auto-size
          />
          <a-input v-else v-model:value.trim="draft[key]" :disabled="busy" :maxlength="lengths[key] ?? 80" allow-clear />
        </a-form-item>
      </a-form>
      <a-descriptions v-if="summary.length" size="small" :column="{ xs: 1, sm: 2, md: 3 }" bordered>
        <a-descriptions-item v-for="entry in summary" :key="entry.field" :label="labels[entry.field]">{{ entry.value }}</a-descriptions-item>
      </a-descriptions>
      <ReferenceValues
        v-for="entry in processReferences"
        :key="entry.id"
        source="processIncoming"
        :label="entry.label"
        :id="entry.id"
        :enabled="open && view('incomingProcessIds')"
      />
      <ReferenceValues
        v-for="entry in detailReferences"
        :key="entry.key"
        :source="entry.source"
        :label="entry.label"
        :id="original[entry.key]"
        :enabled="open && can('query')"
      />
    </RecordSection>
    <RecordSection v-if="!saveIssue && progress.length" :title="direct ? '直收批次进度 · 过账及冲销后净额' : '做板进度 · 过账及冲销后净额'">
      <a-descriptions size="small" :column="{ xs: 1, sm: 2, md: 3 }" bordered>
        <a-descriptions-item v-for="field in progress" :key="field" :label="direct ? labels[field].replace('本板', '本批') : labels[field]">{{
          displayDecimal(original[field])
        }}</a-descriptions-item>
      </a-descriptions>
    </RecordSection>
    <InlineFields v-if="!saveIssue" :unsaved="dirty" :disabled="busy || !editable" />
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editable && (!original.id || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="busy" :disabled="!dirty && !!original.id" @click="save">保存草稿</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed, watch, onBeforeUnmount } from 'vue';
  import { useSavedDetail } from '/@/components/business/stock/saved-detail';
  import type { Id } from '/@/types/id';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { incomingReferences } from './references';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { incomingApi } from '/@/api/business/stock/incoming/incoming-api';
  import {
    kindLabels,
    statusLabels,
    labels,
    columns,
    fieldsFor,
    requiredFor,
    decimals,
    targetKind,
    draftPatch,
    returnBalance,
    canOpenReturn,
    fitsReturn,
    transfers,
    type IncomingRow,
    canEditProcesses,
    validProcessIds,
    appliesRequired,
    canReadProcesses,
    processText,
    isDirectReceipt,
    type CreateAction,
  } from '/@/api/business/stock/incoming/incoming-model';
  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [id?: Id] }>();
  const user = useUserStore();
  const extra = useInlineFields('stockIncoming');
  const can = (op: string) => user.hasPermission('stock:incoming:' + op);
  const view = (key: string) => key === 'incomingProcessIds' ? canReadProcesses(user) :
    user.canViewField('stockIncoming', key) && (!key.endsWith('Number') || user.canViewField('stockIncoming', 'number'));
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const { saveIssue, blockSave, readSaved } = useSavedDetail(panel);
  let generation = 0;
  const source = ref<IncomingRow>();
  const original = ref<Partial<IncomingRow>>({});
  const totals = ['totalReceipt', 'totalShipment', 'totalReturn', 'stockBalance', 'settledFee'] as const;
  const progress = computed(() => totals.filter((key) => view(key) && original.value[key] != null));
  const draft = ref<Partial<IncomingRow> & Record<string, any>>({});
  const operation = ref<CreateAction>();
  const direct = computed(() => (original.value.id ? isDirectReceipt(original.value, view) : operation.value === 'directReceive'));
  const busy = ref(false);
  const open = ref(false);
  const lengths: Record<string, number> = { unit: 20, part: 60, sizeCode: 60, colorCode: 60, barcode: 100 };
  const title = computed(() => (draft.value.kind ? '来料加工 · ' + (direct.value ? '直接收货' : kindLabels[draft.value.kind]) : '客供来料加工'));
  const sourceMessage = computed(() => {
    const row = source.value;
    if (!row) return '';
    const info = [row.number, row.customerName, row.customerItem, row.barcode].filter(Boolean);
    const names = view('incomingProcessIds') && extra.design.shown('incomingProcessIds') ? processText(row) : '';
    if (names) info.push('来料加工工序 ' + names);
    if (operation.value === 'return') {
      const left = returnBalance(row, can, view);
      if (left) {
        info.push(
          '发货 ' + displayDecimal(row.quantity) + '，已退 ' + displayDecimal(row.returned) +
          '，退货占用 ' + displayDecimal(row.returnReserved) + '，可退 ' + displayDecimal(left)
        );
      }
    } else if (row.available) info.push('剩余可转 ' + displayDecimal(row.available));
    return info.join(' · ');
  });
  const editable = computed(
    () =>
      !saveIssue.value && can('query') &&
      (original.value.id ? original.value.status === 'DRAFT' && !!original.value.kind && can('update') : can(operation.value ?? 'add'))
  );
  function writable(key: string) {
    if (key === 'incomingProcessIds' && (!view(key) || !canEditProcesses(original.value))) return false;
    return editable.value && user.canEditField(original.value.id ? 'stockIncoming' : 'stockIncomingCreate', key);
  }
  const required = computed(() => {
    const fixed = requiredFor(draft.value.kind, direct.value);
    const applicable = fieldsFor(draft.value.kind, direct.value);
    const extraKeys = extra.design.schema.value?.appearance.requiredFields ?? [];
    return [
      ...new Set([
        ...fixed,
        ...extraKeys.filter((key) => applicable.includes(key) && writable(key) && appliesRequired(key, original.value)),
      ]),
    ];
  });
  const shown = computed(() =>
    fieldsFor(draft.value.kind, direct.value).filter((key) => writable(key) && (required.value.includes(key) || extra.design.shown(key)))
  );
  const summary = computed(() => {
    if (!original.value.id) return [];
    const data = original.value;
    return columns
      .filter(
        (field) => view(field) && !shown.value.includes(field) && !(field.endsWith('Name') && shown.value.includes(field.replace('Name', 'Id')))
      )
      .map((field) => {
        if (field === 'incomingProcessIds') return { field, value: extra.design.shown(field) ? processText(data) : '' };
        const text = data[field as keyof IncomingRow];
        const value =
          field === 'status' && data.status
            ? statusLabels[data.status]
            : field === 'kind' && data.kind
            ? kindLabels[data.kind]
            : decimals.has(field)
            ? displayDecimal(text as string)
            : text;
        return { field, value };
      })
      .filter((entry) => entry.value != null && entry.value !== '');
  });
  // 可编辑字段由 CommonSelect 自行展示。只为当前摘要实际可见的引用补充原档字段。
  const detailReferences = computed(() => incomingReferences.filter(({ key, field }) =>
    view(key) && view(field) && extra.design.shown(key) && extra.design.shown(field) &&
    summary.value.some((entry) => entry.field === field)
  ));
  const processReferences = computed(() => {
    if (!open.value || shown.value.includes('incomingProcessIds') || !view('incomingProcessIds') || !extra.design.shown('incomingProcessIds')) return [];
    const data = source.value ?? original.value;
    if (!processText(data)) return [];
    return (data.incomingProcessIds ?? []).map((id) => ({ id, label: data.incomingProcessLabels![id] }));
  });
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const baseline = ref('');
  const dirty = computed(() => open.value && editable.value && (extra.dirty.value || JSON.stringify(draft.value) !== baseline.value));
  function close() {
    generation++;
    saveIssue.value = '';
    busy.value = false;
    open.value = false;
    draft.value = {};
    original.value = {};
    source.value = undefined;
    operation.value = undefined;
  }
  async function requestClose() {
    if (busy.value) return false;
    return !open.value || !!(await panel.value?.requestClose());
  }
  async function showModal(row?: IncomingRow, op?: CreateAction) {
    const session = captureSession();
    if (busy.value || !can('query') || (op && !can(op)) || !(await requestClose()) || !isCurrentSession(session) || busy.value) return;
    const token = ++generation;
    const current = () => token === generation && isCurrentSession(session) && can('query');
    busy.value = true;
    try {
      const data = row ? (await incomingApi.queryDetail(row.id)).data : undefined;
      if (!current() || (row && (!data || data.id !== row.id || data.version == null))) return;
      if (op === 'return' && !canOpenReturn(row, data, can, view)) {
        message.warning('发货单已变更、没有可退余量或权限已调整，请刷新后核对');
        return;
      }
      operation.value = op;
      source.value = op && op !== 'directReceive' ? data : undefined;
      original.value = op ? {} : data ?? {};
      if (op && op !== 'directReceive' && (!data?.kind || data.status !== 'POSTED' || !transfers[data.kind].includes(op))) {
        message.warning('来源状态已变更，请刷新后核对');
        return;
      }
      draft.value = original.value.id
        ? { ...original.value, incomingProcessIds: original.value.incomingProcessIds?.slice() }
        : { kind: op === 'directReceive' ? 'RECEIPT' : op ? targetKind(op, data?.kind) : 'BOARD', date: dayjs().format('YYYY-MM-DD') };
      if (!original.value.id) {
        const missing = requiredFor(draft.value.kind, direct.value).filter((key) => !writable(key));
        if (missing.length) {
          message.warning('缺少新增填写权限 ' + missing.map((key) => labels[key]).join('、'));
          return;
        }
      }
      const detail = original.value.id ? data : undefined;
      await extra.load(detail?.id, detail?.version, false, detail, editable.value);
      if (!current()) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '请重新加载页面设置');
        return;
      }
      // 未拿到来源查询权时不能展示可填写的空框，也不能绕过已配置的新增必填。
      const key = 'incomingProcessIds';
      if (!original.value.id && editable.value && fieldsFor(draft.value.kind, direct.value).includes(key) &&
        user.canViewField('stockIncoming', key) && user.canEditField('stockIncomingCreate', key) &&
        extra.design.schema.value?.appearance.requiredFields?.includes(key) && !view(key)) {
        message.warning('公司已要求选择来料加工工序，请先核对工序档案查询及编码、名称和启用状态的查看权限');
        return;
      }
      baseline.value = JSON.stringify(draft.value);
      open.value = true;
    } finally {
      if (generation === token) busy.value = false;
    }
  }
  async function save() {
    if (busy.value || !editable.value || !open.value) return false;
    const session = captureSession();
    const token = generation;
    const current = () => token === generation && open.value && isCurrentSession(session);
    let sent = false;
    busy.value = true;
    try {
      if (!extra.validate()) return false;
      const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, original.value.id ? original.value : null, writable);
      if (issue) {
        message.warning(issue.message);
        return false;
      }
      if (writable('incomingProcessIds') && !validProcessIds(draft.value.incomingProcessIds)) {
        message.warning('请选择不重复的有效来料加工工序，每单最多 50 道');
        return false;
      }
      const values = draftPatch(draft.value, original.value, writable, direct.value);
      const missing = required.value.filter((key) => key !== 'sourceId' && writable(key) && !String(draft.value[key] ?? '').trim());
      if (missing.length) {
        message.warning('请填写 ' + missing.map((key) => labels[key]).join('、'));
        return false;
      }
      const old = original.value;
      if (old.id && !Object.keys(values).length && !extra.dirty.value) {
        message.info('没有可保存的变更');
        return false;
      }
      const restore = panel.value?.captureScroll?.();
      let result;
      if (!current() || !editable.value) return false;
      if (old.id) {
        sent = true;
        result = await incomingApi.update(extra.attach({ ...values, id: old.id, version: old.version }));
      } else if (operation.value === 'directReceive') {
        sent = true;
        result = await incomingApi.directReceive(extra.attach(values));
      } else if (operation.value) {
        if (!source.value) {
          message.warning('来源已失效，请重新选单');
          return false;
        }
        if (operation.value === 'return' && !fitsReturn(values.quantity, returnBalance(source.value, can, view))) {
          message.warning('请输入不超过可退余量的正数，最多保留六位小数');
          return false;
        }
        sent = true;
        result = await incomingApi[operation.value](extra.attach({ ...values, sourceId: source.value.id, sourceVersion: source.value.version }));
      } else {
        sent = true;
        result = await incomingApi.add(extra.attach(values));
      }
      const ok = await readSaved({
        id: result?.data,
        previous: old,
        current,
        canRead: () => can('query'),
        read: incomingApi.queryDetail,
        restore,
        apply: async (detail) => {
          const writable = detail.status === 'DRAFT' && !!detail.kind && can('update');
          await extra.load(detail.id, detail.version, false, detail, writable, true);
          if (!current() || !can('query') || !extra.ready.value || extra.problem.value) return false;
          source.value = undefined;
          operation.value = undefined;
          original.value = detail;
          draft.value = { ...detail, incomingProcessIds: detail.incomingProcessIds?.slice() };
          baseline.value = JSON.stringify(draft.value);
          return true;
        },
      });
      if (current()) emit('reloadList', ok ? original.value.id : undefined);
      return ok;
    } catch (error) {
      const e = error as { data?: { code?: number }; response?: { status?: number } };
      if (sent && current() && ((e?.data?.code == null && e?.response?.status !== 403) || [30004, 30038].includes(e?.data?.code ?? 0))) {
        blockSave('保存结果尚未确认，请关闭后从列表核对，勿重复提交。');
        emit('reloadList');
      }
      return false;
    } finally {
      if (generation === token) busy.value = false;
    }
  }
  watch([() => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion, () => user.fieldPermissionMap, () => can('query')], close);
  onBeforeUnmount(close);
  defineExpose({ showModal, requestClose, open, busy });
</script>
<style scoped>
  .incoming-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
    gap: 0 16px;
    margin: 12px 0;
  }
  .incoming-grid :deep(.ant-input-number) {
    width: 100%;
  }
</style>
