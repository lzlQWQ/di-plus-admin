<template>
  <template v-if="notes.active.value">
    <a-button v-if="notes.fields.value.length && batch?.length" :disabled="!canEdit || saving" @click="open">
      批量填写备注
    </a-button>
    <a-button v-else-if="notes.fields.value.length" :disabled="!row?.note || disabled || saving" @click="open">
      {{ canEdit ? '填写备注' : '查看备注' }}
    </a-button>
    <a-button v-if="rights.edit" type="dashed" :disabled="disabled || saving || visible" @click="editor?.openEditor()">
      备注列设置
    </a-button>
    <DesignTools v-if="rights.edit" ref="editor" embedded :disabled="!!disabled || saving || visible"
      :anchors="[{ value: 'record', label: '明细备注' }]" />
    <a-modal v-if="visible" :open="true" :title="modules[resource].title" :closable="!saving" :keyboard="!saving"
      :body-style="batch?.length ? { paddingInline: 'clamp(0px, 10vw - 40px, 12px)' } : undefined"
      :mask-closable="false" :centered="!!batch?.length" :width="batch?.length ? batchWidth : 660" @cancel="close">
      <BatchGrid
        v-if="batch?.length"
        ref="grid"
        dialog
        :table-id="TABLE_ID_CONST.BUSINESS.STOCK_BATCH_NOTE"
        title="库存批次"
        :rows="batchRows"
        :fields="batchColumns"
        :changed="changed"
      >
        <template #default="{ id, index, field, label }">
          <a-textarea
            v-if="byCode[field].field.kind === 'TEXT'"
            :value="drafts[id][field]?.[0]"
            :aria-label="label"
            :disabled="!cellEditable(index, field)"
            :maxlength="500"
            :rows="2"
            placeholder="填写备注"
            @update:value="(value: string) => drafts[id][field] = value ? [value] : []"
          />
          <FieldInput
            v-else
            v-model:value="drafts[id][field]"
            :item="byCode[field]"
            :aria-label="label"
            :disabled="!cellEditable(index, field)"
            style="width: 100%"
          />
        </template>
      </BatchGrid>
      <a-form v-else layout="vertical" :model="values" @submit.prevent>
        <a-row :gutter="16">
          <FieldSlot after="record" :disabled="!canEdit || saving" />
        </a-row>
      </a-form>
      <template #footer>
        <a-space :class="{ 'batch-footer': batch?.length }">
          <a-button :disabled="saving" @click="close">{{ canEdit ? '取消' : '关闭' }}</a-button>
          <a-button v-if="canEdit" type="primary" :disabled="!dirty" :loading="saving" @click="submit">保存备注</a-button>
        </a-space>
      </template>
    </a-modal>
  </template>
</template>

<script setup lang="ts">
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { modules } from '../design/modules';
  import { changedValues, extensionLabel, fieldIssue, provideDesign, type Values } from '../design/page-design';
  import { useExtensionFilter } from '../design/extension-filter';
  import DesignTools from '../design/design-tools.vue';
  import FieldSlot from '../design/field-slot.vue';
  import FieldInput from '../design/field-input.vue';
  import BatchGrid from './batch-grid.vue';
  import { useChangedNoteIds, type NoteChange, type NoteRow, type NoteTarget, type NoteValue, type ReportNoteState } from './notes';

  const props = defineProps<{
    notes: ReportNoteState;
    row?: NoteRow | null;
    disabled?: boolean;
    readonly?: boolean;
    save: (body: NoteValue) => Promise<unknown>;
    batch?: NoteTarget[];
    saveBatch?: (changes: NoteChange[]) => Promise<unknown>;
  }>();
  const emit = defineEmits<{ saved: [] }>();
  const user = useUserStore();
  const notes = props.notes;
  const resource = notes.module;
  if (!resource) throw new Error('当前报表未启用独立备注');
  // 在独立子组件提供设计上下文，不能覆盖报表原有的来源字段和表头筛选。
  const { schema, fields, values, initial, creating, patch, writable, rights, reset, shown } = provideDesign(resource, true);
  const editor = ref<InstanceType<typeof DesignTools>>();
  const visible = ref(false);
  const saving = ref(false);
  const grid = ref<InstanceType<typeof BatchGrid>>();
  const drafts = ref<Record<string, Values>>({});
  const batchFields = computed(() => notes.fields.value.filter(({ field }) => field.active && field.anchor === 'record' && shown(field.code)));
  const byCode = computed(() => Object.fromEntries(batchFields.value.map((item) => [item.field.code, item])));
  const batchColumns = computed(() => batchFields.value.map(({ field }) => ({
    dataIndex: field.code,
    title: field.name + (field.required ? ' *' : ''),
    configurable: !field.required && !field.rule,
  })));
  const batchWidth = computed(() => 'min(' + Math.min(1280, Math.max(860, 340 + batchColumns.value.length * 286)) + 'px, 96vw)');
  const batchRows = computed(() => (props.batch ?? []).map(({ id, label, note, summary, detail }, index) => ({
    id, index, label: summary || label || '库存批次', detail: summary ? detail : undefined,
    original: Object.fromEntries(batchFields.value.map((item) => [item.field.code, extensionLabel(item, note.extensions)])),
  })));
  const changes = computed(() => (props.batch ?? []).flatMap(({ id, note }, index) => {
    if (!drafts.value[id]) return [];
    const extensions = changedValues(batchFields.value, drafts.value[id], note.extensions, note.version === 0);
    return Object.keys(extensions).length ? [{ id, version: note.version, extensions, index }] : [];
  }));
  const changed = useChangedNoteIds(() => changes.value);
  const dirty = computed(() => props.batch?.length ? !!changes.value.length : !!Object.keys(patch.value).length);
  const editable = (note: NoteValue) => user.hasPermission(modules[resource].permission +
    (note.version === 0 ? ':noteAdd' : ':noteUpdate')) &&
    (props.batch?.length ? batchFields.value : notes.fields.value).some((field) => note.version === 0 ? field.create : field.edit);
  const canEdit = computed(() => !props.readonly && !props.disabled && notes.active.value &&
    (props.batch?.length ? !!props.saveBatch && props.batch.every(({ note }) => editable(note))
      : !!props.row?.note && editable(props.row.note)));
  function cellEditable(index: number, code: string) {
    if (!canEdit.value || saving.value || !props.batch) return false;
    return props.batch[index].note.version === 0 ? byCode.value[code].create : byCode.value[code].edit;
  }
  useExtensionFilter(resource, notes.searchable, () => notes.filters.value, (next, search) => {
    notes.filters.value = next;
    search();
  });

  let revision = 0;
  function invalidate() {
    revision++;
    visible.value = false;
    drafts.value = {};
    reset(undefined, false);
  }
  watch([() => props.row?.note, () => props.batch, () => notes.active.value, () => user.loginStamp, () => user.permissionVersion], invalidate);
  watch(() => schema.value?.revision, (next, previous) => {
    if (previous != null && next != null && previous !== next) emit('saved');
  });
  watch([fields, schema], () => {
    invalidate();
    notes.fields.value = fields.value.filter(({ field }) => !schema.value?.appearance?.hidden?.includes(field.code));
  }, { immediate: true });
  onBeforeUnmount(() => {
    invalidate();
    notes.fields.value = [];
  });

  function open() {
    if (props.disabled || saving.value || visible.value || !notes.active.value) return;
    if (props.batch?.length) {
      if (!canEdit.value) return;
      if (props.batch.length > 100) return message.warning('每次最多选择 100 条批次备注');
      // 稳定主键隔离草稿，排序、筛选和交错填写均不改动原始批次。
      drafts.value = Object.fromEntries(props.batch.map(({ id, note }) => [
        id, Object.fromEntries(batchFields.value.map(({ field }) => [field.code, [...(note.extensions[field.code] ?? [])]])),
      ]));
    } else if (props.row?.note) reset(props.row.note, props.row.note.version === 0);
    else return;
    visible.value = true;
  }
  function close() {
    if (saving.value) return;
    if (!dirty.value) return invalidate();
    const current = revision;
    Modal.confirm({
      title: '放弃未保存的备注？',
      okText: '放弃',
      cancelText: '继续填写',
      onOk: () => { if (current === revision) invalidate(); },
    });
  }
  async function submit() {
    if (saving.value || !visible.value || !canEdit.value || !dirty.value || (!props.batch?.length && !writable.value)) return;
    saving.value = true;
    const session = captureSession();
    const current = revision;
    try {
      if (props.batch?.length && props.saveBatch) {
        for (const { id, index, version } of changes.value) {
          const issue = fieldIssue(batchFields.value, drafts.value[id], props.batch[index].note.extensions, version === 0);
          if (issue) {
            void grid.value?.focus(index, issue.field.code);
            return message.warning('第 ' + (index + 1) + ' 行，' + issue.message);
          }
        }
        await props.saveBatch(changes.value.map(({ id, version, extensions }) => ({ id, version, extensions })));
      } else if (props.row?.note) {
        const issue = fieldIssue(notes.fields.value, values.value, initial.value, creating.value);
        if (issue) return message.warning(issue.message);
        await props.save({ version: props.row.note.version, extensions: patch.value });
      } else return;
      if (!isCurrentSession(session) || current !== revision) return;
      invalidate();
      message.success('备注已保存');
      emit('saved');
    } catch (error) {
      if (!isCurrentSession(session) || current !== revision) return;
      errorReporter.captureError(error);
      if ((error as { isAxiosError?: boolean; response?: unknown })?.isAxiosError && !(error as { response?: unknown }).response) {
        invalidate();
        message.warning('保存结果尚未确认，请刷新核对备注');
        emit('saved');
      }
    } finally {
      saving.value = false;
    }
  }
</script>

<style scoped>
  .batch-footer {
    display: flex;
    justify-content: flex-start;
  }
</style>
