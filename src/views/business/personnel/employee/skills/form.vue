<template>
  <RecordPanel
    ref="panel"
    :open="opened"
    :title="draft?.employeeName ? '工序技能 · ' + draft.employeeName : '工序技能'"
    :dialog-width="1040"
    :draft="draft || {}"
    :change-labels="{ operationSkills: '工序技能' }"
    :dirty="dirty"
    :tracking-ready="!loading && !blocked"
    :busy="busy"
    :save-changes="canSave ? save : undefined"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <template v-else-if="!loading && (draft || designOnly)">
        <a-alert v-if="stale" type="warning" show-icon message="公司页面已更新，请重新读取后核对工序技能。" />
        <p v-if="designOnly" class="skill-tip">可先配置工序技能明细列。选择一名已保存的业务员工后，再登记工序和等级。</p>
        <p v-else class="skill-tip">每道工序只登记一个等级。E 0 表示已评定为零分。移除评定请使用“删除”。此处不改变综合分、工资或派工。</p>
        <RecordTable
          ref="table"
          :table-id="TABLE_ID_CONST.BUSINESS.PERSONNEL_EMPLOYEE_OPERATION"
          :columns="columns"
          :data-source="rows"
          :row-key="rowKey"
          :local-value="display"
          :pagination="false"
          :scroll="{ x: 'max-content', y: 'max(220px,calc(100dvh - 370px))' }"
          size="small"
          bordered
          @column-visibility="anchors.changed"
        >
          <template #action>
            <a-button v-if="draft && rights.add" type="primary" :disabled="locked || dirty || rows.length >= 1000" @click="append">
              <template #icon><PlusOutlined /></template>添加工序
            </a-button>
            <a-button v-if="draft && rights.export" :disabled="locked || dirty || !rows.length" @click="download">导出清单</a-button>
            <a-button v-if="table?.hasQuery" :disabled="locked" @click="table.reset()">重置筛选与排序</a-button>
            <RowSettings group="operationSkills" :disabled="locked || dirty" />
          </template>
          <template #bodyCell="{ record, column }">
            <span v-if="column.dataIndex === 'position'">{{ rowNumber(record) }}</span>
            <RowCell
              v-else-if="column.dynamic"
              :rows="[record]"
              :item="column.dynamic"
              group="operationSkills"
              :editable="!locked && (record.id ? rights.update && !adding : rights.add)"
            />
            <template v-else-if="column.dataIndex === 'skillOperationId'">
              <CommonSelect
                v-if="!record.id && draft && rights.add"
                v-model:value="record.skillOperationId"
                type="employeeOperation"
                :params="{ skillEmployeeId: draft.id }"
                :historical-label="record.operationName"
                :disabled="locked"
                remote-search
                placeholder="选择已审启用工序"
                @option-change="(value?: string, label?: string) => assign(record, value, label)"
              />
              <span v-else>{{ record.operationName }}</span>
            </template>
            <template v-else-if="column.dataIndex === 'operationLevel'">
              <a-select
                v-if="record.id ? rights.grade && !adding : rights.add"
                v-model:value="record.operationLevel"
                :options="SKILL_LEVELS"
                :disabled="locked"
                :aria-label="'第' + rowNumber(record) + '行工序等级'"
                placeholder="请选择等级"
                class="skill-level"
              />
              <span v-else>{{ levelLabel(record.operationLevel) }}</span>
            </template>
            <template v-else-if="column.dataIndex === 'remove'">
              <a-button v-if="!record.id" :disabled="locked" type="link" @click="cancelNew">取消新增</a-button>
              <a-popconfirm
                v-else-if="rights.remove"
                title="确认移除该工序的评定及明细动态值？"
                :disabled="locked || dirty"
                @confirm="remove(record)"
              >
                <a-button :disabled="locked || dirty" type="link" danger>删除</a-button>
              </a-popconfirm>
            </template>
          </template>
        </RecordTable>
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space wrap>
        <a-button :disabled="busy" @click="closePanel()">{{ dirty ? '取消' : '关闭' }}</a-button>
        <a-button v-if="blocked || stale" :disabled="busy" @click="reload">重新读取</a-button>
        <a-button v-if="canSave" type="primary" :loading="saving" :disabled="locked || !dirty" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>

<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { message, Modal } from 'ant-design-vue';
  import { PlusOutlined } from '@ant-design/icons-vue';
  import { employeeApi } from '/@/api/business/personnel/employee/employee-api';
  import type { EmployeeSkillLine, EmployeeSkills, SkillWrite } from '/@/api/business/personnel/personnel-model';
  import type { Id } from '/@/types/id';
  import { employeeSkillRights, SKILL_GROUP, SKILL_LEVELS, levelLabel, skillDocument, skillIssue } from '/@/constants/business/personnel/employee-operation-const';
  import { TABLE_ID_CONST } from '/@/constants/support/table-id-const';
  import { captureSession, isCurrentSession } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';
  import { useUserStore } from '/@/store/modules/system/user';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordTableHandle } from '/@/components/framework/record-list';
  import RecordTable from '/@/components/framework/record-list/record-table.vue';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import { provideDesign } from '/@/components/business/design/page-design';
  import { useSourceRowNumber } from '/@/components/business/design/detail-page';
  import RowSettings from '/@/components/business/design/row-settings.vue';
  import RowCell from '/@/components/business/design/row-cell.vue';
  import { provideRowSheet, useRowColumns } from '/@/components/business/design/row-columns';
  import { useReferenceFields } from '/@/components/business/design/reference-fields';
  import { useReferenceAnchors } from '/@/components/business/design/reference-table';

  const emit = defineEmits<{ reloadList: [id?: Id]; closed: [] }>();
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const table = ref<RecordTableHandle>();
  const user = useUserStore();
  const session = captureSession();
  const rights = computed(() => employeeSkillRights(user));
  const design = provideDesign('personnelEmployee', true);
  const dynamic = useRowColumns(design);
  const opened = ref(false);
  const loading = ref(false);
  const saving = ref(false);
  const downloading = ref(false);
  const owner = ref<Id>();
  const draft = ref<EmployeeSkills>();
  const original = shallowRef<EmployeeSkills>();
  const blocked = ref('');
  let seq = 0;
  const designOnly = computed(() => !owner.value && design.rights.value.rows);
  const busy = computed(() => loading.value || saving.value || downloading.value || design.publishing.value);
  const stale = computed(() => !!draft.value && (design.layoutStale.value || draft.value.revision !== design.schema.value?.revision));
  const locked = computed(() => busy.value || !!blocked.value || stale.value);
  const rows = computed(() => draft.value?.operationSkills ?? []);
  const adding = computed(() => rows.value.some((row) => !row.id));
  const dirty = computed(() => !!draft.value && !!original.value &&
    JSON.stringify(rows.value) !== JSON.stringify(original.value.operationSkills));
  const canSave = computed(() => !!draft.value && !stale.value && !blocked.value &&
    (adding.value ? rights.value.add : rights.value.update));
  // 空表仍可配置明细列，尚无持久化行时不展示工作簿入口。
  const emptySheet = {};
  provideRowSheet(() => draft.value?.operationSkills.length ? draft.value : emptySheet, (group) => group === SKILL_GROUP && !!draft.value &&
    !locked.value && !adding.value && rights.value.upload, () => original.value);

  const anchors = useReferenceAnchors();
  const rowNumber = useSourceRowNumber(rows);
  const operation = useReferenceFields<EmployeeSkillLine>({
    source: 'processOperation',
    label: '评定工序',
    slot: 'skillOperationId',
    rows: () => rows.value,
    completeRows: true,
    id: (row) => row.skillOperationId,
    enabled: () => !!draft.value && opened.value && !blocked.value && rights.value.read && anchors.visible('skillOperationId'),
  });
  const columns = computed(() => [
    { title: '行号', dataIndex: 'position', width: 62, fixed: 'left', headerQuery: false },
    { title: '评定工序 *', dataIndex: 'skillOperationId', width: 255 },
    ...operation.columns.value,
    { title: '工序评定等级 *', dataIndex: 'operationLevel', width: 164 },
    ...dynamic.columns(SKILL_GROUP),
    ...(adding.value || rights.value.remove ? [{ title: '操作', dataIndex: 'remove', width: 116, fixed: 'right', headerQuery: false }] : []),
  ]);
  const rowKey = (row: EmployeeSkillLine) => row.id ?? 'new-skill';
  function display(row: EmployeeSkillLine, key: string) {
    if (key === 'skillOperationId') return row.operationName ?? '';
    if (key === 'operationLevel') return levelLabel(row.operationLevel) ?? '';
    return Reflect.get(row, key);
  }
  function assign(row: EmployeeSkillLine, value?: Id, label?: string) {
    if (row.id || !rights.value.add || locked.value) return;
    row.skillOperationId = value;
    row.operationName = label;
  }
  function append() {
    if (!draft.value || !rights.value.add || locked.value || dirty.value || rows.value.length >= 1000) return;
    table.value?.reset();
    draft.value.operationSkills.unshift({});
  }
  function cancelNew() {
    if (draft.value && !locked.value && !draft.value.operationSkills[0]?.id) draft.value.operationSkills.shift();
  }

  const current = (token: number) => opened.value && token === seq && isCurrentSession(session) &&
    (owner.value ? rights.value.read : designOnly.value);
  function close() {
    seq++;
    opened.value = false;
    owner.value = undefined;
    draft.value = original.value = undefined;
    emit('closed');
  }
  watch([() => user.loginStamp, () => user.permissionVersion, () => user.fieldPermissionMap, () => user.departmentId,
    () => user.permissionsReady, () => rights.value.read], () => {
    if (opened.value) close();
  }, { flush: 'sync' });
  onBeforeUnmount(() => { seq++; });

  async function read(token: number, expected?: number) {
    const id = owner.value;
    loading.value = true;
    blocked.value = '';
    try {
      if (!design.schema.value || design.layoutStale.value) await design.refresh();
      if (!current(token)) return false;
      if (!design.schema.value || design.layoutStale.value) throw new Error('未读取公司页面');
      if (!id) return designOnly.value;
      const { data } = await employeeApi.skills(id);
      if (!current(token)) return false;
      if (!skillDocument(data, id) || (expected != null && data.version !== expected) ||
        data.revision !== design.schema.value?.revision) throw new Error('工序技能或页面版本已变化');
      original.value = data;
      draft.value = structuredClone(data);
      design.reset({}, false);
      return true;
    } catch (error) {
      if (current(token)) {
        draft.value = original.value = undefined;
        blocked.value = expected == null ? '未能核对技能明细，请重新读取。' : '操作已提交，未能核对最新内容。请重新读取，勿重复提交。';
        errorReporter.captureError(error);
      }
      return false;
    } finally {
      if (token === seq) loading.value = false;
    }
  }
  async function showModal(id?: Id) {
    if (opened.value || !isCurrentSession(session) || !(id ? rights.value.read : design.rights.value.rows)) return;
    owner.value = id;
    opened.value = true;
    await read(++seq);
  }
  function beforeLeave() {
    return !opened.value || panel.value?.requestClose() || false;
  }
  function reload() {
    if (busy.value || !opened.value) return;
    const token = seq;
    const retry = async () => {
      if (busy.value || !current(token)) return;
      try {
        await design.refresh();
        if (current(token)) await read(++seq);
      } catch (error) {
        if (current(token)) {
          message.warning('未能重新读取公司页面，保留当前草稿。');
          errorReporter.captureError(error);
        }
      }
    };
    if (!dirty.value) return retry();
    Modal.confirm({ title: '放弃本次修改并重新读取？', okText: '放弃并读取', cancelText: '继续编辑', onOk: retry });
  }
  function changes(doc: EmployeeSkills): SkillWrite | undefined {
    const previous = new Map(original.value?.operationSkills.map((row) => [row.id, row]));
    const changed: SkillWrite['operationSkills'] = [];
    for (const row of doc.operationSkills) {
      const old = row.id ? previous.get(row.id) : undefined;
      const issue = skillIssue(row, old, doc.operationSkills);
      if (issue) { message.warning(issue); return; }
      if (adding.value && old) continue;
      const line: EmployeeSkillLine = { skillOperationId: row.skillOperationId, operationLevel: row.operationLevel };
      if (old) {
        line.id = old.id;
        line.version = old.version;
      }
      const extra = dynamic.patch(SKILL_GROUP, row, old, line);
      if (!old || old.operationLevel !== line.operationLevel || extra) changed.push(line);
    }
    const missing = dynamic.missing(doc, original.value, (group) => group === SKILL_GROUP);
    if (missing) { message.warning(missing.message); return; }
    if (!changed.length) { message.info('没有可提交的变更'); return; }
    return { employeeId: doc.id, version: doc.version, revision: doc.revision, operationSkills: changed };
  }

  async function persist(write: () => Promise<unknown>, doc: EmployeeSkills, summary: string) {
    const token = seq;
    if (!current(token) || locked.value || draft.value !== doc) return false;
    const restore = panel.value?.captureScroll?.();
    saving.value = true;
    try {
      await write();
      if (!current(token)) return false;
      emit('reloadList', doc.id);
      const success = await read(token, doc.version + 1);
      if (!success || !current(token)) return false;
      message.success(summary);
      await nextTick();
      await restore?.();
      return true;
    } catch (error) {
      if (current(token)) errorReporter.captureError(error);
      return false;
    } finally {
      if (token === seq) saving.value = false;
    }
  }
  async function save() {
    const doc = draft.value;
    if (!doc || !canSave.value || locked.value || !dirty.value) return false;
    const body = changes(doc);
    if (!body) return false;
    const add = adding.value;
    return persist(() => add ? employeeApi.addSkills(body) : employeeApi.updateSkills(body), doc, '工序技能已保存');
  }
  async function remove(row: EmployeeSkillLine) {
    const doc = draft.value;
    if (!doc || !rights.value.remove || dirty.value || !row.id || !row.version || !rows.value.includes(row)) return;
    const body = { employeeId: doc.id, version: doc.version, revision: doc.revision, rowId: row.id, rowVersion: row.version };
    await persist(() => employeeApi.removeSkill(body), doc, '工序技能已移除');
  }
  async function download() {
    if (!draft.value || !rights.value.export || locked.value || dirty.value || !isCurrentSession(session)) return;
    downloading.value = true;
    try {
      await employeeApi.exportSkills(draft.value.id);
    } catch (error) {
      if (isCurrentSession(session) && rights.value.export) errorReporter.captureError(error);
    } finally {
      downloading.value = false;
    }
  }
  defineExpose({ showModal, beforeLeave, busy, opened });
</script>

<style scoped>
  .skill-tip { margin: 0 0 12px; color: var(--ant-color-text-secondary, #536477); }
  .skill-level { width: 100%; }
</style>
