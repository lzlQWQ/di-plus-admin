<template>
  <RecordPanel
    ref="panel"
    :open="open"
    title="批量送货"
    :initial-dock-width="1240"
    :draft="panelDraft"
    :dirty="dirty"
    :busy="busy"
    :tracking-ready="open && extra.ready.value"
    :save-changes="outcome ? undefined : save"
    :change-labels="names"
    @close="close"
  >
    <div v-if="open" class="delivery-batch">
      <RecordSection title="共同信息" hint="每行生成一张草稿。动态字段默认沿用共同值，可逐行修改或清空。">
        <a-form layout="vertical" :model="common" :disabled="locked" class="common">
          <a-form-item v-if="can('allocate')" label="按比例分配总量">
            <DecimalNumber v-model:value="allocation" :min="0" />
            <template #extra>留空按各行数量送货。填写后各行数量作为比例，保存时按比例分配总量。</template>
          </a-form-item>
          <a-form-item v-for="field in header.filter(shown)" :key="field" :label="names[field]" :required="required(field)">
            <a-date-picker v-if="field.endsWith('Date')" v-model:value="common[field]" value-format="YYYY-MM-DD" />
            <a-input v-else v-model:value.trim="common[field]" allow-clear :maxlength="200" />
          </a-form-item>
        </a-form>
        <InlineFields :unsaved="dirty" :disabled="locked" />
      </RecordSection>
      <RecordSection title="送货明细" hint="同一采购行可分多批登记，卷号不能重复。复制保留采购明细、批次和自行填写的动态值。保存前请核对全部行。">
        <div class="table-btn-block">
          <div class="table-operate-block">
            <span>已填 {{ rows.length }} / 100 行</span>
            <a-button v-if="table?.hasQuery" :disabled="busy" @click="table.reset()">清除查排</a-button>
            <a-button type="primary" :disabled="locked || rows.length >= 100" @click="append()"><PlusOutlined />新增行</a-button>
          </div>
          <div class="table-setting-block">
            <TableOperator
              :key="columnKey"
              :table-id="kind === 'FabricDelivery' ? TABLE_ID_CONST.BUSINESS.SUPPLY_FABRIC_DELIVERY_BATCH : TABLE_ID_CONST.BUSINESS.SUPPLY_ACCESSORY_DELIVERY_BATCH"
              :model-value="optionalColumns"
              :show-fullscreen="false"
              :refresh="resetView"
              @update:model-value="setColumns"
              @columns-state="referenceSettingsChanged"
            />
          </div>
        </div>
        <RecordTable
          ref="table"
          :columns="personalListColumns"
          :data-source="rows"
          :loading="busy"
          :local-page="localPage"
          @local-rows="syncRows"
          @query-change="queryChanged"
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
                :disabled="locked || !extra.writable.value"
                @change="(item: Visible, values: string[]) => change(record, item, values)"
              />
              <a-button
                v-if="Object.hasOwn(record.overrides, column.key)"
                type="link"
                size="small"
                :disabled="locked || !extra.writable.value || !column.dynamic.create"
                @click="delete record.overrides[column.key]"
              >沿用共同值</a-button>
              <a-typography-text v-else-if="!column.dynamic.create" type="danger">【无新增权限】</a-typography-text>
            </div>
            <a-space v-else-if="column.key === 'action'" :size="8">
              <a-button type="link" size="small" :disabled="locked || rows.length >= 100" @click="append(record)">复制</a-button>
              <a-button type="link" size="small" danger :disabled="locked || rows.length <= 1" @click="remove(record)">移除</a-button>
            </a-space>
            <a-select
              v-else-if="column.key === 'purchaseId'"
              v-model:value="record.values.purchaseId"
              :options="selectOptions(record.options)"
              :loading="record.pending"
              :disabled="locked"
              show-search
              allow-clear
              :filter-option="false"
              placeholder="选择采购明细"
              @dropdown-visible-change="(visible: boolean) => togglePurchase(record, visible)"
              @search="(text: string) => lookup(record, text)"
            >
              <template #option="{ value, label }">
                <ReferenceOption :label="label" :detail="activeRow === record.key ? purchaseText(record, value) : ''" />
              </template>
            </a-select>
            <div v-else-if="deliveryNumbers.includes(column.key)">
              <DecimalNumber v-model:value="record.values[column.key]" :disabled="locked" :min="0" />
              <span v-if="allocation && column.key === 'quantity'">分配量 {{ amounts[position(record) - 1] || '—' }}</span>
            </div>
            <a-input
              v-else
              v-model:value="record.values[column.key]"
              :disabled="locked"
              :maxlength="column.key === 'remark' ? 1000 : column.key === 'rollNumber' ? 64 : 200"
              allow-clear
            />
          </template>
        </RecordTable>
        <div v-if="hasPages" class="query-table-page">
          <a-pagination
            :total="matched.length"
            :current="page"
            :page-size="size"
            :page-size-options="PAGE_SIZE_OPTIONS"
            :show-total="showTableTotal"
            show-size-changer
            show-quick-jumper
            @change="switchPage"
          />
        </div>
      </RecordSection>
    </div>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">{{ outcome ? '关闭' : '取消' }}</a-button>
        <SavedBatchResult v-if="outcome" :kind="kind" :result="outcome" @saved="emit('saved', $event)" />
        <a-button v-else type="primary" data-design-key="批量送货" data-design-button="批量送货" :loading="busy" :disabled="!create()" @click="save"
          >保存草稿</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { useReferenceTable } from '/@/components/business/design/reference-table';
  import ReferenceOption from '../reference-option.vue';
  import { referenceText, selectOptions, supplyBindings, supplyReference, useSupplyColumns } from '../references';
  import { ref, computed, nextTick, onBeforeUnmount, watch } from 'vue';
  import SavedBatchResult from '../saved-batch.vue';
  import { savedBatch, uncertain, unknownIssue, type SavedBatch } from '../saved-record';
  import { message } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import dayjs from 'dayjs';
  import { supplyApi, type SupplyOption } from '/@/api/business/supply/supply-api';
  import {
    deliveryAccess,
    deliveryAllocation,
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
  import { detailHeader, useDetailPage } from '/@/components/business/design/detail-page';
  import { PAGE_SIZE_OPTIONS, showTableTotal } from '/@/constants/common-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import TableOperator from '/@/components/support/table-operator/index.vue';
  import type { TableColumn } from '/@/components/support/table-operator/table-column-merge';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';

  type Row = { key: number; values: DeliveryDraft; overrides: Values; options: SupplyOption[]; pending: boolean; request: number };
  const props = defineProps<{ kind: DeliveryKind }>();
  const emit = defineEmits<{ saved: [id?: string] }>();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const outcome = ref<SavedBatch>();
  const kind = props.kind;
  const api = supplyApi(kind);
  const { resource, user, meta, create, write, can } = deliveryAccess(kind);
  const allocation = ref<string>();
  const extra = useInlineFields(resource);
  const names: Record<string, string> = { ...deliveryLabels, rows: '送货明细', allocation: '按比例分配总量' };
  const header = ['bizDate', 'supplierNo', 'dueDate'];
  const common = ref<Record<string, string>>({});
  const rows = ref<Row[]>([]);
  const panelDraft = computed(() => ({
    ...common.value, allocation: allocation.value, rows: rows.value.map(({ values, overrides }) => ({ values, overrides })),
  }));
  const amounts = computed(() => deliveryAllocation(allocation.value, rows.value.map((row) => row.values)));
  const { detailTable: table, localPage, page, size, hasPages, matched, switchPage, queryChanged, syncRows, reveal } = useDetailPage(rows);
  const position = (row: Row) => rows.value.findIndex((entry) => entry.key === row.key) + 1;
  const fields = computed(() => extra.visible.value.filter(({ field }) => field.active));
  const effective = (row: Row) => ({ ...extra.design.values.value, ...row.overrides });
  function change(row: Row, item: Visible, values: string[]) {
    if (locked.value || !extra.writable.value || !fields.value.some((f) => f.create && f.field.code === item.field.code)) return;
    row.overrides[item.field.code] = [...values];
  }
  const open = ref(false);
  const busy = ref(false);
  const locked = computed(() => busy.value || !!outcome.value);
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
      open.value && !outcome.value &&
      (extra.dirty.value ||
        !!allocation.value ||
        rows.value.length !== 1 ||
        rows.value.some((row) => Object.values(row.values).some(Boolean) || Object.keys(row.overrides).length) ||
        header.some((key) => (key === 'bizDate' ? common.value[key] !== initialDate : !!common.value[key])))
  );
  const available = computed(() =>
    [
      { key: 'row', title: '行', width: 82, headerValue: position },
      ...meta.write
        .filter((key) => !['demand', 'deliveryImages', ...header].includes(key) && shown(key))
        .map((key) => ({
          key,
          mandatory: required(key),
          title: (key === 'quantity' && allocation.value ? '分配比例' : names[key]) + (required(key) ? ' *' : ''),
          width: key === 'purchaseId' ? 310 : key === 'remark' ? 220 : 142,
          ...detailHeader(deliveryNumbers.includes(key), (row: Row) => key === 'purchaseId'
            ? row.options.find((option) => option.value === row.values.purchaseId)?.label
            : row.values[key]),
        })),
      ...fields.value.map((item) => ({
        key: item.field.code,
        mandatory: item.field.required && item.create,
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

  // 固定行号、操作和必填列。偏好只保存可选列的顺序和宽度，动态字段仍从当前权限和设计读取。
  type Column = (typeof available.value)[number];
  const fixed = (col: Column) => col.key === 'row' || col.key === 'action' || ('mandatory' in col && col.mandatory);
  const optionalColumns = computed(() => available.value.filter((col) => !fixed(col)));
  const columnKey = computed(() => JSON.stringify(optionalColumns.value.map((col) => [col.key, col.title])));
  const preference = ref<TableColumn[]>();
  watch(columnKey, () => { preference.value = undefined; });
  function resetView() {
    reveal(0);
  }
  function setColumns(next: TableColumn[]) {
    preference.value = next;
  }
  const columns = computed(() => {
    if (!preference.value) return available.value;
    const source = new Map(optionalColumns.value.map((col) => [col.key, col]));
    const ordered = preference.value.flatMap(({ dataIndex, width }) => {
      const col = source.get(dataIndex);
      return col ? [{ ...col, width: width ?? col.width, personalOrder: true }] : [];
    });
    let index = 0;
    return available.value.filter((col) => fixed(col) || preference.value!.some((setting) => setting.dataIndex === col.key))
      .map((col) => fixed(col) ? col : ordered[index++]);
  });
  const activeRow = ref<number>();
  const pageRows = computed(() => matched.value.slice((page.value - 1) * size.value, page.value * size.value));
  const activeChoices = () => pageRows.value.find(row => row.key === activeRow.value)?.options ?? [];
  const { columns: personalListColumns, ready: referenceReady, changed: referenceSettingsChanged } = useReferenceTable(
    () => optionalColumns.value, undefined, () => [...columns.value, ...purchaseColumns.value],
  );
  const purchaseVisible = () => open.value && !outcome.value && can('query') && referenceReady.value &&
    !!extra.design.schema.value && !extra.design.layoutStale.value && shown('purchaseId')
    && columns.value.some(column => column.key === 'purchaseId');
  // 查排先于本地分页，明细必须按整批取值。下拉候选仍仅取当前页正在选择的那一行。
  const purchaseColumns = useSupplyColumns<Row>(() => rows.value,
    supplyBindings<Row>(kind, ['purchaseId'], purchaseVisible, (row, key) =>
      supplyReference(kind, key, row.values.purchaseId, row.options.find(option => option.value === row.values.purchaseId))));
  const purchaseChoices = useSupplyColumns<SupplyOption>(activeChoices,
    supplyBindings<SupplyOption>(kind, ['purchaseId'], () => activeRow.value != null && purchaseVisible(),
      (row, key) => supplyReference(kind, key, row.value, row)), 'list');
  const purchaseText = (row: Row, value: string) =>
    referenceText(purchaseChoices.value, row.options.find(item => item.value === value));
  function togglePurchase(row: Row, visible: boolean) {
    if (visible) {
      activeRow.value = row.key;
      void lookup(row);
    } else if (activeRow.value === row.key) activeRow.value = undefined;
  }

  function append(source?: Row) {
    if (locked.value || rows.value.length >= 100) return;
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
    reveal(rows.value.length - 1);
  }
  function remove(row: Row) {
    if (locked.value || rows.value.length <= 1) return;
    rows.value = rows.value.filter((item) => item.key !== row.key);
  }
  async function lookup(row: Row, text = '') {
    const token = sequence;
    if (!valid(token) || locked.value) return;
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
    activeRow.value = undefined;
    sequence++;
    outcome.value = undefined;
    open.value = busy.value = false;
    rows.value = [];
    common.value = {};
    allocation.value = undefined;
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
    if (locked.value || !valid(token) || !open.value) return;
    if (!extra.ready.value || extra.problem.value) {
      extra.validate();
      return;
    }
    if (matched.value.length !== rows.value.length) {
      resetView();
      message.warning('已清除筛选，请核对全部送货行后再保存');
      return;
    }
    let commands;
    try {
      const lines = rows.value.map((row) => ({ ...common.value, ...row.values }));
      commands = deliveryBatch(kind, lines, shown, allocation.value).map((command, index) => {
        const missing = meta.write.find((key) => shown(key) && required(key) && !command.values[key]);
        if (missing) throw new Error('第 ' + (index + 1) + ' 行，请填写' + names[missing]);
        const actual = allocation.value ? { ...command.values, quantity: amounts.value[index] } : command.values;
        const error = mainViolation(extra.design.schema.value?.appearance, actual, undefined, shown);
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
      const text = error instanceof Error ? error.message : '请核对送货明细';
      const failed = /^第 (\d+) 行/.exec(text);
      reveal(failed ? Number(failed[1]) - 1 : 0);
      message.warning(text);
      return;
    }
    const restore = panel.value?.captureScroll?.();
    busy.value = true;
    try {
      const result = await api.deliveries(commands, extra.design.actionConfig(), can('allocate') ? allocation.value || undefined : undefined);
      if (!valid(token)) return false;
      outcome.value = savedBatch(result?.data, commands.length);
      if (!outcome.value.issue) message.success('已生成 ' + commands.length + ' 张送货草稿');
    } catch (error) {
      if (!valid(token)) return false;
      errorReporter.captureError(error);
      if (!uncertain(error)) return false;
      outcome.value = { ids: [], issue: unknownIssue };
    } finally {
      if (token === sequence) busy.value = false;
    }
    await nextTick();
    if (!valid(token)) return false;
    panel.value?.resetChanges?.();
    await restore?.();
    if (!valid(token)) return false;
    emit('saved');
    return !outcome.value?.issue;
  }
  watch(() => [user.loginStamp, user.permissionVersion, user.fieldPermissionMap, create()], close);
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
