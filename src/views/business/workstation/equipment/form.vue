<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :busy="busy"
    :navigation="original ? navigation : undefined"
    :title="panelTitle"
    :draft="draft"
    :change-labels="labels"
    :dirty="dirty"
    :tracking-ready="!loading"
    :save-changes="editableDraft && !stale ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="failed" type="warning" :message="failed" show-icon>
        <template #action v-if="retryTarget && can('query')">
          <a-button :loading="loading" :disabled="busy" @click="retryRead">重新读取</a-button>
        </template>
      </a-alert>
      <a-form v-else-if="isOpen && !loading" layout="vertical" :model="draft" :disabled="locked" @finish="save">
        <a-alert v-if="stale" type="warning" :message="stale" show-icon />
        <a-row :gutter="16">
          <a-col v-if="shown('status')" :xs="24" :sm="12">
            <a-form-item label="启用状态" name="status" :required="writable('status')" data-change-field="status">
              <EnumSelect v-if="writable('status')" v-model:value="draft.status" :options="statusOptions" placeholder="请选择启用状态" />
              <span v-else>{{ display(draft, 'status') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="parent && shown('parentId') && relation()" :xs="24" :sm="12">
            <a-form-item label="所属设备组">
              <span>{{ original?.parentName || parent.name }}</span>
            </a-form-item>
          </a-col>
          <a-col v-for="key in visible" :key="key" :xs="24" :sm="key === 'remark' ? 24 : 12">
            <a-form-item :label="labels[key]" :name="key" :required="writable(key) && needed(key)" :data-change-field="key">
              <span v-if="!writable(key)" class="readonly-text">{{ display(draft, key) }}</span>
              <a-textarea v-else-if="key === 'remark'" v-model:value="draft.remark" :maxlength="lengths.remark" :auto-size="{ minRows: 2, maxRows: 5 }" />
              <a-input v-else v-model:value="draft[key]" :maxlength="lengths[key]" :placeholder="key === 'code' && !original ? '留空自动生成，也可填写原编码' : '请输入' + labels[key]" />
            </a-form-item>
          </a-col>
        </a-row>
        <ReferenceValues v-if="parent && shown('parentId') && relation()" source="workstationEquipment" label="所属设备组"
          :id="parent.id" :enabled="can('query') && !failed" />
        <InlineFields :unsaved="dirty" :disabled="!editableDraft || locked" />
        <ArchiveSummary :fields="summary" />
      </a-form>
    </a-spin>
    <template #footer>
      <a-space>
        <a-button :disabled="busy" @click="requestClose">{{ editableDraft && (!original || dirty) ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editableDraft"
          type="primary"
          data-design-button="保存"
          :loading="saving"
          :disabled="locked || (!!original && !dirty) || !extra.ready.value || !!extra.problem.value"
          @click="save"
          >保存</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import ReferenceValues from '/@/components/business/design/reference-values.vue';
  import { computed, nextTick, onBeforeUnmount, ref } from 'vue';
  import { message } from 'ant-design-vue';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import type { Id } from '/@/types/id';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import EnumSelect from '/@/components/framework/enum-select/index.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { isStatus, statusOptions } from '/@/constants/business/workstation/equipment/equipment-const';
  import { equipmentApi as api } from '/@/api/business/workstation/equipment/equipment-api';
  import type { Equipment, EquipmentInput, EquipmentParent } from '/@/api/business/workstation/equipment/equipment-model';
  import { access, labels, resource, title, audit, changes, lengths, display, type Field, required, searchable } from './rules';

  const props = defineProps<{ parent?: EquipmentParent; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: Id] }>();
  const { can, view, write, relation, add, permitted } = access(useUserStore());
  const extra = useInlineFields(resource);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<EquipmentInput>({});
  const original = ref<Equipment>();
  const initial = ref<EquipmentInput>({});
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const shown = (key: Field) => view(key) && extra.design.shown(key);
  const needed = (key: Field) => required.includes(key) || isRequired(appearance.value, key);
  const visible = computed(() => searchable.filter(shown));
  const summary = computed(() => {
    const row = original.value;
    return row ? audit.filter(shown).map((key) => ({ key, title: labels[key], text: display(row, key) })) : [];
  });
  const loading = ref(false),
    saving = ref(false),
    failed = ref(''),
    stale = ref(''),
    isOpen = ref(false);
  const retryTarget = ref<{ id: Id; version?: number }>();
  const busy = computed(() => loading.value || saving.value);
  const locked = computed(() => busy.value || !!stale.value);
  const mayEdit = (row?: Equipment) => (row ? permitted('update', row) : add(props.parent));
  const editableDraft = computed(() => isOpen.value && !loading.value && !failed.value && mayEdit(original.value) &&
    (extra.writable.value || visible.value.some((key) => write(key, original.value))));
  const writable = (key: Field) => editableDraft.value && shown(key) && write(key, original.value);
  const panelTitle = computed(() => {
    const section = props.parent ? '机台' : title;
    if (loading.value || failed.value) return section;
    return (original.value ? (editableDraft.value ? '编辑' : '查看') : '新建') + section;
  });
  const patch = computed(() => changes(draft.value, original.value, writable, props.parent));
  const dirty = computed(() => editableDraft.value && (extra.dirty.value ||
    (original.value ? Object.keys(patch.value).length > 0 :
      draft.value.status !== initial.value.status || visible.value.some((key) => writable(key) &&
        (draft.value[key]?.trim() ?? '') !== (initial.value[key]?.trim() ?? '')))));
  let sequence = 0;
  let session = captureSession();
  const current = (token: number) => token === sequence && isOpen.value && isCurrentSession(session) && can('query');
  function clearValues() {
    extra.discardLoad();
    original.value = undefined;
    draft.value = {};
    initial.value = {};
  }
  function close() {
    if (busy.value) return;
    sequence++;
    isOpen.value = false;
    retryTarget.value = undefined;
    failed.value = '';
    stale.value = '';
    clearValues();
  }
  async function requestClose() {
    if (!isOpen.value) return true;
    if (busy.value) return false;
    return panel.value?.requestClose() ?? false;
  }
  // 初次打开与保存后回读共用同一套权限、默认值和扩展字段基线。回读时不卸载原表单。
  async function load(token: number, id?: Id, previousVersion?: number) {
    const row = id ? (await api.queryDetail(id)).data : undefined;
    if (!current(token)) return false;
    if (id && (!row || row.id !== id || !Number.isSafeInteger(row.version) || row.version < (previousVersion ?? 0))) {
      throw new Error('目录记录或版本不可用');
    }
    if (row && ((row.parentId ?? undefined) !== props.parent?.id || (props.parent && !relation()))) {
      throw new Error('目录归属已变化');
    }
    const values: EquipmentInput = {};
    if (view('status')) values.status = row?.status ?? 'ENABLED';
    if (row) {
      for (const key of searchable) if (view(key) && row[key] != null) values[key] = row[key];
    }
    await extra.load(row?.id, row?.version, false, row, mayEdit(row));
    if (!current(token)) return false;
    if (retryTarget.value && (!extra.ready.value || extra.problem.value)) throw new Error('最新扩展字段未就绪');
    original.value = row;
    draft.value = values;
    initial.value = { ...values };
    retryTarget.value = undefined;
    failed.value = '';
    loading.value = false;
    await nextTick();
    if (!current(token)) return false;
    panel.value?.resetChanges();
    return true;
  }
  async function open(id?: Id) {
    if (busy.value || isOpen.value || !can('query') || (!id && !mayEdit())) return;
    const token = ++sequence;
    session = captureSession();
    isOpen.value = true;
    loading.value = true;
    try {
      await load(token, id);
    } catch (error) {
      if (!current(token)) return;
      failed.value = '设备档案加载失败，请关闭后重新查询';
      errorReporter.captureError(error);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function readSaved(token: number) {
    const target = retryTarget.value;
    if (!target || !current(token)) return false;
    try {
      return await load(token, target.id, target.version);
    } catch (error) {
      if (current(token)) {
        clearValues();
        if (readSaveFailure(error).code === 30005) {
          retryTarget.value = undefined;
          failed.value = title + '已保存，当前已无权查看该记录。';
        } else failed.value = title + '已保存，未能读取最新详情。请重新读取，无需再次保存。';
        errorReporter.captureError(error);
      }
      return false;
    }
  }
  async function retryRead() {
    if (busy.value || !retryTarget.value || !current(sequence)) return;
    const token = ++sequence;
    loading.value = true;
    try {
      await readSaved(token);
    } finally {
      if (token === sequence) loading.value = false;
    }
  }
  async function save() {
    const token = sequence;
    if (locked.value || !editableDraft.value || !current(token) || !mayEdit(original.value)) return false;
    const row = original.value,
      values = patch.value;
    if (!row && (!isStatus(values.status) || (props.parent && values.parentId !== props.parent.id))) {
      message.warning('请核对启用状态与所属设备组');
      return false;
    }
    const allowed = (key: string) => visible.value.some((item) => item === key && writable(item));
    const issue = mainViolation(appearance.value, draft.value, row, allowed);
    const missing = visible.value.find((key) => writable(key) && needed(key) && !draft.value[key]?.trim() &&
      (!row || !!row[key]?.trim())) || missingRequired(appearance.value, draft.value, row, allowed);
    if (issue || missing) {
      message.warning(issue?.message || '请填写' + labels[missing as Field]);
      return false;
    }
    if (!extra.validate()) return false;
    if (row && !Object.keys(values).length && !extra.dirty.value) {
      message.info('没有需要保存的修改');
      return true;
    }
    saving.value = true;
    let started = false;
    let saved = false;
    let id = row?.id;
    try {
      const restore = panel.value?.captureScroll?.();
      const config = extra.design.actionConfig();
      const input = extra.attach(values);
      started = true;
      if (row) await api.update({ ...input, id: row.id, version: row.version }, config);
      else id = (await api.add(input, config))?.data;
      if (!current(token)) return false;
      saved = true;
      if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id)) {
        id = undefined;
        clearValues();
        failed.value = title + '已保存，但未获得有效记录编号。请关闭后到列表核对，无需重新创建。';
        return false;
      }
      retryTarget.value = { id, version: row?.version };
      if (!(await readSaved(token)) || !current(token)) return false;
      message.success(title + '已保存');
      await restore?.();
      return current(token);
    } catch (error) {
      if (!current(token)) return false;
      if (started && !saved) {
        const { code } = readSaveFailure(error);
        if (code === 30005) {
          clearValues();
          failed.value = title + '操作权限已变化，请关闭后重新查询。';
        } else if (!code || code === 30004) stale.value = '保存结果未知。请关闭后在列表核对，避免重复提交。';
        else if (code === 30038) stale.value = '目录或权限已变化，请关闭后重新查询。';
      }
      errorReporter.captureError(error);
      return false;
    } finally {
      if (token === sequence) saving.value = false;
      if (saved && current(token)) emit('saved', id);
    }
  }
  onBeforeUnmount(() => {
    sequence++;
  });
  const recordId = computed(() => original.value?.id ?? retryTarget.value?.id);
  defineExpose({ open, isOpen, busy, dirty, recordId, requestClose });
</script>

<style scoped>
  .readonly-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
