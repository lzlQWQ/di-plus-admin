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
      :mask-closable="false" :width="660" @cancel="close">
      <div v-if="batch?.length" class="batch">
        <a-button :disabled="!position || saving" @click="select(position - 1)">上一条</a-button>
        <span>{{ position + 1 }} / {{ batch.length }} · {{ batch[position]?.label }}</span>
        <a-button :disabled="position + 1 >= batch.length || saving" @click="select(position + 1)">下一条</a-button>
      </div>
      <a-form :key="position" layout="vertical" :model="values" @submit.prevent>
        <a-row :gutter="16">
          <FieldSlot after="record" :disabled="!canEdit || saving" />
        </a-row>
      </a-form>
      <template #footer>
        <a-button :disabled="saving" @click="close">{{ canEdit ? '取消' : '关闭' }}</a-button>
        <a-button v-if="canEdit" type="primary" :disabled="!dirty" :loading="saving" @click="submit">保存备注</a-button>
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
  import { modules } from '../design/modules';
  import { changedValues, fieldIssue, provideDesign, type Values } from '../design/page-design';
  import { useExtensionFilter } from '../design/extension-filter';
  import DesignTools from '../design/design-tools.vue';
  import FieldSlot from '../design/field-slot.vue';
  import type { NoteChange, NoteRow, NoteTarget, NoteValue, ReportNoteState } from './notes';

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
  const { schema, fields, values, initial, creating, patch, writable, rights, reset } = provideDesign(resource, true);
  const editor = ref<InstanceType<typeof DesignTools>>();
  const visible = ref(false);
  const saving = ref(false);
  const position = ref(0);
  const drafts = ref<Record<number, Values>>({});
  const changes = computed(() => (props.batch ?? []).flatMap(({ id, note }, index) => {
    if (!drafts.value[index]) return [];
    const extensions = changedValues(notes.fields.value, drafts.value[index], note.extensions, note.version === 0);
    return Object.keys(extensions).length ? [{ id, version: note.version, extensions, index }] : [];
  }));
  const dirty = computed(() => props.batch?.length ? !!changes.value.length : !!Object.keys(patch.value).length);
  const editable = (note: NoteValue) => user.hasPermission(modules[resource].permission +
    (note.version === 0 ? ':noteAdd' : ':noteUpdate')) && notes.fields.value.some((field) => note.version === 0 ? field.create : field.edit);
  const canEdit = computed(() => !props.readonly && !props.disabled && notes.active.value &&
    (props.batch?.length ? !!props.saveBatch && props.batch.every(({ note }) => editable(note))
      : !!props.row?.note && editable(props.row.note)));
  useExtensionFilter(resource, notes.searchable, () => notes.filters.value, (next, search) => {
    notes.filters.value = next;
    search();
  });

  let revision = 0;
  function invalidate() {
    revision++;
    visible.value = false;
    position.value = 0;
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

  function select(index: number) {
    const target = props.batch?.[index];
    if (!target) return;
    position.value = index;
    reset(target.note, target.note.version === 0);
    // 批次之间保留各自的草稿，提交时重新计算每行有权修改的差异。
    if (drafts.value[index]) values.value = drafts.value[index];
    else drafts.value[index] = values.value;
  }
  function open() {
    if (props.disabled || saving.value || !notes.active.value) return;
    if (props.batch?.length) {
      if (!canEdit.value) return;
      if (props.batch.length > 100) return message.warning('每次最多选择 100 条批次备注');
      select(0);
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
    if (saving.value || !visible.value || !canEdit.value || !dirty.value || !writable.value) return;
    saving.value = true;
    const session = captureSession();
    const current = revision;
    try {
      if (props.batch?.length && props.saveBatch) {
        for (const { index, version } of changes.value) {
          const issue = fieldIssue(notes.fields.value, drafts.value[index], props.batch[index].note.extensions, version === 0);
          if (issue) {
            select(index);
            return message.warning(issue.message);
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
  .batch {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-bottom: 16px;
    overflow-wrap: anywhere;
  }
</style>
