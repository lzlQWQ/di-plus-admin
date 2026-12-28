<template>
  <RecordPanel ref="panel" :open="open" :title="title" :navigation="current ? navigation : undefined"
    :draft="draft" :dirty="dirty" :change-labels="names" :busy="busy" :tracking-ready="open && extra.ready.value"
    :save-changes="canSave ? save : undefined" @close="close">
    <div v-if="open" class="inspection-sheet">
      <RecordSection title="检验信息" hint="合格部分可入库，不合格部分单独退货。">
        <template #meta>
          <a-tag v-if="current && view('status')">{{ inspectionDisplay(current, 'status') }}</a-tag>
          <a-tag v-if="current && !dirty && view('result') && current.result" :color="current.result === '合格' ? 'success' : 'error'">{{ current.result }}</a-tag>
        </template>
        <a-form ref="form" :model="draft" layout="vertical" class="inspection-fields" :disabled="busy">
          <a-form-item v-for="key in fields" :key="key" :name="key" :label="names[key]" :required="write(key) && required(key)"
            :class="{ wide: key === 'sourceId' || limit[key] }">
            <template v-if="!write(key)">
              <div class="value">{{ current ? inspectionDisplay(current, key) : '—' }}</div>
              <a-typography-text v-if="editable" type="danger">【无修改权限】</a-typography-text>
            </template>
            <CommonSelect v-else-if="key === 'sourceId' || key === 'inspectorId'" v-model:value="draft[key]"
              :type="selects[key]" :historical-labels="originalLabel(key)" remote-search :disabled="busy"
              :placeholder="key === 'sourceId' ? '选择已审核的采购收货单' : '按姓名搜索检验员'" />
            <a-date-picker v-else-if="key === 'bizDate'" v-model:value="draft.bizDate" value-format="YYYY-MM-DD" />
            <EnumSelect v-else-if="key === 'inspectionType'" v-model:value="draft.inspectionType"
              enum-name="SUPPLY_INSPECTION_TYPE_ENUM" :disabled-option="access.write('sampleQuantity', current) ? [] : ['SAMPLE']"
              :disabled="busy" placeholder="请选择检验方式" />
            <DecimalNumber v-else-if="inspectionNumbers.includes(key)" v-model:value="draft[key]" :aria-label="names[key]" :controls="false" />
            <a-textarea v-else v-model:value="draft[key]" :maxlength="limit[key]" :auto-size="{ minRows: 2, maxRows: 6 }"
              :placeholder="key === 'inspectionItems' ? '每行填写一个检验项目及实测结果' : key === 'defect' ? '有不合格时请说明缺陷' : '请输入备注'" />
          </a-form-item>
        </a-form>
      </RecordSection>
      <InlineFields :unsaved="dirty" :disabled="busy || !editable" />
      <a-descriptions v-if="current && summary.length" bordered size="small" :column="{ xs: 1, sm: 1, md: 2 }">
        <a-descriptions-item v-for="key in summary" :key="key" :label="names[key]">{{ inspectionDisplay(current, key) }}</a-descriptions-item>
      </a-descriptions>
      <RecordSection v-if="history.length" title="处理记录">
        <RecordTable :columns="historyColumns" :data-source="history" row-key="key" bordered size="small" :pagination="false" />
      </RecordSection>
    </div>
    <template #footer="{ close: leave }">
      <a-space wrap>
        <a-button :disabled="busy" @click="leave">{{ canSave ? '取消' : '关闭' }}</a-button>
        <a-button v-if="canSave" type="primary" :loading="busy" :disabled="!!current && !dirty" data-design-button="保存" @click="save">保存</a-button>
        <a-button v-for="op in operations(current)" :key="op" :danger="op !== 'approve'" :disabled="dirty || busy"
          :title="dirty ? '请先保存修改' : undefined" :data-design-button="actions[op]" :data-design-key="actions[op]"
          @click="current && transition(current, op)">{{ actions[op] }}</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import dayjs from 'dayjs';
  import { Modal, message, type FormInstance } from 'ant-design-vue';
  import { supplyApi, type SupplyRow } from '/@/api/business/supply/supply-api';
  import { actions } from '/@/api/business/supply/supply-meta';
  import {
    inspectionAccess, inspectionChanges, inspectionDisplay, inspectionIssue, inspectionLabels as names, inspectionNumbers, limit,
    type InspectionDraft, type InspectionKind,
  } from '/@/api/business/supply/quality-model';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import DecimalNumber from '/@/components/framework/decimal-number.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ kind: InspectionKind; navigation: RecordNavigation }>();
  const kind = props.kind;
  const emit = defineEmits(['reloadList']);
  const api = supplyApi(kind);
  const access = inspectionAccess(kind);
  const { user, meta, resource, operations, can, view } = access;
  const selects = kind === 'FabricQuality'
    ? { sourceId: 'fabricQualitySource', inspectorId: 'fabricQualityInspector' } as const
    : { sourceId: 'accessoryQualitySource', inspectorId: 'accessoryQualityInspector' } as const;
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const form = ref<FormInstance>();
  const open = ref(false);
  const busy = ref(false);
  const current = ref<SupplyRow>();
  const draft = ref<InspectionDraft>({});
  const initial = ref<InspectionDraft>({});
  const extra = useInlineFields(resource);
  const editable = computed(() => access.editable(current.value));
  const canSave = computed(() => editable.value && (meta.write.some(write) || extra.writable.value));
  const title = computed(() => meta.title + ' · ' + (current.value ? (view('number') && current.value.number) || '详情' : '新建'));
  function required(key: string) {
    if (key === 'sampleQuantity') return draft.value.inspectionType === 'SAMPLE';
    if (key === 'defect' && /[1-9]/.test(draft.value.rejected || '')) return true;
    return meta.required.includes(key) || !!extra.design.schema.value?.appearance.requiredFields?.includes(key);
  }
  function shown(key: string) {
    if (key === 'sampleQuantity' && draft.value.inspectionType === 'FULL') return false;
    return view(key) && (required(key) || extra.design.shown(key));
  }
  function write(key: string) {
    if (key === 'sourceId' && current.value && !['quantity', 'rejected'].every((field) => access.write(field, current.value))) return false;
    if (key === 'inspectionType' && initial.value.inspectionType === 'SAMPLE' && !access.write('sampleQuantity', current.value)) return false;
    return shown(key) && access.write(key, current.value);
  }
  const fields = computed(() => meta.write.filter(shown));
  const changes = computed(() => inspectionChanges(kind, draft.value, initial.value, write));
  const dirty = computed(() => open.value && (Object.keys(changes.value).length > 0 || extra.dirty.value));
  const summary = computed(() => meta.read.filter((key) => {
    if (meta.write.includes(key) || ['number', 'status', 'result'].includes(key) || !shown(key)) return false;
    if (key === 'accepted' && dirty.value) return false;
    if ('sourceId' in changes.value && !key.endsWith('Time')) return false;
    return current.value?.[key] != null;
  }));
  const historyColumns = [{dataIndex: 'time', title: '操作时间', width: 204}, {dataIndex: 'eventName', title: '处理动作', width: 140}];
  const history = computed(() => view('status') ? current.value?.history?.map(({time,action}, index) => ({
    key: index, time: time.replace('T', ' '), eventName: action === 'add' ? '新建' : action === 'update' ? '修改' : actions[action] || action,
  })) ?? [] : []);
  function originalLabel(key: string) {
    const value = initial.value[key];
    return current.value && value ? { [value]: inspectionDisplay(current.value, key) } : undefined;
  }

  let epoch = 0;
  let session = captureSession();
  let confirm: ReturnType<typeof Modal.confirm> | undefined;
  const valid = (token: number) => token === epoch && isCurrentSession(session) && can('query');
  function close() {
    ++epoch;
    confirm?.destroy();
    confirm = undefined;
    open.value = false;
    busy.value = false;
    current.value = undefined;
    initial.value = {};
    draft.value = {};
  }
  function requestClose() {
    if (busy.value || confirm) return false;
    return panel.value?.requestClose() ?? !open.value;
  }
  async function showModal(row?: SupplyRow) {
    if (open.value || busy.value || confirm || !can('query')) return;
    if (!row) {
      if (!access.editable()) return;
      const missing = meta.required.filter((key) => !access.write(key));
      if (missing.length) {
        message.warning('缺少必填项或来源权限，请核对' + missing.map((key) => names[key]).join('、'));
        return;
      }
    }
    session = captureSession();
    const token = ++epoch;
    busy.value = true;
    try {
      const detail = row ? (await api.detail(row.id)).data : undefined;
      if (!valid(token) || row?.id !== detail?.id) return;
      await extra.load(detail?.id, detail?.version);
      if (!valid(token)) return;
      current.value = detail;
      const values: InspectionDraft = {};
      for (const key of meta.write) {
        const value = detail?.[key];
        if (view(key) && typeof value === 'string') values[key] = value;
      }
      if (!detail) {
        values.bizDate = dayjs().format('YYYY-MM-DD');
        values.inspectionType = 'FULL';
        values.rejected = '0';
      }
      draft.value = values;
      initial.value = { ...values };
      open.value = true;
    } catch (error) {
      if (valid(token)) errorReporter.captureError(error);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function reload() {
    close();
    emit('reloadList');
  }
  function failed(error: unknown) {
    const response = error as {data?: {code?: number}; response?: {status?: number}};
    const code = response?.data?.code;
    if (code === 30004 || code === 30038 || code == null && response?.response?.status !== 403) reload();
  }
  async function save() {
    if (!open.value || busy.value || !canSave.value || !valid(epoch) || current.value && !dirty.value) return;
    const token = epoch;
    busy.value = true;
    try {
      const old = current.value ? initial.value : undefined;
      const issue = inspectionIssue(kind, draft.value, old, write, required)
        ?? mainViolation(extra.design.schema.value?.appearance, draft.value, old, write);
      if (issue) {
        message.warning(issue.message);
        form.value?.scrollToField?.(issue.key, {block:'center'});
        return;
      }
      if (!extra.validate() || !valid(token) || !canSave.value) return;
      const values = inspectionChanges(kind, draft.value, old, write);
      if (current.value && !Object.keys(values).length) {
        if (!extra.dirty.value) return;
        await extra.saveOnly();
      } else {
        await api.save(extra.attach({id: current.value?.id, version: current.value?.version, values}), extra.design.actionConfig());
      }
      if (!valid(token)) return;
      message.success('已保存检验单草稿');
      reload();
    } catch (error) {
      if (valid(token)) failed(error);
    } finally {
      if (token === epoch) busy.value = false;
    }
  }
  function transition(row: SupplyRow, op: string) {
    if (busy.value || confirm || dirty.value || !operations(row).includes(op) || open.value && current.value?.id !== row.id) return;
    if (!open.value) session = captureSession();
    const token = epoch;
    if (!valid(token)) return;
    confirm = Modal.confirm({
      title: '确认' + actions[op] + '「' + (view('number') && row.number || meta.title) + '」？',
      content: op === 'approve' ? '审核后锁定检验数据，可办理入库和不良退货。' : op === 'reverse' ? '请先撤销关联的入库单和退货单。' : '作废后释放占用的收货数量。',
      okText: actions[op], cancelText: '取消', okType: op === 'approve' ? 'primary' : 'danger',
      async onOk() {
        if (!valid(token) || busy.value || dirty.value || !operations(row).includes(op)) return;
        busy.value = true;
        try {
          await api.transition(op, {id: row.id, version: row.version});
          if (!valid(token)) return;
          message.success(actions[op] + '成功');
          reload();
        } catch (error) {
          if (valid(token)) failed(error);
        } finally {
          if (token === epoch) busy.value = false;
        }
      },
      afterClose() { if (token === epoch) confirm = undefined; },
    });
  }
  watch(() => [user.permissionsReady, user.permissionVersion, user.fieldPermissionMap, can('query'), ...meta.read.map(view)], close);
  onBeforeUnmount(close);
  defineExpose({open, busy, dirty, showModal, requestClose, transition});
</script>
<style scoped>
  .inspection-sheet { display: grid; gap: var(--record-section-gap); grid-template-columns: minmax(0, 1fr); }
  .inspection-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
  .inspection-fields .ant-form-item { min-width: 0; margin: 0; }
  .inspection-fields .ant-input-number, .inspection-fields .ant-picker { width: 100%; }
  .wide { grid-column: 1 / -1; }
  .value { overflow-wrap: anywhere; white-space: pre-wrap; }
  @container (max-width: 540px) { .inspection-fields { grid-template-columns: minmax(0, 1fr); } }
</style>
