<template>
  <RecordPanel
    ref="panel"
    :open="opened"
    :title="(old.id ? '' : '新建') + page.title"
    :dialog-width="900"
    :draft="draft"
    :change-labels="labels"
    :dirty="dirty"
    :busy="busy"
    :tracking-ready="!loading"
    :navigation="old.id ? navigation : undefined"
    :save-changes="readOnly ? undefined : save"
    @close="close"
  >
    <a-spin :spinning="loading">
      <a-alert v-if="blocked" type="warning" show-icon :message="blocked" />
      <template v-if="opened && !loading">
        <a-form ref="form" :model="draft" layout="vertical" :disabled="readOnly || saving">
          <a-card size="small" :bordered="false" :title="page.title">
            <a-row :gutter="16">
              <a-col v-for="f in displayed" :key="f.key" :xs="24" :sm="12" :lg="f.key === 'remark' || f.key === 'skills' ? 24 : 8">
                <a-form-item
                  :name="f.key"
                  :label="f.label"
                  :data-change-field="f.key"
                  :rules="canWrite(f) && (f.required || (old.id && f.key === 'code')) ? [{ required: true, message: '请填写' + f.label }] : []"
                >
                  <template v-if="!canWrite(f)">{{ show(f) }}</template>
                  <CommonSelect
                    v-else-if="f.key === 'teamId'"
                    type="personnelTeam"
                    :value="teamValue"
                    :historical-labels="teamLabels"
                    :disabled="saving"
                    @update:value="setTeam"
                  />
                  <a-date-picker
                    v-else-if="f.kind === 'LocalDate'"
                    :value="textValue(f.key)"
                    value-format="YYYY-MM-DD"
                    style="width: 100%"
                    @update:value="assign(f.key, $event)"
                  />
                  <a-checkbox v-else-if="f.kind === 'Boolean'" :checked="draft[f.key] === true" @update:checked="assign(f.key, $event)"
                    >是</a-checkbox
                  >
                  <a-input-number
                    v-else-if="f.kind === 'BigDecimal'"
                    :value="textValue(f.key)"
                    :min="0"
                    :max="24"
                    :precision="2"
                    :string-mode="true"
                    :placeholder="f.placeholder"
                    style="width: 100%"
                    @update:value="assign(f.key, $event)"
                  />
                  <a-input-number
                    v-else-if="f.kind === 'Integer'"
                    :value="integerValue(f.key)"
                    :min="0"
                    :max="f.max"
                    :precision="0"
                    :placeholder="f.placeholder"
                    style="width: 100%"
                    @update:value="assign(f.key, $event)"
                  />
                  <a-input
                    v-else
                    :value="textValue(f.key)"
                    :maxlength="f.max"
                    :placeholder="f.placeholder"
                    allow-clear
                    @update:value="assign(f.key, $event)"
                  />
                </a-form-item>
              </a-col>
            </a-row>
            <a-typography-text v-if="kind === 'employee' && view('totalScore')" type="secondary"
              >三项评分各为 0 至 100 分。全部填写后按总分排名。</a-typography-text
            >
            <a-typography-text v-if="kind === 'capacity'" type="secondary"
              >基础人数与每人工时留空时取班组标准。合计人时按调整后人数乘以每人当日总工时计算。</a-typography-text
            >
          </a-card>
        </a-form>
        <InlineFields :disabled="readOnly || saving" :unsaved="dirty" />
        <a-card v-if="history.length" size="small" :bordered="false" title="近期变更">
          <a-timeline>
            <a-timeline-item v-for="(entry, index) in history" :key="index">{{ entry }}</a-timeline-item>
          </a-timeline>
        </a-card>
        <a-card v-if="audit.length" size="small" :bordered="false" title="操作记录">
          <a-descriptions size="small" :column="2">
            <a-descriptions-item v-for="entry in audit" :key="entry.label" :label="entry.label">{{ entry.value }}</a-descriptions-item>
          </a-descriptions>
        </a-card>
      </template>
    </a-spin>
    <template #footer="{ close: closePanel }">
      <a-space style="margin-right: auto">
        <a-button :disabled="busy" @click="closePanel()">{{ readOnly ? '关闭' : '取消' }}</a-button>
        <a-button v-if="!readOnly" type="primary" :loading="saving" :disabled="loading || (!!old.id && !dirty)" @click="save">保存</a-button>
      </a-space>
    </template>
  </RecordPanel>
</template>
<script setup lang="ts">
  import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue';
  import { message, type FormInstance } from 'ant-design-vue';
  import type { Id } from '/@/types/id';
  import { employeeApi } from '/@/api/business/personnel/employee/employee-api';
  import { teamApi } from '/@/api/business/personnel/team/team-api';
  import { capacityApi } from '/@/api/business/personnel/capacity/capacity-api';
  import type { Cell, Payload, PersonnelRow } from '/@/api/business/personnel/personnel-model';
  import { pages, payload, visible, type Field, type Kind } from '/@/constants/business/personnel/personnel-const';
  import RecordPanel from '/@/components/framework/record-panel/index.vue';
  import type { RecordNavigation } from '/@/components/framework/record-list';
  import CommonSelect from '/@/components/system/common-select/index.vue';
  import InlineFields from '/@/components/business/design/inline-fields.vue';
  import { useInlineFields } from '/@/components/business/design/inline';
  import { useUserStore } from '/@/store/modules/system/user';
  import { captureSession, isCurrentSession, readSaveFailure } from '/@/lib/session-response';
  import { errorReporter } from '/@/lib/error-reporter';

  const props = defineProps<{ kind: Kind; navigation?: RecordNavigation }>();
  const emit = defineEmits<{ reloadList: [] }>();
  const page = pages[props.kind];
  const api = { employee: employeeApi, team: teamApi, capacity: capacityApi }[props.kind];
  const extra = useInlineFields(page.resource);
  const user = useUserStore();
  const session = captureSession();
  const labels = Object.fromEntries(page.fields.map((f) => [f.key, f.label]));
  const panel = shallowRef<InstanceType<typeof RecordPanel>>();
  const form = shallowRef<FormInstance>();
  const draft = ref<Payload>({});
  const old = ref<Payload>({});
  const teamName = ref<string>();
  const opened = ref(false);
  const saving = ref(false);
  const loading = ref(false);
  const blocked = ref('');
  const busy = computed(() => saving.value || loading.value);
  const audit = ref<{ label: string; value: string }[]>([]);
  const history = ref<string[]>([]);
  let seq = 0;
  const view = (key: string) =>
    user.canViewField(page.resource, key) &&
    (key !== 'teamId' || (user.hasPermission('personnel:team:query') && user.canViewField('personnelTeam', 'name')));
  const displayed = computed(() => page.fields.filter((f) => (!f.calculated || !!old.value.id) && visible(f, view)));
  const readOnly = computed(() => !!blocked.value || !user.hasPermission(page.permission + (old.value.id ? ':update' : ':add')));
  const canWrite = (f: Field) =>
    !readOnly.value &&
    !f.calculated &&
    !(f.fixed && old.value.id) &&
    view(f.key) &&
    user.canEditField(page.resource + (old.value.id ? '' : 'Create'), f.key);
  const dirty = computed(() => !loading.value && (extra.dirty.value || page.fields.some((f) => draft.value[f.key] !== old.value[f.key])));
  function assign(key: string, value: Cell) {
    draft.value[key] = value;
  }
  const teamValue = computed(() => textValue('teamId'));
  const teamLabels = computed(() => (typeof old.value.teamId === 'string' && teamName.value ? { [old.value.teamId]: teamName.value } : undefined));
  function textValue(key: string) {
    const raw = draft.value[key];
    return typeof raw === 'string' ? raw : undefined;
  }
  function integerValue(key: string) {
    const raw = draft.value[key];
    return typeof raw === 'number' ? raw : undefined;
  }
  function setTeam(value: unknown) {
    if (typeof value === 'string' || value == null) assign('teamId', value);
  }
  function show(field: Field) {
    if (field.key === 'teamId') return teamName.value || '—';
    const value = draft.value[field.key];
    if (typeof value === 'boolean') return value ? '是' : '否';
    return value ?? '—';
  }
  function close() {
    seq++;
    opened.value = false;
    draft.value = {};
    old.value = {};
    teamName.value = undefined;
    history.value = [];
    audit.value = [];
  }
  function beforeLeave() {
    return !opened.value || panel.value?.requestClose() || false;
  }
  function initialize(row: PersonnelRow) {
    const values: Payload = { id: row.id, version: row.version };
    for (const f of page.fields) {
      const value = row[f.key];
      if (typeof value !== 'object' || value === null) values[f.key as string] = value;
    }
    old.value = values;
    draft.value = { ...values };
    teamName.value = row.teamName;
    if (user.hasPermission('support:dataChangeLog:query') && view('history')) history.value = row.history ?? [];
    audit.value = [];
    for (const [key, label] of [
      ['createByName', '创建人'],
      ['createTime', '创建时间'],
      ['updateByName', '更新人'],
      ['updateTime', '更新时间'],
    ] as const) {
      const value = row[key];
      if (value) audit.value.push({ label, value });
    }
  }
  async function showModal(id?: Id) {
    if (busy.value || !isCurrentSession(session) || !(await beforeLeave())) return;
    close();
    blocked.value = '';
    if (!id) {
      const missing = page.fields.filter((f) => f.required && !canWrite(f));
      if (missing.length) return message.warning('缺少新增填写权限，' + missing.map((f) => f.label).join('、'));
    }
    const token = ++seq;
    loading.value = true;
    opened.value = true;
    try {
      if (id) {
        const { data } = await api.queryDetail(id);
        if (token !== seq || !isCurrentSession(session)) return;
        initialize(data);
      }
      await extra.load(id, old.value.version);
      if (token !== seq || !isCurrentSession(session)) return;
      await nextTick();
      panel.value?.resetChanges();
    } catch (error) {
      if (token !== seq || !isCurrentSession(session)) return;
      close();
      errorReporter.captureError(error);
    } finally {
      loading.value = false;
    }
  }
  async function save() {
    if (busy.value || readOnly.value || !isCurrentSession(session)) return;
    saving.value = true;
    const token = seq;
    try {
      if (!extra.validate()) return;
      const valid = await form.value?.validateFields().then(
        () => true,
        () => false
      );
      if (!valid || token !== seq || !isCurrentSession(session)) return;
      const data = extra.attach(payload(props.kind, draft.value, old.value, canWrite));
      if (old.value.id) await api.update(data);
      else await api.create(data);
      if (token !== seq || !isCurrentSession(session)) return;
      message.success('已保存');
      close();
      emit('reloadList');
    } catch (error) {
      if (token !== seq || !isCurrentSession(session)) return;
      const { code } = readSaveFailure(error);
      if (!code || code === 30004) blocked.value = '请求结果未知，请关闭窗口并刷新列表核对后再操作';
      if (code === 30038 || code === 30005) blocked.value = '资料或权限已变化，请关闭窗口后刷新';
      errorReporter.captureError(error);
    } finally {
      saving.value = false;
    }
  }
  defineExpose({ showModal, beforeLeave, busy, opened });
  onBeforeUnmount(() => {
    seq++;
  });
</script>
