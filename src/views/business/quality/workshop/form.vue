<template>
  <RecordPanel
    ref="panel"
    :open="visible"
    :title="draft.number || '车间质检任务'"
    :navigation="original && !confirming && !generating ? navigation : undefined"
    :busy="locked"
    :dirty="dirty"
    :draft="tracked"
    :change-labels="titles"
    :tracking-ready="extra.ready.value"
    :save-changes="editable || confirming || generating ? save : undefined"
    :save-label="saveLabel"
    @close="reset"
  >
    <RecordSection title="车间检验">
      <template #meta
        ><a-tag v-if="draft.status && view('status')">{{ states[draft.status] }}</a-tag></template
      >
      <ArchiveSummary v-if="original" class="task-summary" :fields="summary" />
      <a-alert
        v-if="needsRepair"
        type="warning"
        show-icon
        :message="'生成结果时将把 ' + displayDecimal(draft.badQty) + ' 件不良移交派工返修，返修完成前不可交接或计件。'"
      />
      <a-form layout="vertical" :model="draft">
        <a-row :gutter="16">
          <a-col v-if="!original && projectMode" :xs="24">
            <a-form-item label="已归档的中标项目" required>
              <a-space wrap>
                <a-input
                  v-if="user.canViewField('bidProject', 'name')"
                  v-model:value="projectName"
                  allow-clear
                  placeholder="项目名称"
                  @press-enter="loadProjects(1)"
                />
                <a-button :loading="selecting" @click="loadProjects(1)">查询项目</a-button>
                <a-pagination
                  v-if="projectTotal > PAGE_SIZE"
                  simple
                  :current="projectPage"
                  :total="projectTotal"
                  :page-size="PAGE_SIZE"
                  :disabled="selecting"
                  @change="loadProjects"
                />
              </a-space>
              <a-radio-group
                v-if="projects.length"
                class="project-options"
                :value="draft.projectId"
                :disabled="locked"
                @change="chooseProject($event.target.value)"
              >
                <a-space wrap
                  ><a-radio v-for="entry in projects" :key="entry.id" :value="entry.id">{{ entry.number }} {{ entry.name }}</a-radio></a-space
                >
              </a-radio-group>
              <a-empty v-if="!selecting && !projects.length" description="本页没有可送检的中标项目" />
            </a-form-item>
            <a-form-item v-if="draft.projectId" label="选择报价用料行" required>
              <a-radio-group v-model:value="draft.projectLineId" :disabled="locked">
                <a-space direction="vertical">
                  <a-radio v-for="line in materials" :key="line.id" :value="line.id">
                    第 {{ line.position }} 行 · {{ line.materialIdLabel }}<template v-if="line.itemName"> · {{ line.itemName }}</template> ·
                    {{ line.quantity }} 件
                  </a-radio>
                </a-space>
              </a-radio-group>
              <a-empty v-if="!materials.length" description="无可用的报价用料" />
            </a-form-item>
          </a-col>
          <a-col v-if="!original && !projectMode && view('dispatchId')" :xs="24" :md="12">
            <a-form-item label="派工单或工票" required>
              <CommonSelect
                v-model:value="draft.dispatchId"
                type="dispatchInspection"
                remote-search
                placeholder="扫描派工单号或工票号，选择已下线派工"
                :disabled="busy || !write('dispatchId', true)"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="view('inspectorId')" :xs="24" :md="12">
            <a-form-item label="委派检验员" :required="editable && write('inspectorId', !original)">
              <CommonSelect
                v-if="editable && write('inspectorId', !original)"
                v-model:value="draft.inspectorId"
                type="user"
                :historical-label="original?.inspectorName"
                :disabled="busy"
                placeholder="请选择负责确认的人员"
              />
              <span v-else>{{ draft.inspectorName || '—' }}</span>
            </a-form-item>
          </a-col>
          <a-col v-if="view('remark') && extra.design.shown('remark')" :xs="24" :md="12">
            <a-form-item label="任务备注">
              <a-textarea
                v-model:value="draft.remark"
                allow-clear
                :maxlength="500"
                :auto-size="{ minRows: 1, maxRows: 4 }"
                :disabled="busy || !editable || !write('remark', !original)"
              />
            </a-form-item>
          </a-col>
          <a-col v-if="confirming && view('badQty')" :xs="24" :md="12">
            <a-form-item label="不良件数" required>
              <a-input-number v-model:value="draft.badQty" :string-mode="true" :min="0" :precision="0" :disabled="busy || !write('badQty')" style="width: 100%" />
            </a-form-item>
          </a-col>
          <a-col v-if="confirming && view('defect')" :xs="24" :md="12">
            <a-form-item label="缺陷说明" :required="!!draft.badQty && draft.badQty !== '0'">
              <a-textarea v-model:value="draft.defect" :maxlength="500" :disabled="busy || !write('defect')" />
            </a-form-item>
          </a-col>
        </a-row>
        <a-form-item v-for="stage in attachmentStages" :key="stage" :label="titles[imageKey(stage)]">
          <FileUpload
            :default-file-list="draft[fileKey(stage)] ?? []"
            multiple
            accept=".jpg,.jpeg,.png,.webp"
            :max-upload-size="9"
            button-text="添加图片"
            :disabled="busy || !canUpload(stage)"
            @pending="uploading = $event"
            @change="changeFiles(stage, $event)"
          />
        </a-form-item>
        <InlineFields :disabled="!editable || locked" :unsaved="dirty || locked" />
      </a-form>
    </RecordSection>
    <template #footer="{ close }">
      <a-space wrap>
        <a-button :disabled="locked" @click="close">{{ editable || confirming || generating ? '取消' : '关闭' }}</a-button>
        <a-button
          v-if="editable || confirming || generating"
          type="primary"
          data-design-button="保存"
          :disabled="locked || (!!original && !dirty && !confirming && !generating)"
          :loading="busy"
          @click="save"
          >{{ saveLabel }}</a-button
        >
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, ref, watch } from 'vue';
  import { message } from 'ant-design-vue';
  import { PAGE_SIZE } from '/@/constants/common-const';
  import { useUserStore } from '/@/store/modules/system/user';
  import { displayDecimal } from '/@/lib/decimal';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import FileUpload from '/@/components/support/file-upload/index.vue';
  import type { UploadPreviewFile } from '/@/components/support/file-upload/file-preview';
  import { projectApi } from '/@/api/business/project/project-api';
  import type { Project } from '/@/api/business/project/project-model';
  import ArchiveSummary from '/@/components/business/archive-summary.vue';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import RecordSection from '/@/components/framework/record-panel/record-section.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import type { Id } from '/@/types/id';
  import { workshopApi as api } from '/@/api/business/quality/workshop/workshop-api';
  import type { Workshop } from '/@/api/business/quality/workshop/workshop-model';
  import {
    resource,
    titles,
    states,
    allowed,
    quantities,
    inspectionMaterials,
    summaryKeys,
    useWorkshop,
  } from '/@/constants/business/quality/workshop/workshop-const';

  defineProps<{ navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const user = useUserStore();
  const { view, write, can } = useWorkshop();
  const panel = ref<InstanceType<typeof RecordPanel>>();
  const extra = useInlineFields(resource);
  const original = ref<Workshop>(),
    draft = ref<Partial<Workshop>>({});
  const initial = ref(''),
    visible = ref(false),
    busy = ref(false),
    confirming = ref(false);
  const generating = ref(false),
    uploading = ref(false),
    selecting = ref(false),
    projectMode = ref(false);
  const locked = computed(() => busy.value || uploading.value || selecting.value);
  const needsRepair = computed(
    () => generating.value && !!draft.value.dispatchId && !!draft.value.badQty && !/^0(?:\.0+)?$/.test(draft.value.badQty)
  );
  const saveLabel = computed(() =>
    confirming.value ? '确认检验' : generating.value ? (needsRepair.value ? '生成结果并返工' : '生成结果') : '保存草稿'
  );
  const projects = ref<Project[]>([]),
    materials = ref<ReturnType<typeof inspectionMaterials>>([]),
    projectName = ref(''),
    projectPage = ref(1),
    projectTotal = ref(0);
  const editable = computed(
    () => !confirming.value && !generating.value && (original.value ? original.value.status === 'DRAFT' && can('update') : can('add'))
  );
  const stages = ['task', 'confirm', 'result'] as const;
  type Stage = (typeof stages)[number];
  const imageKey = (stage: Stage) => `${stage}Images` as const;
  const fileKey = (stage: Stage) => `${stage}Files` as const;
  const canUpload = (stage: Stage) => {
    const images = draft.value[imageKey(stage)];
    const files = draft.value[fileKey(stage)];
    const complete = !images || images.split(',').every((id) => files?.some((file) => file.id === id));
    return (
      complete &&
      user.hasPermission('support:file:upload') &&
      write(imageKey(stage), !original.value) &&
      (stage === 'task' ? editable.value : stage === 'confirm' ? confirming.value : generating.value)
    );
  };
  const attachmentStages = computed(() => stages.filter((stage) => view(imageKey(stage)) && (canUpload(stage) || draft.value[imageKey(stage)])));
  function changeFiles(stage: Stage, list: UploadPreviewFile[]) {
    if (!canUpload(stage) || busy.value || list.length > 9 || list.some((file) => !file.id)) return;
    draft.value[fileKey(stage)] = [...list];
    draft.value[imageKey(stage)] = list.map((file) => file.id).join(',');
  }
  async function loadProjects(page: number) {
    if (selecting.value || !projectMode.value) return;
    const token = generation;
    selecting.value = true;
    try {
      const data = await projectApi('bid').page({ pageNum: page, pageSize: PAGE_SIZE, status: 'ARCHIVED', name: projectName.value || undefined });
      if (token !== generation || !isCurrentSession(session)) return;
      projects.value = data.list.filter((entry) => entry.passed === true && entry.number);
      projectPage.value = page;
      projectTotal.value = Number(data.total);
      draft.value.projectId = draft.value.projectLineId = undefined;
      draft.value.projectVersion = undefined;
      materials.value = [];
    } finally {
      if (token === generation) selecting.value = false;
    }
  }
  async function chooseProject(id: Id) {
    if (locked.value || !projectMode.value) return;
    const token = generation;
    selecting.value = true;
    try {
      const entry = await projectApi('bid').detail(id);
      if (token !== generation || !isCurrentSession(session) || entry.passed !== true || entry.status !== 'ARCHIVED') return;
      draft.value.projectId = entry.id;
      draft.value.projectVersion = entry.version;
      draft.value.projectLineId = undefined;
      materials.value = inspectionMaterials(entry.lines);
    } finally {
      if (token === generation) selecting.value = false;
    }
  }
  const tracked = computed(() => ({ ...draft.value, extensions: extra.design.values.value }));
  const dirty = computed(() => visible.value && (extra.dirty.value || JSON.stringify(draft.value) !== initial.value));
  const display = (key: string) => {
    const value = draft.value[key as keyof Workshop];
    if (typeof value !== 'string') return '—';
    return quantities.has(key) ? displayDecimal(value) : value;
  };
  const summary = computed(() =>
    summaryKeys(draft.value, confirming.value)
      .filter((key) => view(key) && extra.design.shown(key))
      .map((key) => ({ key, title: titles[key], text: display(key) }))
  );
  let session = captureSession(),
    generation = 0;
  function reset() {
    generation++;
    visible.value = false;
    busy.value = false;
    confirming.value = false;
    generating.value = projectMode.value = selecting.value = uploading.value = false;
    projects.value = [];
    materials.value = [];
    projectName.value = '';
    projectPage.value = 1;
    projectTotal.value = 0;
    draft.value = {};
    original.value = undefined;
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap], reset);
  async function requestClose() {
    return !visible.value || !!(await panel.value?.requestClose());
  }
  async function showModal(id?: Id, mode?: 'project' | 'confirm' | 'result') {
    if (locked.value || !can('query') || (visible.value && !(await requestClose()))) return;
    const confirm = mode === 'confirm';
    if (!id) {
      const denied = [...(mode === 'project' ? ['projectId', 'projectLineId'] : ['dispatchId']), 'inspectorId'].filter((key) => !write(key, true));
      if (!can('add') || denied.length) {
        message.warning('请检查新增及字段权限 ' + denied.map((k) => titles[k]).join('、'));
        return;
      }
    }
    const token = ++generation;
    session = captureSession();
    busy.value = true;
    try {
      const row = id ? (await api.detail(id)).data : undefined;
      if (token !== generation || !isCurrentSession(session)) return;
      if (mode === 'result' && (!can('result') || !allowed(row, 'result'))) {
        message.warning('请先确认检验');
        return;
      }
      if (confirm && (!allowed(row, 'confirm') || !can('confirm') || row?.inspectorId !== user.id || !write('badQty') || !view('inspectionQty'))) {
        message.warning('请由指定的检验员确认，并核对件数权限');
        return;
      }
      await extra.load(row?.id, row?.version, false, row, row ? row.status === 'DRAFT' && can('update') : can('add'));
      if (token !== generation || !isCurrentSession(session)) return;
      if (!extra.ready.value || extra.problem.value) {
        message.warning(extra.problem.value || '请重新打开详情');
        return;
      }
      original.value = row;
      draft.value = { ...row, ...(confirm ? { badQty: '0' } : {}) };
      initial.value = JSON.stringify(draft.value);
      confirming.value = confirm;
      generating.value = mode === 'result';
      projectMode.value = mode === 'project';
      visible.value = true;
      if (projectMode.value) await loadProjects(1);
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  async function save() {
    if (locked.value || !visible.value || !isCurrentSession(session)) return;
    const token = generation;
    busy.value = true;
    try {
      const row = original.value;
      if (generating.value && row) {
        if (needsRepair.value && (!user.hasPermission('dispatch:job:rework') || !user.canEditField('dispatchJob', 'reworkQuantity'))) {
          message.warning('请核对派工返工和返工件数修改权限');
          return;
        }
        await api.transition('result', { id: row.id, version: row.version, resultImages: draft.value.resultImages });
      } else if (confirming.value && row) {
        if (!can('confirm') || !write('badQty') || !draft.value.badQty) {
          message.warning('请填写不良件数');
          return;
        }
        if (draft.value.badQty !== '0' && !draft.value.defect?.trim()) {
          message.warning('不良件数大于零时须填写缺陷说明');
          return;
        }
        await api.transition('confirm', {
          id: row.id,
          version: row.version,
          badQty: draft.value.badQty,
          defect: write('defect') ? draft.value.defect : undefined,
          confirmImages: draft.value.confirmImages,
        });
      } else {
        if (!editable.value || !extra.validate() || (row && !dirty.value)) return;
        if (!row && projectMode.value && !draft.value.projectLineId) {
          message.warning('请选择已归档的项目及用料行');
          return;
        }
        if (!row && !projectMode.value && !draft.value.dispatchId) {
          message.warning('请选择派工单或工票');
          return;
        }
        if (write('inspectorId', !row) && !draft.value.inspectorId && (!row || row.inspectorId)) {
          message.warning('请选择委派检验员');
          return;
        }
        const body: Record<string, unknown> = row
          ? { id: row.id, version: row.version }
          : projectMode.value
          ? { projectId: draft.value.projectId, projectVersion: draft.value.projectVersion, projectLineId: draft.value.projectLineId }
          : { dispatchId: draft.value.dispatchId };
        if (write('taskImages', !row) && row?.taskImages !== draft.value.taskImages) body.taskImages = draft.value.taskImages;
        if (write('inspectorId', !row) && draft.value.inspectorId !== row?.inspectorId) body.inspectorId = draft.value.inspectorId;
        if (write('remark', !row) && draft.value.remark !== row?.remark) body.remark = draft.value.remark || '';
        await api.save(extra.attach(body), extra.design.actionConfig());
      }
      if (token !== generation || !isCurrentSession(session)) return;
      message.success(confirming.value ? '检验已确认' : generating.value ? '已生成结果' : '任务已保存');
      reset();
      emit('reloadList');
    } catch (error) {
      const code = (error as { data?: { code?: number } })?.data?.code;
      if (token === generation && isCurrentSession(session) && (!code || code === 30004 || code === 30038)) {
        message.warning('请刷新核对任务状态后再操作');
        reset();
        emit('reloadList');
      }
    } finally {
      if (token === generation) busy.value = false;
    }
  }
  defineExpose({ visible, busy: locked, showModal, requestClose });
</script>
<style scoped>
  .task-summary {
    margin-bottom: var(--record-section-gap);
  }
  .project-options {
    display: block;
    margin-top: 8px;
  }
</style>
