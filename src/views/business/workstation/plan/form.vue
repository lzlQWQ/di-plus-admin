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
        <a-alert v-if="copying" type="info" show-icon :message="copyHint" class="notice" />
        <a-space v-if="copying && copying.mode" wrap class="notice">
          <a-checkbox v-model:checked="appending" :disabled="hasLines || !add(copying.mode) || !append(copying.mode)">追加到同归属的目标草稿</a-checkbox>
          <a-checkbox v-if="copying.mode === 'PERSON'" v-model:checked="skipBorrowed"
            :disabled="hasLines || !(appending ? canBorrowUpdate : write('borrowed'))">跳过借调人员</a-checkbox>
        </a-space>
        <a-alert v-if="sourceIssue" type="warning" show-icon :message="sourceIssue" class="notice">
          <template #action>
            <a-button v-if="draft.mpsId && !original" :disabled="busy" @click="readOrder(draft.mpsId)">重新核对</a-button>
          </template>
        </a-alert>
        <a-row :gutter="16">
          <a-col v-if="original && shown('number')" :xs="24" :sm="12">
            <a-form-item label="方案单号">{{ display(draft, 'number') }}</a-form-item>
          </a-col>
          <a-col v-if="original && shown('status')" :xs="24" :sm="12">
            <a-form-item label="状态">{{ display(draft, 'status') }}</a-form-item>
          </a-col>
          <a-col v-if="shown('mode')" :xs="24" :sm="12">
            <a-form-item label="方案类型" name="mode" required data-change-field="mode">
              <EnumSelect v-if="writable('mode') && !copying" v-model:value="draft.mode" :options="allowedModes"
                :disabled="hasLines" placeholder="请选择方案类型" @change="changeMode" />
              <span v-else>{{ display(draft, 'mode') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="shown('mpsId')" :xs="24" :sm="12">
            <a-form-item :label="copying ? '目标生产制单' : '生产制单'" name="mpsId" required data-change-field="mpsId">
              <CommonSelect v-if="writable('mpsId') || (copying && appending && !original)" v-model:value="draft.mpsId" type="workstationSource" remote-search allow-clear
                :params="{ workstationSource: 'ORDER' }" :exclude-values="copying?.mpsId ? [copying.mpsId] : []"
                :disabled="hasLines" placeholder="选择已审生产制单" @option-change="readOrder" />
              <span v-else>{{ display(draft, 'mpsId') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="draft.mode === 'PERSON' && shown('teamId')" :xs="24" :sm="12">
            <a-form-item label="生产班组" name="teamId" required data-change-field="teamId">
              <CommonSelect v-if="writable('teamId') && !copying" v-model:value="draft.teamId" type="workstationSource"
                remote-search allow-clear :params="{ workstationSource: 'TEAM' }" :disabled="hasLines" placeholder="选择生产班组" />
              <span v-else>{{ display(draft, 'teamId') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="draft.mode === 'MACHINE' && shown('groupId')" :xs="24" :sm="12">
            <a-form-item label="设备组" name="groupId" required data-change-field="groupId">
              <CommonSelect v-if="writable('groupId') && !copying" v-model:value="draft.groupId" type="workstationSource"
                remote-search allow-clear :params="{ workstationSource: 'GROUP' }" :disabled="hasLines" placeholder="选择设备组" />
              <span v-else>{{ display(draft, 'groupId') }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="shown('remark')" :span="24">
            <a-form-item label="备注" name="remark" :required="writable('remark') && isRequired(appearance, 'remark')" data-change-field="remark">
              <a-textarea v-if="writable('remark')" v-model:value="draft.remark" :maxlength="500" :auto-size="{ minRows: 2, maxRows: 5 }" />
              <span v-else class="readonly-text">{{ display(draft, 'remark') }}</span>
            </a-form-item>
          </a-col>
        </a-row>
        <ReferenceValues v-if="draft.mpsId && shown('mpsId')" source="mpsOrder" label="生产制单" :id="draft.mpsId" :enabled="can('query')" />
        <ReferenceValues v-if="draft.teamId && shown('teamId')" source="personnelTeam" label="生产班组" :id="draft.teamId" :enabled="can('query')" />
        <ReferenceValues v-if="draft.groupId && shown('groupId')" source="workstationEquipment" label="设备组" :id="draft.groupId" :enabled="can('query')" />
        <a-card v-if="shown('lines') && draft.mode" title="工位分配" size="small" class="notice">
          <div v-if="!original && !copying && !hasLines" class="hint">选好制单和所属班组或设备组，再按工序添加分配。</div>
          <div v-else-if="!original && !copying && hasLines" class="hint">更换制单或归属前，请先移除已添加的分配行。</div>
          <Lines :draft="draft" :steps="steps" :copying="!!copying" :busy="locked" :dirty="dirty" :shown="shown" :writable="writable" />
        </a-card>
        <InlineFields v-if="!appending || original" :unsaved="dirty" :disabled="!editableDraft || locked" />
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
          :disabled="locked || (!!copying && !hasLines) || (!!original && !dirty) || !extra.ready.value || !!extra.problem.value"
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
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { useRowColumns, provideRowSheet } from '/@/components/business/design/row-columns';
  import { isMode, modeOptions } from '/@/constants/business/workstation/plan/plan-const';
  import { planApi as api } from '/@/api/business/workstation/plan/plan-api';
  import type { Draft, Plan, Step, Line } from '/@/api/business/workstation/plan/plan-model';
  import { access, labels, resource, title, audit, changes, display, type Field, checkLines } from './rules';
  import Lines from './lines.vue';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ saved: [id?: Id] }>();
  const user = useUserStore();
  const { can, view, write, add, append, permitted } = access(user);
  const canBorrowUpdate = computed(() => can('borrow') && view('borrowed') && user.canEditField(resource, 'borrowed'));
  const appending = ref(false);
  const skipBorrowed = ref(false);
  const extra = useInlineFields(resource);
  const dynamic = useRowColumns(extra.design);
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const draft = ref<Draft>({});
  const original = ref<Plan>();
  const copying = ref<Plan>();
  const steps = ref<Step[]>([]);
  const sourceIssue = ref('');
  const choosing = ref(false);
  const initial = ref('');
  const appearance = computed(() => extra.design.schema.value?.appearance);
  const shown = (key: Field) => view(key) && (key === 'remark' ? extra.design.shown(key) : true);
  const allowedModes = computed(() => modeOptions.filter((entry) => add(entry.value)));
  const hasLines = computed(() => !!draft.value.lines?.length);
  const copyHint = computed(() => {
    const count = copying.value?.lines?.length ?? 0;
    if (!hasLines.value) return '请选择另一张制单。只转入匹配的人员或机台分配，备注、工位号和扩展字段需重新填写。';
    const matched = draft.value.lines!.length - (original.value?.lines?.length ?? 0);
    return '原方案共 ' + count + ' 行，匹配 ' + matched + ' 行，未转入 ' + (count - matched) + ' 行。请核对后保存为草稿。';
  });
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
  const busy = computed(() => loading.value || saving.value || choosing.value);
  const locked = computed(() => busy.value || !!stale.value);
  const mayEdit = (row?: Plan) => row ? permitted('update', row) :
    copying.value ? permitted('copy', copying.value) : allowedModes.value.length > 0;
  const editableDraft = computed(() => isOpen.value && !loading.value && !failed.value && mayEdit(original.value) &&
    (!original.value || extra.writable.value || write('lines', original.value) || write('remark', original.value)));
  const writable = (key: Field) => editableDraft.value && shown(key) && write(key, original.value) &&
    !(copying.value && appending.value && !original.value && key !== 'mpsId');
  const panelTitle = computed(() => (loading.value || failed.value ? '' : copying.value ? '复制' :
    original.value ? (editableDraft.value ? '编辑' : '查看') : '新建') + title);
  const lineChanges = computed(() => JSON.stringify(draft.value.lines ?? []) !== JSON.stringify(original.value?.lines ?? []));
  const dirty = computed(() => editableDraft.value && (extra.dirty.value || JSON.stringify(draft.value) !== initial.value));
  provideRowSheet(() => draft.value, (group) => group === 'lines' && writable('lines'), () => original.value);
  let sequence = 0;
  let session = captureSession();
  const current = (token: number) => token === sequence && isOpen.value && isCurrentSession(session) && can('query');
  function clearValues() {
    extra.discardLoad();
    original.value = undefined;
    draft.value = {};
    initial.value = '';
    steps.value = [];
    sourceIssue.value = '';
    copying.value = undefined;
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
  function changeMode() {
    if (original.value || copying.value || hasLines.value) return;
    draft.value.teamId = undefined;
    draft.value.groupId = undefined;
  }

  // 工序只能来自当前制单。复制时同时校验来源版本，关联名称从受权的只读原行取得。
  async function readOrder(id?: Id) {
    if ((!writable('mpsId') && !(copying.value && appending.value)) || original.value || choosing.value || hasLines.value) return;
    draft.value.mpsId = id;
    draft.value.mpsVersion = undefined;
    steps.value = [];
    sourceIssue.value = '';
    if (!id) return;
    const token = sequence;
    const valid = () => current(token) && draft.value.mpsId === id;
    choosing.value = true;
    try {
      const source = copying.value;
      const selected = (await api.operations(id)).data;
      if (!valid()) return;
      if (!selected?.steps.length || !Number.isSafeInteger(selected.version)) {
        sourceIssue.value = '这张制单没有可用工序，请重新选择';
        return;
      }
      if (source) {
        const preview = (await api.preview(source.id, source.version, id, skipBorrowed.value, appending.value)).data;
        const mapped = preview.assignments;
        if (!valid() || !permitted('copy', source)) return;
        const matches: Line[] = mapped.map((line) => {
          const step = selected.steps.find((item) => item.id === line.stepId);
          const previous = source.lines?.find((item) => source.mode === 'PERSON' ?
            line.employeeId && item.employeeId === line.employeeId : line.equipmentId && item.equipmentId === line.equipmentId);
          if (!step || !previous) throw new Error('复制结果与原分配不一致');
          return { stepId: step.id, operationId: step.operationId, stepIdLabel: step.label,
            employeeId: line.employeeId, employeeIdLabel: previous.employeeIdLabel,
            equipmentId: line.equipmentId, equipmentIdLabel: previous.equipmentIdLabel, borrowed: !!line.borrowed };
        });
        if (!matches.length) throw new Error('没有匹配的工序');
        if (appending.value) {
          if (!preview.targetId || preview.targetVersion == null) throw new Error('请核对目标草稿');
          const target = (await api.queryDetail(preview.targetId)).data;
          if (!valid()) return;
          if (target?.id !== preview.targetId || target.version !== preview.targetVersion || target.mode !== source.mode ||
            target.teamId !== source.teamId || target.groupId !== source.groupId || target.mpsId !== id ||
            target.mpsVersion !== selected.version || !target.lines?.length || !permitted('update', target)) {
            throw new Error('目标草稿版本或归属已变化');
          }
          await extra.load(target.id, target.version, false, target, true);
          if (!valid()) return;
          if (!extra.ready.value || extra.problem.value) throw new Error('目标草稿扩展字段未就绪');
          original.value = target;
          draft.value = JSON.parse(JSON.stringify(target));
          initial.value = JSON.stringify(draft.value);
          draft.value.lines = [...(draft.value.lines ?? []), ...matches];
        } else draft.value.lines = matches;
      }
      draft.value.mpsVersion = selected.version;
      steps.value = selected.steps;
    } catch (error) {
      if (valid()) {
        sourceIssue.value = '制单工序或复制内容未能核对，请检查来源和权限后重试';
        errorReporter.captureError(error);
      }
    } finally {
      if (token === sequence) choosing.value = false;
    }
  }

  // 初次打开与保存后回读共用同一套权限、默认值和扩展字段基线。
  async function load(token: number, id?: Id, previousVersion?: number, source?: Plan) {
    const row = id ? (await api.queryDetail(id)).data : undefined;
    if (!current(token)) return false;
    if (id && (!row || row.id !== id || !Number.isSafeInteger(row.version) || row.version <= (previousVersion ?? -1))) {
      throw new Error('方案版本无效或回读没有取得最新版本');
    }
    copying.value = undefined;
    appending.value = false;
    skipBorrowed.value = false;
    sourceIssue.value = '';
    steps.value = [];
    if (source) {
      const latest = (await api.queryDetail(source.id)).data;
      if (!current(token)) return false;
      if (!latest || latest.id !== source.id || latest.version !== source.version || !permitted('copy', latest) ||
        !latest.lines?.length || !latest.mode) {
        throw new Error('原方案已变化或没有复制分配的权限');
      }
      copying.value = latest;
      appending.value = !add(latest.mode);
      skipBorrowed.value = latest.mode === 'PERSON' && latest.lines.some((line) => line.borrowed) &&
        (!(appending.value ? canBorrowUpdate.value : write('borrowed')) || !write('borrowed') || !canBorrowUpdate.value);
    }
    const mode = copying.value?.mode ?? allowedModes.value[0]?.value;
    const values: Draft = row ? JSON.parse(JSON.stringify(row)) : { mode, lines: [] };
    if (copying.value) {
      const src = copying.value;
      if (src.mode === 'PERSON') {
        values.teamId = src.teamId;
        values.teamIdLabel = src.teamIdLabel;
      } else {
        values.groupId = src.groupId;
        values.groupIdLabel = src.groupIdLabel;
      }
    }
    if (row && row.mpsId && permitted('update', row) && write('lines', row)) {
      try {
        const selected = (await api.operations(row.mpsId)).data;
        if (!current(token)) return false;
        if (selected.version !== row.mpsVersion) throw new Error('制单已变化');
        steps.value = selected.steps;
      } catch (error) {
        if (!current(token)) return false;
        stale.value = '制单工序或版本已变化，本次只可查看，请关闭后重新查询';
        errorReporter.captureError(error);
      }
    }
    await extra.load(row?.id, row?.version, false, row, mayEdit(row));
    if (!current(token)) return false;
    if (retryTarget.value && (!extra.ready.value || extra.problem.value)) throw new Error('最新扩展字段未就绪');
    original.value = row;
    draft.value = values;
    initial.value = JSON.stringify(values);
    retryTarget.value = undefined;
    failed.value = '';
    loading.value = false;
    await nextTick();
    if (!current(token)) return false;
    panel.value?.resetChanges();
    return true;
  }
  async function open(id?: Id, source?: Plan) {
    if (busy.value || isOpen.value || !can('query') || (!id && !source && !mayEdit()) || (source && !permitted('copy', source))) return;
    const token = ++sequence;
    session = captureSession();
    isOpen.value = true;
    loading.value = true;
    try {
      await load(token, id, undefined, source);
    } catch (error) {
      if (!current(token)) return;
      failed.value = source ? '请核对来源版本、审核状态和分配权限后重新复制' : '工位方案加载失败，请关闭后重新查询';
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
    const row = original.value;
    if (copying.value && (appending.value !== !!row || !permitted('copy', copying.value) || !hasLines.value)) {
      message.warning('请先核对目标制单和匹配结果');
      return false;
    }
    if (!row && (!isMode(draft.value.mode) || !add(draft.value.mode))) return false;
    if (row && !dirty.value) {
      message.info('没有需要保存的修改');
      return true;
    }
    const lineIssue = checkLines(draft.value, writable);
    const dynamicIssue = dynamic.missing(draft.value, row, (group) => group === 'lines' && writable('lines'));
    const allowed = (key: string) => key === 'remark' && writable(key);
    const issue = mainViolation(appearance.value, draft.value, row, allowed);
    const missing = missingRequired(appearance.value, draft.value, row, allowed);
    if (lineIssue || dynamicIssue || issue || missing) {
      message.warning(lineIssue || dynamicIssue?.message || issue?.message || '请填写' + labels[missing as Field]);
      return false;
    }
    if (!extra.validate()) return false;
    const values = changes(draft.value, row, writable, lineChanges.value);
    if (values.lines) dynamic.prepare('lines', draft.value, row, values.lines);
    saving.value = true;
    let started = false;
    let saved = false;
    let id = row?.id;
    try {
      const restore = panel.value?.captureScroll?.();
      const config = extra.design.actionConfig();
      const input = extra.attach(values);
      started = true;
      if (copying.value && row) {
        await api.append(copying.value.id, copying.value.version, { ...input, id: row.id, version: row.version }, skipBorrowed.value, config);
      } else if (row) await api.update({ ...input, id: row.id, version: row.version }, config);
      else if (copying.value) id = (await api.copy(copying.value.id, copying.value.version, input, skipBorrowed.value, config)).data;
      else id = (await api.add(input, config)).data;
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
        else if (code === 30038) stale.value = '方案或权限已变化，请关闭后重新查询。';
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
  .notice { margin-bottom: 14px; }
  .hint { margin-bottom: 10px; color: var(--ant-color-text-secondary); }
  .readonly-text {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
