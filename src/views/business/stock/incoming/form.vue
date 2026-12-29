<template>
  <RecordPanel
    ref="panel"
    :open="open"
    :busy="busy"
    :dirty="dirty"
    :title="title"
    :initial-dock-width="820"
    :navigation="original.id ? navigation : undefined"
    :draft="tracked"
    :change-labels="labels"
    :tracking-ready="extra.ready.value"
    :save-changes="editable ? save : undefined"
    save-label="保存草稿"
    @close="close"
  >
    <RecordSection title="来料信息">
      <a-alert v-if="source" type="info" show-icon :message="sourceMessage" />
      <a-alert
        v-else-if="direct"
        type="info"
        show-icon
        message="直接收货不占用做板计划。已有做板单请从「待收」选单收货。"
      />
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
    </RecordSection>
    <RecordSection v-if="progress.length" :title="direct ? '直收批次进度 · 过账及冲销后净额' : '做板进度 · 过账及冲销后净额'">
      <a-descriptions size="small" :column="{ xs: 1, sm: 2, md: 3 }" bordered>
        <a-descriptions-item v-for="field in progress" :key="field" :label="direct ? labels[field].replace('本板', '本批') : labels[field]">{{
          displayDecimal(original[field])
        }}</a-descriptions-item>
      </a-descriptions>
    </RecordSection>
    <InlineFields :unsaved="dirty" :disabled="busy || !editable" />
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editable ? '取消' : '关闭' }}</a-button>
        <a-button v-if="editable" type="primary" :loading="busy" :disabled="!dirty && !!original.id" @click="save">保存草稿</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed } from 'vue';
  import { message } from 'ant-design-vue';
  import dayjs from 'dayjs';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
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
    transfers,
    type IncomingRow,
    isDirectReceipt,
    type CreateAction,
  } from '/@/api/business/stock/incoming/incoming-model';
  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const extra = useInlineFields('stockIncoming');
  const can = (op: string) => user.hasPermission('stock:incoming:' + op);
  const view = (key: string) => user.canViewField('stockIncoming', key) && (!key.endsWith('Number') || user.canViewField('stockIncoming', 'number'));
  const panel = ref<InstanceType<typeof RecordPanel>>();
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
    if (operation.value === 'return') {
      if (row.quantity && row.returnReserved && row.returned)
        info.push(
          '发货 ' + displayDecimal(row.quantity) + '，已退 ' + displayDecimal(row.returned) + '，退货占用 ' + displayDecimal(row.returnReserved)
        );
    } else if (row.available) info.push('剩余可转 ' + displayDecimal(row.available));
    return info.join(' · ');
  });
  const editable = computed(
    () =>
      can('query') &&
      (original.value.id ? original.value.status === 'DRAFT' && !!original.value.kind && can('update') : can(operation.value ?? 'add'))
  );
  function writable(key: string) {
    return editable.value && user.canEditField(original.value.id ? 'stockIncoming' : 'stockIncomingCreate', key);
  }
  const required = computed(() => {
    const fixed = requiredFor(draft.value.kind, direct.value);
    const applicable = fieldsFor(draft.value.kind, direct.value);
    const extraKeys = extra.design.schema.value?.appearance.requiredFields ?? [];
    return [
      ...new Set([
        ...fixed,
        ...extraKeys.filter((key) => applicable.includes(key) && writable(key) && (!original.value.id || !!original.value[key as keyof IncomingRow])),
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
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const baseline = ref('');
  const dirty = computed(() => open.value && editable.value && (extra.dirty.value || JSON.stringify(draft.value) !== baseline.value));
  function close() {
    open.value = false;
    draft.value = {};
    original.value = {};
    source.value = undefined;
    operation.value = undefined;
  }
  async function requestClose() {
    return !open.value || !!(await panel.value?.requestClose());
  }
  async function showModal(row?: IncomingRow, op?: CreateAction) {
    const session = captureSession();
    if (busy.value || !can('query') || (op && !can(op)) || !(await requestClose()) || !isCurrentSession(session)) return;
    busy.value = true;
    try {
      const data = row ? (await incomingApi.queryDetail(row.id)).data : undefined;
      if (!isCurrentSession(session)) return;
      operation.value = op;
      source.value = op && op !== 'directReceive' ? data : undefined;
      original.value = op ? {} : data ?? {};
      if (op && op !== 'directReceive' && (!data?.kind || data.status !== 'POSTED' || !transfers[data.kind].includes(op))) {
        message.warning('来源状态已变更，请刷新后核对');
        return;
      }
      draft.value = original.value.id
        ? { ...original.value }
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
      if (!isCurrentSession(session)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '请重新加载页面设置');
        return;
      }
      baseline.value = JSON.stringify(draft.value);
      open.value = true;
    } finally {
      busy.value = false;
    }
  }
  async function save() {
    if (busy.value || !editable.value || !open.value) return false;
    const session = captureSession();
    busy.value = true;
    try {
      if (!extra.validate()) return false;
      const issue = mainViolation(extra.design.schema.value?.appearance, draft.value, original.value.id ? original.value : null, writable);
      if (issue) {
        message.warning(issue.message);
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
      if (old.id) {
        await incomingApi.update(extra.attach({ ...values, id: old.id, version: old.version }));
      } else if (operation.value === 'directReceive') {
        await incomingApi.directReceive(extra.attach(values));
      } else if (operation.value) {
        if (!source.value) {
          message.warning('来源已失效，请重新选单');
          return false;
        }
        await incomingApi[operation.value](extra.attach({ ...values, sourceId: source.value.id, sourceVersion: source.value.version }));
      } else {
        await incomingApi.add(extra.attach(values));
      }
      if (!isCurrentSession(session)) return false;
      message.success('草稿已保存');
      close();
      emit('reloadList');
      return true;
    } catch {
      return false;
    } finally {
      busy.value = false;
    }
  }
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
