<template>
  <template v-if="notes.active.value">
    <a-button v-if="layoutStale && !visible" :loading="readingLayout" @click="retryLayout()">重新读取备注设置</a-button>
    <a-button v-else-if="notes.fields.value.length && batch?.length" :disabled="!canEdit || saving" @click="open">
      批量填写备注
    </a-button>
    <a-button v-else-if="formFields.length" :disabled="!row?.note || disabled || saving" @click="open">
      {{ canEdit ? '填写备注' : '查看备注' }}
    </a-button>
    <a-button v-if="rights.edit" type="dashed" :disabled="layoutStale || disabled || saving || visible" @click="editor?.openEditor()">
      备注列设置
    </a-button>
    <DesignTools v-if="rights.edit" ref="editor" embedded :disabled="layoutStale || !!disabled || saving || visible"
      :anchors="[{ value: 'record', label: '明细备注' }]" />
    <a-modal v-if="visible" :open="true" :title="modules[resource].title" :closable="!saving" :keyboard="!saving"
      :body-style="group?.length ? { paddingInline: 'clamp(0px, 10vw - 40px, 12px)' } : undefined"
      :mask-closable="false" :centered="!!group?.length" :width="group?.length ? batchWidth : 660" @cancel="close">
      <a-alert v-if="saveIssue" type="warning" show-icon :message="saveIssue" />
      <div v-else-if="layoutStale" role="status">
        备注设置已更新，读取完成前不能提交。
        <a-button :loading="readingLayout" @click="retryLayout()">重新读取备注设置</a-button>
      </div>
      <BatchGrid
        v-else-if="group?.length"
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
        <a-space :class="{ 'batch-footer': group?.length }">
          <a-button :disabled="saving" @click="close">{{ canEdit && dirty ? '取消' : '关闭' }}</a-button>
          <a-button v-if="canEdit" type="primary" :disabled="!dirty" :loading="saving" @click="submit">保存备注</a-button>
        </a-space>
      </template>
    </a-modal>
  </template>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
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
  import { reconcileNote, useChangedNoteIds, type NoteChange, type NoteRow, type NoteTarget, type NoteValue, type ReportNoteState } from './notes';

  const props = defineProps<{
    notes: ReportNoteState;
    row?: (NoteRow & { id?: string }) | null;
    disabled?: boolean;
    readonly?: boolean;
    save: (body: NoteValue) => Promise<unknown>;
    batch?: NoteTarget[];
    saveBatch?: (changes: NoteChange[]) => Promise<unknown>;
    refreshAfterSave?: () => Promise<unknown>;
  }>();
  const emit = defineEmits<{ saved: [] }>();
  const user = useUserStore();
  const notes = props.notes;
  const resource = notes.module;
  if (!resource) throw new Error('当前报表未启用独立备注');
  // 在独立子组件提供设计上下文，不能覆盖报表原有的来源字段和表头筛选。
  const { schema, fields, values, initial, creating, rights, reset, shown, layoutStale, retryLayout, readingLayout, accessGeneration } = provideDesign(resource, true);
  const formFields = computed(() => fields.value.filter(({ field }) => field.active && field.anchor === 'record' && shown(field.code)));
  const patch = computed(() => changedValues(formFields.value, values.value, initial.value, creating.value));
  const editor = ref<InstanceType<typeof DesignTools>>();
  const visible = ref(false);
  const saving = ref(false);
  const saveIssue = ref('');
  // 报表刷新时会短暂清空勾选，保留原批次及表格状态，回读核对后整组替换。
  const editing = shallowRef<NoteTarget[]>();
  const group = computed(() => visible.value ? editing.value : props.batch);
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
  const batchRows = computed(() => (group.value ?? []).map(({ id, label, note, summary, detail }, index) => ({
    id, index, label: summary || label || '库存批次', detail: summary ? detail : undefined,
    original: Object.fromEntries(batchFields.value.map((item) => [item.field.code, extensionLabel(item, note.extensions)])),
  })));
  const changes = computed(() => (group.value ?? []).flatMap(({ id, note }, index) => {
    if (!drafts.value[id]) return [];
    const extensions = changedValues(batchFields.value, drafts.value[id], note.extensions, note.version === 0);
    return Object.keys(extensions).length ? [{ id, version: note.version, extensions, index }] : [];
  }));
  const changed = useChangedNoteIds(() => changes.value);
  const dirty = computed(() => !saveIssue.value && (group.value?.length ? !!changes.value.length : !!Object.keys(patch.value).length));
  const permitted = (note: NoteValue) => user.hasPermission(modules[resource].permission +
    (note.version === 0 ? ':noteAdd' : ':noteUpdate'));
  const editable = (note: NoteValue) => permitted(note) &&
    (group.value?.length ? batchFields.value : formFields.value).some((field) => note.version === 0 ? field.create : field.edit);
  const canEdit = computed(() => {
    if (layoutStale.value || saveIssue.value || props.readonly || props.disabled || !notes.active.value) return false;
    const rows = group.value;
    if (!rows?.length) return !!props.row?.note && editable(props.row.note);
    // 混选的每一行仍须有相应新增或修改权限。重读后某行不再有可填列时仅展示原行，保留其他行合法的输入。
    if (!props.saveBatch || !rows.every(({ note }) => permitted(note))) return false;
    if (!visible.value) return rows.every(({ note }) => editable(note));
    return rows.some(({ note }) => editable(note)) && changes.value.every(({ index }) => editable(rows[index].note));
  });
  function cellEditable(index: number, code: string) {
    if (!canEdit.value || saving.value || !group.value) return false;
    return group.value[index].note.version === 0 ? byCode.value[code].create : byCode.value[code].edit;
  }
  useExtensionFilter(resource, notes.searchable, () => notes.filters.value, (next, search) => {
    notes.filters.value = next;
    search();
  });

  let revision = 0;
  let refreshing = false;
  let refreshOnClose = false;
  function invalidate() {
    revision++;
    refreshOnClose = false;
    visible.value = false;
    saveIssue.value = '';
    editing.value = undefined;
    drafts.value = {};
    reset(undefined, false);
  }
  // 换行、同键重查和数据授权代次变化都不能沿用旧输入。只允许本次保存的回读替换基线。
  watch([() => props.row?.id, () => props.row?.note, () => props.row?.note?.version, () => props.readonly,
    () => props.batch?.map(row => [row.id, row.note, row.note.version])], () => {
    if (!refreshing && !saveIssue.value) invalidate();
  }, { flush: 'sync' });
  watch([() => notes.active.value, () => user.loginStamp, () => user.permissionsReady, () => user.permissionVersion,
    accessGeneration], invalidate, { flush: 'sync' });
  watch(layoutStale, stale => {
    notes.suspended.value = stale;
    if (stale) notes.fields.value = [];
  }, { flush: 'sync' });
  watch([fields, schema], ([next, current], [previous, before]) => {
    notes.fields.value = !current || layoutStale.value ? [] : next.filter(({ field }) => !current.appearance.hidden.includes(field.code));
    const changed = before != null && current != null && before.revision !== current.revision;
    if (!visible.value || !previous || !before || !current) {
      invalidate();
      if (changed) emit('saved');
      return;
    }
    // 父报表刷新会清空勾选。纯布局发布先核对草稿，关闭或保存成功后再取原报表。
    refreshOnClose ||= changed;
    if (saveIssue.value || saving.value) {
      if (changed && !saveIssue.value) saveIssue.value = '设置已变化，正在核对保存结果。';
      return;
    }
    revision++;
    let lost = 0;
    let kept = 0;
    const merge = (input: Values, note: NoteValue) => {
      const result = reconcileNote(previous, group.value?.length ? batchFields.value : formFields.value,
        input, note.extensions, note.version === 0, !props.readonly && editable(note));
      lost += result.discarded;
      kept += result.count;
      return result;
    };
    if (editing.value?.length) {
      const updated: Record<string, Values> = {};
      editing.value = editing.value.map(row => {
        const result = merge(drafts.value[row.id] ?? {}, row.note);
        updated[row.id] = result.values;
        return { ...row, note: { version: row.note.version, extensions: result.initial } };
      });
      drafts.value = updated;
    } else if (props.row?.note) {
      const result = merge(values.value, { version: props.row.note.version, extensions: initial.value });
      initial.value = result.initial;
      values.value = result.values;
    }
    if (lost) message.warning('备注设置已变化，已移除不可提交的修改，请核对后再保存');
    else if (kept && changed) message.warning('备注设置已变化，已保留仍可填写的修改，请核对后再保存');
  }, { immediate: true });
  onBeforeUnmount(() => {
    invalidate();
    notes.suspended.value = false;
    notes.fields.value = [];
  });

  function loadBatch(rows: NoteTarget[]) {
    editing.value = rows;
    drafts.value = Object.fromEntries(rows.map(({ id, note }) => [
      id, Object.fromEntries(batchFields.value.map(({ field }) => [field.code, [...(note.extensions[field.code] ?? [])]])),
    ]));
  }
  function open() {
    if (layoutStale.value || props.disabled || saving.value || visible.value || !notes.active.value) return;
    if (props.batch?.length) {
      if (!canEdit.value) return;
      if (props.batch.length > 100) return message.warning('每次最多选择 100 条批次备注');
      // 稳定主键隔离草稿，排序、筛选和交错填写均不改动原始批次。
      loadBatch(props.batch);
    } else if (props.row?.note) reset(props.row.note, props.row.note.version === 0);
    else return;
    visible.value = true;
  }
  function finish() {
    const refresh = refreshOnClose;
    invalidate();
    if (refresh) emit('saved');
  }
  function close() {
    if (saving.value) return;
    if (saveIssue.value || (!layoutStale.value && !dirty.value)) return finish();
    const current = revision;
    Modal.confirm({
      title: '放弃未保存的备注？',
      okText: '放弃',
      cancelText: '继续填写',
      onOk: () => { if (current === revision && !saving.value) finish(); },
    });
  }
  async function submit() {
    if (saving.value || !visible.value || !canEdit.value || !dirty.value) return;
    saving.value = true;
    const session = captureSession();
    const current = revision;
    const before = group.value;
    const sentLayout = schema.value?.revision;
    const changedLayout = () => layoutStale.value || schema.value?.revision !== sentLayout;
    const originalId = props.row?.id;
    const originalVersion = props.row?.note?.version;
    const changedIds = new Set(changes.value.map(row => row.id));
    let saved = false;
    try {
      if (before?.length && props.saveBatch) {
        for (const { id, index, version } of changes.value) {
          const issue = fieldIssue(batchFields.value, drafts.value[id], before[index].note.extensions, version === 0);
          if (issue) {
            void grid.value?.focus(index, issue.field.code);
            return message.warning('第 ' + (index + 1) + ' 行，' + issue.message);
          }
        }
        await props.saveBatch(changes.value.map(({ id, version, extensions }) => ({ id, version, extensions })));
      } else if (props.row?.note) {
        const issue = fieldIssue(formFields.value, values.value, initial.value, creating.value);
        if (issue) return message.warning(issue.message);
        await props.save({ version: props.row.note.version, extensions: patch.value });
      } else return;
      if (!isCurrentSession(session) || current !== revision) return;
      saved = true;
      if (changedLayout()) {
        refreshOnClose = true;
        saveIssue.value = '备注已保存，设置已变化，请关闭后重新查询。';
        return;
      }
      refreshOnClose = false;
      refreshing = true;
      message.success('备注已保存');
      if (props.refreshAfterSave) await props.refreshAfterSave();
      else emit('saved');
      await nextTick();
      if (!isCurrentSession(session) || current !== revision || !visible.value) return;
      if (changedLayout()) {
        refreshOnClose = true;
        saveIssue.value = '备注已保存，设置已变化，请关闭后重新查询。';
        return;
      }
      if (before?.length) {
        const fresh = new Map(props.batch?.map(item => [item.id, item]));
        if (fresh.size === before.length && before.every(({ id, note }) => {
          const version = fresh.get(id)?.note.version;
          return version != null && (changedIds.has(id) ? version > note.version : version >= note.version);
        })) {
          loadBatch(before.map(({ id }) => fresh.get(id)!));
          return;
        }
      } else if (originalId && props.row?.id === originalId && props.row.note && originalVersion != null && props.row.note.version > originalVersion) {
        reset(props.row.note, false, true);
        return;
      }
      saveIssue.value = '备注已保存，但最新记录不在当前结果内或已不可访问。请关闭后重新查询。';
    } catch (error) {
      if (!isCurrentSession(session) || current !== revision) return;
      errorReporter.captureError(error);
      const e = error as { isAxiosError?: boolean; response?: unknown; data?: { code?: number } };
      if (saved) {
        saveIssue.value = '备注已保存，但读取最新记录失败。请关闭后重新查询。';
      } else if (changedLayout() || (e?.isAxiosError && !e.response) || [30004, 30038].includes(e?.data?.code ?? 0)) {
        saveIssue.value = '保存结果尚未确认，请刷新核对备注';
        message.warning(saveIssue.value);
        emit('saved');
      }
    } finally {
      refreshing = false;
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
