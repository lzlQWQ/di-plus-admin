<template>
  <RecordPanel
    :open="open"
    title="批量送货"
    :initial-dock-width="1240"
    :draft="{ ...common, rows }"
    :dirty="dirty"
    :busy="busy"
    :tracking-ready="open && extra.ready.value"
    :save-changes="save"
    :change-labels="names"
    @close="close"
  >
    <div v-if="open" class="delivery-batch">
      <RecordSection title="共同信息" hint="每行生成一张草稿。动态字段默认沿用共同值，可逐行修改或清空。">
        <a-form layout="vertical" :model="common" :disabled="busy" class="common">
          <a-form-item v-for="field in header.filter(shown)" :key="field" :label="names[field]" :required="required(field)">
            <a-date-picker v-if="field.endsWith('Date')" v-model:value="common[field]" value-format="YYYY-MM-DD" />
            <a-input v-else v-model:value.trim="common[field]" allow-clear :maxlength="200" />
          </a-form-item>
        </a-form>
        <InlineFields :unsaved="dirty" :disabled="busy" />
      </RecordSection>
      <RecordSection title="送货明细" hint="同一采购行可分多批登记，卷号不能重复。复制保留采购明细、批次和自行填写的动态值。保存前请核对全部行。">
        <template #meta>
          <a-space wrap>
            <span>已填 {{ rows.length }} / 100 行</span>
            <a-button v-if="table?.hasQuery" :disabled="busy" @click="table.reset()">清除查排</a-button>
            <a-button type="primary" :disabled="busy || rows.length >= 100" @click="append()"><PlusOutlined />新增行</a-button>
          </a-space>
        </template>
        <RecordTable
          ref="table"
          :columns="columns"
          :data-source="rows"
          :loading="busy"
          @local-total="matched = $event"
          :pagination="false"
          size="small"
          row-key="key"
          bordered
          :scroll="{ x: 'max-content', y: 'max(230px, 42dvh)' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'row'">{{ position(record) }}</template>
            <div v-else-if="column.dynamic" class="line-extension">
              <MatrixFieldCell
                :items="[column.dynamic]"
                :values="effective(record)"
                creating
                :disabled="busy || !extra.writable.value"
                @change="(item: Visible, values: string[]) => change(record, item, values)"
              />
              <a-button
                v-if="Object.hasOwn(record.overrides, column.key)"
                type="link"
                size="small"
                :disabled="busy || !extra.writable.value || !column.dynamic.create"
                @click="delete record.overrides[column.key]"
              >沿用共同值</a-button>
              <a-typography-text v-else-if="!column.dynamic.create" type="danger">【无新增权限】</a-typography-text>
            </div>
            <a-space v-else-if="column.key === 'action'" :size="8">
              <a-button type="link" size="small" :disabled="busy || rows.length >= 100" @click="append(record)">复制</a-button>
              <a-button type="link" size="small" danger :disabled="busy || rows.length <= 1" @click="remove(record)">移除</a-button>
            </a-space>
            <a-select
              v-else-if="column.key === 'purchaseId'"
              v-model:value="record.values.purchaseId"
              :options="record.options"
              :loading="record.pending"
              :disabled="busy"
              show-search
              allow-clear
              :filter-option="false"
              placeholder="选择采购明细"
              @dropdown-visible-change="(visible: boolean) => visible && lookup(record)"
              @search="(text: string) => lookup(record, text)"
            />
            <DecimalNumber v-else-if="deliveryNumbers.includes(column.key)" v-model:value="record.values[column.key]" :disabled="busy" :min="0" />
            <a-input
              v-else
              v-model:value="record.values[column.key]"
              :disabled="busy"
              :maxlength="column.key === 'remark' ? 1000 : column.key === 'rollNumber' ? 64 : 200"
              allow-clear
            />
          </template>
        </RecordTable>
      </RecordSection>
    </div>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">取消</a-button>
        <a-button type="primary" data-design-key="批量送货" data-design-button="批量送货" :loading="busy" :disabled="!create()" @click="save"
          >保存草稿</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { ref, computed, onBeforeUnmount, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import { supplyApi, type SupplyOption } from '/@/api/business/supply/supply-api';
  import {
    deliveryAccess,
    deliveryBatch,
    deliveryLabels,
    deliveryNumbers,
    type DeliveryKind,
    type DeliveryDraft,
  } from '/@/api/business/supply/delivery-model';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import MatrixFieldCell from '/@/components/business/design/matrix-field-cell.vue';
  import { extensionLabel, fieldIssue, changedValues, type Values, type Visible } from '/@/components/business/design/page-design';
  import { detailHeader } from '/@/components/business/design/detail-page';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';

  type Row = { key: number; values: DeliveryDraft; overrides: Values; options: SupplyOption[]; pending: boolean; request: number };
  const props = defineProps<{ kind: DeliveryKind }>();
  const emit = defineEmits<{ saved: [] }>();
  const kind = props.kind;
  const api = supplyApi(kind);
  const { resource, user, meta, create, write } = deliveryAccess(kind);
  const extra = useInlineFields(resource);
  const names: Record<string, string> = { ...deliveryLabels, rows: '送货明细' };
  const header = ['bizDate', 'supplierNo', 'dueDate'];
  const common = ref<Record<string, string>>({});
  const rows = ref<Row[]>([]);
  const table = ref<{ hasQuery: boolean; reset: () => void }>();
  const matched = ref(0);
  const position = (row: Row) => rows.value.findIndex((entry) => entry.key === row.key) + 1;
  const fields = computed(() => extra.visible.value.filter(({ field }) => field.active));
  const effective = (row: Row) => ({ ...extra.design.values.value, ...row.overrides });
  function change(row: Row, item: Visible, values: string[]) {
    if (busy.value || !extra.writable.value || !fields.value.some((f) => f.create && f.field.code === item.field.code)) return;
    row.overrides[item.field.code] = [...values];
  }
  const open = ref(false);
  const busy = ref(false);
  const active = computed(() => open.value || busy.value);
  let session = captureSession(),
    sequence = 0,
    counter = 0,
    initialDate = '';
  const valid = (token: number) => token === sequence && isCurrentSession(session) && create();
  function required(key: string) {
    return meta.required.includes(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  }
  const shown = (key: string) => write(key) && (required(key) || extra.design.shown(key));
  const dirty = computed(
    () =>
      open.value &&
      (extra.dirty.value ||
        rows.value.length !== 1 ||
        rows.value.some((row) => Object.values(row.values).some(Boolean) || Object.keys(row.overrides).length) ||
        header.some((key) => (key === 'bizDate' ? common.value[key] !== initialDate : !!common.value[key])))
  );
  const columns = computed(() =>
    [
      { key: 'row', title: '行', width: 82, headerValue: position },
      ...meta.write
        .filter((key) => !header.includes(key) && shown(key))
        .map((key) => ({
          key,
          title: names[key] + (required(key) ? ' *' : ''),
          width: key === 'purchaseId' ? 310 : key === 'remark' ? 220 : 142,
          ...detailHeader(deliveryNumbers.includes(key), (row: Row) => key === 'purchaseId'
            ? row.options.find((option) => option.value === row.values.purchaseId)?.label
            : row.values[key]),
        })),
      ...fields.value.map((item) => ({
        key: item.field.code,
        title: item.field.name + (item.field.required && item.create ? ' *' : ''),
        width: 215,
        dynamic: item,
        ...(item.field.searchable
          ? detailHeader(item.field.kind === 'NUMBER', (row: Row) => extensionLabel(item, effective(row)))
          : { headerQuery: 'resize' as const }),
      })),
      { key: 'action', title: '操作', width: 124, fixed: 'right', headerQuery: 'resize' as const },
    ].map((col) => ({ ...col, dataIndex: col.key }))
  );

  function append(source?: Row) {
    if (busy.value || rows.value.length >= 100) return;
    table.value?.reset();
    const { purchaseId, batch } = source?.values ?? {};
    const overrides: Values = {};
    if (source && extra.writable.value) {
      for (const { field, create } of fields.value) {
        if (create && Object.hasOwn(source.overrides, field.code)) overrides[field.code] = [...source.overrides[field.code]];
      }
    }
    rows.value.push({
      key: ++counter,
      values: { purchaseId, batch },
      overrides,
      options: source?.options.filter((item) => item.value === purchaseId) ?? [],
      pending: false,
      request: 0,
    });
  }
  function remove(row: Row) {
    if (busy.value || rows.value.length <= 1) return;
    rows.value = rows.value.filter((item) => item.key !== row.key);
  }
  async function lookup(row: Row, text = '') {
    const token = sequence;
    if (!valid(token) || busy.value) return;
    const ticket = ++row.request;
    row.pending = true;
    try {
      const result = await api.options('purchaseId', { keyword: text.trim().slice(0, 100) || undefined });
      if (!valid(token) || ticket !== row.request) return;
      const prev = row.options.find((item) => item.value === row.values.purchaseId);
      row.options = prev && !result.data.some((item) => item.value === prev.value) ? [prev, ...result.data] : result.data;
    } catch (error) {
      if (valid(token) && ticket === row.request) errorReporter.captureError(error);
    } finally {
      if (ticket === row.request) row.pending = false;
    }
  }
  function close() {
    sequence++;
    open.value = busy.value = false;
    rows.value = [];
    common.value = {};
  }
  async function show() {
    if (active.value || !create()) return;
    const token = ++sequence;
    session = captureSession();
    busy.value = true;
    try {
      await extra.load();
      if (!valid(token)) return;
      initialDate = dayjs().format('YYYY-MM-DD');
      common.value = { bizDate: initialDate };
      busy.value = false;
      append();
      open.value = true;
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  async function save() {
    const token = sequence;
    if (busy.value || !valid(token) || !open.value) return;
    if (!extra.ready.value || extra.problem.value) {
      extra.validate();
      return;
    }
    if (table.value?.hasQuery && matched.value !== rows.value.length) {
      table.value.reset();
      message.warning('已清除筛选，请核对全部送货行后再保存');
      return;
    }
    let commands;
    try {
      const lines = rows.value.map((row) => ({ ...common.value, ...row.values }));
      commands = deliveryBatch(kind, lines, shown).map((command, index) => {
        const missing = meta.write.find((key) => shown(key) && required(key) && !command.values[key]);
        if (missing) throw new Error('第 ' + (index + 1) + ' 行，请填写' + names[missing]);
        const error = mainViolation(extra.design.schema.value?.appearance, command.values, undefined, shown);
        if (error) throw new Error('第 ' + (index + 1) + ' 行，' + names[error.key] + '，' + error.message);
        // 每行都是独立新单。按实际合并值校验，允许共同值留空再逐行填写必填项。
        const row = rows.value[index];
        if (Object.keys(row.overrides).some((key) => !extra.writable.value || !fields.value.some((f) => f.create && f.field.code === key)))
          throw new Error('动态字段已变化，请重新打开批量送货');
        if (!extra.writable.value) return command;
        const values = effective(row);
        const issue = fieldIssue(fields.value, values, {}, true);
        if (issue) throw new Error('第 ' + (index + 1) + ' 行，' + issue.message);
        const extensions = changedValues(fields.value, values, {}, true);
        return Object.keys(extensions).length ? { ...command, extensions } : command;
      });
    } catch (error) {
      table.value?.reset();
      message.warning(error instanceof Error ? error.message : '请核对送货明细');
      return;
    }
    busy.value = true;
    try {
      const { data } = await api.deliveries(commands, extra.design.actionConfig());
      if (!valid(token)) return;
      message.success('已生成 ' + data.length + ' 张送货草稿');
      close();
      emit('saved');
    } catch (error) {
      if (valid(token)) errorReporter.captureError(error);
    } finally {
      if (token === sequence) busy.value = false;
    }
  }
  watch(() => [user.permissionVersion, user.fieldPermissionMap, create()], close);
  onBeforeUnmount(close);
  defineExpose({ show, active });
</script>
<style scoped>
  .delivery-batch {
    display: grid;
    gap: var(--record-section-gap);
    grid-template-columns: minmax(0, 1fr);
  }
  .common {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
    gap: 12px 16px;
  }
  .common :deep(.ant-form-item) {
    margin-bottom: 0;
  }
  .line-extension {
    display: grid;
    justify-items: start;
    gap: 4px;
  }
  .delivery-batch :deep(.ant-picker),
  .delivery-batch :deep(.ant-select),
  .delivery-batch :deep(.ant-input-number) {
    width: 100%;
  }
</style>
