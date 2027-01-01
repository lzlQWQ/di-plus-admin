<template>
  <RecordPanel
    ref="panel"
    :open="isOpen"
    :initial-dock-width="1180"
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
          <a-col v-if="shown('ownerKind')" :xs="24" :lg="7">
            <a-form-item label="原档类型" name="ownerKind">
              <span>{{ display(draft, 'ownerKind') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="shown('ownerId') && relation(kind)" :xs="24" :lg="17">
            <a-form-item label="原档" name="ownerId" :required="!original" data-change-field="ownerId">
              <CommonSelect v-if="!original && editableDraft" type="materialProcess" :disabled="locked"
                :params="{ processField: 'ownerId', processSource: kind }" :value="draft.ownerId"
                :historical-label="draft.ownerLabel" remote-search width="100%" placeholder="按原档编号或名称查找" @option-change="pickOwner" />
              <span v-else>{{ display(draft, 'ownerId') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="shown('remark')" :span="24">
            <a-form-item label="备注" name="remark" :required="writableRemark && needed" data-change-field="remark">
              <a-textarea v-if="writableRemark" v-model:value="draft.remark" :maxlength="500" :auto-size="{ minRows: 1, maxRows: 4 }" />
              <span v-else class="readonly-text">{{ draft.remark || '—' }}</span>
            </a-form-item>
          </a-col>
        </a-row>
        <ReferenceValues v-if="draft.ownerId && shown('ownerId') && relation(kind)" :source="sourceInfo[kind].module"
          label="原档" :id="draft.ownerId" :enabled="can('query') && !failed" />
        <InlineFields :unsaved="dirty" :disabled="!editableDraft || locked" />
        <ArchiveSummary :fields="summary" />
        <a-alert v-if="!original" type="info" show-icon message="先保存工序档案，再登记加工工序、原料及工艺。" />
        <a-tabs v-else-if="visibleGroups.length" v-model:active-key="tab" :animated="false">
          <a-tab-pane v-for="group in visibleGroups" :key="group" :tab="groupLabels[group] + '（' + (draft[group]?.length ?? 0) + '）'">
            <ProcessLines :group="group" :rows="draft[group] ?? []" :steps="draft.steps ?? []" :editable="canGroup(group)"
              :dirty="dirty" :disabled="locked" @add="(step?: Id) => appendRow(group, step)" @remove="(row: ProcessRow) => removeRow(group, row)" />
          </a-tab-pane>
        </a-tabs>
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
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { isRequired, missingRequired } from '/@/components/business/design/required-fields';
  import { mainViolation } from '/@/components/business/design/value-rule';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { materialProcessApi as api } from '/@/api/business/material/process/process-api';
  import type { Group, MaterialProcess, OwnerKind, ProcessDraft, ProcessRow } from '/@/api/business/material/process/process-model';
  import { groupLabels, groups, resource, sourceInfo, title } from '/@/constants/business/material/process/process-const';
  import { access, actionKey, audit, changes, display, labels, rowProblem, validOption, validOwner, type Field } from './rules';
  import ProcessLines from './lines.vue';

  const props = defineProps<{ kind: OwnerKind; owner?: Id; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: Id] }>();
  const { can, view, write, source, relation, add, permitted, groupVisible, groupWrite, append, remove, cell } = access(useUserStore());
  const extra = useInlineFields(resource);
  const rowColumns = useRowColumns(extra.design);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<ProcessDraft>({});
  const original = ref<MaterialProcess>();
  const initial = ref<ProcessDraft>({});
  const tab = ref<Group>('steps');
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const shown = (key: Field) => view(key) && extra.design.shown(key);
  const needed = computed(() => isRequired(appearance.value, 'remark'));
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
  const choosing = ref(false);
  const busy = computed(() => loading.value || saving.value || choosing.value);
  const locked = computed(() => busy.value || !!stale.value);
  const mayEdit = (row?: MaterialProcess) => row ? permitted('update', row) : add(props.kind);
  const visibleGroups = computed(() => groups.filter((group) => groupVisible(group) && shown('steps') && shown(group)));
  const editableDraft = computed(() => isOpen.value && !loading.value && !failed.value && mayEdit(original.value) &&
    (!original.value || extra.writable.value || write('remark', false) || visibleGroups.value.some(groupWrite)));
  const writableRemark = computed(() => editableDraft.value && shown('remark') && write('remark', !original.value));
  const canGroup = (group: Group) => !!original.value && editableDraft.value && visibleGroups.value.includes(group) && groupWrite(group);
  const allowGroup = (group: string) => groups.some((key) => group === key && canGroup(key));
  provideRowSheet(() => draft.value, allowGroup, () => original.value);
  const panelTitle = computed(() => (loading.value || failed.value ? '' : original.value ? (editableDraft.value ? '编辑' : '查看') : '新建') + title);
  const patch = computed(() => changes(draft.value, original.value, writableRemark.value, canGroup, cell, rowColumns.patch));
  const dirty = computed(() => editableDraft.value && (extra.dirty.value ||
    (original.value ? Object.keys(patch.value).length > 0 :
      draft.value.ownerId !== initial.value.ownerId || (draft.value.remark ?? '').trim() !== (initial.value.remark ?? '').trim())));
  let localKey = 0;
  function appendRow(group: Group, step?: Id) {
    if (locked.value || !canGroup(group) || !append(group)) return;
    if (group !== 'steps' && (!step || !draft.value.steps?.some((entry) => entry.id === step))) {
      message.warning('请先选择已保存的工序');
      return;
    }
    const row: ProcessRow = { localKey: 'draft-' + (++localKey) };
    if (group === 'steps') row.inputType = 1;
    else row.stepId = step;
    if (group === 'materials') row.materialKind = source('FABRIC') ? 'FABRIC' : 'ACCESSORY';
    (draft.value[group] ??= []).push(row);
  }
  function removeRow(group: Group, row: ProcessRow) {
    if (locked.value || !canGroup(group) || !remove(group, row)) return;
    const entries = draft.value[group];
    if (!entries || !entries.includes(row)) return;
    if (group === 'steps' && row.id && [...(draft.value.materials ?? []), ...(draft.value.crafts ?? [])].some((entry) => entry.stepId === row.id)) {
      message.warning('请先移除该工序的用料及工艺明细');
      return;
    }
    entries.splice(entries.indexOf(row), 1);
  }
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
  async function readOwner(id: Id) {
    const option = (await api.owner(props.kind, id)).data;
    if (!validOption(option, id)) throw new Error('原档状态或范围已变化');
    return { ownerId: option.value, ownerVersion: option.version, ownerLabel: option.label };
  }
  async function pickOwner(id?: Id) {
    if (locked.value || original.value || !mayEdit()) return;
    const token = sequence;
    Object.assign(draft.value, { ownerId: undefined, ownerVersion: undefined, ownerLabel: undefined });
    if (!id) return;
    choosing.value = true;
    try {
      const option = await readOwner(id);
      if (current(token) && mayEdit()) Object.assign(draft.value, option);
    } catch (error) {
      if (current(token)) errorReporter.captureError(error);
    } finally {
      if (token === sequence) choosing.value = false;
    }
  }
  // 保存后在原面板回读新版本，包括每条新工序和原料的真实行键。
  async function load(token: number, id?: Id, previousVersion?: number) {
    const row = id ? (await api.queryDetail(id)).data : undefined;
    if (!current(token)) return false;
    if (id && (!row || row.id !== id || !Number.isSafeInteger(row.version) || row.version < (previousVersion ?? 0) || !validOwner(row, props.kind))) {
      throw new Error('工序档案归属或版本不可用');
    }
    const values: ProcessDraft = { ownerKind: props.kind };
    if (row) {
      Object.assign(values, { id: row.id, version: row.version, ownerId: row.ownerId, ownerVersion: row.ownerVersion, ownerLabel: row.ownerLabel });
      if (view('remark')) values.remark = row.remark;
      for (const group of groups) {
        if (groupVisible(group)) values[group] = (row[group] ?? []).map((entry) => ({
          ...entry,
          rowExtensions: Object.fromEntries(Object.entries(entry.rowExtensions ?? {}).map(([key, list]) => [key, [...list]])),
        }));
      }
    } else if (props.owner && relation(props.kind)) {
      Object.assign(values, await readOwner(props.owner));
      if (!current(token)) return false;
    }
    await extra.load(row?.id, row?.version, false, row, mayEdit(row));
    if (!current(token)) return false;
    if (retryTarget.value && (!extra.ready.value || extra.problem.value)) throw new Error('最新扩展字段未就绪');
    original.value = row;
    draft.value = values;
    initial.value = { ...values };
    if (!visibleGroups.value.includes(tab.value)) tab.value = visibleGroups.value[0] ?? 'steps';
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
    tab.value = 'steps';
    isOpen.value = true;
    loading.value = true;
    try {
      await load(token, id);
    } catch (error) {
      if (!current(token)) return;
      failed.value = '工序档案加载失败，请关闭后重新查询';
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
    if (!row && (!draft.value.ownerId || !Number.isSafeInteger(draft.value.ownerVersion) || !relation(props.kind))) {
      message.warning('请先选择有效的原档');
      return false;
    }
    const allowed = (key: string) => key === 'remark' && writableRemark.value;
    const issue = mainViolation(appearance.value, draft.value, row, allowed);
    const missing = missingRequired(appearance.value, draft.value, row, allowed);
    const lineIssue = row && (rowProblem(draft.value, view) || rowColumns.missing(draft.value, row, allowGroup)?.message);
    if (issue || missing || lineIssue) {
      message.warning(issue?.message || lineIssue || '请填写' + labels[missing as Field]);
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
      if (row) await api.update({ ...input, ...actionKey(row) }, config);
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
        else if (code === 30038) stale.value = '工序档案或权限已变化，请关闭后重新查询。';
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
